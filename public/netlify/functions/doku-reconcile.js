// ============================================================
// NETLIFY FUNCTION - Rekonsiliasi Status Pembayaran DOKU
// POST /.netlify/functions/doku-reconcile
// Body: { orderId, token, wa4 }
//
// Fallback bila webhook DOKU tidak terkirim: verifikasi status langsung
// ke DOKU, lalu tandai tracking/registrations lunas memakai Service Account.
// Keamanan: token + 4 digit terakhir WhatsApp harus cocok dengan wa4hash.
//
// Env: DOKU_CLIENT_ID / DOKU_SECRET_KEY / DOKU_ENV
//      FIREBASE_SERVICE_ACCOUNT (JSON string)
// ============================================================

const crypto = require('crypto');
const {
    PROJECT_ID,
    json,
    safeEqual,
    createRateLimiter,
    getClientKey,
    getAccessToken,
    firestoreGetPublic,
    fieldString,
    resolveExpectedAmount,
    markDokuOrderPaid,
    buildPatchFields,
    applyPaidStatus,
    fetchDokuStatus
} = require('../lib/doku-lib');

const TOKEN_RE = /^IMDKOM-[A-Z]{10}$/;
const ORDER_RE = /^IMDKOM-[A-Z]{10}[-~][A-Za-z0-9]{4,16}$/;
const WA4_RE = /^\d{4}$/;
const reconcileLimiter = createRateLimiter({ max: 10, windowMs: 60000 });

