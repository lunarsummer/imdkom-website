import {
  db,
  doc,
  getDoc,
  getDocs,
  collection,
  query,
  where,
  updateDoc,
  deleteDoc,
  setDoc,
} from "../lib/firebase.js";
import {
  escapeHtml,
  fmtDateTime,
  fmtDateID,
  formatRupiah,
  toWaLink,
  paymentMethodLabel,
} from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";
import { toast, setBusy } from "../components/ui.js";
import { printRegistration } from "../lib/registration-print.js";

function detailField(label, value, span2 = false) {
  return `
    <div class="detail-field${span2 ? " span-2" : ""}">
      <dt>${escapeHtml(label)}</dt>
      <dd>${escapeHtml(value || "-")}</dd>
    </div>`;
}

export default {
  key: "registration-detail",
  render() {
    return {
      crumbs: "Registrasi / Detail",
      html: `
        <div class="page-head">
          <div>
            <a class="text-link" href="#/registrations" style="margin-bottom:10px;">
              <i data-lucide="arrow-left"></i> Kembali ke Registrasi
            </a>
            <h1 id="detailTitle">Detail Pendaftar</h1>
            <p id="detailSub">Memuat data pendaftaran…</p>
          </div>
          <div class="page-actions" id="headPills"></div>
        </div>

        <div class="detail-layout">
          <div class="detail-stack" id="detailStack">
            <div class="detail-card"><div class="skeleton" style="height:120px;"></div></div>
            <div class="detail-card"><div class="skeleton" style="height:120px;"></div></div>
          </div>
          <div class="rail-card" id="actionRail" style="display:none;"></div>
        </div>
        <div id="printArea"></div>`,
    };
  },

  async mount(ctx) {
    refreshIcons();
    const id = ctx.params?.id;
    const stack = document.getElementById("detailStack");
    const rail = document.getElementById("actionRail");
    const title = document.getElementById("detailTitle");
    const sub = document.getElementById("detailSub");
    const headPills = document.getElementById("headPills");

    if (!id) {
      stack.innerHTML = `<div class="empty"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>ID tidak valid</strong><p>Kembali ke daftar registrasi.</p></div>`;
      refreshIcons();
      return;
    }

    let data;
    try {
      const snap = await getDoc(doc(db, "registrations", id));
      if (!snap.exists()) throw new Error("not-found");
      data = snap.data();
    } catch (error) {
      console.error("Gagal memuat detail:", error);
      stack.innerHTML = `<div class="empty"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Pendaftaran tidak ditemukan</strong><p>Data mungkin sudah dihapus.</p></div>`;
      refreshIcons();
      return;
    }

    const bayarOk = String(data.statusPembayaran || "") === "Terverifikasi";
    const dataOk = String(data.statusVerifikasiData || "") === "Terverifikasi";
    const nama = data.nama || "-";

    title.textContent = nama;
    sub.innerHTML = `Token <span class="mono">${escapeHtml(data.token || "-")}</span> · ${escapeHtml(
      data.programNama || data.programId || "-"
    )}`;
    headPills.innerHTML = `
      <span class="stamp ${bayarOk ? "stamp-ok" : "stamp-wait"}">
        <i data-lucide="${bayarOk ? "check" : "clock"}"></i>${bayarOk ? "Bayar terverifikasi" : "Bayar menunggu"}
      </span>
      <span class="stamp ${dataOk ? "stamp-ok" : "stamp-wait"}">
        <i data-lucide="${dataOk ? "check" : "clock"}"></i>${dataOk ? "Data terverifikasi" : "Data menunggu"}
      </span>`;

    const jenisKelamin =
      data.jenisKelamin === "L"
        ? "Laki-laki"
        : data.jenisKelamin === "P"
        ? "Perempuan"
        : data.jenisKelamin || "-";
    const alasan = Array.isArray(data.alasan) ? data.alasan.join(", ") : data.alasan || "-";
    const pendidikan = [data.pendidikan, data.jurusan].filter(Boolean).join(" — ");
    const catatan = String(data.catatan || "").trim();

    stack.innerHTML = `
      <section class="detail-card">
        <h2><i data-lucide="user"></i> Identitas Peserta</h2>
        <dl class="detail-grid">
          ${detailField("Nama Peserta", data.nama)}
          ${detailField("No. WhatsApp", data.whatsapp)}
          ${detailField("Email", data.email)}
          ${detailField("Jenis Kelamin", jenisKelamin)}
          ${detailField("Tempat Lahir", data.tempatLahir)}
          ${detailField("Tanggal Lahir", fmtDateID(data.tanggalLahir))}
          ${detailField("NIK", data.nik)}
          ${detailField("Sumber Informasi", data.sumber)}
        </dl>
      </section>

      <section class="detail-card">
        <h2><i data-lucide="map-pin"></i> Alamat</h2>
        <dl class="detail-grid">
          ${detailField("Detail Alamat", data.alamatDetail, true)}
          ${detailField("Kelurahan / Desa", data.kelurahan)}
          ${detailField("Kecamatan", data.kecamatan)}
          ${detailField("Kabupaten / Kota", data.kabupaten)}
          ${detailField("Provinsi", data.provinsi)}
          ${detailField("Alamat (Gabungan)", data.alamat, true)}
        </dl>
      </section>

      <section class="detail-card">
        <h2><i data-lucide="graduation-cap"></i> Pendidikan &amp; Minat</h2>
        <dl class="detail-grid">
          ${detailField("Pendidikan Terakhir", pendidikan || "-")}
          ${detailField("Pekerjaan", data.pekerjaan)}
          ${detailField("Alasan Memilih Program", alasan, true)}
        </dl>
      </section>

      <section class="detail-card">
        <h2><i data-lucide="wallet"></i> Program &amp; Pembayaran</h2>
        <dl class="detail-grid">
          ${detailField("Program", data.programNama || data.programId)}
          ${detailField("Kelas", data.kelas === "privat" ? "Privat" : data.kelas === "reguler" ? "Reguler" : "-")}
          ${detailField("Metode Pembayaran", paymentMethodLabel(data))}
          ${detailField("Nominal Pembayaran", formatRupiah(data.nominalPembayaran))}
          ${detailField("Harga Sebelum Diskon", formatRupiah(data.hargaSebelumDiskon))}
          ${detailField("Potongan Referral", formatRupiah(data.potonganReferral))}
          ${detailField("Kode Referral", data.kodeReferral || "-")}
          ${detailField("Status Pendaftaran", data.status || "Menunggu")}
          ${detailField("Status Pembayaran", data.statusPembayaran || "Menunggu")}
          ${detailField("Status Verifikasi Data", data.statusVerifikasiData || "Menunggu")}
        </dl>
        ${
          data.buktiUrl
            ? `<a class="btn btn-secondary" href="${escapeHtml(
                data.buktiUrl
              )}" target="_blank" rel="noopener" style="margin-top:14px;">
                 <i data-lucide="image"></i> Lihat Bukti Pembayaran
               </a>`
            : ""
        }
      </section>

      ${
        catatan
          ? `<section class="detail-card">
               <h2><i data-lucide="message-square"></i> Catatan Peserta</h2>
               <p style="margin:0;font-size:12.5px;line-height:1.6;color:var(--ink);">${escapeHtml(
                 catatan
               )}</p>
             </section>`
          : ""
      }`;

    const waText = `Halo ${nama}, kami dari IMDKOM Yogyakarta. Mengenai pendaftaran kursus Anda (Token: ${
      data.token || "-"
    }) —`;

    rail.style.display = "flex";
    rail.innerHTML = `
      <h2>Aksi</h2>
      <div id="paymentSlot"></div>
      <div id="dataSlot"></div>
      <div class="rail-divider"></div>
      <a class="btn btn-secondary" href="${toWaLink(data.whatsapp)}?text=${encodeURIComponent(
        waText
      )}" target="_blank" rel="noopener">
        <i data-lucide="message-circle"></i> Follow up WhatsApp
      </a>
      <a class="btn btn-secondary" href="https://imdkomputer.com/tracking.html?token=${encodeURIComponent(
        data.token || ""
      )}" target="_blank" rel="noopener">
        <i data-lucide="external-link"></i> Buka Tracking Peserta
      </a>
      <div class="rail-divider"></div>
      <div id="printSlot"></div>
      <div class="rail-divider"></div>
      <button class="btn btn-danger" id="deleteBtn">
        <i data-lucide="trash-2"></i> Hapus Pendaftaran
      </button>
      <p class="rail-note">Dibuat ${escapeHtml(fmtDateTime(data.createdAt))}<br />Diperbarui ${escapeHtml(
      fmtDateTime(data.updatedAt)
    )}</p>`;

    const state = {
      reg: { id, ...data },
      meta: null,
    };

    let kategoriProgram;

    async function resolveKategori() {
      if (kategoriProgram !== undefined) return kategoriProgram;
      const programId = state.reg.programId;
      if (!programId) {
        kategoriProgram = "-";
        return kategoriProgram;
      }
      try {
        const snap = await getDoc(doc(db, "programs", programId));
        kategoriProgram = snap.exists() ? snap.data().kategori || "-" : "-";
      } catch (error) {
        console.error("Gagal membaca kategori program:", error);
        kategoriProgram = "-";
      }
      return kategoriProgram;
    }

    async function doPrint(kind, button) {
      setBusy(button, true);
      try {
        const kategori = await resolveKategori();
        printRegistration(kind, state.reg, { kategori });
      } catch (error) {
        console.error("Gagal menyiapkan dokumen:", error);
        toast("Gagal menyiapkan dokumen cetak.", "err");
      } finally {
        setBusy(button, false);
      }
    }

    function renderActions() {
      const paySlot = document.getElementById("paymentSlot");
      const dataSlot = document.getElementById("dataSlot");
      const isBayar = String(state.reg.statusPembayaran || "") === "Terverifikasi";
      const isData = String(state.reg.statusVerifikasiData || "") === "Terverifikasi";

      paySlot.innerHTML = isBayar
        ? `<div class="verified-line"><i data-lucide="check-circle-2"></i>Pembayaran Terverifikasi</div>`
        : `<button class="btn btn-primary" id="verifyPaymentBtn"><i data-lucide="check-circle"></i>Verifikasi Pembayaran</button>`;

      dataSlot.innerHTML = isData
        ? `<div class="verified-line"><i data-lucide="check-circle-2"></i>Data Terverifikasi</div>`
        : `<button class="btn btn-secondary" id="verifyDataBtn"><i data-lucide="check"></i>Verifikasi Data</button>`;

      document
        .getElementById("verifyPaymentBtn")
        ?.addEventListener("click", (e) =>
          verify("statusPembayaran", e.currentTarget)
        );
      document
        .getElementById("verifyDataBtn")
        ?.addEventListener("click", (e) => verify("statusVerifikasiData", e.currentTarget));

      const printSlot = document.getElementById("printSlot");
      if (printSlot) {
        printSlot.innerHTML = `
          <button class="btn btn-secondary" id="printFormBtn">
            <i data-lucide="file-text"></i> Cetak Formulir
          </button>
          ${
            isBayar
              ? `<button class="btn btn-secondary" id="printReceiptBtn">
                   <i data-lucide="receipt"></i> Cetak Kwitansi
                 </button>`
              : ""
          }`;
        document
          .getElementById("printFormBtn")
          ?.addEventListener("click", (e) => doPrint("form", e.currentTarget));
        document
          .getElementById("printReceiptBtn")
          ?.addEventListener("click", (e) => doPrint("kwitansi", e.currentTarget));
      }
      refreshIcons();
    }

    async function verify(field, button) {
      setBusy(button, true);
      const nowIso = new Date().toISOString();
      try {
        await updateDoc(doc(db, "registrations", id), {
          [field]: "Terverifikasi",
          updatedAt: nowIso,
        });
        state.reg[field] = "Terverifikasi";
        state.reg.updatedAt = nowIso;
        await syncTracking(state.reg);
        renderActions();
        const stamp = field === "statusPembayaran" ? "bayar" : "data";
        toast(`Status ${stamp} berhasil diverifikasi.`);
      } catch (error) {
        console.error("Gagal verifikasi:", error);
        toast("Gagal menyimpan verifikasi.", "err");
      } finally {
        setBusy(button, false);
      }
    }

    rail.querySelector("#deleteBtn")?.addEventListener("click", async (e) => {
      if (!confirm(`Hapus pendaftaran ${nama}? Tindakan ini tidak bisa dibatalkan.`)) return;
      const btn = e.currentTarget;
      setBusy(btn, true);
      try {
        await deleteDoc(doc(db, "registrations", id));
        toast("Pendaftaran dihapus.");
        window.location.hash = "#/registrations";
      } catch (error) {
        console.error("Gagal menghapus:", error);
        toast("Gagal menghapus pendaftaran.", "err");
        setBusy(btn, false);
      }
    });

    renderActions();
    refreshIcons();
  },
};

