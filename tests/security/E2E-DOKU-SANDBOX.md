# Checklist E2E DOKU Sandbox

Jalankan di staging/sandbox. Jangan memakai kredensial production.

## 0. Persiapan

- [ ] Netlify deploy aktif sudah memakai commit terbaru.
- [ ] Env staging: `DOKU_ENV=sandbox`, `DOKU_CLIENT_ID`, `DOKU_SECRET_KEY`, `FIREBASE_SERVICE_ACCOUNT`.
- [ ] Notification URL DOKU menunjuk ke `https://<domain-staging>/.netlify/functions/doku-notify`.
- [ ] Firebase Rules terbaru sudah dipublish ke project staging.
- [ ] Siapkan satu token uji yang belum dibayar, mis. `IMDKOM-ABCDEFGHIJ`.
- [ ] Catat `programId`, `kelas`, referral, dan 4 digit WhatsApp token uji.

## 1. Test lokal (mock, tanpa kredensial)

Dari root repo:

```powershell
node tests/security/run-local.js
```

Opsional, jalankan emulator lebih dulu agar test Firestore Rules ikut berjalan:

```powershell
firebase emulators:start --only firestore,auth
node tests/security/run-local.js
```

Target: semua `PASS`, `0 failed`. `firestore-rules` boleh `SKIP` jika emulator tidak aktif.

## 2. Test negatif ke staging (aman, tidak membuat invoice)

```powershell
$env:E2E_SITE_URL="https://<domain-staging>"
$env:E2E_TOKEN="IMDKOM-ABCDEFGHIJ"
$env:E2E_KELAS="reguler"          # sesuaikan token uji
$env:E2E_ORDER_ID="IMDKOM-ABCDEFGHIJ-abc123"
$env:E2E_WA4_WRONG="0000"         # pastikan bukan wa4 asli
node tests/security/e2e-sandbox.js
```

Yang diverifikasi:

- [ ] `doku-status` menolak `orderId` rusak (`400`).
- [ ] `doku-notify` menolak signature palsu (`403`).
- [ ] `doku-checkout` menolak `programId` yang dimanipulasi (`400 PROGRAM_MISMATCH`).
- [ ] `doku-checkout` menolak `kelas` yang dimanipulasi (`400 KELAS_MISMATCH`).
- [ ] `doku-checkout` menolak `kodeReferral` yang dimanipulasi (`400 REFERRAL_MISMATCH`).
- [ ] `doku-reconcile` menolak `wa4` salah (`403`).

## 3. Test positif di DOKU Sandbox

- [ ] Daftar peserta baru dari UI staging sampai membuat `tracking`.
- [ ] Klik bayar; invoice DOKU terbuka dan nominal sama dengan harga server.
- [ ] Ganti program/kelas/referral lewat DevTools sebelum bayar; server tetap memakai data `tracking`.
- [ ] Bayar memakai metode sandbox DOKU.
- [ ] Webhook masuk; `tracking.statusPembayaran` dan `registrations.status` menjadi `Terverifikasi`.
- [ ] `referrals.usageCount` bertambah tepat satu jika memakai referral.
- [ ] Kirim ulang webhook yang sama (replay); status tetap, `usageCount` tidak bertambah dua kali.
- [ ] Cek `doku-status` dengan `orderId` asli; status `SUCCESS`/`paid=true`.
- [ ] Uji `doku-reconcile` dengan token + `orderId` + 4 digit WhatsApp asli; status lunas.
- [ ] Uji resume pembayaran; harga dihitung ulang dari `tracking`, bukan dari client.
- [ ] Coba bayar token yang sudah lunas; ditolak `409 ALREADY_PAID`.

## 4. Webhook negatif dengan signature valid

Gunakan secret staging dari environment, jangan hardcode:

- [ ] Amount kurang dari harga server ditolak, status tidak berubah.
- [ ] Amount hilang ditolak (`fail-closed`).
- [ ] `currency` selain `IDR` ditolak.
- [ ] `Client-Id` tidak cocok ditolak.
- [ ] `Request-Timestamp` lebih tua dari batas ditolak.
- [ ] `orderId` di luar pola `IMDKOM-XXXXXXXXXX-suffix` ditolak.

## 5. Observability

- [ ] Cari log `RATE_LIMITED` dan pastikan hanya muncul saat uji rate limit.
- [ ] Cari log error commit Firestore; pastikan tidak ada kegagalan diam-diam.
- [ ] Cari log `nominal`, `signature`, `currency`; pastikan penolakan tercatat.
- [ ] Pantau minimal 24 jam setelah production rollout.

## 6. Go/no-go production

- [ ] Backup/export Firestore.
- [ ] Ganti `DOKU_ENV` ke `production` hanya setelah semua test sandbox lulus.
- [ ] Pastikan `FIREBASE_SERVICE_ACCOUNT` production benar.
- [ ] Deploy functions + rules production.
- [ ] Siapkan rollback: deploy commit sebelumnya dan restore rules.
