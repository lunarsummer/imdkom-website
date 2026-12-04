// ============================================================
// Shared helpers untuk integrasi DOKU (Checkout, status, notify, reconcile)
// ============================================================

const crypto = require('crypto');

const PROJECT_ID = 'imdkomyk-9695a';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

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

const getDokuConfig = () => {
    const CLIENT_ID = process.env.DOKU_CLIENT_ID || '';
    const SECRET_KEY = process.env.DOKU_SECRET_KEY || '';
    const env = (process.env.DOKU_ENV || 'sandbox').toLowerCase();
    const HOST = env === 'production' ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';
    return { CLIENT_ID, SECRET_KEY, env, HOST };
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

// GET tanpa auth — dipakai untuk collection dengan aturan publik (tracking, programs).
const firestoreGetPublic = async (fullPath) => {
    const res = await fetch(`https://firestore.googleapis.com/v1/${fullPath}`);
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

const buildPatchFields = ({ channelCode, acquirer, store, transactionId, settlementTime }) => {
    const patchFields = {
        statusPembayaran: { stringValue: 'Terverifikasi' },
        transactionId: { stringValue: String(transactionId || '').slice(0, 128) },
        settlementTime: { stringValue: String(settlementTime || new Date().toISOString()) },
        updatedAt: { stringValue: new Date().toISOString() }
    };
    if (channelCode) patchFields.paymentType = { stringValue: String(channelCode).slice(0, 64) };
    if (acquirer) patchFields.acquirer = { stringValue: String(acquirer).slice(0, 64) };
    if (store) patchFields.store = { stringValue: String(store).slice(0, 64) };
    return patchFields;
};

// Tandai tracking + registrations lunas, increment referral sekali.
const applyPaidStatus = async ({ accessToken, baseToken, patchFields }) => {
    const trackingPath = `projects/${PROJECT_ID}/databases/(default)/documents/tracking/${encodeURIComponent(baseToken)}`;

    // Idempotensi: cek status SEBELUM menandai lunas. Notifikasi DOKU bisa
    // terkirim lebih dari sekali; jangan sampai usageCount referral dobel.
    let alreadyPaid = false;
    try {
        const cur = await firestoreGet(accessToken, trackingPath);
        const curStatus = cur && cur.fields && cur.fields.statusPembayaran && cur.fields.statusPembayaran.stringValue;
        alreadyPaid = String(curStatus || '') === 'Terverifikasi';
    } catch (e) { /* anggap belum lunas; patch di bawah tetap idempoten */ }

    // 1. Update tracking mirror (doc id = token dasar)
    await firestorePatch(accessToken, trackingPath, patchFields)
        .catch(e => console.error('DOKU: gagal update tracking:', e.message));

    // 2. Registrations: doc id acak, cari berdasar field token; catat kode referral
    let usedReferralCode = '';
    try {
        const docs = await findDocumentByField(accessToken, 'registrations', 'token', baseToken);
        for (const docRef of docs) {
            const rel = String(docRef.name).split('/documents/')[1];
            await firestorePatch(accessToken, `projects/${PROJECT_ID}/databases/(default)/documents/${rel}`, patchFields)
                .catch(e => console.error('DOKU: gagal update registrasi:', e.message));
            const kdField = docRef.fields && docRef.fields.kodeReferral;
            const kdr = kdField && kdField.stringValue ? String(kdField.stringValue).trim() : '';
            if (kdr) usedReferralCode = kdr;
        }
    } catch (e) {
        console.error('DOKU: gagal cari registrasi:', e.message);
    }

    // 3. Increment usageCount di referrals HANYA sekali (atomic via transform)
    if (!alreadyPaid && usedReferralCode) {
        try {
            await incrementReferralCount(accessToken, usedReferralCode);
            console.log('DOKU: usageCount++ untuk kode %s', usedReferralCode);
        } catch (e) {
            console.error('DOKU: gagal increment referral:', e.message);
        }
    }

    return { alreadyPaid, usedReferralCode };
};

// GET /orders/v1/status/{orderId}
const fetchDokuStatus = async ({ orderId }) => {
    const { CLIENT_ID, SECRET_KEY, HOST } = getDokuConfig();
    if (!CLIENT_ID || !SECRET_KEY) {
        return { ok: false, statusCode: 500, error: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY belum diset.' };
    }

    const target = '/orders/v1/status/' + orderId;
    const requestId = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const signature = dokuSignature(CLIENT_ID, SECRET_KEY, requestId, timestamp, target);

    let resp;
    try {
        resp = await fetch(`${HOST}${target}`, {
            headers: {
                'Client-Id': CLIENT_ID,
                'Request-Id': requestId,
                'Request-Timestamp': timestamp,
                'Signature': signature,
                'Accept': 'application/json'
            }
        });
    } catch (err) {
        return { ok: false, statusCode: 502, error: 'Gagal menghubungi DOKU: ' + err.message };
    }

    const data = await resp.json().catch(() => ({}));

    if (resp.status === 404) {
        return { ok: false, statusCode: 404, error: 'Transaksi tidak ditemukan', status: 'not_found' };
    }
    if (!resp.ok) {
        const msgs = data && data.error_messages
            ? (Array.isArray(data.error_messages) ? data.error_messages.join(' | ') : String(data.error_messages))
            : (data && data.message ? data.message : 'DOKU menolak verifikasi status');
        return { ok: false, statusCode: 502, error: msgs, details: data };
    }

    const tr = (data && data.transaction) || {};
    const status = String(tr.status || '').toUpperCase();

    return {
        ok: true,
        data,
        status,
        paid: status === 'SUCCESS',
        // FAILED belum final (customer masih bisa memilih metode lain di halaman
        // Checkout); hanya EXPIRED yang mengakhiri sesi pembayaran.
        dead: status === 'EXPIRED',
        transactionId: tr.id || tr.original_request_id || '',
        grossAmount: (data.order && data.order.amount) || '',
        paymentType: (data.channel && (data.channel.id || data.channel.code)) || (data.service && (data.service.id || data.service.code)) || '',
        settlementTime: status === 'SUCCESS' ? (tr.date || '') : '',
        transactionTime: tr.date || ''
    };
};

module.exports = {
    PROJECT_ID,
    FIRESTORE_BASE,
    json,
    b64u,
    b64uJson,
    safeEqual,
    getHeader,
    dokuSignature,
    getDokuConfig,
    getAccessToken,
    firestorePatch,
    findDocumentByField,
    firestoreGet,
    firestoreGetPublic,
    incrementReferralCount,
    buildPatchFields,
    applyPaidStatus,
    fetchDokuStatus
};
