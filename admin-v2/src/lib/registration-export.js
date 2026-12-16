import {
  db,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  startAfter,
  limit,
} from "./firebase.js";
import { fmtDateID, paymentMethodLabel } from "./format.js";

const PAGE_SIZE = 500;
const MAX_ROWS = 20000;

const FONT = "Calibri";
const COLORS = {
  ink: "FF16181B",
  text: "FF1F2937",
  muted: "FF64748B",
  line: "FFD9E0E8",
  zebra: "FFF7F9FC",
  headFill: "FF16181B",
  accent: "FF0059FF",
  success: "FF0F7B4F",
  warning: "FF9A5B00",
};

const BORDER_THIN = {
  top: { style: "thin", color: { argb: COLORS.line } },
  left: { style: "thin", color: { argb: COLORS.line } },
  bottom: { style: "thin", color: { argb: COLORS.line } },
  right: { style: "thin", color: { argb: COLORS.line } },
};

const SUMMARY_COLUMNS = [
  { header: "No", width: 6, type: "index", align: "center" },
  { header: "Tanggal Daftar", width: 19, type: "datetime", align: "left" },
  { header: "Token", width: 23, type: "text", align: "left" },
  { header: "Nama Peserta", width: 26, type: "text", align: "left", wrap: true },
  { header: "WhatsApp", width: 16, type: "text", align: "left" },
  { header: "Email", width: 28, type: "text", align: "left", wrap: true },
  { header: "Program", width: 30, type: "text", align: "left", wrap: true },
  { header: "Kelas", width: 10, type: "text", align: "center" },
  { header: "Status Pembayaran", width: 17, type: "status", align: "center" },
  { header: "Status Verifikasi Data", width: 19, type: "status", align: "center" },
  { header: "Metode Pembayaran", width: 18, type: "text", align: "left", wrap: true },
  { header: "Nominal", width: 15, type: "currency", align: "right" },
  { header: "Harga Sebelum Diskon", width: 17, type: "currency", align: "right" },
  { header: "Potongan Referral", width: 15, type: "currency", align: "right" },
  { header: "Kode Referral", width: 15, type: "text", align: "center" },
  { header: "Alamat", width: 46, type: "text", align: "left", wrap: true },
];

const DETAIL_COLUMNS = [
  { header: "No", width: 6, type: "index", align: "center" },
  { header: "Tanggal Daftar", width: 19, type: "datetime", align: "left" },
  { header: "Token", width: 23, type: "text", align: "left" },
  { header: "Program", width: 28, type: "text", align: "left", wrap: true },
  { header: "Kelas", width: 10, type: "text", align: "center" },
  { header: "Nama Peserta", width: 26, type: "text", align: "left", wrap: true },
  { header: "WhatsApp", width: 16, type: "text", align: "left" },
  { header: "Email", width: 28, type: "text", align: "left", wrap: true },
  { header: "Jenis Kelamin", width: 13, type: "text", align: "center" },
  { header: "Tempat Lahir", width: 20, type: "text", align: "left" },
  { header: "Tanggal Lahir", width: 15, type: "date", align: "left" },
  { header: "NIK", width: 20, type: "text", align: "left" },
  { header: "Pendidikan", width: 16, type: "text", align: "left" },
  { header: "Jurusan", width: 18, type: "text", align: "left" },
  { header: "Pekerjaan", width: 18, type: "text", align: "left" },
  { header: "Alamat Detail", width: 38, type: "text", align: "left", wrap: true },
  { header: "Kelurahan / Desa", width: 20, type: "text", align: "left" },
  { header: "Kecamatan", width: 20, type: "text", align: "left" },
  { header: "Kabupaten / Kota", width: 22, type: "text", align: "left" },
  { header: "Provinsi", width: 20, type: "text", align: "left" },
  { header: "Alamat Lengkap", width: 46, type: "text", align: "left", wrap: true },
  { header: "Sumber Informasi", width: 18, type: "text", align: "left" },
  { header: "Alasan Memilih Program", width: 34, type: "text", align: "left", wrap: true },
  { header: "Catatan Peserta", width: 34, type: "text", align: "left", wrap: true },
  { header: "Metode Pembayaran", width: 18, type: "text", align: "left", wrap: true },
  { header: "Nominal", width: 15, type: "currency", align: "right" },
  { header: "Harga Sebelum Diskon", width: 17, type: "currency", align: "right" },
  { header: "Potongan Referral", width: 15, type: "currency", align: "right" },
  { header: "Kode Referral", width: 15, type: "text", align: "center" },
  { header: "Status Pembayaran", width: 17, type: "status", align: "center" },
  { header: "Status Verifikasi Data", width: 19, type: "status", align: "center" },
  { header: "Order ID", width: 34, type: "text", align: "left" },
  { header: "ID Transaksi", width: 28, type: "text", align: "left" },
  { header: "Waktu Settlement", width: 19, type: "datetime", align: "left" },
];

