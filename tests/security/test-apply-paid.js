const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { applyPaidStatus } = require(path.join(ROOT, 'public/netlify/lib/doku-lib.js'));

const TOKEN = 'IMDKOM-ABCDEFGHIJ';
const BASE = 'projects/imdkomyk-9695a/databases/(default)/documents';
let status = 'Menunggu';
let commitBodies = [];
let commitResponses = [200];

function mkRes(code, data) {
  return { ok: code >= 200 && code < 300, status: code, json: async () => data, text: async () => JSON.stringify(data) };
}

global.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('/documents/tracking/')) {
    return mkRes(200, {
      name: `${BASE}/tracking/${TOKEN}`,
      updateTime: '2026-12-12T07:00:00.000000Z',
      fields: { statusPembayaran: { stringValue: status } }
    });
  }
  if (u.includes('/documents:runQuery')) {
    return mkRes(200, [{
      document: {
        name: `${BASE}/registrations/reg1`,
        fields: { token: { stringValue: TOKEN }, kodeReferral: { stringValue: 'REF10' } }
      }
    }]);
  }
  if (u.includes('/documents:commit')) {
    commitBodies.push(JSON.parse(opts.body));
    const code = commitResponses.shift() || 200;
    return mkRes(code, code === 200 ? { writeResults: [] } : { error: { code: 409 } });
  }
  throw new Error('unexpected fetch: ' + u);
};

const patchFields = {
  statusPembayaran: { stringValue: 'Terverifikasi' },
  updatedAt: { stringValue: new Date().toISOString() }
};

const results = [];
function check(name, expected, actual) {
  const pass = expected === actual;
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | expected=${expected} actual=${actual}`);
}

(async () => {
  status = 'Menunggu';
  commitBodies = [];
  commitResponses = [200];
  const r = await applyPaidStatus({ accessToken: 'token', baseToken: TOKEN, patchFields });
  const writes = commitBodies[0].writes;
  check('returns applied', true, r.applied);
  check('single atomic commit', 1, commitBodies.length);
  check('commit has 3 writes', 3, writes.length);
  check('tracking write has updateTime precondition', '2026-12-12T07:00:00.000000Z', writes[0].currentDocument && writes[0].currentDocument.updateTime);
  check('registration updated in same commit', true, writes.some(w => w.update && w.update.name.endsWith('/registrations/reg1')));
  check('referral increment in same commit', true, writes.some(w => w.transform && w.transform.document.endsWith('/referrals/REF10')));

  status = 'Menunggu';
  commitBodies = [];
  commitResponses = [200];
  await applyPaidStatus({ accessToken: 'token', baseToken: TOKEN, patchFields, finalPricing: { amount: 90000, base: 100000, potongan: 10000 } });
  const pricingWrites = commitBodies[0].writes;
  check('final nominal written to tracking', '90000', pricingWrites[0].update.fields.nominalPembayaran.stringValue);
  check('final discount written to tracking', '10000', pricingWrites[0].update.fields.potonganReferral.stringValue);
  check('final base written to tracking', '100000', pricingWrites[0].update.fields.hargaSebelumDiskon.stringValue);
  check('final nominal written to registration', '90000', pricingWrites[1].update.fields.nominalPembayaran.stringValue);

  status = 'Terverifikasi';
  commitBodies = [];
  commitResponses = [200];
  const d = await applyPaidStatus({ accessToken: 'token', baseToken: TOKEN, patchFields });
  check('already paid returns alreadyPaid', true, d.alreadyPaid);
  check('already paid does not commit', 0, commitBodies.length);

  status = 'Menunggu';
  commitBodies = [];
  commitResponses = [409];
  const originalRead = global.fetch;
  let reads = 0;
  global.fetch = async (url, opts) => {
    if (String(url).includes('/documents/tracking/')) {
      reads += 1;
      status = reads >= 2 ? 'Terverifikasi' : 'Menunggu';
    }
    return originalRead(url, opts);
  };
  const race = await applyPaidStatus({ accessToken: 'token', baseToken: TOKEN, patchFields });
  check('concurrent race detected as alreadyPaid', true, race.alreadyPaid);
  check('concurrent race does not increment twice', 1, commitBodies.length);

  const failed = results.filter(x => !x);
  console.log(`\n${results.length - failed.length}/${results.length} expectations met`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
