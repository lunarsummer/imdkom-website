const PROJECT = 'imdkomyk-9695a';
const RUN = Date.now().toString(36);
const RT = RUN.replace(/[0-9]/g, 'A').toUpperCase();
const TOKEN_BAD = 'IMDKOM-' + (RT + 'XXXXXXXXXX').slice(0, 10);
const TOKEN_OK = 'IMDKOM-' + (RT.split('').reverse().join('') + 'YYYYYYYYYY').slice(0, 10);
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const AUTH = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`;

const sv = (v) => ({ stringValue: String(v) });
const bv = (v) => ({ booleanValue: !!v });
const iv = (v) => ({ integerValue: String(v) });
const av = (arr) => ({ arrayValue: { values: arr } });

async function signUp(email) {
  const r = await fetch(AUTH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'Passw0rd!123', returnSecureToken: true })
  });
  const d = await r.json();
  if (!r.ok) throw new Error('signUp failed: ' + JSON.stringify(d));
  return { uid: d.localId, token: d.idToken };
}

async function createDoc(path, id, fields, token) {
  return fetch(`${FS}/${path}?documentId=${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ fields })
  });
}

async function patchDoc(path, id, fields, token) {
  const mask = Object.keys(fields).map(k => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  return fetch(`${FS}/${path}/${encodeURIComponent(id)}?${mask}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ fields })
  });
}

async function listDocs(path, token) {
  return fetch(`${FS}/${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
}

const results = [];
function record(name, expect, actual, extra) {
  const pass = expect === actual;
  results.push({ name, expect, actual, pass, extra });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name} | expected=${expect} actual=${actual}${extra ? ' | ' + extra : ''}`);
}

(async () => {
  const admin = await signUp('admin+' + RUN + '@test.local');
  const tentor = await signUp('tentor+' + RUN + '@test.local');
  const user = await signUp('user+' + RUN + '@test.local');
  const OWNER = 'owner';

  await createDoc('users', admin.uid, { uid: sv(admin.uid), email: sv('admin+' + RUN + '@test.local'), role: sv('admin'), status: sv('active') }, OWNER);
  await createDoc('users', tentor.uid, { uid: sv(tentor.uid), email: sv('tentor+' + RUN + '@test.local'), role: sv('tentor'), status: sv('active') }, OWNER);
  await createDoc('users', user.uid, {
    uid: sv(user.uid), email: sv('user+' + RUN + '@test.local'), nama: sv('User Uji'), whatsapp: sv('08123456789'),
    keahlian: av([]), role: sv('tentor'), status: sv('pending'),
    foto: sv(''), bio: sv(''), createdAt: sv(new Date().toISOString()), updatedAt: sv(new Date().toISOString())
  }, OWNER);

  await createDoc('programs', 'prog_' + RUN, {
    nama: sv('Program Uji'), harga: sv('1000000'), hargaPromo: sv('0'),
    kelasRegulerAktif: bv(true), kelasPrivatAktif: bv(false), aktif: bv(true)
  }, OWNER);

  await createDoc('programSubmissions', 'sub_' + RUN, {
    tentorId: sv(tentor.uid), tentorNama: sv('Tentor Uji'), judul: sv('Usulan'),
    deskripsi: sv('Deskripsi'), deskripsiSingkat: sv('Ringkas'), materi: av([]), benefit: av([]),
    level: sv('Dasar'), thumbnailUrl: sv(''), modulUrl: sv(''), modulFileName: sv(''), modulSize: iv(0),
    status: sv('draft'), createdAt: sv(new Date().toISOString()), updatedAt: sv(new Date().toISOString())
  }, OWNER);

  let r = await patchDoc('programSubmissions', 'sub_' + RUN, {
    status: sv('approved'), updatedAt: sv(new Date().toISOString())
  }, tentor.token);
  record('tentor self-approve submission', 403, r.status, await r.text().catch(() => ''));

  r = await patchDoc('programSubmissions', 'sub_' + RUN, {
    judul: sv('Usulan Revisi'), status: sv('pending_review'), updatedAt: sv(new Date().toISOString())
  }, tentor.token);
  record('tentor resubmit own draft', 200, r.status, await r.text().catch(() => ''));

  r = await patchDoc('programSubmissions', 'sub_' + RUN, {
    tentorId: sv('someoneelse'), updatedAt: sv(new Date().toISOString())
  }, tentor.token);
  record('tentor cannot change tentorId', 403, r.status, await r.text().catch(() => ''));

  r = await patchDoc('users', user.uid, { role: sv('admin'), updatedAt: sv(new Date().toISOString()) }, user.token);
  record('user self role escalation', 403, r.status, await r.text().catch(() => ''));

  r = await patchDoc('users', user.uid, {
    role: sv('tentor'), isAdmin: bv(true), injected: sv('x'), updatedAt: sv(new Date().toISOString())
  }, user.token);
  record('user arbitrary field injection blocked', 403, r.status, await r.text().catch(() => ''));

  r = await patchDoc('users', user.uid, {
    nama: sv('User Baru'), whatsapp: sv('08123456780'), keahlian: av([sv('HTML')]),
    foto: sv(''), bio: sv('Bio baru'), updatedAt: sv(new Date().toISOString())
  }, user.token);
  record('user allowed profile update', 200, r.status, await r.text().catch(() => ''));

  r = await patchDoc('users', user.uid, {
    email: sv('hacked@test.local'), updatedAt: sv(new Date().toISOString())
  }, user.token);
  record('user cannot change email field', 403, r.status, await r.text().catch(() => ''));

  r = await createDoc('tracking', TOKEN_BAD, {
    token: sv(TOKEN_BAD), programId: sv('prog_' + RUN), nama: sv('Budi'),
    programNama: sv('Nama Palsu'), kelas: sv('reguler'), statusPembayaran: sv('Menunggu'),
    statusVerifikasiData: sv('Menunggu'), jadwalTerbit: bv(false),
    nominalPembayaran: sv('1'), hargaSebelumDiskon: sv('1000000'), potonganReferral: sv('0'),
    metodePembayaran: sv('doku'), createdAt: sv(new Date().toISOString()), updatedAt: sv(new Date().toISOString())
  });
  record('tracking mismatched programNama', 403, r.status, await r.text().catch(() => ''));

  r = await createDoc('tracking', TOKEN_OK, {
    token: sv(TOKEN_OK), programId: sv('prog_' + RUN), nama: sv('Budi'),
    programNama: sv('Program Uji'), kelas: sv('reguler'), statusPembayaran: sv('Menunggu'),
    statusVerifikasiData: sv('Menunggu'), jadwalTerbit: bv(false),
    nominalPembayaran: sv('1'), hargaSebelumDiskon: sv('1000000'), potonganReferral: sv('0'),
    metodePembayaran: sv('doku'), updatedAt: sv(new Date().toISOString())
  }, null);
  record('tracking valid create', 200, r.status, await r.text().catch(() => ''));

  r = await listDocs('tracking', null);
  const listStatus = r.status === 200 ? 'disallowed-would-leak' : r.status;
  record('tracking list unauthenticated', 403, listStatus, await r.text().catch(() => ''));

  r = await createDoc('dokuOrders', 'ORD-' + RUN, {
    token: sv(TOKEN_OK), amount: sv('1'), status: sv('PENDING'), createdAt: sv(new Date().toISOString())
  });
  record('dokuOrders client write blocked', 403, r.status, await r.text().catch(() => ''));

  r = await createDoc('consultations', 'c_' + RUN, {
    serviceSlug: sv('service-1'), nama: sv('<script>alert(1)</script>'), whatsapp: sv('08123456789'),
    device: sv('Laptop'), masalah: sv('Rusak'), status: sv('pending'),
    createdAt: sv(new Date().toISOString()), updatedAt: sv(new Date().toISOString())
  });
  record('consultation XSS payload', 403, r.status, await r.text().catch(() => ''));

  r = await createDoc('registrations', 'r_' + RUN, {
    token: sv(TOKEN_OK), nama: sv('Budi'), whatsapp: sv('08123456789'),
    email: sv('budi@test.local'), tempatLahir: sv('Yogya'), tanggalLahir: sv('2000-01-01'), jenisKelamin: sv('L'),
    programId: sv('prog_' + RUN), programNama: sv('Program Uji'), kelas: sv('reguler'),
    alamat: sv('Jl. Uji'), provinsi: sv('DIY'), kabupaten: sv('Sleman'), kecamatan: sv('Depok'),
    kelurahan: sv('Caturtunggal'), alamatDetail: sv('No 1A'), status: sv('Menunggu'),
    metodePembayaran: sv('doku'), nominalPembayaran: sv('1'), hargaSebelumDiskon: sv('1000000'),
    potonganReferral: sv('0'), createdAt: sv(new Date().toISOString()), updatedAt: sv(new Date().toISOString())
  });
  record('registration forged nominal accepted by rules (server must enforce)', 200, r.status, await r.text().catch(() => ''));

  const failed = results.filter(x => !x.pass);
  console.log(`\n${results.length - failed.length}/${results.length} expectations met`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