function addDays(dateStr, days) {
  const [y, m, d] = String(dateStr).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function wibStartISO(dateStr) {
  return new Date(`${dateStr}T00:00:00+07:00`).toISOString();
}

export function defaultExportRange(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => (parts.find((p) => p.type === type) || {}).value;
  const today = `${get("year")}-${get("month")}-${get("day")}`;
  return { startDate: `${today.slice(0, 7)}-01`, endDate: today };
}

export function rangePreset(preset, now = new Date()) {
  const { startDate, endDate } = defaultExportRange(now);
  const [y, m] = endDate.split("-").map(Number);
  if (preset === "today") return { startDate: endDate, endDate };
  if (preset === "7days") return { startDate: addDays(endDate, -6), endDate };
  if (preset === "month") return { startDate, endDate };
  if (preset === "lastMonth") {
    const firstThisMonth = `${y}-${String(m).padStart(2, "0")}-01`;
    const lastMonthEnd = addDays(firstThisMonth, -1);
    return { startDate: `${lastMonthEnd.slice(0, 7)}-01`, endDate: lastMonthEnd };
  }
  return { startDate, endDate };
}

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "object" && typeof value.seconds === "number") {
    return new Date(value.seconds * 1000);
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function wibParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => Number((parts.find((p) => p.type === type) || {}).value);
  return { y: get("year"), m: get("month"), d: get("day"), h: get("hour"), mi: get("minute") };
}

function excelDateTime(value) {
  const d = toDate(value);
  if (!d) return null;
  const p = wibParts(d);
  return new Date(Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi));
}

