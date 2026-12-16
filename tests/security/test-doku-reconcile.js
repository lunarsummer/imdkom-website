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
const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
const SA = JSON.stringify({ client_email: 'test@test.local', private_key: privateKey });
let dokuAmount = 99999;
let snapshotFields = null;
let orderPatches = [];

function mkRes(code, data) {
  return { ok: code >= 200 && code < 300, status: code, json: async () => data, text: async () => JSON.stringify(data) };
}

global.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    return mkRes(200, { access_token: 'fake-access-token' });
  }
  if (u.includes('/documents/dokuOrders/')) {
    if (opts && opts.method === 'PATCH') {
      orderPatches.push(JSON.parse(opts.body));
      return mkRes(200, {});
    }
    return snapshotFields ? mkRes(200, { fields: snapshotFields }) : mkRes(404, {});
  }
  if (u.includes('/documents:runQuery')) {
    return mkRes(200, []);
  }
  if (u.includes('/documents:commit')) {
    return mkRes(200, { writeResults: [] });
  }
  if (u.includes('/orders/v1/status/')) {
    return mkRes(200, { transaction: { status: 'SUCCESS', id: 'trx', date: new Date().toISOString() }, order: { amount: dokuAmount }, channel: { id: 'QRIS' } });
  }
  if (u.includes('/documents/tracking/')) {
    return mkRes(200, {
      name: 'projects/imdkomyk-9695a/databases/(default)/documents/tracking/' + TOKEN,
      updateTime: '2026-12-12T07:00:00.000000Z',
      fields: {
        token: { stringValue: TOKEN }, programId: { stringValue: PROG }, kelas: { stringValue: 'reguler' },
        kodeReferral: { stringValue: '' }, statusPembayaran: { stringValue: 'Menunggu' }, wa4hash: { stringValue: WA_HASH }
      }
    });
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

  process.env.FIREBASE_SERVICE_ACCOUNT = SA;
  dokuAmount = 50000;
  snapshotFields = {
    token: { stringValue: TOKEN },
    amount: { stringValue: '50000' },
    base: { stringValue: '100000' },
    potongan: { stringValue: '50000' },
    status: { stringValue: 'PENDING' }
  };
  orderPatches = [];
  r = await handler(event());
  const body3 = JSON.parse(r.body);
  const pass3 = r.statusCode === 200 && body3.paid === true && orderPatches.length === 1;
  console.log(`${pass3 ? 'PASS' : 'FAIL'} | reconcile uses invoice snapshot when referral price changed | expected=200 paid actual=${r.statusCode} ${body3.error || body3.paid} patches=${orderPatches.length}`);

  process.exit(pass && pass2 && pass3 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
