// ============================================================
// NETLIFY FUNCTION - Daftar metode pembayaran DOKU
// GET /.netlify/functions/doku-methods
//
// Hanya mengembalikan metode yang diaktifkan lewat env
// DOKU_PAYMENT_METHODS (opsional). Tidak ada kredensial di sini.
// ============================================================

const { json } = require('../lib/doku-lib');
const { getEnabledMethods } = require('../lib/doku-methods');

exports.handler = async function (event) {
    if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
        return json(405, { error: 'Method Not Allowed' });
    }

    const methods = getEnabledMethods().map((method) => ({
        code: method.code,
        label: method.label,
        group: method.group,
        badge: method.badge,
        logo: method.logo,
        note: method.note
    }));

    return json(200, { methods });
};
