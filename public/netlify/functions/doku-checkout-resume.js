// ============================================================
// NETLIFY FUNCTION - Lanjutkan Pembayaran (Resume DOKU Checkout)
// POST /.netlify/functions/doku-checkout-resume
// Body: { token, wa4 }
//
// Dipakai oleh halaman /tracking saat pendaftaran masih berstatus
// "Menunggu" (user kembali / refresh sebelum menyelesaikan pembayaran).
//
// Verifikasi: token + 4 digit terakhir WhatsApp (wa4) — sama seperti
// login di halaman tracking. Harga SELALU dihitung ulang di server dari
// program + referral di Firestore. Nominal yang ditulis client ke doc
// tracking TIDAK dipercaya (cegah invoice nominal palsu).
//
// Env:  DOKU_CLIENT_ID / DOKU_SECRET_KEY / DOKU_ENV
//       URL / SITE_URL = base URL situs (opsional, default https://imdkomyogyakarta.netlify.app;
//                        path apa pun diabaikan, hanya origin yang dipakai)
// ============================================================

const crypto = require('crypto');
const { calculateProgramPrice, safeEqual, createRateLimiter, getClientKey } = require('../lib/doku-lib');

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

const PROJECT_ID = 'imdkomyk-9695a';
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const TOKEN_RE = /^IMDKOM-[A-Z]{10}$/;
const WA4_RE = /^[0-9]{4}$/;
const resumeLimiter = createRateLimiter({ max: 20, windowMs: 60000 });

const firestoreGet = async (path) => {
    const res = await fetch(`${FIRESTORE}/${path}`);
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    return data;
};

const fieldString = (fields, key) => {
    const f = fields && fields[key];
    return f && f.stringValue !== undefined ? f.stringValue : '';
};

