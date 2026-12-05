import { escapeHtml } from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";

const LABELS = {
  "landing-page": "Landing Page",
  programs: "Daftar Program",
  "program-submissions": "Review Usulan",
  tentors: "Tentor",
  services: "Computer Service",
  "pc-components": "PC Components",
  pricelists: "Pricelist",
  documentations: "Dokumentasi",
  testimonials: "Testimoni",
  faq: "FAQ",
  consultations: "Konsultasi",
  jobs: "Karir",
  settings: "Pengaturan",
};

export default {
  key: "soon",
  render(ctx) {
    const key = ctx.params?.key || "";
    const label = LABELS[key] || "Halaman ini";
    return {
      crumbs: label,
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Dalam Pengerjaan</p>
            <h1>${escapeHtml(label)}</h1>
            <p>Halaman ini belum dimigrasikan ke console baru.</p>
          </div>
        </div>
        <div class="empty" style="padding:64px 24px;">
          <div class="empty-icon"><i data-lucide="hammer"></i></div>
          <strong>${escapeHtml(label)} segera hadir</strong>
          <p>Migrasi dilakukan bertahap. Untuk sementara, modul lama masih tersedia di admin versi sebelumnya.</p>
          <a class="btn btn-secondary" href="#/dashboard" style="margin-top:12px;">
            <i data-lucide="layout-dashboard"></i> Kembali ke Dashboard
          </a>
        </div>`,
    };
  },
  mount() {
    refreshIcons();
  },
};