async function syncTracking(reg) {
  const token = reg.token;
  if (!token) return;

  let jadwalList = [];
  try {
    const snap = await getDocs(
      query(collection(db, "schedules"), where("pesertaToken", "==", token))
    );
    jadwalList = snap.docs
      .map((d) => d.data())
      .filter((s) => s && s.published);
  } catch (error) {
    console.error("Gagal memeriksa jadwal:", error);
  }

  const jadwalSummary =
    jadwalList.length > 0
      ? {
          tanggal: jadwalList[0].tanggal,
          jamMulai: jadwalList[0].jamMulai,
          jamSelesai: jadwalList[0].jamSelesai,
          kelas: jadwalList[0].kelas,
          ruang: jadwalList[0].ruang,
          tentorNama: jadwalList[0].tentorNama,
          totalPertemuan: jadwalList.length,
          catatan: jadwalList[0].catatan,
          programNama: jadwalList[0].programNama,
        }
      : null;

  await setDoc(
    doc(db, "tracking", token),
    {
      token,
      programId: reg.programId || "",
      nama: reg.nama || "",
      programNama: reg.programNama || "",
      statusPembayaran: reg.statusPembayaran || "Menunggu",
      statusVerifikasiData: reg.statusVerifikasiData || "Menunggu",
      jadwalTerbit: jadwalList.length > 0,
      jadwal: jadwalSummary,
      jadwalList: jadwalList.map((item) => ({
        tanggal: item.tanggal,
        jamMulai: item.jamMulai,
        jamSelesai: item.jamSelesai,
        kelas: item.kelas,
        ruang: item.ruang,
        tentorNama: item.tentorNama,
        catatan: item.catatan,
      })),
      nominalPembayaran: reg.nominalPembayaran || "",
      hargaSebelumDiskon: reg.hargaSebelumDiskon || "",
      potonganReferral: reg.potonganReferral || "",
      kodeReferral: reg.kodeReferral || "",
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
}
