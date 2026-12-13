const crypto = require('crypto');
const path = require('path');
process.env.DOKU_CLIENT_ID = 'test-client';
process.env.DOKU_SECRET_KEY = 'test-secret';
process.env.DOKU_ENV = 'sandbox';
process.env.FIREBASE_SERVICE_ACCOUNT = '';

const ROOT = path.resolve(__dirname, '..', '..');
const { handler } = require(path.join(ROOT, 'public/netlify/functions/doku-reconcile.js'));

const TOKEN = 'IMDKOM-ABCDEFGHIJ';
const ORDER = TOKEN + '-abc123';
const PROG = 'prog_a_123';
const WA4 = '1234';
const WA_HASH = crypto.createHash('sha256').update('imdkom-wa:' + WA4).digest('hex');
let dokuAmount = 99999;

function mkRes(code, data) {
  return { ok: code >= 200 && code < 300, status: code, json: async () => data, text: async () => JSON.stringify(data) };
}

global.fetch = async (url) => {
  const u = String(url);
  if (u.includes('/orders/v1/status/')) {
    return mkRes(200, { transaction: { status: 'SUCCESS', id: 'trx', date: new Date().toISOString() }, order: { amount: dokuAmount }, channel: { id: 'QRIS' } });
  }
  if (u.includes('/documents/tracking/')) {
    return mkRes(200, { fields: {
      token: { stringValue: TOKEN }, programId: { stringValue: PROG }, kelas: { stringValue: 'reguler' },
      kodeReferral: { stringValue: '' }, statusPembayaran: { stringValue: 'Menunggu' }, wa4hash: { stringValue: WA_HASH }
    } });
  }
  if (u.includes('/documents/programs/')) {
    return mkRes(200, { fields: {
      nama: { stringValue: 'Program A' }, harga: { stringValue: '100000' }, hargaPromo: { stringValue: '0' },
      kelasRegulerAktif: { booleanValue: true }, kelasPrivatAktif: { booleanValue: false }, aktif: { booleanValue: true }
    } });
  }
  throw new Error('unexpected fetch: ' + u);
};

function event() {
  return { httpMethod: 'POST', headers: {}, body: JSON.stringify({ token: TOKEN, orderId: ORDER, wa4: WA4 }) };
}

(async () => {
  let r = await handler(event());
  const body = JSON.parse(r.body);
  const pass = r.statusCode === 409 && /nominal/i.test(body.error || '');
  console.log(`${pass ? 'PASS' : 'FAIL'} | reconcile rejects DOKU amount mismatch | expected=409 nominal actual=${r.statusCode} ${body.error || ''}`);

  dokuAmount = 100000;
  r = await handler(event());
  const body2 = JSON.parse(r.body);
  const pass2 = r.statusCode === 500 && /SERVICE_ACCOUNT/.test(body2.error || '');
  console.log(`${pass2 ? 'PASS' : 'FAIL'} | reconcile accepts matching amount then requires SA | expected=500 SA actual=${r.statusCode} ${body2.error || ''}`);

  process.exit(pass && pass2 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
