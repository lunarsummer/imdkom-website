// ============================================================
// NETLIFY FUNCTION - Validasi Harga Sebelum Registrasi
// POST /.netlify/functions/doku-price
// Body: { programId, kelas, kodeReferral? }
//
// Dipakai register.html untuk memvalidasi program/kelas/referral dan
// mendapatkan nominal server-authoritative SEBELUM registrasi/tracking
// disimpan. Fungsi ini TIDAK membuat invoice DOKU.
// ============================================================

const { json, calculateProgramPrice, createRateLimiter, getClientKey } = require('../lib/doku-lib');

const priceLimiter = createRateLimiter({ max: 30, windowMs: 60000 });

exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });

    if (!priceLimiter(getClientKey(event.headers || {}))) {
        return json(429, { error: 'Terlalu banyak permintaan. Coba lagi sebentar.', code: 'RATE_LIMITED' });
    }

    let body = {};
    try { body = JSON.parse(event.body || '{}'); } catch (e) {
        return json(400, { error: 'Body JSON tidak valid' });
    }

    const programId = String(body.programId || '').trim();
    const kelas = String(body.kelas || 'reguler').trim().toLowerCase();
    const kodeReferral = String(body.kodeReferral || '').trim().toUpperCase();

    if (kelas !== 'reguler' && kelas !== 'privat') {
        return json(400, { error: 'Kelas tidak valid.', code: 'KELAS_INVALID' });
    }

    const price = await calculateProgramPrice({ programId, kelas, kodeReferral });
    if (!price.ok) {
        return json(price.statusCode || 409, { error: price.error, code: price.code });
    }

    return json(200, {
        grossAmount: price.grossAmount,
        potongan: price.potongan,
        kodeReferral: price.kodeReferral,
        programNama: price.programNama,
        kelas: price.kelas
    });
};
