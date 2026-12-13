const crypto = require('crypto');

const SITE = String(process.env.E2E_SITE_URL || '').trim().replace(/\/+$/, '');
const TOKEN = String(process.env.E2E_TOKEN || '').trim().toUpperCase();
const ORDER = String(process.env.E2E_ORDER_ID || '').trim();
const KELAS = String(process.env.E2E_KELAS || '').trim().toLowerCase();
const WRONG_WA4 = String(process.env.E2E_WA4_WRONG || '').trim();
const ALLOW_INVOICE = process.env.E2E_CREATE_INVOICE === '1';

if (!SITE) {
  console.error('Set E2E_SITE_URL, contoh: $env:E2E_SITE_URL="https://imdkomyogyakarta.netlify.app"');
  process.exit(2);
}

const results = [];
function record(name, status, expected, actual, detail) {
  results.push({ name, status });
  console.log(`${status.toUpperCase().padEnd(7)} | ${name} | expected=${expected} actual=${actual}${detail ? ' | ' + detail : ''}`);
}
function pass(name, expected, actual, detail) {
  record(name, expected === actual ? 'pass' : 'fail', expected, actual, detail);
}
function skip(name, reason) {
  record(name, 'skip', '-', '-', reason);
}

async function call(fn, options = {}) {
  const res = await fetch(`${SITE}/.netlify/functions/${fn}`, {
    method: options.method || 'POST',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await res.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch (e) { body = { raw: text.slice(0, 300) }; }
  return { status: res.status, body };
}

(async () => {
  console.log(`Target: ${SITE}\n`);

  let r = await call('doku-status?orderId=not-a-valid-order', { method: 'GET' });
  pass('status rejects malformed orderId', 400, r.status, r.body.error);

  r = await call('doku-notify', {
    body: { order: { invoice_number: 'IMDKOM-AAAAAAAAAA-abc123', amount: 1, currency: 'IDR' } },
    headers: {
      'client-id': 'forged-client',
      'request-id': crypto.randomUUID(),
      'request-timestamp': new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      signature: 'HMACSHA256=forged'
    }
  });
  if (r.status === 500 && /belum diset/i.test(r.body.error || '')) {
    skip('notify rejects forged signature', 'DOKU env belum diset di target');
  } else {
    pass('notify rejects forged signature', 403, r.status, r.body.error);
  }

  if (!TOKEN) {
    skip('checkout rejects program tamper', 'E2E_TOKEN belum diset');
    skip('checkout rejects kelas tamper', 'E2E_TOKEN belum diset');
  } else {
    r = await call('doku-checkout', { body: { token: TOKEN, programId: 'prog_tamper_999999' } });
    if (r.status === 404) {
      skip('checkout rejects program tamper', 'token uji tidak ditemukan');
    } else {
      pass('checkout rejects program tamper', 400, r.status, r.body.code || r.body.error);
    }

    if (!KELAS || !['reguler', 'privat'].includes(KELAS)) {
      skip('checkout rejects kelas tamper', 'set E2E_KELAS=reguler|privat sesuai token uji');
    } else {
      const opposite = KELAS === 'reguler' ? 'privat' : 'reguler';
      r = await call('doku-checkout', { body: { token: TOKEN, kelas: opposite } });
      pass('checkout rejects kelas tamper', 400, r.status, r.body.code || r.body.error);
    }
  }

  if (!TOKEN || process.env.E2E_TRACKING_REFERRAL) {
    skip('checkout rejects referral tamper', 'E2E_TOKEN kosong atau token uji punya referral');
  } else {
    r = await call('doku-checkout', { body: { token: TOKEN, kodeReferral: 'HACK10' } });
    pass('checkout rejects referral tamper', 400, r.status, r.body.code || r.body.error);
  }

  if (!TOKEN || !ORDER) {
    skip('reconcile rejects wrong wa4', 'set E2E_TOKEN dan E2E_ORDER_ID');
  } else if (!WRONG_WA4 || !/^\d{4}$/.test(WRONG_WA4)) {
    skip('reconcile rejects wrong wa4', 'set E2E_WA4_WRONG (4 digit, bukan wa4 asli)');
  } else {
    r = await call('doku-reconcile', { body: { token: TOKEN, orderId: ORDER, wa4: WRONG_WA4 } });
    pass('reconcile rejects wrong wa4', 403, r.status, r.body.error);
  }

  if (!TOKEN || !ALLOW_INVOICE) {
    skip('checkout creates invoice from tracking price', 'set E2E_CREATE_INVOICE=1 untuk membuat invoice sandbox');
  } else {
    r = await call('doku-checkout', { body: { token: TOKEN } });
    if (r.status === 200) {
      console.log(`       payment URL: ${r.body.paymentUrl || r.body.payment_url || '(tidak ada di respons)'}`);
      console.log(`       grossAmount: ${r.body.grossAmount}`);
    }
    pass('checkout creates invoice from tracking price', 200, r.status, r.body.code || r.body.error);
  }

  const failed = results.filter((x) => x.status === 'fail');
  const passed = results.filter((x) => x.status === 'pass');
  const skipped = results.filter((x) => x.status === 'skip');
  console.log(`\n${passed.length} passed, ${failed.length} failed, ${skipped.length} skipped`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
