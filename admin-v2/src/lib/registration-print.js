import {
  escapeHtml,
  fmtDateID,
  fmtDateTime,
  formatRupiah,
  paymentMethodLabel,
} from "./format.js";
import logoUrl from "../assets/imd.svg";

function pfCell(label, value, span = 0, mono = false) {
  const cls =
    span === 3 ? "pf-cell pf-span-3" : span === 2 ? "pf-cell pf-span-2" : "pf-cell";
  const text = value === null || value === undefined || value === "" ? "-" : value;
  return `<div class="${cls}"><span class="l">${escapeHtml(
    label
  )}</span><span class="v"${
    mono ? ' style="font-family:\'JetBrains Mono\',monospace;letter-spacing:0.06em"' : ""
  }>${escapeHtml(text)}</span></div>`;
}

function pfHead(docTitle, docNo, extraRight = "") {
  const printed = new Date().toLocaleString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return `<div class="pf-letterhead">
      <div class="pf-brand">
        <img class="pf-logo" src="${logoUrl}" alt="IMDKOM" />
        <div class="pf-brand-text">
          <p class="pf-tagline">Kursus &amp; Computer Service</p>
        </div>
      </div>
      <div class="pf-meta">
        <p class="pf-doc-title">${escapeHtml(docTitle)}</p>
        <p class="pf-doc-no">${escapeHtml(docNo)}</p>
        <p class="pf-doc-date">Dicetak ${escapeHtml(printed)}</p>
        ${extraRight}
      </div>
    </div>
    <hr class="pf-rule" />`;
}

function pfSign(d) {
  return `<div class="pf-sign print-avoid-break">
      <div class="pf-sign-box">
        <p class="pf-sign-label">Peserta</p>
        <div class="line"><strong>${escapeHtml(
          d.nama || "......................................"
        )}</strong></div>
      </div>
      <div class="pf-sign-box">
        <p class="pf-sign-label">Admin IMDKOM</p>
        <div class="line"><strong>( .................................... )</strong></div>
      </div>
    </div>`;
}

function pfFoot(docNo, d) {
  return `<div class="pf-foot">
      <span class="pf-foot-brand"><img class="pf-foot-logo" src="${logoUrl}" alt="" />IMDKOM YOGYAKARTA</span>
      <span>WA 0856-0191-3435 &middot; @imdkom_yk &middot; imdkomputer.com</span>
      <span>${escapeHtml(docNo)} &middot; ${escapeHtml(d.token || "-")}</span>
    </div>`;
}

function kelasLabel(k) {
  if (k === "privat") return "Privat";
  if (k === "reguler") return "Reguler";
  return "-";
}

export function buildPrintFormHtml(d, ctx = {}) {
  const alasan = Array.isArray(d.alasan) ? d.alasan.join(", ") : d.alasan || "-";
  const jenisKelamin =
    d.jenisKelamin === "L"
      ? "Laki-laki"
      : d.jenisKelamin === "P"
      ? "Perempuan"
      : d.jenisKelamin || "-";
  const lahir = [d.tempatLahir, d.tanggalLahir ? fmtDateID(d.tanggalLahir) : ""]
    .filter(Boolean)
    .join(", ");
  const potongan =
    formatRupiah(d.potonganReferral) +
    (d.kodeReferral
      ? " (Kode: " + String(d.kodeReferral).trim().toUpperCase() + ")"
      : "");
  const catatan = String(d.catatan || "").trim();
  const kategori = ctx.kategori || "-";

  let html = pfHead(
    "Form Pendaftaran Kursus",
    "NO. FORM-PDK/" + (d.token || "-")
  );
  html +=
    '<div class="pf-sec">Data Diri</div><div class="pf-grid">' +
    pfCell("Nama Peserta", d.nama, 3) +
    pfCell("No. WhatsApp", d.whatsapp) +
    pfCell("Email", d.email) +
    pfCell("Sumber Informasi", d.sumber) +
    pfCell("Tempat, Tanggal Lahir", lahir, 2) +
    pfCell("Jenis Kelamin", jenisKelamin) +
    pfCell("NIK", d.nik, 3, true) +
    "</div>";
  html +=
    '<div class="pf-sec">Alamat</div><div class="pf-grid">' +
    pfCell("Detail Alamat", d.alamatDetail || d.alamat, 2) +
    pfCell("Kelurahan / Desa", d.kelurahan) +
    pfCell("Kecamatan", d.kecamatan) +
    pfCell("Kabupaten / Kota", d.kabupaten) +
    pfCell("Provinsi", d.provinsi) +
    "</div>";
  html +=
    '<div class="pf-sec">Pendidikan &amp; Pekerjaan</div><div class="pf-grid">' +
    pfCell(
      "Pendidikan — Jurusan",
      [d.pendidikan, d.jurusan].filter(Boolean).join(" — ") || "-",
      2
    ) +
    pfCell("Pekerjaan", d.pekerjaan) +
    pfCell("Alasan Memilih Program", alasan, 3) +
    "</div>";
  html +=
    '<div class="pf-sec">Program &amp; Pembayaran</div><div class="pf-grid">' +
    pfCell("Program Kursus", d.programNama || d.programId, 3) +
    pfCell("Kategori Program", kategori) +
    pfCell("Kelas", kelasLabel(d.kelas)) +
    pfCell("Metode Pembayaran", paymentMethodLabel(d)) +
    pfCell("Nominal Pembayaran", formatRupiah(d.nominalPembayaran)) +
    pfCell("Harga Sebelum Diskon", formatRupiah(d.hargaSebelumDiskon)) +
    pfCell("Potongan Referral", potongan, 2) +
    pfCell("Kode Referral", d.kodeReferral || "-") +
    pfCell("Status Pendaftaran", d.status || "Menunggu") +
    pfCell("Status Pembayaran", d.statusPembayaran || "Menunggu") +
    pfCell("Status Verifikasi Data", d.statusVerifikasiData || "Menunggu") +
    "</div>";
  if (catatan) {
    html +=
      '<div class="pf-sec">Catatan Peserta</div><div class="pf-grid">' +
      pfCell("Catatan", catatan, 3) +
      "</div>";
  }
  html += pfSign(d);
  html += pfFoot("FORM-PDK/" + (d.token || "-"), d);
  return html;
}