const dokuSignature = (clientId, secretKey, requestId, timestamp, target, digest) => {
    let str = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${target}`;
    if (digest) str += `\nDigest:${digest}`;
    return 'HMACSHA256=' + crypto.createHmac('sha256', secretKey).update(str).digest('base64');
};

exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });

    if (!resumeLimiter(getClientKey(event.headers || {}))) {
        return json(429, { error: 'Terlalu banyak permintaan. Coba lagi sebentar.', code: 'RATE_LIMITED' });
    }

    const CLIENT_ID = process.env.DOKU_CLIENT_ID || '';
    const SECRET_KEY = process.env.DOKU_SECRET_KEY || '';
    const env = (process.env.DOKU_ENV || 'sandbox').toLowerCase();
    const HOST = env === 'production' ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';
    // Loader Jokul bersifat environment-agnostic (mendukung origin staging/sandbox).
    // URL sandbox.doku.com saat ini rusak (mengembalikan HTML Webflow + nosniff),
    // jadi selalu pakai loader production.
    const CHECKOUT_JS = 'https://jokul.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js';
    const siteRaw = process.env.SITE_URL || process.env.URL || 'https://imdkomyogyakarta.netlify.app';
    let SITE_URL = 'https://imdkomyogyakarta.netlify.app';
    try { SITE_URL = new URL(siteRaw).origin; } catch (e) { /* pakai fallback */ }

    let rawBody = event.body || '{}';
    if (event.isBase64Encoded && rawBody) {
        try { rawBody = Buffer.from(rawBody, 'base64').toString('utf8'); } catch (e) { /* lanjut gagal di bawah */ }
    }
    if (rawBody && rawBody.charCodeAt(0) === 0xFEFF) rawBody = rawBody.slice(1);
    const bodyText = rawBody.trim();

    let body = {};
    try { body = JSON.parse(bodyText || '{}'); } catch (e) {
        return json(400, { error: 'Body JSON tidak valid' });
    }

    const token = String(body.token || '').trim().toUpperCase();
    const wa4 = String(body.wa4 || '').trim();

    if (!TOKEN_RE.test(token)) return json(400, { error: 'Token tidak valid.' });
    if (!WA4_RE.test(wa4)) return json(400, { error: 'Masukkan tepat 4 digit terakhir WhatsApp.' });
    if (!CLIENT_ID || !SECRET_KEY) {
        return json(500, { error: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY belum diset di Netlify.' });
    }

    // ---------- 1. Ambil doc tracking (publik by token) & verifikasi wa4 ----------
    let trDoc;
    try {
        trDoc = await firestoreGet(`tracking/${encodeURIComponent(token)}`);
    } catch (e) {
        return json(502, { error: 'Gagal membaca data pendaftaran.' });
    }
    if (!trDoc || !trDoc.fields) {
        return json(404, { error: 'Token tidak ditemukan. Periksa kembali token pendaftaran Anda.' });
    }
    const tr = trDoc.fields;
    const wa4HashServer = crypto.createHash('sha256').update('imdkom-wa:' + wa4).digest('hex');
    if (!fieldString(tr, 'wa4hash') || !safeEqual(wa4HashServer, fieldString(tr, 'wa4hash'))) {
        // Respons sama seperti token/WA salah agar tidak membocorkan info
        return json(403, { error: '4 digit terakhir WhatsApp tidak cocok.' });
    }
    if (fieldString(tr, 'statusPembayaran') === 'Terverifikasi') {
        return json(409, { error: 'Pembayaran untuk token ini sudah terverifikasi. Tidak perlu membayar lagi.' });
    }

    const namaPeserta = (fieldString(tr, 'nama').trim() || 'Peserta').replace(/[^\p{L} .'-]/gu, '').slice(0, 50).trim() || 'Peserta';

    // ---------- 2. Hitung ulang harga dari program + referral (WAJIB) ----------
    const price = await calculateProgramPrice({
        programId: fieldString(tr, 'programId'),
        kelas: fieldString(tr, 'kelas'),
        kodeReferral: fieldString(tr, 'kodeReferral')
    });
    if (!price.ok) {
        return json(price.statusCode || 409, { error: price.error, code: price.code });
    }

    const grossAmount = price.grossAmount;
    const programNama = price.programNama.slice(0, 50);

    // ---------- 3. Buat checkout baru (invoice: token-suffix; base token TIDAK berubah) ----------
    const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const orderId = token + '-' + suffix;
    const requestId = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const target = '/checkout/v1/payment';

    const returnUrl = SITE_URL + '/payment-success?token=' + encodeURIComponent(token);
    const payload = {
        order: {
            amount: grossAmount,
            invoice_number: orderId,
            currency: 'IDR',
            callback_url: SITE_URL + '/tracking',
            callback_url_result: returnUrl,
            auto_redirect: false
        },
        payment: { payment_due_date: 60 },
        customer: { name: namaPeserta }
    };

    const bodyStr = JSON.stringify(payload);
    const digest = crypto.createHash('sha256').update(Buffer.from(bodyStr, 'utf8')).digest('base64');
    const signature = dokuSignature(CLIENT_ID, SECRET_KEY, requestId, timestamp, target, digest);

    let resp;
    try {
        resp = await fetch(`${HOST}${target}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Client-Id': CLIENT_ID,
                'Request-Id': requestId,
                'Request-Timestamp': timestamp,
                'Signature': signature
            },
            body: bodyStr
        });
    } catch (err) {
        return json(502, { error: 'Gagal menghubungi DOKU: ' + err.message });
    }

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
        const msgs = data && data.error_messages
            ? (Array.isArray(data.error_messages) ? data.error_messages.join(' | ') : String(data.error_messages))
            : (data && data.message ? data.message : 'DOKU menolak transaksi');
        return json(resp.status, { error: msgs });
    }

    const paymentUrl = data && data.response && data.response.payment && data.response.payment.url;
    if (!paymentUrl) {
        console.error('DOKU resume: respons tanpa payment URL:', resp.status, JSON.stringify(data));
        return json(502, { error: 'Respons DOKU tidak lengkap (payment URL tidak dibuat).' });
    }

    return json(200, {
        orderId,
        paymentUrl,
        checkoutJsUrl: CHECKOUT_JS,
        grossAmount: String(grossAmount),
        env,
        programNama
    });
};