function excelDateOnly(value) {
  if (!value) return null;
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function safeText(value, max = 2000) {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.filter(Boolean).join(", ") : String(value);
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

function normalizeStatus(value) {
  const text = String(value || "").trim();
  return text || "Menunggu";
}

function currencyNumber(value) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  const digits = String(value ?? "").replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const num = Number(digits);
  return Number.isFinite(num) ? num : 0;
}

function kelasLabel(value) {
  const key = String(value || "").toLowerCase();
  if (key === "privat") return "Privat";
  if (key === "reguler") return "Reguler";
  return value ? String(value) : "-";
}

function genderLabel(value) {
  if (value === "L") return "Laki-laki";
  if (value === "P") return "Perempuan";
  return value ? String(value) : "-";
}

function programName(data) {
  return data.programNama || data.programId || "-";
}

export function matchesExportFilters(data, { programId = "", status = "" } = {}) {
  if (programId) {
    const id = String(data.programId || "");
    const name = String(data.programNama || "");
    if (id !== programId && name !== programId) return false;
  }
  if (status && normalizeStatus(data.statusPembayaran) !== status) return false;
  return true;
}

export async function fetchRegistrationsForExport({
  startDate,
  endDate,
  programId = "",
  status = "",
  onProgress,
} = {}) {
  if (!startDate || !endDate) throw new Error("Tanggal awal dan akhir wajib diisi.");
  if (startDate > endDate) throw new Error("Tanggal awal tidak boleh melebihi tanggal akhir.");

  const startISO = wibStartISO(startDate);
  const endISO = wibStartISO(addDays(endDate, 1));
  const baseConstraints = [
    where("createdAt", ">=", startISO),
    where("createdAt", "<", endISO),
    orderBy("createdAt", "asc"),
  ];

  const rows = [];
  let cursor = null;
  let scanned = 0;

  for (;;) {
    const constraints = [...baseConstraints];
    if (cursor) constraints.push(startAfter(cursor));
    constraints.push(limit(PAGE_SIZE));

    const snap = await getDocs(query(collection(db, "registrations"), ...constraints));
    if (!snap.docs.length) break;

    for (const docSnap of snap.docs) {
      const data = { id: docSnap.id, ...docSnap.data() };
      if (matchesExportFilters(data, { programId, status })) rows.push(data);
    }

    scanned += snap.docs.length;
    cursor = snap.docs[snap.docs.length - 1];
    if (onProgress) onProgress({ scanned, matched: rows.length });

    if (rows.length > MAX_ROWS) {
      throw new Error(
        `Data melebihi ${MAX_ROWS.toLocaleString("id-ID")} baris. Persempit periode atau program.`
      );
    }
    if (snap.docs.length < PAGE_SIZE) break;
  }

  return rows;
}

export function toSummaryValues(data, index) {
  return [
    index + 1,
    excelDateTime(data.createdAt),
    safeText(data.token, 120) || "-",
    safeText(data.nama, 200) || "-",
    safeText(data.whatsapp, 40) || "-",
    safeText(data.email, 200) || "-",
    safeText(programName(data), 200),
    kelasLabel(data.kelas),
    normalizeStatus(data.statusPembayaran),
    normalizeStatus(data.statusVerifikasiData),
    paymentMethodLabel(data),
    currencyNumber(data.nominalPembayaran),
    currencyNumber(data.hargaSebelumDiskon),
    currencyNumber(data.potonganReferral),
    safeText(data.kodeReferral, 80) || "-",
    safeText(data.alamat || data.alamatDetail, 1200) || "-",
  ];
}

export function toDetailValues(data, index) {
  return [
    index + 1,
    excelDateTime(data.createdAt),
    safeText(data.token, 120) || "-",
    safeText(programName(data), 200),
    kelasLabel(data.kelas),
    safeText(data.nama, 200) || "-",
    safeText(data.whatsapp, 40) || "-",
    safeText(data.email, 200) || "-",
    genderLabel(data.jenisKelamin),
    safeText(data.tempatLahir, 120) || "-",
    excelDateOnly(data.tanggalLahir),
    safeText(data.nik, 40) || "-",
    safeText(data.pendidikan, 120) || "-",
    safeText(data.jurusan, 120) || "-",
    safeText(data.pekerjaan, 120) || "-",
    safeText(data.alamatDetail, 1200) || "-",
    safeText(data.kelurahan, 120) || "-",
    safeText(data.kecamatan, 120) || "-",
    safeText(data.kabupaten, 120) || "-",
    safeText(data.provinsi, 120) || "-",
    safeText(data.alamat, 1200) || "-",
    safeText(data.sumber, 120) || "-",
    safeText(data.alasan, 800) || "-",
    safeText(data.catatan, 1200) || "-",
    paymentMethodLabel(data),
    currencyNumber(data.nominalPembayaran),
    currencyNumber(data.hargaSebelumDiskon),
    currencyNumber(data.potonganReferral),
    safeText(data.kodeReferral, 80) || "-",
    normalizeStatus(data.statusPembayaran),
    normalizeStatus(data.statusVerifikasiData),
    safeText(data.orderId || data.dokuOrderId, 160) || "-",
    safeText(data.transactionId, 160) || "-",
    excelDateTime(data.settlementTime),
  ];
}

export function summarizeByProgram(rows) {
  const map = new Map();
  for (const data of rows) {
    const key = String(data.programId || programName(data));
    const current = map.get(key) || {
      programId: key,
      programName: programName(data),
      total: 0,
      verified: 0,
      waiting: 0,
      verifiedNominal: 0,
      totalNominal: 0,
    };
    const paid = normalizeStatus(data.statusPembayaran) === "Terverifikasi";
    const nominal = currencyNumber(data.nominalPembayaran);
    current.total += 1;
    if (paid) {
      current.verified += 1;
      current.verifiedNominal += nominal;
    } else {
      current.waiting += 1;
    }
    current.totalNominal += nominal;
    map.set(key, current);
  }
  return [...map.values()].sort((a, b) =>
    String(a.programName).localeCompare(String(b.programName), "id")
  );
}

function applyTitle(sheet, columnCount, lines) {
  const lastCol = columnCount;
  lines.forEach((line, index) => {
    const rowNumber = index + 1;
    if (lastCol > 1) sheet.mergeCells(rowNumber, 1, rowNumber, lastCol);
    const cell = sheet.getCell(rowNumber, 1);
    cell.value = line.text;
    cell.font = {
      name: FONT,
      size: line.size || 10,
      bold: Boolean(line.bold),
      color: { argb: line.color || COLORS.muted },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    sheet.getRow(rowNumber).height = line.height || 18;
  });
}

function applyHeader(sheet, columns, rowNumber) {
  const row = sheet.getRow(rowNumber);
  row.height = 30;
  columns.forEach((column, index) => {
    const cell = row.getCell(index + 1);
    cell.value = column.header;
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.headFill } };
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: COLORS.headFill } },
      left: { style: "thin", color: { argb: "FF2C3038" } },
      bottom: { style: "thin", color: { argb: COLORS.headFill } },
      right: { style: "thin", color: { argb: "FF2C3038" } },
    };
  });
}