exports.handler = async function (event) {
    if (event.httpMethod !== 'POST') return json(405, { error: 'Method Not Allowed' });

    if (!reconcileLimiter(getClientKey(event.headers || {}))) {
        return json(429, { error: 'Terlalu banyak permintaan. Coba lagi sebentar.', code: 'RATE_LIMITED' });
    }

    let body = {};
    try { body = JSON.parse(event.body || '{}'); } catch (e) {
        return json(400, { error: 'Body JSON tidak valid' });
    }

    const token = String(body.token || '').trim().toUpperCase();
    const orderId = String(body.orderId || '').trim();
    const wa4 = String(body.wa4 || '').trim();

    if (!TOKEN_RE.test(token)) return json(400, { error: 'Token tidak valid.' });
    if (!ORDER_RE.test(orderId)) return json(400, { error: 'orderId tidak valid.' });
    if (!WA4_RE.test(wa4)) return json(400, { error: 'Masukkan tepat 4 digit terakhir WhatsApp.' });
    if (!(orderId.startsWith(token + '-') || orderId.startsWith(token + '~'))) {
        return json(400, { error: 'orderId tidak cocok dengan token.' });
    }

    // ---------- 1. Baca tracking (publik by token) & verifikasi wa4 ----------
    const trackingPath = `projects/${PROJECT_ID}/databases/(default)/documents/tracking/${encodeURIComponent(token)}`;
    let trDoc;
    try {
        trDoc = await firestoreGetPublic(trackingPath);
    } catch (e) {
        return json(502, { error: 'Gagal membaca data pendaftaran.' });
    }
    if (!trDoc || !trDoc.fields) {
        return json(404, { error: 'Token tidak ditemukan.' });
    }

    const tr = trDoc.fields;
    const storedHash = fieldString(tr, 'wa4hash');
    if (!storedHash) {
        return json(409, { error: 'Token ini tidak mendukung sinkronisasi otomatis. Hubungi admin.' });
    }
    const wa4Hash = crypto.createHash('sha256').update('imdkom-wa:' + wa4).digest('hex');
    if (!safeEqual(wa4Hash, storedHash)) {
        return json(403, { error: '4 digit terakhir WhatsApp tidak cocok.' });
    }

    if (fieldString(tr, 'statusPembayaran') === 'Terverifikasi') {
        return json(200, {
            paid: true,
            already: true,
            transactionId: fieldString(tr, 'transactionId'),
            settlementTime: fieldString(tr, 'settlementTime'),
            paymentType: fieldString(tr, 'paymentType')
        });
    }

    // ---------- 2. Verifikasi status ke DOKU ----------
    const st = await fetchDokuStatus({ orderId });
    if (!st.ok) {
        if (st.status === 'not_found') {
            return json(200, { paid: false, status: 'not_found', error: st.error });
        }
        const bodyErr = { error: st.error };
        if (st.details) bodyErr.details = st.details;
        return json(st.statusCode || 502, bodyErr);
    }
    if (!st.paid) {
        return json(200, { paid: false, status: st.status });
    }

    // Nominal dari DOKU harus sama persis dengan snapshot invoice (atau harga
    // server untuk invoice lama). Jangan hanya percaya status SUCCESS.
    const SA_RAW = process.env.FIREBASE_SERVICE_ACCOUNT;
    let sa = null;
    let accessToken = null;
    if (SA_RAW) {
        try { sa = JSON.parse(SA_RAW); } catch (e) {
            console.error('Reconcile DOKU: FIREBASE_SERVICE_ACCOUNT tidak valid:', e.message);
        }
        if (sa) {
            try {
                accessToken = await getAccessToken(sa);
            } catch (e) {
                console.error('Reconcile DOKU: gagal ambil access token:', e.message);
            }
        }
    }
    const expected = await resolveExpectedAmount({
        accessToken,
        orderId,
        token,
        programId: fieldString(tr, 'programId'),
        kelas: fieldString(tr, 'kelas'),
        kodeReferral: fieldString(tr, 'kodeReferral')
    });
    if (!expected.ok) {
        if (expected.code === 'SNAPSHOT_TOKEN_MISMATCH') {
            console.error('Reconcile DOKU: snapshot invoice tidak cocok token=%s orderId=%s', token, orderId);
            return json(409, { error: expected.error, code: expected.code });
        }
        console.error('Reconcile DOKU: harga server tidak bisa diverifikasi token=%s code=%s', token, expected.price && expected.price.code);
        return json(409, { error: 'Harga pembayaran tidak dapat diverifikasi.' });
    }
    const paidAmount = Number(st.grossAmount);
    if (!Number.isInteger(paidAmount) || paidAmount !== expected.amount) {
        console.error('Reconcile DOKU: nominal tidak cocok token=%s paid=%s expected=%s source=%s', token, st.grossAmount, expected.amount, expected.source);
        return json(409, { error: 'Nominal pembayaran tidak sesuai.' });
    }
    const finalPricing = { amount: paidAmount, base: expected.base, potongan: expected.potongan };

    // ---------- 3. Tandai lunas (idempoten, sama seperti webhook) ----------
    if (!SA_RAW) return json(500, { error: 'FIREBASE_SERVICE_ACCOUNT belum diset.' });
    if (!sa) return json(500, { error: 'FIREBASE_SERVICE_ACCOUNT tidak valid.' });

    if (!accessToken) {
        try {
            accessToken = await getAccessToken(sa);
        } catch (e) {
            console.error('Reconcile DOKU: gagal ambil access token:', e.message);
            return json(502, { error: 'Gagal autentikasi ke Firestore.' });
        }
    }

    const data = st.data || {};
    const channelCode = String((data.channel && (data.channel.id || data.channel.code)) || (data.service && (data.service.id || data.service.code)) || '').slice(0, 64);
    const acquirer = String((data.acquirer && (data.acquirer.id || data.acquirer.code)) || '').slice(0, 64);
    const store = String((data.service && (data.service.id || data.service.code)) || '').slice(0, 64);
    const transactionId = String(st.transactionId || orderId).slice(0, 128);
    const settlementTime = String(st.settlementTime || st.transactionTime || new Date().toISOString());

    const patchFields = buildPatchFields({ channelCode, acquirer, store, transactionId, settlementTime });
    patchFields.reconcileConfirmedAt = { stringValue: patchFields.updatedAt.stringValue };
    let applied;
    try {
        applied = await applyPaidStatus({ accessToken, baseToken: token, patchFields, finalPricing });
    } catch (e) {
        console.error('Reconcile DOKU: gagal menandai lunas token=%s:', token, e.message);
        return json(502, { error: 'Gagal menyimpan status pembayaran.' });
    }
    if (applied.reason === 'tracking-not-found') {
        return json(404, { error: 'Token tidak ditemukan.' });
    }
    if (expected.source === 'snapshot') {
        try {
            await markDokuOrderPaid(accessToken, orderId, { transactionId, settlementTime });
        } catch (e) {
            console.error('Reconcile DOKU: gagal menandai snapshot invoice orderId=%s:', orderId, e.message);
        }
    }

    console.log('Reconcile DOKU: token=%s orderId=%s status=SUCCESS alreadyPaid=%s source=%s reconcileConfirmedAt=%s', token, orderId, applied.alreadyPaid, expected.source, patchFields.reconcileConfirmedAt.stringValue);

    return json(200, {
        paid: true,
        updated: true,
        already: applied.alreadyPaid,
        transactionId,
        settlementTime,
        paymentType: channelCode
    });
};
