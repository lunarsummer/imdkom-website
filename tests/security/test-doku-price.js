const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { handler } = require(path.join(ROOT, 'public/netlify/functions/doku-price.js'));

const docs = {
  'programs/prog123': {
    fields: {
      nama: { stringValue: 'Program Test' },
      aktif: { booleanValue: true },
      harga: { stringValue: '100000' },
      hargaPromo: { stringValue: '0' },
      kelasRegulerAktif: { booleanValue: true },
      kelasPrivatAktif: { booleanValue: false }
    }
  },
  'referrals/REF10': {
    fields: {
      active: { booleanValue: true },
      type: { stringValue: 'percent' },
      value: { integerValue: '10' },
      programId: { stringValue: 'prog123' },
      maxUsage: { integerValue: '10' },
      usageCount: { integerValue: '0' }
    }
  }
};

function mkRes(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data, text: async () => JSON.stringify(data) };
}

global.fetch = async (url) => {
  const key = String(url).split('/documents/')[1];
  if (!docs[key]) return mkRes(404, {});
  return mkRes(200, docs[key]);
};

function event(body, method = 'POST') {
  return { httpMethod: method, body: JSON.stringify(body), headers: {} };
}

const results = [];
function check(name, expected, actual, extra) {
  const pass = expected === actual;
  results.push(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | expected=${expected} actual=${actual}${extra ? ' | ' + extra : ''}`);
}

(async () => {
  let r = await handler(event({ programId: 'prog123', kelas: 'reguler' }));
  let d = JSON.parse(r.body);
  check('price without referral', 200, r.statusCode);
  check('server gross amount', 100000, d.grossAmount);

  r = await handler(event({ programId: 'prog123', kelas: 'reguler', kodeReferral: 'REF10' }));
  d = JSON.parse(r.body);
  check('price with referral', 200, r.statusCode);
  check('referral discount applied', 90000, d.grossAmount);
  check('referral discount amount', 10000, d.potongan);

  r = await handler(event({ programId: 'prog123', kelas: 'reguler', kodeReferral: 'NOPE' }));
  d = JSON.parse(r.body);
  check('missing referral rejected', 404, r.statusCode);
  check('missing referral code', 'REFERRAL_NOT_FOUND', d.code);

  r = await handler(event({ programId: 'prog123', kelas: 'privat' }));
  d = JSON.parse(r.body);
  check('inactive kelas rejected', 409, r.statusCode);
  check('inactive kelas code', 'KELAS_PRIVAT_INACTIVE', d.code);

  r = await handler(event({ programId: 'bad', kelas: 'reguler' }));
  d = JSON.parse(r.body);
  check('invalid program rejected', 400, r.statusCode);
  check('invalid program code', 'PROGRAM_ID_INVALID', d.code);

  r = await handler(event({}, 'GET'));
  check('GET rejected', 405, r.statusCode);

  const failed = results.filter((x) => !x);
  console.log(`\n${results.length - failed.length}/${results.length} expectations met`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
