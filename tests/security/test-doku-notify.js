const crypto = require('crypto');
const path = require('path');

const CLIENT_ID = 'test-client';
const SECRET = 'test-secret';
const { privateKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
const SA = JSON.stringify({ client_email: 'test@test.local', private_key: privateKey });

process.env.DOKU_CLIENT_ID = CLIENT_ID;
process.env.DOKU_SECRET_KEY = SECRET;
process.env.DOKU_WEBHOOK_MAX_AGE_SECONDS = '600';
process.env.FIREBASE_SERVICE_ACCOUNT = SA;

const ROOT = path.resolve(__dirname, '..', '..');
const lib = require(path.join(ROOT, 'public/netlify/lib/doku-lib.js'));
const { handler } = require(path.join(ROOT, 'public/netlify/functions/doku-notify.js'));

const TOKEN = 'IMDKOM-ABCDEFGHIJ';
const PROGRAM_ID = 'prog_test_123';
const PRICE = 100000;

let trackingStatus = 'Menunggu';
let commitCount = 0;
let commitBodies = [];
let orderSnapshots = {};
let orderPatches = [];

function mkRes(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

global.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith('https://oauth2.googleapis.com/token')) {
    return mkRes(200, { access_token: 'fake-access-token' });
  }
  if (u.includes('/documents:commit')) {
    commitCount += 1;
    commitBodies.push(JSON.parse(opts.body));
    return mkRes(200, { writeResults: [] });
  }
  if (u.includes('/documents/dokuOrders/')) {
    const orderId = decodeURIComponent(u.split('/documents/dokuOrders/')[1].split('?')[0]);
    if (opts && opts.method === 'PATCH') {
      orderPatches.push({ orderId, body: JSON.parse(opts.body) });
      return mkRes(200, {});
    }
    const fields = orderSnapshots[orderId];
    return fields ? mkRes(200, { fields }) : mkRes(404, {});
  }
  if (u.includes('/documents:runQuery')) {
    return mkRes(200, []);
  }
  if (u.includes('/documents/programs/')) {
    return mkRes(200, {
      fields: {
        nama: { stringValue: 'Program Uji' },
        harga: { stringValue: String(PRICE) },
        hargaPromo: { stringValue: '0' },
        kelasRegulerAktif: { booleanValue: true },
        kelasPrivatAktif: { booleanValue: false },
        aktif: { booleanValue: true }
      }
    });
  }
  if (u.includes('/documents/tracking/')) {
    return mkRes(200, {
      name: `projects/imdkomyk-9695a/databases/(default)/documents/tracking/${TOKEN}`,
      updateTime: '2026-12-12T07:00:00.000000Z',
      fields: {
        token: { stringValue: TOKEN },
        programId: { stringValue: PROGRAM_ID },
        kelas: { stringValue: 'reguler' },
        kodeReferral: { stringValue: '' },
        nama: { stringValue: 'Budi' },
        statusPembayaran: { stringValue: trackingStatus }
      }
    });
  }
  throw new Error('unexpected fetch: ' + u);
};

function buildEvent({ amount = PRICE, currency = 'IDR', omitCurrency = false, status = 'SUCCESS', clientId = CLIENT_ID, timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), orderId = TOKEN + '-abc123' } = {}) {
  const order = { invoice_number: orderId, amount };
  if (!omitCurrency) order.currency = currency;
  const body = {
    order,
    transaction: { status, id: 'trx-1', date: new Date().toISOString() }
  };
  const rawBody = JSON.stringify(body);
  const digest = crypto.createHash('sha256').update(Buffer.from(rawBody, 'utf8')).digest('base64');
  const reqId = crypto.randomUUID();
  const signature = lib.dokuSignature(clientId, SECRET, reqId, timestamp, '/.netlify/functions/doku-notify', digest);
  return {
    httpMethod: 'POST',
    body: rawBody,
    headers: {
      'client-id': clientId,
      'request-id': reqId,
      'request-timestamp': timestamp,
      'signature': signature
    }
  };
}

