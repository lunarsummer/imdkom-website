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
//       URL / SITE_URL = base URL situs (opsional, default https://imdkomyogyakarta.netlify.app;
//                        path apa pun diabaikan, hanya origin yang dipakai)
// ============================================================

const crypto = require('crypto');
const { findMethod, getEnabledMethodsAsync } = require('../lib/doku-methods');

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

const PROJECT_ID = 'imdkomyk-9695a';
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const TOKEN_RE = /^IMDKOM-[A-Z]{10}$/;
const PROGRAM_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const REFERRAL_RE = /^[A-Z0-9_-]{3,32}$/;

const parsePrice = (v) => {
    const digits = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    const n = parseInt(digits, 10);
    return Number.isFinite(n) ? n : 0;
};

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

const fieldBool = (fields, key) => {
    const f = fields && fields[key];
    return !!(f && f.booleanValue === true);
};

const fieldNumber = (fields, key) => {
    const f = fields && fields[key];
    if (!f) return 0;
    if (f.integerValue !== undefined) return parseInt(f.integerValue, 10) || 0;
    if (f.doubleValue !== undefined) return parseFloat(f.doubleValue) || 0;
    if (f.stringValue !== undefined) return parsePrice(f.stringValue);
    return 0;
};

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
    const programId = String(body.programId || '').trim();
    const methodCode = String(body.method || '').trim().toUpperCase();
    const kodeReferral = String(body.kodeReferral || '').trim().toUpperCase();
    const nama = String(body.nama || 'Peserta').replace(/[^\p{L} .'-]/gu, '').slice(0, 50).trim() || 'Peserta';
    const wa = String(body.wa || '').slice(0, 20);
    const email = String(body.email || '').slice(0, 100).trim().toLowerCase();
    const kelas = (String(body.kelas || 'reguler').trim().toLowerCase() === 'privat') ? 'privat' : 'reguler';

    if (!TOKEN_RE.test(token)) return json(400, { error: 'Token tidak valid. Refresh halaman.' });
    if (!PROGRAM_ID_RE.test(programId)) return json(400, { error: 'Program ID tidak valid.' });
    if (kodeReferral && !REFERRAL_RE.test(kodeReferral)) return json(400, { error: 'Kode referral tidak valid.' });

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

    // ---------- 1. Ambil harga program dari Firestore (public read) ----------
    let programDoc;
    try {
        programDoc = await firestoreGet(`programs/${encodeURIComponent(programId)}`);
    } catch (e) {
        return json(502, { error: 'Gagal membaca data program.' });
    }
    if (!programDoc || !programDoc.fields) {
        return json(404, { error: 'Program tidak ditemukan.' });
    }
    if (fieldBool(programDoc.fields, 'aktif') === false) {
        return json(409, { error: 'Program sedang tidak tersedia.' });
    }

    const fields = programDoc.fields;
    const kelasRegulerAktif = !(fields.kelasRegulerAktif && fields.kelasRegulerAktif.booleanValue === false);
    const kelasPrivatAktif = !!(fields.kelasPrivatAktif && fields.kelasPrivatAktif.booleanValue === true);
    if (kelas === 'privat' && !kelasPrivatAktif) {
        return json(409, { error: 'Kelas privat tidak tersedia untuk program ini.', code: 'KELAS_PRIVAT_INACTIVE' });
    }
    if (kelas === 'reguler' && !kelasRegulerAktif) {
        return json(409, { error: 'Kelas reguler tidak tersedia untuk program ini.', code: 'KELAS_REGULER_INACTIVE' });
    }

    const hargaNum = parsePrice(fieldString(programDoc.fields, 'harga'));
    const hargaPromoNum = parsePrice(fieldString(programDoc.fields, 'hargaPromo'));
    const namaProgram = fieldString(programDoc.fields, 'nama') || 'Program Kursus';

    let base;
    if (kelas === 'privat') {
        const persen = Math.min(200, Math.max(0, fieldNumber(programDoc.fields, 'persenPrivat') || 25));
        const regulerBase = (hargaPromoNum > 0 && hargaNum > 0 && hargaPromoNum !== hargaNum)
            ? hargaPromoNum
            : (hargaPromoNum > 0 && hargaNum === 0 ? hargaPromoNum : hargaNum);
        const privatNormal = Math.round(hargaNum * (1 + persen / 100));
        const promoPrivat = parsePrice(fieldString(programDoc.fields, 'hargaPromoPrivat'));
        base = promoPrivat > 0 ? promoPrivat : (privatNormal > 0 ? privatNormal : regulerBase);
        if (base <= 0) return json(422, { error: 'Harga program belum diatur admin.' });
    } else {
        // Pemakaian harga promo jika lebih murah & valid (sama seperti sebelum)
        base = (hargaPromoNum > 0 && hargaNum > 0 && hargaPromoNum !== hargaNum)
            ? hargaPromoNum
            : (hargaPromoNum > 0 && hargaNum === 0 ? hargaPromoNum : hargaNum);
        if (base <= 0) return json(422, { error: 'Harga program belum diatur admin.' });
    }

    // ---------- 2. Hitung diskon referral (jika ada) ----------
    let potongan = 0;
    if (kodeReferral) {
        let refDoc = null;
        try {
            refDoc = await firestoreGet(`referrals/${encodeURIComponent(kodeReferral)}`);
        } catch (e) {
            return json(502, { error: 'Gagal membaca kode referral.' });
        }
        if (!refDoc || !refDoc.fields) return json(404, { error: 'Kode referral tidak ditemukan.', code: 'REFERRAL_NOT_FOUND' });
        if (refDoc.fields.active && refDoc.fields.active.booleanValue === false) {
            return json(409, { error: 'Kode referral sudah tidak aktif.', code: 'REFERRAL_INACTIVE' });
        }
        if (refDoc.fields.expiresAt && refDoc.fields.expiresAt.stringValue) {
            const raw = String(refDoc.fields.expiresAt.stringValue).trim();
            const d = new Date(raw);
            if (!isNaN(d.getTime()) && d.getTime() <= Date.now()) {
                return json(409, { error: 'Kode referral sudah kedaluwarsa.', code: 'REFERRAL_EXPIRED' });
            }
        }
        const maxUse = fieldNumber(refDoc.fields, 'maxUsage');
        const used = fieldNumber(refDoc.fields, 'usageCount');
        if (maxUse > 0 && used >= maxUse) {
            return json(409, { error: 'Kuota kode referral sudah habis.', code: 'REFERRAL_QUOTA_FULL' });
        }
        const refProgramId = fieldString(refDoc.fields, 'programId');
        if (refProgramId && refProgramId !== programId) {
            return json(409, { error: 'Kode referral tidak berlaku untuk program ini.', code: 'REFERRAL_PROGRAM_MISMATCH' });
        }
        const type = fieldString(refDoc.fields, 'type') === 'flat' ? 'flat' : 'percent';
        let value = fieldNumber(refDoc.fields, 'value');
        if (type === 'percent') value = Math.min(100, Math.max(0, value));
        if (value > 0) {
            potongan = type === 'percent'
                ? Math.min(base, Math.round(base * value / 100))
                : Math.min(base, value);
        }
    }

    const grossAmount = Math.max(1, base - potongan);

    // invoice_number unik per transaksi: token dasar + "-" + suffix.
    // Tanpa simbol "~" dan total <= 30 karakter agar channel kartu kredit aman.
    const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const orderId = token + '-' + suffix;
    const requestId = crypto.randomUUID();
    const timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const target = '/checkout/v1/payment';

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
