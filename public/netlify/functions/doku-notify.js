// ============================================================
// NETLIFY FUNCTION - DOKU Payment Notification (Webhook)
// POST /.netlify/functions/doku-notify
//
// Dipanggil OTOMATIS oleh DOKU saat status transaksi berubah.
// Set di DOKU Back Office (per channel):
//   Settings > Payment Settings > <channel> > Notification URL
//   = https://<domain>/.netlify/functions/doku-notify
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
const {
    PROJECT_ID,
    json,
    safeEqual,
    getHeader,
    dokuSignature,
    getAccessToken,
    firestoreGetPublic,
    fieldString,
    resolveExpectedAmount,
    markDokuOrderPaid,
    buildPatchFields,
    applyPaidStatus
} = require('../lib/doku-lib');

const NOTIFY_PATH = '/.netlify/functions/doku-notify';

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
    if (!reqClientId) {
        console.warn('Notify DOKU: header Client-Id tidak ada.');
        return json(403, { error: 'Client-Id tidak ada.' });
    }
    if (!safeEqual(reqClientId, CLIENT_ID)) {
        console.warn('Notify DOKU: Client-Id tidak cocok.');
        return json(403, { error: 'Client-Id tidak valid.' });
    }

    const maxAgeSec = Number(process.env.DOKU_WEBHOOK_MAX_AGE_SECONDS || 600);
    const reqTime = Date.parse(reqTimestamp);
    if (!Number.isFinite(reqTime) || !Number.isFinite(maxAgeSec) || maxAgeSec < 0 || Math.abs(Date.now() - reqTime) > maxAgeSec * 1000) {
        console.warn('Notify DOKU: Request-Timestamp tidak valid/kedaluwarsa:', reqTimestamp);
        return json(403, { error: 'Request-Timestamp tidak valid atau kedaluwarsa.' });
    }

    const expected = dokuSignature(
        reqClientId,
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
    const baseMatch = orderId.match(/^(IMDKOM-[A-Z]{10})[-~][A-Za-z0-9]{4,32}$/);
    const baseToken = baseMatch ? baseMatch[1] : '';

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

    // Notifikasi DOKU production tidak menyertakan order.currency; akun hanya IDR
    // sehingga kosong diperlakukan sebagai IDR. Nilai eksplisit selain IDR ditolak.
    const currency = String((body.order && body.order.currency) || '').trim().toUpperCase() || 'IDR';
    if (currency !== 'IDR') {
        console.error('Notify DOKU: currency tidak valid token=%s currency=%s', baseToken, currency);
        return json(400, { error: 'Currency pembayaran tidak sesuai.' });
    }

    // ---------- 2. Auth Firestore (snapshot harga + penandaan lunas) ----------
    const SA_RAW = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!SA_RAW) {
        console.error('Notify DOKU: FIREBASE_SERVICE_ACCOUNT belum diset; status tidak dapat diverifikasi.');
        return json(500, { error: 'FIREBASE_SERVICE_ACCOUNT belum diset.' });
    }

    let sa;
    try { sa = JSON.parse(SA_RAW); } catch (e) {
        console.error('Notify DOKU: FIREBASE_SERVICE_ACCOUNT tidak valid:', e.message);
        return json(500, { error: 'FIREBASE_SERVICE_ACCOUNT tidak valid.' });
    }

    let accessToken;
    try {
        accessToken = await getAccessToken(sa);
    } catch (e) {
        console.error('Notify DOKU: gagal ambil access token:', e.message);
        return json(500, { error: 'Gagal autentikasi ke Firestore.' });
    }

    // ---------- 3. Validasi nominal terhadap snapshot invoice / harga server ----------
    const trackingPath = `projects/${PROJECT_ID}/databases/(default)/documents/tracking/${encodeURIComponent(baseToken)}`;
    let trDoc;
    try {
        trDoc = await firestoreGetPublic(trackingPath);
    } catch (e) {
        return json(502, { error: 'Gagal membaca data pendaftaran.' });
    }
    if (!trDoc || !trDoc.fields) {
        console.error('Notify DOKU: tracking tidak ditemukan:', baseToken);
        return json(404, { error: 'Data pendaftaran tidak ditemukan.' });
    }

    const paidAmountRaw = body.order && body.order.amount;
    let finalPricing = null;
    let expectedSource = '';
    if (paidAmountRaw !== undefined && paidAmountRaw !== null && paidAmountRaw !== '') {
        const paidAmount = Number(paidAmountRaw);
        if (!Number.isInteger(paidAmount)) {
            console.error('Notify DOKU: nominal bukan integer token=%s paid=%s', baseToken, paidAmountRaw);
            return json(400, { error: 'Nominal pembayaran tidak valid.' });
        }
        const expected = await resolveExpectedAmount({
            accessToken,
            orderId,
            token: baseToken,
            programId: fieldString(trDoc.fields, 'programId'),
            kelas: fieldString(trDoc.fields, 'kelas'),
            kodeReferral: fieldString(trDoc.fields, 'kodeReferral')
        });
        if (!expected.ok) {
            if (expected.code === 'SNAPSHOT_TOKEN_MISMATCH') {
                console.error('Notify DOKU: snapshot invoice tidak cocok token=%s orderId=%s', baseToken, orderId);
                return json(409, { error: expected.error, code: expected.code });
            }
            console.error('Notify DOKU: harga server tidak bisa diverifikasi token=%s code=%s', baseToken, expected.price && expected.price.code);
            return json(409, { error: 'Harga pembayaran tidak dapat diverifikasi.' });
        }
        if (paidAmount !== expected.amount) {
            console.error('Notify DOKU: nominal tidak cocok token=%s paid=%s expected=%s source=%s', baseToken, paidAmountRaw, expected.amount, expected.source);
            return json(400, { error: 'Nominal pembayaran tidak sesuai.' });
        }
        expectedSource = expected.source;
        finalPricing = { amount: paidAmount, base: expected.base, potongan: expected.potongan };
    } else {
        console.error('Notify DOKU: payload tanpa order.amount token=%s; tolak (fail-closed).', baseToken);
        return json(400, { error: 'Nominal pembayaran tidak ada.' });
    }

    // ---------- 4. Tandai dokumen jika lunas ----------

    const channelCode = String((body.channel && (body.channel.id || body.channel.code)) || (body.service && (body.service.id || body.service.code)) || '').slice(0, 64);
    const acquirer = String((body.acquirer && (body.acquirer.id || body.acquirer.code)) || '').slice(0, 64);
    const store = String((body.service && (body.service.id || body.service.code)) || '').slice(0, 64);
    const transactionId = String((body.transaction && (body.transaction.id || body.transaction.original_request_id)) || orderId).slice(0, 128);
    const settlementTime = String((body.transaction && body.transaction.date) || new Date().toISOString());

    const patchFields = buildPatchFields({ channelCode, acquirer, store, transactionId, settlementTime });
    patchFields.webhookConfirmedAt = { stringValue: patchFields.updatedAt.stringValue };
    let applied;
    try {
        applied = await applyPaidStatus({ accessToken, baseToken, patchFields, finalPricing });
    } catch (e) {
        console.error('Notify DOKU: gagal menandai lunas token=%s:', baseToken, e.message);
        return json(500, { error: 'Gagal menyimpan status pembayaran.' });
    }
    if (applied.reason === 'tracking-not-found') {
        return json(404, { error: 'Data pendaftaran tidak ditemukan.' });
    }
    if (expectedSource === 'snapshot') {
        try {
            await markDokuOrderPaid(accessToken, orderId, { transactionId, settlementTime });
        } catch (e) {
            console.error('Notify DOKU: gagal menandai snapshot invoice orderId=%s:', orderId, e.message);
        }
    }
    console.log('Notify DOKU: webhookConfirmedAt=%s token=%s alreadyPaid=%s source=%s', patchFields.webhookConfirmedAt.stringValue, baseToken, applied.alreadyPaid, expectedSource || 'live');

    return json(200, { received: true, status: 'paid' });
};
