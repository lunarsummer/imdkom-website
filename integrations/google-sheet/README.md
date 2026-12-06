# Sinkronisasi Registrasi ke Google Sheets

Integrasi satu arah **Firestore `registrations` → Google Sheets** memakai Google Apps Script dan service account read-only. Data diperbarui otomatis setiap 10 menit tanpa mengubah aplikasi, Netlify, atau Firestore rules.

- Spreadsheet default: `https://docs.google.com/spreadsheets/d/1yJeDtIOmcLhfs5PqrHJeVr5kG9R0bv7fmWL8FqadUpI/edit`
- Tab data default: `Registrasi` (dibuat otomatis jika belum ada; tab kosong satu-satunya akan di-rename)
- Tab monitoring: `Sync Info`

## 1. Buat service account read-only

Gunakan project Firebase `imdkomyk-9695a`.

1. Buka Google Cloud Console → **IAM & Admin** → **Service Accounts**.
2. Klik **Create service account**, nama misalnya `sheet-sync-reader`.
3. Beri role **Cloud Datastore Viewer** (`roles/datastore.viewer`). Role ini hanya bisa membaca Firestore.
4. Setelah dibuat, buka tab **Keys** → **Add key** → **Create new key** → **JSON**.
5. Simpan file JSON tersebut sementara. Jangan commit ke repository.

Tunggu 1–2 menit agar role berlaku.

## 2. Pasang Apps Script

1. Buka Spreadsheet tujuan.
2. Menu **Extensions** → **Apps Script**.
3. Hapus isi `Code.gs` bawaan.
4. Salin seluruh isi `registrations-sync.gs` ke editor.
5. Simpan.

## 3. Isi Script Properties

Di Apps Script: **Project Settings** → **Script Properties** → **Add script property**.

| Property | Nilai |
|---|---|
| `FIRESTORE_SA` | Seluruh isi file JSON service account (paste apa adanya) |
| `SHEET_ID` | Opsional. Default sudah memakai spreadsheet yang ditautkan. Bisa diisi ID atau URL lengkap. |
| `SHEET_NAME` | Opsional. Default `Registrasi`. Isi `Sheet1` jika ingin memakai tab yang sudah ada. |
| `SYNC_INTERVAL_MINUTES` | Opsional. Default `10`. Pilihan: 1, 5, 10, 15, 30. |
| `REMOVE_DELETED` | Opsional. Default `false`. Isi `true` jika baris yang dihapus di Firestore juga harus dihapus dari Sheet. |

## 4. Jalankan pertama kali

1. Pilih fungsi `syncRegistrations` di editor Apps Script.
2. Klik **Run**.
3. Setujui permintaan otorisasi Google.
4. Periksa tab `Registrasi` dan `Sync Info`.

Jika berhasil, jalankan `createTrigger` sekali. Trigger 10 menit akan aktif dan dapat dilihat di menu **Triggers** (ikon jam).

Menu **IMDKOM Sync** juga tersedia di Spreadsheet setelah halaman di-refresh:

- Sinkron sekarang
- Pasang trigger
- Hapus trigger
- Info sinkron
- Tes koneksi Firestore

## 5. Perilaku sinkronisasi

- Setiap dokumen `registrations` menjadi satu baris.
- Kunci unik adalah **Token**. Sinkronisasi berulang memperbarui baris yang sama, bukan menambah duplikat.
- Perubahan `statusPembayaran`, `statusVerifikasiData`, dan `updatedAt` dari admin ikut diperbarui.
- Baris yang dihapus di Firestore dipertahankan secara default agar histori laporan tidak hilang.
- Kolom tambahan yang Anda buat di sebelah kanan kolom sinkron tidak disentuh.
- Format tanggal, teks WhatsApp/NIK, dan angka rupiah diatur otomatis.

## 6. Kolom yang disalin

| Kolom Sheet | Field Firestore |
|---|---|
| Token | `token` |
| Tanggal Daftar | `createdAt` |
| Nama | `nama` |
| WhatsApp | `whatsapp` |
| Email | `email` |
| Jenis Kelamin | `jenisKelamin` |
| Tempat Lahir | `tempatLahir` |
| Tanggal Lahir | `tanggalLahir` |
| NIK | `nik` |
| Alamat (Gabungan) | `alamat` |
| Detail Alamat | `alamatDetail` |
| Kelurahan / Desa | `kelurahan` |
| Kecamatan | `kecamatan` |
| Kabupaten / Kota | `kabupaten` |
| Provinsi | `provinsi` |
| Pendidikan | `pendidikan` |
| Jurusan | `jurusan` |
| Pekerjaan | `pekerjaan` |
| Alasan Memilih Program | `alasan` |
| Sumber Informasi | `sumber` |
| Program | `programNama` |
| Program ID | `programId` |
| Kelas | `kelas` |
| Kode Referral | `kodeReferral` |
| Program Referral ID | `kodeReferralProgramId` |
| Harga Sebelum Diskon | `hargaSebelumDiskon` |
| Potongan Referral | `potonganReferral` |
| Nominal Pembayaran | `nominalPembayaran` |
| Metode Pembayaran | `metodePembayaran` |
| Status Pendaftaran | `status` |
| Status Pembayaran | `statusPembayaran` |
| Status Verifikasi Data | `statusVerifikasiData` |
| Catatan | `catatan` |
| Bukti Pembayaran | `buktiUrl` |
| Terakhir Diperbarui | `updatedAt` |

Catatan: formulir pendaftaran saat ini tidak mengirim `nik`; kolom NIK akan kosong kecuali data lama atau pengisian manual menambahkan field tersebut. `buktiUrl` hanya terisi jika ada unggahan bukti pembayaran.

## 7. Troubleshooting

| Gejala | Penyebab umum | Solusi |
|---|---|---|
| `FIRESTORE_SA belum diisi` | Script Property belum ada | Isi ulang dengan JSON lengkap. |
| `FIRESTORE_SA bukan JSON yang valid` | JSON terpotong atau ada karakter tambahan | Paste ulang seluruh isi file JSON. |
| `invalid_grant` / gagal token | Private key rusak atau jam server bermasalah | Pastikan JSON utuh; coba lagi beberapa menit kemudian. |
| `PERMISSION_DENIED` / 403 | Role belum berlaku atau project salah | Pastikan service account punya `roles/datastore.viewer` di project `imdkomyk-9695a`. |
| Data tidak muncul | Nama tab berbeda | Set `SHEET_NAME` sesuai tab, atau kosongkan agar tab `Registrasi` dibuat otomatis. |
| Sinkron lambat | Volume data besar | Kurangi frekuensi trigger atau tambahkan mode incremental. |

## 8. Keamanan

- Gunakan service account khusus read-only; jangan memakai akun admin Firebase.
- Simpan JSON hanya di Script Properties, jangan di repository, Sheet, atau pesan chat.
- Batasi akses Spreadsheet karena berisi data pribadi (alamat, WhatsApp, email, dan NIK jika ada).
- Untuk rotasi kunci: buat key baru, perbarui `FIRESTORE_SA`, lalu hapus key lama.
- Hapus trigger dan key jika integrasi tidak dipakai lagi.

## 9. Batasan

- Sinkronisasi penuh membaca semua dokumen setiap interval. Untuk ribuan dokumen masih wajar; untuk volume sangat besar pertimbangkan mode incremental berbasis `updatedAt`.
- Apps Script memiliki batas waktu eksekusi 6 menit per run.
- Integrasi ini satu arah. Perubahan di Sheet tidak menulis balik ke Firestore.
