const crypto = require('crypto');
const path = require('path');

const TOKEN = 'IMDKOM-ABCDEFGHIJ';
const PROG = 'prog_a_123';
const PRICE = 100000;

process.env.DOKU_CLIENT_ID = 'test-client';
process.env.DOKU_SECRET_KEY = 'test-secret';
process.env.DOKU_ENV = 'sandbox';
const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ client_email: 'test@test.local', private_key: privateKey });

const ROOT = path.resolve(__dirname, '..', '..');
const { handler } = require(path.join(ROOT, 'public/netlify/functions/doku-checkout.js'));

let orderPatch = null;
let trackingPatch = null;
let registrationPatch = null;
let dokuPayload = null;

function mkRes(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data, text: async () => JSON.stringify(data) };
}

global.fetch = async (url, opts) => {
  const u = String(url);
  const method = (opts && opts.method) || 'GET';
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    return mkRes(200, { access_token: 'fake-access-token' });
  }
  if (u.includes('/documents/settings/')) return mkRes(404, {});
  if (u.includes('/documents/tracking/')) {
    if (method === 'PATCH') {
      trackingPatch = JSON.parse(opts.body);
      return mkRes(200, {});
    }
    return mkRes(200, { fields: {
      token: { stringValue: TOKEN },
      programId: { stringValue: PROG },
      nama: { stringValue: 'Budi' },
      kelas: { stringValue: 'reguler' },
      kodeReferral: { stringValue: '' },
      statusPembayaran: { stringValue: 'Menunggu' }
    } });
  }
  if (u.includes('/documents/dokuOrders/')) {
    if (method === 'PATCH') {
      orderPatch = JSON.parse(opts.body);
      return mkRes(200, {});
    }
    return mkRes(404, {});
  }
  if (u.includes('/documents:runQuery')) {
    return mkRes(200, [{
      document: {
        name: `projects/imdkomyk-9695a/databases/(default)/documents/registrations/reg1`,
        fields: { token: { stringValue: TOKEN }, kodeReferral: { stringValue: '' } }
      }
    }]);
  }
  if (u.includes('/documents/registrations/')) {
    registrationPatch = JSON.parse(opts.body);
    return mkRes(200, {});
  }
  if (u.includes('/documents/programs/' + PROG)) {
    return mkRes(200, { fields: {
      nama: { stringValue: 'Program A' }, harga: { stringValue: String(PRICE) }, hargaPromo: { stringValue: '0' },
      kelasRegulerAktif: { booleanValue: true }, kelasPrivatAktif: { booleanValue: false }, aktif: { booleanValue: true }
    } });
  }
  if (u.startsWith('https://api-sandbox.doku.com/checkout/v1/payment')) {
    dokuPayload = JSON.parse(opts.body);
    return mkRes(200, { response: { payment: { url: 'https://checkout.test/pay' } } });
  }
  throw new Error('unexpected fetch: ' + method + ' ' + u);
};

const results = [];
function check(name, expected, actual) {
  const pass = expected === actual;
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | expected=${expected} actual=${actual}`);
}

(async () => {
  const event = { httpMethod: 'POST', body: JSON.stringify({ token: TOKEN }), headers: {} };
  const r = await handler(event);
  check('checkout succeeds', 200, r.statusCode);
  check('DOKU charged live price', PRICE, dokuPayload && dokuPayload.order.amount);
  check('snapshot written', true, !!(orderPatch && orderPatch.fields));
  check('snapshot amount', String(PRICE), orderPatch && orderPatch.fields.amount && orderPatch.fields.amount.stringValue);
  check('snapshot token', TOKEN, orderPatch && orderPatch.fields.token && orderPatch.fields.token.stringValue);
  check('snapshot status pending', 'PENDING', orderPatch && orderPatch.fields.status && orderPatch.fields.status.stringValue);
  check('tracking pricing synced', String(PRICE), trackingPatch && trackingPatch.fields.nominalPembayaran && trackingPatch.fields.nominalPembayaran.stringValue);
  check('registration pricing synced', String(PRICE), registrationPatch && registrationPatch.fields.nominalPembayaran && registrationPatch.fields.nominalPembayaran.stringValue);

  const failed = results.filter((x) => !x);
  console.log(`\n${results.length - failed.length}/${results.length} expectations met`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
