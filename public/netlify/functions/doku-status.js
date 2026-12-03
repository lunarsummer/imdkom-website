// ============================================================
// NETLIFY FUNCTION - Cek Status Transaksi DOKU
// GET /.netlify/functions/doku-status?orderId=IMDKOM-XXXX-suffix
// Env:  DOKU_CLIENT_ID / DOKU_SECRET_KEY
//       DOKU_ENV = sandbox | production (default: sandbox)
// ============================================================

const crypto = require('crypto');

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

const dokuSignature = (clientId, secretKey, requestId, timestamp, target) => {
    const str = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${target}`;
    return 'HMACSHA256=' + crypto.createHmac('sha256', secretKey).update(str).digest('base64');
};

exports.handler = async function (event) {
    const CLIENT_ID = process.env.DOKU_CLIENT_ID || '';
    const SECRET_KEY = process.env.DOKU_SECRET_KEY || '';
    const env = (process.env.DOKU_ENV || 'sandbox').toLowerCase();
    const HOST = env === 'production' ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';

    if (!CLIENT_ID || !SECRET_KEY) return json(500, { error: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY belum diset di Netlify.' });

    const params = event.queryStringParameters || {};
    // Pertahankan case asli: suffix invoice DOKU (base36) case-sensitive.
    const orderId = String(params.orderId || params.order_id || '').trim();

    // Hanya terima format token internal (suffix "-" untuk transaksi DOKU;
    // "~" dipertahankan agar data lama tidak error).
    if (!/^IMDKOM-[A-Z]{10}([-~][A-Za-z0-9]{4,16})?$/.test(orderId)) {
        return json(400, { error: 'orderId tidak valid.' });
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
        return json(502, { error: 'Gagal menghubungi DOKU: ' + err.message });
    }

    const data = await resp.json().catch(() => ({}));

    if (resp.status === 404) {
        return json(404, { error: 'Transaksi tidak ditemukan', status: 'not_found' });
    }
    if (!resp.ok) {
        const msgs = data && data.error_messages
            ? (Array.isArray(data.error_messages) ? data.error_messages.join(' | ') : String(data.error_messages))
            : (data && data.message ? data.message : 'DOKU menolak verifikasi status');
        return json(502, { error: msgs, details: data });
    }

    const tr = (data && data.transaction) || {};
    const status = String(tr.status || '').toUpperCase();

    return json(200, {
        orderId,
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
    });
};
