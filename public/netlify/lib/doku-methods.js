// ============================================================
// Daftar metode pembayaran DOKU Checkout yang ditampilkan di form.
// Kode mengikuti DOKU payment_method_types:
// https://developers.doku.com/accept-payments/doku-checkout/configuration/supported-payment-methods
// ============================================================

const METHODS = Object.freeze([
    { code: 'QRIS', label: 'QRIS', group: 'QRIS', badge: 'QR', logo: '/assets/images/payments/qris.svg', note: 'Semua aplikasi pembayaran' },
    { code: 'VIRTUAL_ACCOUNT_BCA', label: 'BCA Virtual Account', group: 'Virtual Account', badge: 'BCA', logo: '/assets/images/payments/bca.svg', note: 'Transfer via ATM / m-BCA' },
    { code: 'VIRTUAL_ACCOUNT_BANK_MANDIRI', label: 'Mandiri Virtual Account', group: 'Virtual Account', badge: 'MDR', logo: '/assets/images/payments/mandiri.svg', note: 'Transfer via Livin / ATM' },
    { code: 'VIRTUAL_ACCOUNT_BRI', label: 'BRI Virtual Account', group: 'Virtual Account', badge: 'BRI', logo: '/assets/images/payments/bri.svg', note: 'Transfer via BRImo / ATM' },
    { code: 'VIRTUAL_ACCOUNT_BNI', label: 'BNI Virtual Account', group: 'Virtual Account', badge: 'BNI', logo: '/assets/images/payments/bni.svg', note: 'Transfer via mobile banking' },
    { code: 'VIRTUAL_ACCOUNT_BANK_PERMATA', label: 'Permata Virtual Account', group: 'Virtual Account', badge: 'PMT', logo: '/assets/images/payments/permata.svg', note: 'Transfer via Permata Mobile' },
    { code: 'EMONEY_OVO', label: 'OVO', group: 'E-Wallet', badge: 'OVO', logo: '/assets/images/payments/ovo.svg', note: 'Bayar dari aplikasi OVO' },
    { code: 'EMONEY_DANA', label: 'DANA', group: 'E-Wallet', badge: 'DANA', logo: '/assets/images/payments/dana.svg', note: 'Bayar dari aplikasi DANA' },
    { code: 'EMONEY_SHOPEE_PAY', label: 'ShopeePay', group: 'E-Wallet', badge: 'SPay', logo: '/assets/images/payments/shopeepay.svg', note: 'Bayar dari aplikasi Shopee' },
    { code: 'EMONEY_DOKU', label: 'DOKU Wallet', group: 'E-Wallet', badge: 'DOKU', logo: '/assets/images/payments/doku.svg', note: 'Bayar dari DOKU Wallet' }
]);

const DEFAULT_METHOD_CODES = Object.freeze([
    'QRIS',
    'VIRTUAL_ACCOUNT_BCA',
    'VIRTUAL_ACCOUNT_BANK_MANDIRI',
    'VIRTUAL_ACCOUNT_BRI',
    'VIRTUAL_ACCOUNT_BNI',
    'VIRTUAL_ACCOUNT_BANK_PERMATA',
    'EMONEY_OVO',
    'EMONEY_DANA',
    'EMONEY_SHOPEE_PAY',
    'EMONEY_DOKU'
]);

const { PROJECT_ID, firestoreGetPublic } = require('./doku-lib');

const methodByCode = new Map(METHODS.map((method) => [method.code, method]));

const parseCodes = (raw) => String(raw || '')
    .split(',')
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);

const normalizeMethodCodes = (codes) => {
    const seen = new Set();
    return (Array.isArray(codes) ? codes : []).map((code) => {
        return methodByCode.get(String(code || '').trim().toUpperCase());
    }).filter((method) => {
        if (!method || seen.has(method.code)) return false;
        seen.add(method.code);
        return true;
    });
};

const getEnvMethodCodes = () => {
    const envCodes = parseCodes(process.env.DOKU_PAYMENT_METHODS);
    return envCodes.length > 0 ? envCodes : DEFAULT_METHOD_CODES;
};

const getAdminMethodCodes = async () => {
    const docData = await firestoreGetPublic(
        `projects/${PROJECT_ID}/databases/(default)/documents/settings/paymentInfo`
    );
    const fields = docData && docData.fields;
    if (!fields || !fields.dokuEnabledMethods) return null;

    const arrayValue = fields.dokuEnabledMethods.arrayValue;
    if (!arrayValue) return null;

    return (arrayValue.values || [])
        .map((value) => value && value.stringValue)
        .filter(Boolean);
};

const getEnabledMethods = () => normalizeMethodCodes(getEnvMethodCodes());

const getEnabledMethodsAsync = async () => {
    let codes;
    try {
        const adminCodes = await getAdminMethodCodes();
        codes = adminCodes === null ? getEnvMethodCodes() : adminCodes;
    } catch (error) {
        codes = getEnvMethodCodes();
    }
    return normalizeMethodCodes(codes);
};

const getAllMethodsWithStatusAsync = async () => {
    const enabled = new Set((await getEnabledMethodsAsync()).map((method) => method.code));
    return METHODS.map((method) => Object.assign({}, method, { enabled: enabled.has(method.code) }));
};

const findMethod = (code) => methodByCode.get(String(code || '').trim().toUpperCase()) || null;

const isMethodEnabled = (code) => {
    const normalized = String(code || '').trim().toUpperCase();
    return getEnabledMethods().some((method) => method.code === normalized);
};

const isMethodEnabledAsync = async (code) => {
    const normalized = String(code || '').trim().toUpperCase();
    return (await getEnabledMethodsAsync()).some((method) => method.code === normalized);
};

module.exports = {
    METHODS,
    DEFAULT_METHOD_CODES,
    getEnabledMethods,
    getEnabledMethodsAsync,
    getAllMethodsWithStatusAsync,
    findMethod,
    isMethodEnabled,
    isMethodEnabledAsync
};