function applyDataCell(cell, column, value, zebra) {
  cell.value = value;
  cell.font = {
    name: FONT,
    size: 10,
    color: {
      argb:
        column.type === "status" && value === "Terverifikasi"
          ? COLORS.success
          : column.type === "status" && value === "Menunggu"
          ? COLORS.warning
          : COLORS.text,
    },
    bold: column.type === "status" && value === "Terverifikasi",
  };
  cell.border = BORDER_THIN;
  cell.alignment = {
    vertical: "middle",
    horizontal: column.align || "left",
    wrapText: Boolean(column.wrap),
  };
  if (zebra) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.zebra } };
  }
  if (column.type === "currency") {
    cell.numFmt = '"Rp" #,##0;[Red]-"Rp" #,##0';
  } else if (column.type === "datetime") {
    cell.numFmt = "dd mmm yyyy hh:mm";
  } else if (column.type === "date") {
    cell.numFmt = "dd mmm yyyy";
  } else if (column.type === "index") {
    cell.numFmt = "0";
  }
}

function buildTableSheet(workbook, { name, columns, rows, valuesFor, subtitle }) {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: "frozen", xSplit: 3, ySplit: 6, topLeftCell: "D7", activeCell: "D7" }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
      margins: { left: 0.35, right: 0.35, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  sheet.columns = columns.map((column) => ({ width: column.width }));
  sheet.properties.defaultRowHeight = 18;

  applyTitle(sheet, columns.length, [
    { text: "IMDKOM YOGYAKARTA", size: 16, bold: true, color: COLORS.ink, height: 26 },
    { text: "Laporan Pendaftaran Peserta Kursus", size: 12, bold: true, color: COLORS.ink },
    { text: subtitle, size: 10, color: COLORS.muted, height: 20 },
    { text: "", size: 8, height: 6 },
  ]);
  applyHeader(sheet, columns, 6);

  const firstDataRow = 7;
  rows.forEach((data, index) => {
    const row = sheet.getRow(firstDataRow + index);
    const values = valuesFor(data, index);
    columns.forEach((column, colIndex) => {
      applyDataCell(row.getCell(colIndex + 1), column, values[colIndex], index % 2 === 1);
    });
    row.height = columns.some((column) => column.wrap) ? 26 : 20;
  });

  const lastDataRow = firstDataRow + rows.length - 1;
  if (rows.length) {
    sheet.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: lastDataRow, column: columns.length },
    };
    if (lastDataRow >= firstDataRow) {
      sheet.views = [
        { state: "frozen", xSplit: 3, ySplit: 6, topLeftCell: "D7", activeCell: "D7" },
      ];
    }
  }

  const totals = rows.reduce(
    (acc, data) => {
      acc.total += 1;
      if (normalizeStatus(data.statusPembayaran) === "Terverifikasi") {
        acc.verified += 1;
        acc.verifiedNominal += currencyNumber(data.nominalPembayaran);
      }
      acc.totalNominal += currencyNumber(data.nominalPembayaran);
      return acc;
    },
    { total: 0, verified: 0, verifiedNominal: 0, totalNominal: 0 }
  );

  let rowNumber = lastDataRow + 2;
  const labelStart = Math.max(1, columns.length - 4);
  const labelEnd = Math.max(labelStart, columns.length - 1);
  const valueCol = columns.length;
  const totalLines = [
    ["Jumlah Pendaftar", totals.total, "0"],
    ["Pembayaran Terverifikasi", totals.verified, "0"],
    ["Total Nominal Terverifikasi", totals.verifiedNominal, '"Rp" #,##0'],
    ["Total Nominal Semua Status", totals.totalNominal, '"Rp" #,##0'],
  ];
  totalLines.forEach(([label, value, numFmt], index) => {
    const row = sheet.getRow(rowNumber + index);
    if (labelEnd > labelStart) {
      sheet.mergeCells(rowNumber + index, labelStart, rowNumber + index, labelEnd);
    }
    const labelCell = row.getCell(labelStart);
    labelCell.value = label;
    labelCell.font = { name: FONT, size: 10, bold: true, color: { argb: COLORS.ink } };
    labelCell.alignment = { vertical: "middle", horizontal: "right" };
    const valueCell = row.getCell(valueCol);
    valueCell.value = value;
    valueCell.font = { name: FONT, size: 10, bold: true, color: { argb: COLORS.ink } };
    valueCell.alignment = { vertical: "middle", horizontal: "left" };
    valueCell.numFmt = numFmt;
    if (index === 0) {
      for (let col = labelStart; col <= valueCol; col++) {
        row.getCell(col).border = {
          top: { style: "double", color: { argb: COLORS.accent } },
        };
      }
    }
  });

  sheet.headerFooter = {
    oddHeader: '&L&"Calibri,Bold"IMDKOM YOGYAKARTA&R&"Calibri"Laporan Registrasi',
    oddFooter:
      '&L&"Calibri"Dicetak &D &T WIB&R&"Calibri"Halaman &P dari &N',
  };

  return sheet;
}

