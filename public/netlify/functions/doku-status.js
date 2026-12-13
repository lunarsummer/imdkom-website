// ============================================================
// NETLIFY FUNCTION - Cek Status Transaksi DOKU
// GET /.netlify/functions/doku-status?orderId=IMDKOM-XXXX-suffix
// Env:  DOKU_CLIENT_ID / DOKU_SECRET_KEY
//       DOKU_ENV = sandbox | production (default: sandbox)
// ============================================================

const { json, fetchDokuStatus, createRateLimiter, getClientKey } = require('../lib/doku-lib');

const statusLimiter = createRateLimiter({ max: 60, windowMs: 60000 });

exports.handler = async function (event) {
    if (!statusLimiter(getClientKey(event.headers || {}))) {
        return json(429, { error: 'Terlalu banyak permintaan. Coba lagi sebentar.', code: 'RATE_LIMITED' });
    }

    const params = event.queryStringParameters || {};
    // Pertahankan case asli: suffix invoice DOKU (base36) case-sensitive.
    const orderId = String(params.orderId || params.order_id || '').trim();

    // Hanya terima format token internal (suffix "-" untuk transaksi DOKU;
    // "~" dipertahankan agar data lama tidak error).
    if (!/^IMDKOM-[A-Z]{10}([-~][A-Za-z0-9]{4,16})?$/.test(orderId)) {
        return json(400, { error: 'orderId tidak valid.' });
    }

    const result = await fetchDokuStatus({ orderId });
    if (!result.ok) {
        const body = { error: result.error };
        if (result.status) body.status = result.status;
        if (result.details) body.details = result.details;
        return json(result.statusCode || 502, body);
    }

    return json(200, {
        orderId,
        status: result.status,
        paid: result.paid,
        // FAILED belum final (customer masih bisa memilih metode lain di halaman
        // Checkout); hanya EXPIRED yang mengakhiri sesi pembayaran.
        dead: result.dead,
        transactionId: result.transactionId,
        grossAmount: result.grossAmount,
        paymentType: result.paymentType,
        settlementTime: result.settlementTime,
        transactionTime: result.transactionTime
    });
};
