const path = require('path');
process.env.DOKU_CLIENT_ID = 'test-client';
process.env.DOKU_SECRET_KEY = 'test-secret';
process.env.DOKU_ENV = 'sandbox';

const ROOT = path.resolve(__dirname, '..', '..');
const { handler } = require(path.join(ROOT, 'public/netlify/functions/doku-checkout.js'));

const TOKEN = 'IMDKOM-ABCDEFGHIJ';
const PROG_A = 'prog_a_123';
const PROG_B = 'prog_b_456';
let trackingStatus = 'Menunggu';
let dokuPayload = null;
let dokuCalls = 0;

function mkRes(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data, text: async () => JSON.stringify(data) };
}

global.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('/documents/settings/')) return mkRes(404, {});
  if (u.includes('/documents/tracking/')) {
    return mkRes(200, {
      fields: {
        token: { stringValue: TOKEN },
        programId: { stringValue: PROG_A },
        nama: { stringValue: 'Budi' },
        kelas: { stringValue: 'reguler' },
        kodeReferral: { stringValue: '' },
        statusPembayaran: { stringValue: trackingStatus }
      }
    });
  }
  if (u.includes('/documents/programs/' + PROG_A)) {
    return mkRes(200, { fields: {
      nama: { stringValue: 'Program A' }, harga: { stringValue: '100000' }, hargaPromo: { stringValue: '0' },
      kelasRegulerAktif: { booleanValue: true }, kelasPrivatAktif: { booleanValue: false }, aktif: { booleanValue: true }
    } });
  }
  if (u.includes('/documents/programs/' + PROG_B)) {
    return mkRes(200, { fields: {
      nama: { stringValue: 'Program B' }, harga: { stringValue: '1' }, hargaPromo: { stringValue: '0' },
      kelasRegulerAktif: { booleanValue: true }, kelasPrivatAktif: { booleanValue: false }, aktif: { booleanValue: true }
    } });
  }
  if (u.startsWith('https://api-sandbox.doku.com/checkout/v1/payment')) {
    dokuCalls += 1;
    dokuPayload = JSON.parse(opts.body);
    return mkRes(200, { response: { payment: { url: 'https://checkout.test/pay' } } });
  }
  throw new Error('unexpected fetch: ' + u);
};

function event(body, ip) {
  return { httpMethod: 'POST', body: JSON.stringify(body), headers: ip ? { 'x-nf-client-connection-ip': ip } : {} };
}

const results = [];
function check(name, expected, actual, extra) {
  const pass = expected === actual;
  results.push({ name, pass });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | expected=${expected} actual=${actual}${extra ? ' | ' + extra : ''}`);
}

(async () => {
  trackingStatus = 'Menunggu';
  dokuCalls = 0;
  let r = await handler(event({ token: TOKEN, programId: PROG_B }));
  check('client program tamper rejected', 400, r.statusCode, JSON.parse(r.body).code);

  dokuCalls = 0;
  r = await handler(event({ token: TOKEN }));
  const ok = JSON.parse(r.body);
  check('token-only checkout allowed', 200, r.statusCode, ok.grossAmount);
  check('token-only uses tracking program price', 100000, dokuPayload && dokuPayload.order.amount);
  check('token-only uses tracking participant name', 'Budi', dokuPayload && dokuPayload.customer.name);
  check('invoice overrides webhook to doku-notify', true, !!(dokuPayload && dokuPayload.additional_info && dokuPayload.additional_info.override_notification_url.endsWith('/.netlify/functions/doku-notify')));

  r = await handler(event({ token: TOKEN, kelas: 'privat' }));
  check('client kelas tamper rejected', 400, r.statusCode, JSON.parse(r.body).code);

  r = await handler(event({ token: TOKEN, kodeReferral: 'HACK10' }));
  check('client referral tamper rejected', 400, r.statusCode, JSON.parse(r.body).code);

  trackingStatus = 'Terverifikasi';
  dokuCalls = 0;
  r = await handler(event({ token: TOKEN }));
  check('already paid checkout rejected', 409, r.statusCode, JSON.parse(r.body).code);
  check('already paid never calls DOKU', 0, dokuCalls);

  trackingStatus = 'Menunggu';
  let codes = [];
  for (let i = 0; i < 21; i++) {
    const rr = await handler(event({ token: TOKEN }, '203.0.113.9'));
    codes.push(rr.statusCode);
  }
  check('first 20 checkout requests allowed', 200, codes[19]);
  check('21st checkout request rate limited', 429, codes[20]);

  const failed = results.filter(x => !x.pass);
  console.log(`\n${results.length - failed.length}/${results.length} expectations met`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