function buildSummarySheet(workbook, { rows, subtitle }) {
  const columns = [
    { header: "Program", width: 38 },
    { header: "Jumlah Pendaftar", width: 17 },
    { header: "Terverifikasi", width: 14 },
    { header: "Menunggu", width: 12 },
    { header: "Nominal Terverifikasi", width: 20 },
    { header: "Total Nominal", width: 18 },
  ];
  const sheet = workbook.addWorksheet("Ringkasan", {
    views: [{ state: "frozen", ySplit: 5, topLeftCell: "A6", activeCell: "A6" }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      horizontalCentered: true,
    },
  });
  sheet.columns = columns.map((column) => ({ width: column.width }));
  sheet.properties.defaultRowHeight = 18;

  applyTitle(sheet, columns.length, [
    { text: "IMDKOM YOGYAKARTA", size: 16, bold: true, color: COLORS.ink, height: 26 },
    { text: "Ringkasan Pendaftaran per Program", size: 12, bold: true, color: COLORS.ink },
    { text: subtitle, size: 10, color: COLORS.muted, height: 20 },
    { text: "", size: 8, height: 6 },
  ]);
  applyHeader(sheet, columns, 5);

  const grouped = summarizeByProgram(rows);
  let rowNumber = 6;
  grouped.forEach((item, index) => {
    const row = sheet.getRow(rowNumber++);
    const values = [
      item.programName,
      item.total,
      item.verified,
      item.waiting,
      item.verifiedNominal,
      item.totalNominal,
    ];
    values.forEach((value, colIndex) => {
      const cell = row.getCell(colIndex + 1);
      cell.value = value;
      cell.font = { name: FONT, size: 10, color: { argb: COLORS.text } };
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: "middle",
        horizontal: colIndex === 0 ? "left" : colIndex === 4 || colIndex === 5 ? "right" : "center",
        wrapText: colIndex === 0,
      };
      if (index % 2 === 1) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.zebra } };
      }
      if (colIndex >= 4) cell.numFmt = '"Rp" #,##0';
      else if (colIndex >= 1) cell.numFmt = "0";
    });
    row.height = 20;
  });

  const totals = grouped.reduce(
    (acc, item) => {
      acc.total += item.total;
      acc.verified += item.verified;
      acc.waiting += item.waiting;
      acc.verifiedNominal += item.verifiedNominal;
      acc.totalNominal += item.totalNominal;
      return acc;
    },
    { total: 0, verified: 0, waiting: 0, verifiedNominal: 0, totalNominal: 0 }
  );
  const totalRow = sheet.getRow(rowNumber);
  [
    "TOTAL",
    totals.total,
    totals.verified,
    totals.waiting,
    totals.verifiedNominal,
    totals.totalNominal,
  ].forEach((value, colIndex) => {
    const cell = totalRow.getCell(colIndex + 1);
    cell.value = value;
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: COLORS.ink } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDF2F8" } };
    cell.border = {
      top: { style: "double", color: { argb: COLORS.accent } },
      bottom: { style: "thin", color: { argb: COLORS.line } },
      left: { style: "thin", color: { argb: COLORS.line } },
      right: { style: "thin", color: { argb: COLORS.line } },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: colIndex === 0 ? "left" : colIndex >= 4 ? "right" : "center",
    };
    if (colIndex >= 4) cell.numFmt = '"Rp" #,##0';
    else if (colIndex >= 1) cell.numFmt = "0";
  });
  totalRow.height = 22;

  if (grouped.length) {
    sheet.autoFilter = {
      from: { row: 5, column: 1 },
      to: { row: 5 + grouped.length, column: columns.length },
    };
  }

  return sheet;
}