export function buildPrintReceiptHtml(d, ctx = {}) {
  const bayarOk = String(d.statusPembayaran || "") === "Terverifikasi";
  const statusHtml = `<span class="pf-status ${
    bayarOk ? "pf-status-lunas" : "pf-status-wait"
  }">${bayarOk ? "LUNAS" : "MENUNGGU"}</span>`;
  const potongan =
    formatRupiah(d.potonganReferral) +
    (d.kodeReferral
      ? " (Kode: " + String(d.kodeReferral).trim().toUpperCase() + ")"
      : "");
  const kategori = ctx.kategori || "-";

  let html = `<div class="pf-watermark" aria-hidden="true"><img src="${logoUrl}" alt="" /></div>`;
  html += '<div class="pf-wrap">';
  html += pfHead(
    "Kwitansi Pembayaran",
    "NO. KWT-" + (d.token || "-"),
    statusHtml
  );
  html +=
    '<div class="pf-sec">Peserta &amp; Program</div><div class="pf-grid">' +
    pfCell("Program Kursus", d.programNama || d.programId, 3) +
    pfCell("Kategori Program", kategori) +
    pfCell("Kelas", kelasLabel(d.kelas)) +
    pfCell("Nama Peserta", d.nama, 2) +
    pfCell("No. WhatsApp", d.whatsapp) +
    pfCell("Email", d.email, 2) +
    pfCell("Metode Pembayaran", paymentMethodLabel(d)) +
    "</div>";
  html +=
    '<div class="pf-sec">Pembayaran</div><div class="pf-grid">' +
    pfCell("Nominal Pembayaran", formatRupiah(d.nominalPembayaran)) +
    pfCell("Harga Sebelum Diskon", formatRupiah(d.hargaSebelumDiskon)) +
    pfCell("Potongan Referral", potongan) +
    pfCell("Tanggal Daftar", fmtDateTime(d.createdAt)) +
    pfCell("Tanggal Verifikasi", bayarOk ? fmtDateTime(d.updatedAt) : "-") +
    pfCell("No. Token", d.token, 1, true) +
    "</div>";
  html += pfSign(d);
  html += pfFoot("KWT-" + (d.token || "-"), d);
  html += "</div>";
  return html;
}

export function printFileName(kind, d) {
  const base = kind === "kwitansi" ? "Kwitansi" : "Form Pendaftaran";
  const cleaned = String((d && d.nama) || "")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const namePart = cleaned || "Peserta";
  const tokenPart = String((d && d.token) || "").trim();
  return `${base} - ${namePart}${tokenPart ? " - " + tokenPart : ""}`.slice(0, 120);
}

export function printRegistration(kind, d, ctx = {}) {
  const area = document.getElementById("printArea");
  if (!area) throw new Error("Area cetak tidak ditemukan.");
  area.innerHTML =
    kind === "kwitansi" ? buildPrintReceiptHtml(d, ctx) : buildPrintFormHtml(d, ctx);

  const prevTitle = document.title;
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    document.title = prevTitle;
    window.removeEventListener("afterprint", restore);
  };
  document.title = printFileName(kind, d);
  window.addEventListener("afterprint", restore);
  window.print();
  setTimeout(restore, 1000);
}
