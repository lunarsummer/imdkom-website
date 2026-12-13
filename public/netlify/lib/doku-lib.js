// ============================================================
// Shared helpers untuk integrasi DOKU (Checkout, status, notify, reconcile)
// ============================================================

const crypto = require('crypto');

const PROJECT_ID = 'imdkomyk-9695a';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const json = (statusCode, body) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(body)
});

const b64u = (str) => Buffer.from(str).toString('base64url');
const b64uJson = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

// Best-effort per-instance rate limiter. Bukan pengganti rate limit platform
// (Netlify/WAF), tapi mencegah spam sederhana pada satu instance functions.
const createRateLimiter = ({ max = 30, windowMs = 60000 } = {}) => {
    const buckets = new Map();
    return (key) => {
        if (!key) return true;
        const now = Date.now();
        let bucket = buckets.get(key);
        if (!bucket || now - bucket.start >= windowMs) {
            bucket = { start: now, count: 0 };
            buckets.set(key, bucket);
        }
        bucket.count += 1;
        if (buckets.size > 10000) {
            for (const [k, v] of buckets) {
                if (now - v.start >= windowMs) buckets.delete(k);
            }
        }
        return bucket.count <= max;
    };
};

const safeEqual = (a, b) => {
    const ba = Buffer.from(String(a || ''), 'utf8');
    const bb = Buffer.from(String(b || ''), 'utf8');
    if (ba.length !== bb.length) return false;
    try { return crypto.timingSafeEqual(ba, bb); } catch (e) { return false; }
};

const getHeader = (headers, name) => {
    if (!headers) return '';
    const lower = name.toLowerCase();
    const keys = Object.keys(headers);
    for (let i = 0; i < keys.length; i++) {
        if (keys[i].toLowerCase() === lower) return headers[keys[i]];
    }
    return '';
};

const getClientKey = (headers) => {
    const direct = String(getHeader(headers, 'x-nf-client-connection-ip') || '').trim();
    if (direct) return direct;
    const forwarded = String(getHeader(headers, 'x-forwarded-for') || '').split(',')[0].trim();
    return forwarded;
};

const dokuSignature = (clientId, secretKey, requestId, timestamp, target, digest) => {
    let str = `Client-Id:${clientId}\nRequest-Id:${requestId}\nRequest-Timestamp:${timestamp}\nRequest-Target:${target}`;
    if (digest) str += `\nDigest:${digest}`;
    return 'HMACSHA256=' + crypto.createHmac('sha256', secretKey).update(str).digest('base64');
};

const getDokuConfig = () => {
    const CLIENT_ID = process.env.DOKU_CLIENT_ID || '';
    const SECRET_KEY = process.env.DOKU_SECRET_KEY || '';
    const env = (process.env.DOKU_ENV || 'sandbox').toLowerCase();
    const HOST = env === 'production' ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';
    return { CLIENT_ID, SECRET_KEY, env, HOST };
};

const getAccessToken = async (sa) => {
    const now = Math.floor(Date.now() / 1000);
    const header = b64uJson({ alg: 'RS256', typ: 'JWT' });
    const claims = b64uJson({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/datastore',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600
    });
    const signInput = `${header}.${claims}`;
    const sig = crypto.createSign('RSA-SHA256').update(signInput).sign(sa.private_key, 'base64url');
    const jwt = `${signInput}.${sig}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=' + encodeURIComponent(jwt)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
        throw new Error('Gagal tukar access token: ' + (data.error_description || data.error || res.status));
    }
    return data.access_token;
};

const firestorePatch = async (accessToken, fullPath, fields) => {
    const fieldPaths = Object.keys(fields).map(k => 'updateMask.fieldPaths=' + encodeURIComponent(k)).join('&');
    const url = `https://firestore.googleapis.com/v1/${fullPath}?${fieldPaths}`;
    const res = await fetch(url, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields })
    });
    return res.ok;
};

const findDocumentByField = async (accessToken, collectionId, fieldPath, value) => {
    const url = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:runQuery`;
    const body = {
        structuredQuery: {
            from: [{ collectionId }],
            where: { fieldFilter: { field: { fieldPath }, op: 'EQUAL', value: { stringValue: value } } },
            limit: 1
        }
    };
    const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (!res.ok) return [];
    const arr = await res.json().catch(() => []);
    if (!Array.isArray(arr)) return [];
    return arr.map(r => (r.document && r.document.name) ? { name: r.document.name, fields: r.document.fields || {} } : null).filter(Boolean);
};

const firestoreGet = async (accessToken, fullPath) => {
    const res = await fetch(`https://firestore.googleapis.com/v1/${fullPath}`, {
        headers: { Authorization: 'Bearer ' + accessToken }
    });
    if (!res.ok) return null;
    return res.json().catch(() => null);
};

