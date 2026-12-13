const assert = require('assert');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { calculateProgramPrice } = require(path.join(ROOT, 'public/netlify/lib/doku-lib.js'));

const docs = {
  'programs/prog123': {
    fields: {
      nama: { stringValue: 'Program Test' },
      aktif: { booleanValue: true },
      harga: { stringValue: '100.000' },
      hargaPromo: { stringValue: '80.000' },
      kelasRegulerAktif: { booleanValue: true },
      kelasPrivatAktif: { booleanValue: true },
      persenPrivat: { integerValue: '25' }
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
  },
  'referrals/OFF': {
    fields: {
      active: { booleanValue: false },
      type: { stringValue: 'flat' },
      value: { integerValue: '5000' }
    }
  }
};

global.fetch = async (url) => {
  const key = String(url).split('/documents/')[1];
  if (!docs[key]) return { ok: false, status: 404, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => docs[key] };
};

(async () => {
  let r = await calculateProgramPrice({ programId: 'prog123', kelas: 'reguler' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.grossAmount, 80000);

  r = await calculateProgramPrice({ programId: 'prog123', kelas: 'reguler', kodeReferral: 'REF10' });
  assert.strictEqual(r.grossAmount, 72000);
  assert.strictEqual(r.potongan, 8000);

  r = await calculateProgramPrice({ programId: 'prog123', kelas: 'privat' });
  assert.strictEqual(r.grossAmount, 125000);

  r = await calculateProgramPrice({ programId: 'prog123', kelas: 'reguler', kodeReferral: 'OFF' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'REFERRAL_INACTIVE');

  r = await calculateProgramPrice({ programId: 'prog123', kelas: 'reguler', kodeReferral: 'NOPE' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'REFERRAL_NOT_FOUND');

  r = await calculateProgramPrice({ programId: 'bad', kelas: 'reguler' });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.code, 'PROGRAM_ID_INVALID');

  console.log('doku-lib price tests passed');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
