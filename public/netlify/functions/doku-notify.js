// ============================================================
// NETLIFY FUNCTION - DOKU Payment Notification (Webhook)
// POST /.netlify/functions/doku-notify
//
// Dipanggil OTOMATIS oleh DOKU saat status transaksi berubah.
// Set di DOKU Back Office:
//   Settings > Payment Settings > <channel> > Notification URL
//   = https://<domain>/.netlify/functions/doku-notify
// (atau lewat additional_info.override_notification_url saat membuat checkout)
//
// Keamanan: header `Signature` diverifikasi memakai Secret Key DOKU.
// Auth Firestore pakai Service Account (env FIREBASE_SERVICE_ACCOUNT,
// isi = JSON string service account dari Firebase Console > Project
// settings > Service accounts). Jika env belum diset, fungsi hanya
// membalas 200 (ack) dan TIDAK menandai apapun.
//
// Env:  DOKU_CLIENT_ID / DOKU_SECRET_KEY
//       FIREBASE_SERVICE_ACCOUNT (JSON string, opsional tapi disarankan)
// ============================================================

const crypto = require('crypto');

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

const PROJECT_ID = 'imdkomyk-9695a';
const NOTIFY_PATH = '/.netlify/functions/doku-notify';

const b64u = (str) => Buffer.from(str).toString('base64url');
const b64uJson = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

const safeEqual = (a, b) => {
    const ba = Buffer.from(String(a || ''), 'utf8');
    const bb = Buffer.from(String(b || ''), 'utf8');
    if (ba.length !== bb.length) return false;
    try { return crypto.timingSafeEqual(ba, bb); } catch (e) { return false; }
};

const getHeader = (headers, name) => {
    if (!headers) return '';
    const lower = name.toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === lower) return headers[keys[i]];
    }
    return '';
};

const dokuSignature = (clientId, secretKey, requestId, timestamp, target, digest) => {
    let str = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${target}`;
    if (digest) str += `\nDigest:${digest}`;
    return 'HMACSHA256=' + crypto.createHmac('sha256', secretKey).update(str).digest('base64');
};

const getAccessToken = async (sa) => {
    const now = Math.floor(Date.now() / 1000);
    const header = b64uJson({ alg: 'RS256', typ: 'JWT' });
    const claims = b64uJson({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600
    });
    const signInput = `${header}.${claims}`;
    const sig = crypto.createSign('RSA-SHA256').update(signInput).sign(sa.private_key, 'base64url');
    const jwt = `${signInput}.${sig}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + encodeURIComponent(jwt)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
        throw new Error('Gagal tukar access token: ' + (data.error_description || data.error || res.status));
    }
    return data.access_token;
};

const firestorePatch = async (accessToken, fullPath, fields) => {
    const fieldPaths = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
    const url = `https://firestore.googleapis.com/v1/${fullPath}?${fieldPaths}`;
    const res = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields })
    });
    return res.ok;
};

const findDocumentByField = async (accessToken, collectionId, fieldPath, value) => {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`;
    const body = {
        structuredQuery: {
            from: [{ collectionId }],
            where: { fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: { stringValue: value } } },
            limit: 1
        }
    };
    const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) return [];
    const arr = await res.json().catch(() => []);
    if (!Array.isArray(arr)) return [];
    return arr.map(r => (r.document && r.document.name) ? { name: r.document.name, fields: r.document.fields || {} } : null).filter(Boolean);
};

const firestoreGet = async (accessToken, fullPath) => {
    const res = await fetch(`https://firestore.googleapis.com/v1/${fullPath}`, {
        headers: { Authorization: 'Bearer ' + accessToken }
    });
    if (!res.ok) return null;
    return res.json().catch(() => null);
};

// Increment referral usageCount using Firestore :commit transform (atomic)
const incrementReferralCount = async (accessToken, code) => {
    if (!code) return false;
    const target = `projects/${PROJECT_ID}/databases/(default)/documents/referrals/${encodeURIComponent(code)}`;
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            writes: [{ transform: { document: target, fieldTransforms: [{ fieldPath: 'usageCount', increment: { integerValue: '1' } }] } }]
        })
    });
    return res.ok;
};

exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });

    const CLIENT_ID = process.env.DOKU_CLIENT_ID || '';
    const SECRET_KEY = process.env.DOKU_SECRET_KEY || '';
    if (!CLIENT_ID || !SECRET_KEY) return json(500, { error: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY belum diset.' });

    // ---------- 0. Ambil raw body (byte-identik untuk Digest) ----------
    let bodyBuf;
    if (event.isBase64Encoded && event.body) bodyBuf = Buffer.from(event.body, 'base64');
    else bodyBuf = Buffer.from(event.body || '', 'utf8');
    const rawBody = bodyBuf.toString('utf8');
    const digest = crypto.createHash('sha256').update(bodyBuf).digest('base64');

    let body = {};
    try { body = JSON.parse(rawBody || '{}'); } catch (e) {
        return json(400, { error: 'Body JSON tidak valid' });
    }

    // ---------- 1. Verifikasi Signature — WAJIB ----------
    const headers = event.headers || {};
    const reqClientId = String(getHeader(headers, 'client-id') || '').trim();
    const reqId = String(getHeader(headers, 'request-id') || '').trim();
    const reqTimestamp = String(getHeader(headers, 'request-timestamp') || '').trim();
    const reqSignature = String(getHeader(headers, 'signature') || '').trim();

    if (!reqSignature) {
        console.warn('Notify DOKU: header Signature tidak ada.');
        return json(403, { error: 'Signature tidak ada.' });
    }

    const expected = dokuSignature(
        reqClientId || CLIENT_ID,
        SECRET_KEY,
        reqId,
        reqTimestamp,
        NOTIFY_PATH,
        digest
    );
    if (!safeEqual(reqSignature, expected)) {
        console.warn('Notify DOKU: signature tidak cocok. invoice=', body && body.order && body.order.invoice_number);
        return json(403, { error: 'Signature tidak valid.' });
    }

    const orderId = String((body.order && body.order.invoice_number) || '').trim();
    const status = String((body.transaction && body.transaction.status) || '').toUpperCase();

    // invoice_number = token dasar + "-" + suffix; token dasar untuk tracking/registrations.
    const baseMatch = orderId.match(/^IMDKOM-[A-Z]{10}/);
    const baseToken = baseMatch ? baseMatch[0] : '';

    console.log('Notify DOKU: invoice=%s baseToken=%s status=%s', orderId, baseToken || '(invalid)', status);
    if (!baseToken) {
        console.error('Notify DOKU: invoice_number bukan format IMDKOM valid:', orderId);
        return json(400, { error: 'invoice_number tidak dikenali.' });
    }

    // Checkout: hanyalah SUCCESS yang menandakan lunas. FAILED diabaikan
    // karena pelanggan boleh mencoba metode pembayaran lain di halaman Checkout.
    if (status !== 'SUCCESS') {
        return json(200, { received: true, status });
    }

    // ---------- 2. Tandai dokumen jika lunas ----------
    const SA_RAW = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!SA_RAW) {
        return json(200, { received: true, warning: 'FIREBASE_SERVICE_ACCOUNT belum diset — status tidak diverifikasi otomatis.' });
    }

    let sa;
    try { sa = JSON.parse(SA_RAW); } catch (e) {
        return json(200, { received: true, warning: 'FIREBASE_SERVICE_ACCOUNT tidak valid.' });
    }

    let accessToken;
    try {
        accessToken = await getAccessToken(sa);
    } catch (e) {
        console.error('Notify DOKU: gagal ambil access token:', e.message);
        return json(200, { received: true, warning: 'Gagal autentikasi ke Firestore.' });
    }

    const channelCode = String((body.channel && (body.channel.id || body.channel.code)) || (body.service && (body.service.id || body.service.code)) || '').slice(0, 64);
    const acquirer = String((body.acquirer && (body.acquirer.id || body.acquirer.code)) || '').slice(0, 64);
    const store = String((body.service && (body.service.id || body.service.code)) || '').slice(0, 64);
    const transactionId = String((body.transaction && (body.transaction.id || body.transaction.original_request_id)) || orderId).slice(0, 128);
    const settlementTime = String((body.transaction && body.transaction.date) || new Date().toISOString());

    const patchFields = {
        statusPembayaran: { stringValue: 'Terverifikasi' },
        transactionId: { stringValue: transactionId },
        settlementTime: { stringValue: settlementTime },
        updatedAt: { stringValue: new Date().toISOString() }
    };
    if (channelCode) patchFields.paymentType = { stringValue: channelCode };
    if (acquirer) patchFields.acquirer = { stringValue: acquirer };
    if (store) patchFields.store = { stringValue: store };

    const fullPath = (docName) => `projects/${PROJECT_ID}/databases/(default)/documents/${docName}`;
    const trackingPath = `projects/${PROJECT_ID}/databases/(default)/documents/tracking/${baseToken}`;

    // Idempotensi: cek status SEBELUM menandai lunas. Notifikasi DOKU bisa
    // terkirim lebih dari sekali; jangan sampai usageCount referral dobel.
    let alreadyPaid = false;
    try {
        const cur = await firestoreGet(accessToken, trackingPath);
        const curStatus = cur && cur.fields && cur.fields.statusPembayaran && cur.fields.statusPembayaran.stringValue;
        alreadyPaid = String(curStatus || '') === 'Terverifikasi';
    } catch (e) { /* anggap belum lunas; patch di bawah tetap idempoten */ }

    // 2a. Update tracking mirror (doc id = token dasar)
    await firestorePatch(accessToken, trackingPath, patchFields)
        .catch(e => console.error('Notify DOKU: gagal update tracking:', e.message));

    // 2b. Registrations: doc id acak, cari berdasar field token; catat kode referral
    let usedReferralCode = '';
    try {
        const docs = await findDocumentByField(accessToken, 'registrations', 'token', baseToken);
        for (const docRef of docs) {
            const rel = String(docRef.name).split('/documents/')[1];
            await firestorePatch(accessToken, `projects/${PROJECT_ID}/databases/(default)/documents/${rel}`, patchFields)
                .catch(e => console.error('Notify DOKU: gagal update registrasi:', e.message));
            const kdField = docRef.fields && docRef.fields.kodeReferral;
            const kdr = kdField && kdField.stringValue ? String(kdField.stringValue).trim() : '';
            if (kdr) usedReferralCode = kdr;
        }
    } catch (e) {
        console.error('Notify DOKU: gagal cari registrasi:', e.message);
    }

    // 2c. Increment usageCount di referrals HANYA sekali (atomic via transform)
    if (!alreadyPaid && usedReferralCode) {
        try {
            await incrementReferralCount(accessToken, usedReferralCode);
            console.log('Notify DOKU: usageCount++ untuk kode %s', usedReferralCode);
        } catch (e) {
            console.error('Notify DOKU: gagal increment referral:', e.message);
        }
    }

    return json(200, { received: true, status: 'paid' });
};