// GET tanpa auth — dipakai untuk collection dengan aturan publik (tracking, programs).
const firestoreGetPublic = async (fullPath) => {
    const res = await fetch(`https://firestore.googleapis.com/v1/${fullPath}`);
    if (!res.ok) return null;
    return res.json().catch(() => null);
};

const PROGRAM_ID_RE = /^[A-Za-z0-9_-]{6,64}$/;
const REFERRAL_RE = /^[A-Z0-9_-]{3,32}$/;

const parsePrice = (v) => {
    const digits = String(v == null ? '' : v).replace(/[^0-9]/g, '');
    const n = parseInt(digits, 10);
    return Number.isFinite(n) ? n : 0;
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

// Satu-satunya sumber harga checkout: program + referral dari Firestore.
// Jangan pernah memakai nominal yang dikirim/ditulis client.
const calculateProgramPrice = async ({ programId, kelas, kodeReferral, enforceReferralLimits = true }) => {
    const normalizedProgramId = String(programId || '').trim();
    const normalizedKelas = String(kelas || 'reguler').trim().toLowerCase() === 'privat' ? 'privat' : 'reguler';
    const normalizedReferral = String(kodeReferral || '').trim().toUpperCase();

    if (!PROGRAM_ID_RE.test(normalizedProgramId)) {
        return { ok: false, statusCode: 400, error: 'Program ID tidak valid.', code: 'PROGRAM_ID_INVALID' };
    }
    if (normalizedReferral && !REFERRAL_RE.test(normalizedReferral)) {
        return { ok: false, statusCode: 400, error: 'Kode referral tidak valid.', code: 'REFERRAL_INVALID' };
    }

    let programDoc;
    try {
        programDoc = await firestoreGetPublic(`projects/${PROJECT_ID}/databases/(default)/documents/programs/${encodeURIComponent(normalizedProgramId)}`);
    } catch (e) {
        return { ok: false, statusCode: 502, error: 'Gagal membaca data program.', code: 'PROGRAM_READ_FAILED' };
    }
    if (!programDoc || !programDoc.fields) {
        return { ok: false, statusCode: 404, error: 'Program tidak ditemukan.', code: 'PROGRAM_NOT_FOUND' };
    }
    if (fieldBool(programDoc.fields, 'aktif') === false) {
        return { ok: false, statusCode: 409, error: 'Program sedang tidak tersedia.', code: 'PROGRAM_INACTIVE' };
    }

    const fields = programDoc.fields;
    const kelasRegulerAktif = !(fields.kelasRegulerAktif && fields.kelasRegulerAktif.booleanValue === false);
    const kelasPrivatAktif = !!(fields.kelasPrivatAktif && fields.kelasPrivatAktif.booleanValue === true);
    if (normalizedKelas === 'privat' && !kelasPrivatAktif) {
        return { ok: false, statusCode: 409, error: 'Kelas privat tidak tersedia untuk program ini.', code: 'KELAS_PRIVAT_INACTIVE' };
    }
    if (normalizedKelas === 'reguler' && !kelasRegulerAktif) {
        return { ok: false, statusCode: 409, error: 'Kelas reguler tidak tersedia untuk program ini.', code: 'KELAS_REGULER_INACTIVE' };
    }

    const hargaNum = parsePrice(fieldString(fields, 'harga'));
    const hargaPromoNum = parsePrice(fieldString(fields, 'hargaPromo'));
    let base;
    if (normalizedKelas === 'privat') {
        const persen = Math.min(200, Math.max(0, fieldNumber(fields, 'persenPrivat') || 25));
        const regulerBase = (hargaPromoNum > 0 && hargaNum > 0 && hargaPromoNum !== hargaNum)
            ? hargaPromoNum
            : (hargaPromoNum > 0 && hargaNum === 0 ? hargaPromoNum : hargaNum);
        const privatNormal = Math.round(hargaNum * (1 + persen / 100));
        const promoPrivat = parsePrice(fieldString(fields, 'hargaPromoPrivat'));
        base = promoPrivat > 0 ? promoPrivat : (privatNormal > 0 ? privatNormal : regulerBase);
    } else {
        base = (hargaPromoNum > 0 && hargaNum > 0 && hargaPromoNum !== hargaNum)
            ? hargaPromoNum
            : (hargaPromoNum > 0 && hargaNum === 0 ? hargaPromoNum : hargaNum);
    }
    if (base <= 0) {
        return { ok: false, statusCode: 422, error: 'Harga program belum diatur admin.', code: 'PROGRAM_PRICE_UNSET' };
    }

    let potongan = 0;
    let usedReferral = '';
    if (normalizedReferral) {
        let refDoc = null;
        try {
            refDoc = await firestoreGetPublic(`projects/${PROJECT_ID}/databases/(default)/documents/referrals/${encodeURIComponent(normalizedReferral)}`);
        } catch (e) {
            return { ok: false, statusCode: 502, error: 'Gagal membaca kode referral.', code: 'REFERRAL_READ_FAILED' };
        }
        if (!refDoc || !refDoc.fields) {
            return { ok: false, statusCode: 404, error: 'Kode referral tidak ditemukan.', code: 'REFERRAL_NOT_FOUND' };
        }
        if (refDoc.fields.active && refDoc.fields.active.booleanValue === false) {
            return { ok: false, statusCode: 409, error: 'Kode referral sudah tidak aktif.', code: 'REFERRAL_INACTIVE' };
        }
        if (enforceReferralLimits && refDoc.fields.expiresAt && refDoc.fields.expiresAt.stringValue) {
            const raw = String(refDoc.fields.expiresAt.stringValue).trim();
            const d = new Date(raw);
            if (!isNaN(d.getTime()) && d.getTime() <= Date.now()) {
                return { ok: false, statusCode: 409, error: 'Kode referral sudah kedaluwarsa.', code: 'REFERRAL_EXPIRED' };
            }
        }
        if (enforceReferralLimits) {
            const maxUse = fieldNumber(refDoc.fields, 'maxUsage');
            const used = fieldNumber(refDoc.fields, 'usageCount');
            if (maxUse > 0 && used >= maxUse) {
                return { ok: false, statusCode: 409, error: 'Kuota kode referral sudah habis.', code: 'REFERRAL_QUOTA_FULL' };
            }
        }
        const refProgramId = fieldString(refDoc.fields, 'programId');
        if (refProgramId && refProgramId !== normalizedProgramId) {
            return { ok: false, statusCode: 409, error: 'Kode referral tidak berlaku untuk program ini.', code: 'REFERRAL_PROGRAM_MISMATCH' };
        }
        const type = fieldString(refDoc.fields, 'type') === 'flat' ? 'flat' : 'percent';
        let value = fieldNumber(refDoc.fields, 'value');
        if (type === 'percent') value = Math.min(100, Math.max(0, value));
        if (value > 0) {
            potongan = type === 'percent'
                ? Math.min(base, Math.round(base * value / 100))
                : Math.min(base, value);
        }
        usedReferral = normalizedReferral;
    }

    const grossAmount = Math.max(1, base - potongan);
    return {
        ok: true,
        base,
        potongan,
        grossAmount,
        programNama: fieldString(fields, 'nama') || 'Program Kursus',
        kelas: normalizedKelas,
        kodeReferral: usedReferral
    };
};

// Increment referral usageCount using Firestore :commit transform (atomic)
const incrementReferralCount = async (accessToken, code) => {
    if (!code) return false;
    const target = `projects/${PROJECT_ID}/databases/(default)/documents/referrals/${encodeURIComponent(code)}`;
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            writes: [{ transform: { document: target, fieldTransforms: [{ fieldPath: 'usageCount', increment: { integerValue: '1' } }] } }]
        })
    });
    return res.ok;
};