export function buildExportSubtitle({ startDate, endDate, programLabel, statusLabel }) {
  const parts = [`Periode: ${fmtDateID(startDate)} – ${fmtDateID(endDate)} (WIB)`];
  parts.push(`Program: ${programLabel || "Semua Program"}`);
  if (statusLabel) parts.push(`Status: ${statusLabel}`);
  return parts.join("  ·  ");
}

export async function createRegistrationWorkbook({
  rows,
  startDate,
  endDate,
  programLabel = "Semua Program",
  statusLabel = "",
}) {
  const mod = await import("exceljs/dist/exceljs.min.js");
  const ExcelJS = mod.default || mod;
  if (!ExcelJS || typeof ExcelJS.Workbook !== "function") {
    throw new Error("Gagal memuat pustaka Excel.");
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "IMDKOM Console";
  workbook.lastModifiedBy = "IMDKOM Console";
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.title = "Laporan Registrasi IMDKOM";
  workbook.subject = `Registrasi ${startDate} sampai ${endDate}`;

  const subtitle = buildExportSubtitle({ startDate, endDate, programLabel, statusLabel });

  buildTableSheet(workbook, {
    name: "Registrasi",
    columns: SUMMARY_COLUMNS,
    rows,
    valuesFor: toSummaryValues,
    subtitle,
  });
  buildTableSheet(workbook, {
    name: "Detail",
    columns: DETAIL_COLUMNS,
    rows,
    valuesFor: toDetailValues,
    subtitle,
  });
  buildSummarySheet(workbook, { rows, subtitle });

  return workbook;
}

export function buildExportFilename(startDate, endDate) {
  return `Laporan-Registrasi-IMDKOM_${startDate}_sd_${endDate}.xlsx`;
}

export async function exportRegistrationsToExcel(options) {
  const workbook = await createRegistrationWorkbook(options);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = buildExportFilename(options.startDate, options.endDate);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return link.download;
}
