import { fetchCollection, deleteDocument, serviceLabel } from "../lib/db.js";
import { escapeHtml, fmtDateTime, toWaLink } from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";

export default {
  key: "consultations",
  render() {
    return {
      crumbs: "Konsultasi",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1>Konsultasi</h1>
            <p>Permintaan konsultasi service dari formulir publik.</p>
          </div>
          <div class="page-actions">
            <button class="btn btn-secondary" id="refreshBtn"><i data-lucide="refresh-cw"></i> Muat Ulang</button>
          </div>
        </div>
        <div id="consultGrid" class="card-grid"></div>`,
    };
  },
  async mount() {
    refreshIcons();
    const grid = document.getElementById("consultGrid");
    const refresh = document.getElementById("refreshBtn");

    const load = async () => {
      grid.innerHTML = Array.from({ length: 3 })
        .map(() => `<div class="skeleton" style="height:200px;border-radius:10px;"></div>`)
        .join("");
      try {
        const rows = (await fetchCollection("consultations")).sort(
          (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
        );
        grid.innerHTML = rows.length
          ? rows
              .map((item) => {
                const wa = toWaLink(item.whatsapp);
                const valid = String(item.whatsapp || "").replace(/[^0-9]/g, "").length >= 9;
                return `
                  <article class="media-card">
                    <div class="media-card-body">
                      <div class="media-meta">
                        <span class="stamp stamp-info">${escapeHtml(serviceLabel(item.serviceSlug))}</span>
                        <span class="mono" style="color:var(--faint);margin-left:auto;">${escapeHtml(fmtDateTime(item.createdAt))}</span>
                      </div>
                      <h3>${escapeHtml(item.nama || "-")}</h3>
                      <p style="-webkit-line-clamp:1;color:var(--faint);">${escapeHtml(item.device || "Perangkat belum diisi")}</p>
                      <p style="-webkit-line-clamp:3;">${escapeHtml(item.masalah || "-")}</p>
                      <div class="media-foot">
                        <span class="mono" style="color:var(--faint);">${escapeHtml(item.whatsapp || "-")}</span>
                        <div class="row-actions">
                          ${valid ? `<a class="icon-btn" href="${wa}" target="_blank" rel="noopener" title="Balas via WhatsApp"><i data-lucide="message-circle"></i></a>` : `<span class="stamp stamp-gray">WA tidak valid</span>`}
                          <button class="icon-btn danger" type="button" data-del="${escapeHtml(item.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
                        </div>
                      </div>
                    </div>
                  </article>`;
              })
              .join("")
          : `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="inbox"></i></div><strong>Belum ada konsultasi</strong><p>Permintaan baru akan muncul di sini.</p></div>`;
      } catch (error) {
        console.error(error);
        grid.innerHTML = `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div>`;
      }
      refreshIcons();
    };

    grid.addEventListener("click", async (event) => {
      const btn = event.target.closest("[data-del]");
      if (!btn) return;
      const ok = await confirmAction({
        title: "Hapus konsultasi",
        message: "Permintaan konsultasi ini akan dihapus permanen.",
      });
      if (!ok) return;
      try {
        await deleteDocument("consultations", btn.dataset.del);
        toast("Konsultasi dihapus");
        load();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    refresh.addEventListener("click", load);
    load();
  },
};