const buildPatchFields = ({ channelCode, acquirer, store, transactionId, settlementTime }) => {
    const patchFields = {
        statusPembayaran: { stringValue: 'Terverifikasi' },
        transactionId: { stringValue: String(transactionId || '').slice(0, 128) },
        settlementTime: { stringValue: String(settlementTime || new Date().toISOString()) },
        updatedAt: { stringValue: new Date().toISOString() }
    };
    if (channelCode) patchFields.paymentType = { stringValue: String(channelCode).slice(0, 64) };
    if (acquirer) patchFields.acquirer = { stringValue: String(acquirer).slice(0, 64) };
    if (store) patchFields.store = { stringValue: String(store).slice(0, 64) };
    return patchFields;
};

// Tandai tracking + registrations lunas, increment referral sekali.
// Semua write (tracking + registrations + increment referral) dikirim dalam
// satu :commit atomik dengan precondition updateTime tracking. Ini mencegah
// dua webhook/reconcile paralel menaikkan usageCount referral dua kali.
const applyPaidStatus = async ({ accessToken, baseToken, patchFields }) => {
    const trackingFullName = `projects/${PROJECT_ID}/databases/(default)/documents/tracking/${encodeURIComponent(baseToken)}`;
    const trackingPath = trackingFullName;

    const readTracking = async () => {
        try { return await firestoreGet(accessToken, trackingPath); }
        catch (e) { return null; }
    };

    const cur = await readTracking();
    if (!cur || !cur.fields) {
        return { alreadyPaid: false, usedReferralCode: '', applied: false, reason: 'tracking-not-found' };
    }
    if (fieldString(cur.fields, 'statusPembayaran') === 'Terverifikasi') {
        return { alreadyPaid: true, usedReferralCode: '', applied: false };
    }

    let usedReferralCode = '';
    let regDocs = [];
    const writes = [];
    try {
        regDocs = await findDocumentByField(accessToken, 'registrations', 'token', baseToken);
        for (const docRef of regDocs) {
            const kdField = docRef.fields && docRef.fields.kodeReferral;
            const kdr = kdField && kdField.stringValue ? String(kdField.stringValue).trim() : '';
            if (kdr) usedReferralCode = kdr;
        }
    } catch (e) {
        console.error('DOKU: gagal cari registrasi:', e.message);
    }

    const fieldPaths = Object.keys(patchFields);
    writes.push({
        update: { name: cur.name || trackingFullName, fields: patchFields },
        updateMask: { fieldPaths },
        currentDocument: { updateTime: cur.updateTime }
    });
    for (const docRef of regDocs) {
        writes.push({
            update: { name: docRef.name, fields: patchFields },
            updateMask: { fieldPaths }
        });
    }

    if (usedReferralCode) {
        writes.push({
            transform: {
                document: `projects/${PROJECT_ID}/databases/(default)/documents/referrals/${encodeURIComponent(usedReferralCode)}`,
                fieldTransforms: [{ fieldPath: 'usageCount', increment: { integerValue: '1' } }]
            }
        });
    }

    const commit = async (batch) => fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
        body: JSON.stringify({ writes: batch })
    });

    let commitRes = await commit(writes);

    if (!commitRes.ok) {
        const after = await readTracking();
        if (after && fieldString(after.fields, 'statusPembayaran') === 'Terverifikasi') {
            return { alreadyPaid: true, usedReferralCode: '', applied: false };
        }

        // Jika increment referral gagal (mis. kode referral sudah dihapus),
        // jangan gagalkan penandaan lunas: commit ulang tanpa transform referral.
        if (usedReferralCode) {
            const withoutReferral = writes.filter(w => !w.transform);
            commitRes = await commit(withoutReferral);
            if (commitRes.ok) {
                console.error('DOKU: status lunas tersimpan, increment referral dilewati kode=%s', usedReferralCode);
                return { alreadyPaid: false, usedReferralCode: '', applied: true, referralSkipped: true };
            }
        }

        const detail = await commitRes.text().catch(() => '');
        console.error('DOKU: commit status lunas gagal:', commitRes.status, detail.slice(0, 300));
        throw new Error('Gagal menyimpan status pembayaran.');
    }

    return { alreadyPaid: false, usedReferralCode, applied: true };
};

