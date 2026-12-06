export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeAttr(value) {
  return escapeHtml(value);
}

export function fmtDateTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function fmtDateID(iso) {
  if (!iso) return "-";
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const months = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  if (!m) return String(iso);
  return `${parseInt(m[3], 10)} ${months[parseInt(m[2], 10) - 1] || m[2]} ${m[1]}`;
}

export function formatRupiah(value) {
  const digits = String(value ?? "").replace(/[^0-9]/g, "");
  if (!digits) return "-";
  const num = Number(digits);
  if (!num) return "-";
  return "Rp " + num.toLocaleString("id-ID");
}

export function toWaLink(raw) {
  const d = String(raw || "").replace(/[^0-9]/g, "");
  if (!d) return "https://wa.me/";
  if (d.startsWith("0")) return "https://wa.me/62" + d.slice(1);
  return "https://wa.me/" + d;
}

export function initials(name) {
  const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function debounce(fn, ms = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

export function paymentMethodLabel(d) {
  const channel =
    d.paymentChannel || d.channel || d.dokuChannel || d.paymentMethod || "";
  if (channel && typeof channel === "string") return channel;
  const legacy = String(d.metodePembayaran || "").trim();
  if (legacy && legacy.toLowerCase() !== "snap" && legacy.toLowerCase() !== "doku") {
    return legacy;
  }
  return "DOKU Checkout";
}