const results = [];
function check(name, expected, actual, extra) {
  const pass = expected === actual;
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | expected=${expected} actual=${actual}${extra ? ' | ' + extra : ''}`);
}

(async () => {
  trackingStatus = 'Menunggu';
  commitCount = 0;
  let r = await handler(buildEvent());
  let d = JSON.parse(r.body);
  check('valid success webhook', 200, r.statusCode, d.status || d.error);
  check('valid success commits once', 1, commitCount);

  r = await handler(buildEvent({ amount: null }));
  check('missing amount fail-closed', 400, r.statusCode, JSON.parse(r.body).error);

  r = await handler(buildEvent({ amount: PRICE - 1 }));
  check('underpayment rejected', 400, r.statusCode, JSON.parse(r.body).error);

  r = await handler(buildEvent({ currency: 'USD' }));
  check('wrong currency rejected', 400, r.statusCode, JSON.parse(r.body).error);

  trackingStatus = 'Menunggu';
  commitCount = 0;
  r = await handler(buildEvent({ omitCurrency: true }));
  check('missing currency accepted', 200, r.statusCode, JSON.parse(r.body).status || JSON.parse(r.body).error);
  check('missing currency commits once', 1, commitCount);

  const SNAP_ORDER = TOKEN + '-abc123';
  trackingStatus = 'Menunggu';
  commitCount = 0;
  commitBodies = [];
  orderPatches = [];
  orderSnapshots = {
    [SNAP_ORDER]: {
      token: { stringValue: TOKEN },
      amount: { stringValue: '90000' },
      base: { stringValue: '100000' },
      potongan: { stringValue: '10000' },
      status: { stringValue: 'PENDING' }
    }
  };
  r = await handler(buildEvent({ amount: 90000 }));
  check('snapshot amount accepted after price change', 200, r.statusCode, JSON.parse(r.body).status || JSON.parse(r.body).error);
  const snapCommit = commitBodies[0] || { writes: [] };
  const snapTracking = snapCommit.writes[0] && snapCommit.writes[0].update && snapCommit.writes[0].update.fields;
  check('final paid amount written from snapshot', '90000', snapTracking && snapTracking.nominalPembayaran && snapTracking.nominalPembayaran.stringValue);
  check('final discount written from snapshot', '10000', snapTracking && snapTracking.potonganReferral && snapTracking.potonganReferral.stringValue);
  check('snapshot marked paid', 1, orderPatches.filter((p) => p.orderId === SNAP_ORDER && p.body.fields.status.stringValue === 'PAID').length);

  orderSnapshots = {
    [SNAP_ORDER]: {
      token: { stringValue: 'IMDKOM-ZZZZZZZZZZ' },
      amount: { stringValue: '90000' }
    }
  };
  r = await handler(buildEvent({ amount: 90000 }));
  check('snapshot token mismatch rejected', 409, r.statusCode, JSON.parse(r.body).code);
  orderSnapshots = {};

  r = await handler(buildEvent({ clientId: 'other-client' }));
  check('client-id mismatch rejected', 403, r.statusCode, JSON.parse(r.body).error);

  r = await handler(buildEvent({ timestamp: new Date(Date.now() - 3600_000).toISOString().replace(/\.\d{3}Z$/, 'Z') }));
  check('stale timestamp rejected', 403, r.statusCode, JSON.parse(r.body).error);

  const forged = buildEvent();
  forged.headers.signature = 'HMACSHA256=forged';
  r = await handler(forged);
  check('forged signature rejected', 403, r.statusCode, JSON.parse(r.body).error);

  r = await handler(buildEvent({ orderId: TOKEN + '-toolongsuffix12345678901234567890' }));
  check('malformed orderId rejected', 400, r.statusCode, JSON.parse(r.body).error);

  trackingStatus = 'Terverifikasi';
  commitCount = 0;
  r = await handler(buildEvent());
  d = JSON.parse(r.body);
  check('duplicate paid webhook acked', 200, r.statusCode, d.status);
  check('duplicate paid webhook does not commit', 0, commitCount);

  const savedSA = process.env.FIREBASE_SERVICE_ACCOUNT;
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  r = await handler(buildEvent());
  check('missing service account fails closed', 500, r.statusCode, JSON.parse(r.body).error);
  process.env.FIREBASE_SERVICE_ACCOUNT = savedSA;

  const failed = results.filter(x => !x.pass);
  console.log(`\n${results.length - failed.length}/${results.length} expectations met`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
