// ============================================================
// NETLIFY FUNCTION - DOKU Checkout (Modal Overlay)
// POST /.netlify/functions/doku-checkout
// Body: { token, programId, method?, kodeReferral?, nama?, wa?, email?, alamat?, kelas? }
//
// Harga diverifikasi & dihitung di SERVER dari Firestore (public read),
// client TIDAK menentukan nominal pembayaran.
// Jika method dikirim, payment_method_types dibatasi ke channel tersebut agar
// DOKU langsung membuka metode yang dipilih di modal Checkout.
//
// Env:  DOKU_CLIENT_ID   (Client ID dari DOKU Back Office)
//       DOKU_SECRET_KEY  (Secret Key dari DOKU Back Office)
//       DOKU_ENV = sandbox | production (default: sandbox)
//       URL / SITE_URL = base URL situs (opsional, default https://imdkomputer.com;
//                        path apa pun diabaikan, hanya origin yang dipakai)
// ============================================================

const crypto = require('crypto');
const { findMethod, getEnabledMethodsAsync } = require('../lib/doku-methods');
const { PROJECT_ID, calculateProgramPrice, firestoreGetPublic, fieldString, createRateLimiter, getClientKey, getAccessToken, saveDokuOrderSnapshot, syncTrackingPricing } = require('../lib/doku-lib');

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

const TOKEN_RE = /^IMDKOM-[A-Z]{10}$/;
const PROGRAM_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const REFERRAL_RE = /^[A-Z0-9_-]{3,32}$/;
const checkoutLimiter = createRateLimiter({ max: 20, windowMs: 60000 });

// Normalisasi nomor WhatsApp ke format internasional (62...)
const normalizePhone = (raw) => {
    let d = String(raw == null ? '' : raw).replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('0')) d = '62' + d.slice(1);
    else if (d.startsWith('8')) d = '62' + d;
    return d.slice(0, 16);
};

