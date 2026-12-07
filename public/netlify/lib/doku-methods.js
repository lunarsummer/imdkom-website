// ============================================================
// Daftar metode pembayaran DOKU Checkout yang ditampilkan di form.
// Kode mengikuti DOKU payment_method_types:
// https://developers.doku.com/accept-payments/doku-checkout/configuration/supported-payment-methods
// ============================================================

const METHODS = Object.freeze([
    { code: 'QRIS', label: 'QRIS', group: 'QRIS', badge: 'QR', note: 'Semua aplikasi pembayaran' },
    { code: 'VIRTUAL_ACCOUNT_BCA', label: 'BCA Virtual Account', group: 'Virtual Account', badge: 'BCA', note: 'Transfer via ATM / m-BCA' },
    { code: 'VIRTUAL_ACCOUNT_BANK_MANDIRI', label: 'Mandiri Virtual Account', group: 'Virtual Account', badge: 'MDR', note: 'Transfer via Livin / ATM' },
    { code: 'VIRTUAL_ACCOUNT_BRI', label: 'BRI Virtual Account', group: 'Virtual Account', badge: 'BRI', note: 'Transfer via BRImo / ATM' },
    { code: 'VIRTUAL_ACCOUNT_BNI', label: 'BNI Virtual Account', group: 'Virtual Account', badge: 'BNI', note: 'Transfer via mobile banking' },
    { code: 'VIRTUAL_ACCOUNT_BANK_PERMATA', label: 'Permata Virtual Account', group: 'Virtual Account', badge: 'PMT', note: 'Transfer via Permata Mobile' },
    { code: 'EMONEY_OVO', label: 'OVO', group: 'E-Wallet', badge: 'OVO', note: 'Bayar dari aplikasi OVO' },
    { code: 'EMONEY_DANA', label: 'DANA', group: 'E-Wallet', badge: 'DANA', note: 'Bayar dari aplikasi DANA' },
    { code: 'EMONEY_SHOPEE_PAY', label: 'ShopeePay', group: 'E-Wallet', badge: 'SPay', note: 'Bayar dari aplikasi Shopee' },
    { code: 'EMONEY_DOKU', label: 'DOKU Wallet', group: 'E-Wallet', badge: 'DOKU', note: 'Bayar dari DOKU Wallet' }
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

const methodByCode = new Map(METHODS.map((method) => [method.code, method]));

const parseCodes = (raw) => String(raw || '')
    .split(',')
    .map((code) => code.trim().toUpperCase())
    .filter(Boolean);

const getEnabledMethods = () => {
    const envCodes = parseCodes(process.env.DOKU_PAYMENT_METHODS);
    const codes = envCodes.length > 0 ? envCodes : DEFAULT_METHOD_CODES;
    const seen = new Set();
    return codes.map((code) => methodByCode.get(code)).filter((method) => {
        if (!method || seen.has(method.code)) return false;
        seen.add(method.code);
        return true;
    });
};

const findMethod = (code) => methodByCode.get(String(code || '').trim().toUpperCase()) || null;

const isMethodEnabled = (code) => {
    const normalized = String(code || '').trim().toUpperCase();
    return getEnabledMethods().some((method) => method.code === normalized);
};

module.exports = {
    METHODS,
    DEFAULT_METHOD_CODES,
    getEnabledMethods,
    findMethod,
    isMethodEnabled
};
