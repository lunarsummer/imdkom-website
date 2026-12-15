// ============================================================
// NETLIFY FUNCTION - Daftar metode pembayaran DOKU
// GET /.netlify/functions/doku-methods
// GET /.netlify/functions/doku-methods?all=1
//
// Membaca konfigurasi admin di settings/paymentInfo, lalu fallback ke
// env DOKU_PAYMENT_METHODS. Tidak ada kredensial di sini.
// ============================================================

const { json } = require('../lib/doku-lib');
const { getEnabledMethodsAsync, getAllMethodsWithStatusAsync } = require('../lib/doku-methods');

const ALLOWED_ORIGINS = new Set([
    'https://imdkomputer.com',
    'https://www.imdkomputer.com',
    'https://admin.imdkomputer.com',
    'https://tentor.imdkomputer.com'
]);

const getCorsHeaders = (event) => {
    const headers = event.headers || {};
    const origin = String(headers.origin || headers.Origin || '');
    const allowed = ALLOWED_ORIGINS.has(origin) ||
        /^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(origin) ||
        /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin);
    if (!allowed) return {};
    return {
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Accept, Content-Type',
        'Vary': 'Origin'
    };
};

const respond = (event, statusCode, body) => {
    const res = json(statusCode, body);
    res.headers = Object.assign({}, res.headers, getCorsHeaders(event));
    return res;
};

const toPublicMethod = (method) => ({
    code: method.code,
    label: method.label,
    group: method.group,
    badge: method.badge,
    logo: method.logo,
    note: method.note
});

exports.handler = async function (event) {
    if (event.httpMethod === 'OPTIONS') {
        return respond(event, 204, {});
    }
    if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
        return respond(event, 405, { error: 'Method Not Allowed' });
    }

    const params = event.queryStringParameters || {};
    if (String(params.all || '') === '1') {
        const methods = (await getAllMethodsWithStatusAsync()).map((method) => ({
            ...toPublicMethod(method),
            enabled: method.enabled
        }));
        return respond(event, 200, { methods });
    }

    const methods = (await getEnabledMethodsAsync()).map(toPublicMethod);
    return respond(event, 200, { methods });
};
