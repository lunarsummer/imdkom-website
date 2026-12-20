import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getAuth } from "firebase-admin/auth";
import { pathToFileURL } from "node:url";

const PROJECT_ID = process.env.GCLOUD_PROJECT || "imdkomyk-9695a";

export const TEST_ADMIN = { email: "admin@test.local", password: "test123456" };
export const TEST_TENTOR = { email: "tentor@test.local", password: "test123456" };

function assertEmulator() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error(
      "FIRESTORE_EMULATOR_HOST tidak diset. Jalankan lewat `npm run test:emulator` (firebase emulators:exec) agar tidak menyentuh produksi."
    );
  }
}

async function ensureUser(auth, { email, password }, profile) {
  let user;
  try {
    user = await auth.getUserByEmail(email);
  } catch {
    user = await auth.createUser({ email, password, emailVerified: true });
  }
  await getFirestore().collection("users").doc(user.uid).set(
    {
      uid: user.uid,
      email,
      ...profile,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  return user;
}

export async function seedEmulator() {
  assertEmulator();
  const app = initializeApp({ projectId: PROJECT_ID });
  const db = getFirestore(app);
  const auth = getAuth(app);
  const now = new Date().toISOString();

  const admin = await ensureUser(auth, TEST_ADMIN, {
    nama: "Admin QA",
    whatsapp: "6285601913435",
    role: "admin",
    status: "active",
    foto: "",
    bio: "",
  });
  const tentor = await ensureUser(auth, TEST_TENTOR, {
    nama: "Tentor QA",
    whatsapp: "628123456789",
    role: "tentor",
    status: "active",
    foto: "",
    bio: "Tentor untuk pengujian emulator.",
  });

  const token = "IMDKOM-ABCDEFGHIJ";
  const docs = {
    "programs/prog-seed-1": {
      nama: "Administrasi Perkantoran",
      kategori: "administrasi",
      deskripsiSingkat: "Program administrasi untuk pemula.",
      deskripsi: "Belajar administrasi perkantoran dari dasar.",
      harga: "Rp 1.500.000",
      durasi: "3 bulan",
      order: 1,
      level: "Pemula",
      totalPertemuan: "12",
      jamPerSesi: "2",
      kelasReguler: true,
      kelasPrivat: false,
      persenBiayaPrivat: "25",
      hargaPromoPrivat: "Rp 1.500.000",
      materi: ["Dasar komputer", "Microsoft Office"],
      benefit: ["Sertifikat", "Modul"],
      gambar: "",
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "programs/prog-seed-2": {
      nama: "Desain Grafis",
      kategori: "desain",
      deskripsiSingkat: "Program desain grafis.",
      deskripsi: "Belajar desain grafis dengan studi kasus.",
      harga: "Rp 2.000.000",
      durasi: "4 bulan",
      order: 2,
      level: "Menengah",
      totalPertemuan: "16",
      jamPerSesi: "2",
      kelasReguler: true,
      kelasPrivat: true,
      persenBiayaPrivat: "25",
      hargaPromoPrivat: "Rp 2.000.000",
      materi: ["Dasar desain", "Adobe Illustrator"],
      benefit: ["Sertifikat"],
      gambar: "",
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "services/laptop": {
      nama: "Service Laptop",
      slug: "laptop",
      deskripsi: "Perbaikan laptop all brand.",
      hargaMulai: "Rp 100.000",
      gambar: "",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "services/pc": {
      nama: "Service PC",
      slug: "pc",
      kategori: "Service PC",
      deskripsi: "Perbaikan PC dan upgrade komponen.",
      hargaMulai: "Rp 100.000",
      gambar: "",
      order: 2,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "services/network": {
      nama: "Service Jaringan",
      slug: "network",
      kategori: "Service Jaringan",
      deskripsi: "Instalasi, perbaikan, dan perluasan jaringan WiFi/LAN.",
      hargaMulai: "Rp 150.000",
      gambar: "",
      order: 6,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pricelists/pl-seed-1": {
      serviceSlug: "laptop",
      nama: "Ganti LCD",
      kategori: "Hardware",
      harga: 750000,
      hargaPromo: "",
      estimasi: "2 hari",
      garansi: "30 hari",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pricelists/pl-seed-2": {
      serviceSlug: "pc",
      nama: "Instal Ulang OS",
      kategori: "Software",
      harga: 150000,
      hargaPromo: "",
      estimasi: "1 hari",
      garansi: "7 hari",
      order: 2,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pricelists/pl-network-1": {
      serviceSlug: "network",
      nama: "Instalasi Jaringan LAN",
      kategori: "Instalasi Jaringan",
      harga: 300000,
      hargaPromo: "",
      estimasi: "1 hari",
      garansi: "2 bulan",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pricelists/pl-network-2": {
      serviceSlug: "network",
      nama: "Perbaikan Koneksi WiFi",
      kategori: "Perbaikan Jaringan",
      harga: 150000,
      hargaPromo: "",
      estimasi: "1 jam",
      garansi: "1 bulan",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pricelists/pl-network-3": {
      serviceSlug: "network",
      nama: "Perluasan Jaringan Kantor",
      kategori: "Perluasan Jaringan",
      harga: 250000,
      hargaPromo: "",
      estimasi: "1-2 hari",
      garansi: "2 bulan",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pricelists/pl-network-4": {
      serviceSlug: "network",
      nama: "Konfigurasi Router",
      kategori: "Konfigurasi Jaringan",
      harga: 100000,
      hargaPromo: "",
      estimasi: "30 menit",
      garansi: "1 bulan",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "pc_components/cpu-e2e-seed": {
      kategori: "cpu",
      nama: "Intel Core i5-13400",
      brand: "Intel",
      order: 1,
      aktif: true,
      spesifikasi: {
        socket: "LGA1700",
        generasi: "Intel 13th Gen",
        core: 10,
        thread: 16,
        baseClock: "2.5 GHz",
        boostClock: "4.6 GHz",
        tdp: 65,
        igpu: true,
        ramSupport: ["DDR4", "DDR5"],
      },
      createdAt: now,
      updatedAt: now,
    },
    "pc_components/ram-e2e-seed": {
      kategori: "ram",
      nama: "Kingston Fury 16GB",
      brand: "Kingston",
      order: 1,
      aktif: true,
      spesifikasi: { type: "DDR5", capacity: 16, speed: "5600 MHz", kit: "2x8GB" },
      createdAt: now,
      updatedAt: now,
    },
    "testimonials/testi-seed-1": {
      nama: "Budi Santoso",
      program: "Kursus Komputer",
      teks: "Pelatihannya jelas dan praktiknya langsung.",
      foto: "",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "faqs/faq-seed-1": {
      kategori: "kursus",
      pertanyaan: "Berapa biaya kursus di IMDKOM?",
      jawaban: "Biaya menyesuaikan program, mulai dari Rp 1.500.000.",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "faqs/faq-seed-2": {
      kategori: "kursus",
      pertanyaan: "Apakah tersedia kelas privat?",
      jawaban: "Tersedia kelas privat dengan biaya tambahan.",
      order: 2,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "faqs/faq-seed-3": {
      kategori: "service",
      pertanyaan: "Apakah ada garansi service?",
      jawaban: "Setiap unit yang selesai dikerjakan mendapatkan garansi service 2 bulan sesuai ketentuan yang berlaku.",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "faqs/faq-seed-4": {
      kategori: "service",
      pertanyaan: "Bagaimana cara booking service?",
      jawaban: "Anda dapat menghubungi kami melalui WhatsApp atau klik tombol Konsultasi di setiap halaman layanan.",
      order: 2,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "documentations/doc-seed-1": {
      nama: "Servis Laptop",
      serviceSlug: "laptop",
      keterangan: "Penggantian LCD laptop.",
      gambarList: [],
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "jobs/job-seed-1": {
      judul: "Teknisi Komputer",
      posisi: "Teknisi",
      tipe: "Full-time",
      kategori: "Service",
      lokasi: "Yogyakarta",
      deskripsiSingkat: "Lowongan teknisi komputer.",
      deskripsi: "Merakit dan memperbaiki komputer.",
      tanggungJawab: ["Servis laptop", "Rakit PC"],
      kriteria: ["Teliti", "Mau belajar"],
      ketentuan: ["Domisili Yogyakarta"],
      gaji: "Negosiasi",
      deadline: "2026-12-31",
      gambar: "",
      order: 1,
      aktif: true,
      createdAt: now,
      updatedAt: now,
    },
    "consultations/cons-seed-1": {
      serviceSlug: "laptop",
      nama: "Sari",
      whatsapp: "628123456789",
      device: "Asus X441",
      masalah: "Laptop tidak menyala.",
      status: "pending",
      createdAt: now,
      updatedAt: now,
    },
    "programSubmissions/sub-seed-1": {
      tentorId: tentor.uid,
      tentorNama: "Tentor QA",
      namaProgram: "Kursus AI Dasar",
      deskripsi: "Usulan program AI untuk pemula.",
      status: "pending_review",
      createdAt: now,
      updatedAt: now,
    },
    "schedules/sch-seed-1": {
      tentorId: tentor.uid,
      tentorNama: "Tentor QA",
      pesertaNama: "Sari",
      programId: "prog-seed-1",
      programNama: "Administrasi Perkantoran",
      totalPertemuan: 12,
      kelas: "Reguler",
      jamMulai: "09:00",
      jamSelesai: "11:00",
      durasiMenit: 120,
      ruang: "Ruang 1",
      catatan: "",
      sesi: [],
      status: "aktif",
      createdAt: now,
      createdBy: admin.uid,
    },
    [`registrations/reg-seed-1`]: {
      token,
      programId: "prog-seed-1",
      programNama: "Administrasi Perkantoran",
      kelas: "Reguler",
      nama: "Sari",
      whatsapp: "628123456789",
      email: "sari@test.local",
      tempatLahir: "Yogyakarta",
      tanggalLahir: "2000-01-01",
      jenisKelamin: "P",
      alamat: "Jl. Test",
      alamatDetail: "No. 1",
      provinsi: "DI Yogyakarta",
      kabupaten: "Yogyakarta",
      kecamatan: "Gondokusuman",
      kelurahan: "Kotabaru",
      pendidikan: "SMA",
      jurusan: "IPA",
      pekerjaan: "",
      alasan: ["ingin belajar"],
      sumber: "instagram",
      status: "Menunggu",
      metodePembayaran: "snap",
      nominalPembayaran: "1500000",
      hargaSebelumDiskon: "1500000",
      potonganReferral: "0",
      kodeReferral: "",
      kodeReferralProgramId: "",
      catatan: "",
      statusPembayaran: "Menunggu",
      statusVerifikasiData: "Menunggu",
      buktiPembayaran: "",
      createdAt: now,
      updatedAt: now,
    },
    [`tracking/${token}`]: {
      token,
      programId: "prog-seed-1",
      nama: "Sari",
      programNama: "Administrasi Perkantoran",
      kelas: "Reguler",
      statusPembayaran: "Menunggu",
      statusVerifikasiData: "Menunggu",
      jadwalTerbit: false,
      jadwal: [],
      nominalPembayaran: "1500000",
      hargaSebelumDiskon: "1500000",
      potonganReferral: "0",
      metodePembayaran: "snap",
      kodeReferral: "",
      updatedAt: now,
    },
    "settings/general": {
      whatsapp: "6285601913435",
      instagram: "@imdkom_yk",
      alamat: "Jl. Langenastran Kidul, Yogyakarta",
      jamOperasional: "Senin-Sabtu, 08.00-20.00",
      googleMaps: "https://maps.google.com/?q=imdkomputer",
      npsn: "K0560748",
      radiusGratis: 5,
      biayaDasar: 0,
      biayaPerKm: 0,
      maintenanceMode: false,
      maintenanceMessage: "",
      updatedAt: now,
    },
    "landingPage/content": {
      hero: {
        heading: "Kursus & Service Komputer Yogyakarta",
        subheading: "Belajar sambil praktik",
        deskripsi: "Workshop komputer dan kursus keterampilan digital.",
        subtext: "Praktisi aktif, garansi servis 2 bulan.",
        ctaText: "Daftar Sekarang",
        gambar: "",
      },
      about: { judul: "Tentang IMDKOM", deskripsi: "Workshop kursus dan rakit komputer." },
      aboutHighlights: [{ judul: "Praktik Langsung", deskripsi: "Belajar dengan perangkat nyata.", order: 1 }],
      contact: {
        whatsapp: "6285601913435",
        instagram: "@imdkom_yk",
        alamat: "Yogyakarta",
        jamOperasional: "Senin-Sabtu",
        googleMaps: "",
      },
      footer: { copyright: "© 2026 IMDKOM" },
      sectionStickers: [],
      updatedAt: now,
    },
  };

  const batch = db.batch();
  for (const [path, data] of Object.entries(docs)) {
    const [col, id] = path.split("/");
    batch.set(db.collection(col).doc(id), data, { merge: true });
  }
  await batch.commit();

  return {
    admin: { email: TEST_ADMIN.email, password: TEST_ADMIN.password, uid: admin.uid },
    tentor: { email: TEST_TENTOR.email, uid: tentor.uid },
    seededDocs: Object.keys(docs).length,
    token,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedEmulator()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
      process.exit(0);
    })
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
