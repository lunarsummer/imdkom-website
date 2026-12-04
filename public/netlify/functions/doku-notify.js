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
    json,
    safeEqual,
    getHeader,
    dokuSignature,
    getAccessToken,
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

    const patchFields = buildPatchFields({ channelCode, acquirer, store, transactionId, settlementTime });
    patchFields.webhookConfirmedAt = { stringValue: patchFields.updatedAt.stringValue };
    const applied = await applyPaidStatus({ accessToken, baseToken, patchFields });
    console.log('Notify DOKU: webhookConfirmedAt=%s token=%s alreadyPaid=%s', patchFields.webhookConfirmedAt.stringValue, baseToken, applied.alreadyPaid);

    return json(200, { received: true, status: 'paid' });
};