// Signature Non-SNAP: HMACSHA256(secret, "Client-Id:..\nRequest-Id:..\nRequest-Timestamp:..\nRequest-Target:..\nDigest:..")
const dokuSignature = (clientId, secretKey, requestId, timestamp, target, digest) => {
    let str = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${target}`;
    if (digest) str += `\nDigest:${digest}`;
    return 'HMACSHA256=' + crypto.createHmac('sha256', secretKey).update(str).digest('base64');
};

exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });

    if (!checkoutLimiter(getClientKey(event.headers || {}))) {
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
    const siteRaw = process.env.SITE_URL || process.env.URL || 'https://imdkomputer.com';
    let SITE_URL = 'https://imdkomputer.com';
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
    const requestedProgramId = String(body.programId || '').trim();
    const requestedKodeReferral = String(body.kodeReferral || '').trim().toUpperCase();
    const rawKelas = String(body.kelas || '').trim().toLowerCase();
    const requestedKelas = rawKelas === 'privat' ? 'privat' : (rawKelas === 'reguler' ? 'reguler' : '');
    const methodCode = String(body.method || '').trim().toUpperCase();
    const wa = String(body.wa || '').slice(0, 20);
    const email = String(body.email || '').slice(0, 100).trim().toLowerCase();

    if (!TOKEN_RE.test(token)) return json(400, { error: 'Token tidak valid. Refresh halaman.' });
    if (requestedProgramId && !PROGRAM_ID_RE.test(requestedProgramId)) return json(400, { error: 'Program ID tidak valid.' });
    if (requestedKodeReferral && !REFERRAL_RE.test(requestedKodeReferral)) return json(400, { error: 'Kode referral tidak valid.' });

    // ---------- 0. Tracking adalah sumber kebenaran ----------
    // Jangan percaya program/kelas/referral dari client: ambil dari dokumen
    // tracking yang dibuat saat registrasi. Ini mencegah pembuatan invoice
    // untuk kombinasi program/token yang tidak pernah didaftarkan.
    const trackingPath = `projects/${PROJECT_ID}/databases/(default)/documents/tracking/${encodeURIComponent(token)}`;
    let trDoc;
    try {
        trDoc = await firestoreGetPublic(trackingPath);
    } catch (e) {
        return json(502, { error: 'Gagal membaca data pendaftaran.' });
    }
    if (!trDoc || !trDoc.fields) {
        return json(404, { error: 'Token pendaftaran tidak ditemukan. Ulangi pendaftaran.', code: 'TRACKING_NOT_FOUND' });
    }
    const tr = trDoc.fields;
    const trStatus = fieldString(tr, 'statusPembayaran');
    if (trStatus === 'Terverifikasi') {
        return json(409, { error: 'Pembayaran untuk token ini sudah terverifikasi.', code: 'ALREADY_PAID' });
    }
    if (trStatus && trStatus !== 'Menunggu') {
        return json(409, { error: 'Status pendaftaran tidak dapat dibayar.', code: 'INVALID_STATUS' });
    }
    const programId = fieldString(tr, 'programId').trim();
    const kelas = fieldString(tr, 'kelas').trim().toLowerCase() === 'privat' ? 'privat' : 'reguler';
    const kodeReferral = fieldString(tr, 'kodeReferral').trim().toUpperCase();
    if (!PROGRAM_ID_RE.test(programId)) {
        return json(409, { error: 'Data program pada pendaftaran tidak valid.', code: 'TRACKING_PROGRAM_INVALID' });
    }
    if (requestedProgramId && requestedProgramId !== programId) {
        console.warn('doku-checkout: programId client tidak cocok dengan tracking token=%s', token);
        return json(400, { error: 'Program tidak cocok dengan data pendaftaran.', code: 'PROGRAM_MISMATCH' });
    }
    if (requestedKelas && requestedKelas !== kelas) {
        console.warn('doku-checkout: kelas client tidak cocok dengan tracking token=%s', token);
        return json(400, { error: 'Kelas tidak cocok dengan data pendaftaran.', code: 'KELAS_MISMATCH' });
    }
    if (requestedKodeReferral && requestedKodeReferral !== kodeReferral) {
        console.warn('doku-checkout: kodeReferral client tidak cocok dengan tracking token=%s', token);
        return json(400, { error: 'Kode referral tidak cocok dengan data pendaftaran.', code: 'REFERRAL_MISMATCH' });
    }
    const nama = String(fieldString(tr, 'nama') || body.nama || 'Peserta').replace(/[^\p{L} .'-]/gu, '').slice(0, 50).trim() || 'Peserta';

    const enabledMethods = await getEnabledMethodsAsync();
    const enabledCodes = new Set(enabledMethods.map((method) => method.code));
    const selectedMethod = methodCode ? findMethod(methodCode) : null;
    if (methodCode && (!selectedMethod || !enabledCodes.has(methodCode))) {
        return json(400, {
            error: 'Metode pembayaran tidak tersedia. Pilih metode lain.',
            code: 'PAYMENT_METHOD_NOT_AVAILABLE'
        });
    }
    if (!methodCode && !enabledMethods.length) {
        return json(400, {
            error: 'Belum ada metode pembayaran yang aktif.',
            code: 'PAYMENT_METHOD_NOT_AVAILABLE'
        });
    }
    if (!CLIENT_ID || !SECRET_KEY) {
        const present = Object.keys(process.env).filter(k => k.indexOf('DOKU') === 0).sort();
        console.error('doku-checkout env cek. Variabel DOKU terbaca:', present.join(', ') || '(tidak ada)', '| CLIENT_ID set:', !!CLIENT_ID, '| SECRET_KEY set:', !!SECRET_KEY);
        return json(500, { error: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY belum diset di Netlify.', envTerbaca: present, clientIdSet: !!CLIENT_ID, secretKeySet: !!SECRET_KEY });
    }

    // ---------- 1. Hitung harga dari Firestore (server-authoritative) ----------
    const price = await calculateProgramPrice({ programId, kelas, kodeReferral });
    if (!price.ok) {
        return json(price.statusCode || 409, { error: price.error, code: price.code });
    }
    const grossAmount = price.grossAmount;
    const potongan = price.potongan;

    // invoice_number unik per transaksi: token dasar + "-" + suffix.
    // Tanpa simbol "~" dan total <= 30 karakter agar channel kartu kredit aman.
    const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const orderId = token + '-' + suffix;
    const requestId = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const target = '/checkout/v1/payment';

    // Snapshot harga invoice + sinkron dokumen pendaftaran memakai Admin SDK.
    // Snapshot adalah patokan verifikasi webhook, sehingga invoice tetap sah
    // walau nilai referral diubah admin setelah invoice dibuat.
    let pricingAccessToken = null;
    const SA_RAW = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (SA_RAW) {
        try {
            pricingAccessToken = await getAccessToken(JSON.parse(SA_RAW));
        } catch (e) {
            console.error('doku-checkout: gagal ambil access token untuk snapshot harga:', e.message);
        }
    } else {
        console.error('doku-checkout: FIREBASE_SERVICE_ACCOUNT belum diset; snapshot harga dilewati.');
    }
    if (pricingAccessToken) {
        const saved = await saveDokuOrderSnapshot(pricingAccessToken, {
            token,
            orderId,
            programId,
            kelas,
            kodeReferral,
            base: price.base,
            potongan,
            amount: grossAmount,
            method: methodCode
        });
        if (!saved) {
            console.error('doku-checkout: gagal menyimpan snapshot invoice orderId=%s', orderId);
        }
    }

    const phone = normalizePhone(wa);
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
        customer: {
            name: nama
        },
        additional_info: {
            // Pastikan notifikasi selalu kembali ke fungsi ini, meskipun
            // Notification URL di Back Office DOKU belum diset/salah domain.
            override_notification_url: SITE_URL + '/.netlify/functions/doku-notify'
        }
    };
    if (selectedMethod) {
        payload.payment.payment_method_types = [selectedMethod.code];
    } else if (enabledMethods.length) {
        payload.payment.payment_method_types = enabledMethods.map((method) => method.code);
    }
    if (email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) payload.customer.email = email;
    if (phone && phone.length >= 9) payload.customer.phone = phone;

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
        console.error('DOKU aneh:', resp.status, JSON.stringify(data));
        return json(502, { error: 'Respons DOKU tidak lengkap (payment URL tidak dibuat).', doku: { statusCode: resp.status, body: data } });
    }

    if (pricingAccessToken) {
        try {
            await syncTrackingPricing({
                accessToken: pricingAccessToken,
                token,
                amount: grossAmount,
                base: price.base,
                potongan
            });
        } catch (e) {
            console.error('doku-checkout: gagal sinkron harga pendaftaran token=%s:', token, e.message);
        }
    }

    return json(200, {
        orderId,
        paymentUrl,
        checkoutJsUrl: CHECKOUT_JS,
        method: selectedMethod ? selectedMethod.code : '',
        methodLabel: selectedMethod ? selectedMethod.label : '',
        grossAmount: String(grossAmount),
        potonganReferral: potongan,
        kelas,
        env
    });
};