// GET /orders/v1/status/{orderId}
const fetchDokuStatus = async ({ orderId }) => {
    const { CLIENT_ID, SECRET_KEY, HOST } = getDokuConfig();
    if (!CLIENT_ID || !SECRET_KEY) {
        return { ok: false, statusCode: 500, error: 'DOKU_CLIENT_ID / DOKU_SECRET_KEY belum diset.' };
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
        return { ok: false, statusCode: 502, error: 'Gagal menghubungi DOKU: ' + err.message };
    }

    const data = await resp.json().catch(() => ({}));

    if (resp.status === 404) {
        return { ok: false, statusCode: 404, error: 'Transaksi tidak ditemukan', status: 'not_found' };
    }
    if (!resp.ok) {
        const msgs = data && data.error_messages
            ? (Array.isArray(data.error_messages) ? data.error_messages.join(' | ') : String(data.error_messages))
            : (data && data.message ? data.message : 'DOKU menolak verifikasi status');
        return { ok: false, statusCode: 502, error: msgs, details: data };
    }

    const tr = (data && data.transaction) || {};
    const status = String(tr.status || '').toUpperCase();

    return {
        ok: true,
        data,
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
    };
};

module.exports = {
    PROJECT_ID,
    FIRESTORE_BASE,
    json,
    b64u,
    b64uJson,
    safeEqual,
    createRateLimiter,
    getClientKey,
    getHeader,
    dokuSignature,
    getDokuConfig,
    getAccessToken,
    firestorePatch,
    findDocumentByField,
    firestoreGet,
    firestoreGetPublic,
    PROGRAM_ID_RE,
    REFERRAL_RE,
    parsePrice,
    fieldString,
    fieldBool,
    fieldNumber,
    calculateProgramPrice,
    incrementReferralCount,
    buildPatchFields,
    applyPaidStatus,
    fetchDokuStatus
};
