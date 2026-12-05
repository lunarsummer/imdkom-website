import { fetchCollection, updateDocument, nowISO } from "../lib/db.js";
import { escapeHtml, fmtDateTime, fmtDateID } from "../lib/format.js";
import { go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction, promptAction, openModal } from "../components/modal.js";
import { optimizeCloudinaryUrl } from "../lib/cloudinary.js";
import { auth } from "../lib/firebase.js";

const STATUS = {
  draft: { label: "Draft", cls: "stamp-gray" },
  pending_review: { label: "Menunggu", cls: "stamp-wait" },
  approved: { label: "Disetujui", cls: "stamp-info" },
  rejected: { label: "Ditolak", cls: "stamp-danger" },
  published: { label: "Tayang", cls: "stamp-ok" },
};

function statusOf(item) {
  return STATUS[item.status] || { label: item.status || "-", cls: "stamp-gray" };
}

function row(item) {
  const st = statusOf(item);
  return `
    <tr>
      <td data-label="Program">
        <span class="cell-strong">${escapeHtml(item.judul || "-")}</span>
        ${item.level ? `<span class="cell-sub">${escapeHtml(item.level)}</span>` : ""}
      </td>
      <td data-label="Tentor">${escapeHtml(item.tentorNama || "-")}</td>
      <td data-label="Diajukan">${escapeHtml(fmtDateTime(item.submittedAt || item.createdAt))}</td>
      <td data-label="Status"><span class="stamp ${st.cls}">${escapeHtml(st.label)}</span></td>
      <td data-label="Aksi">
        <div class="row-actions" style="justify-content:flex-end;gap:4px;">
          <button class="btn btn-secondary" type="button" data-detail="${escapeHtml(item.id)}"><i data-lucide="eye"></i> Detail</button>
          ${item.status === "pending_review" ? `<button class="btn btn-primary" type="button" data-approve="${escapeHtml(item.id)}"><i data-lucide="check"></i> Setujui</button>` : ""}
          ${item.status === "approved" ? `<a class="btn btn-primary" href="#/programs/new?submissionId=${encodeURIComponent(item.id)}"><i data-lucide="book-open"></i> Buat Program</a>` : ""}
        </div>
      </td>
    </tr>`;
}

function detailBody(item) {
  const st = statusOf(item);
  const list = (values, icon) =>
    Array.isArray(values) && values.length
      ? `<ul style="margin:6px 0 0;padding-left:18px;font-size:12px;color:var(--muted);line-height:1.7;">${values.map((v) => `<li>${escapeHtml(v)}</li>`).join("")}</ul>`
      : `<p style="margin:6px 0 0;font-size:11.5px;color:var(--faint);">Tidak ada data.</p>`;
  return `
    <div class="stack" style="gap:14px;">
      ${item.thumbnailUrl ? `<img src="${escapeHtml(optimizeCloudinaryUrl(item.thumbnailUrl, { width: 600 }))}" alt="" style="width:100%;max-height:220px;object-fit:cover;border-radius:8px;border:1px solid var(--line);" />` : ""}
      <div class="media-meta">
        <span class="stamp ${st.cls}">${escapeHtml(st.label)}</span>
        <span class="mono" style="color:var(--faint);">${escapeHtml(item.tentorNama || "-")}</span>
      </div>
      <div>
        <h3 style="margin:0;font-size:16px;font-weight:700;">${escapeHtml(item.judul || "-")}</h3>
        <p style="margin:4px 0 0;font-size:10.5px;color:var(--faint);">${escapeHtml(fmtDateID(item.submittedAt || item.createdAt))}${item.level ? ` · ${escapeHtml(item.level)}` : ""}</p>
      </div>
      <div>
        <p class="eyebrow" style="margin-bottom:4px;">Deskripsi Singkat</p>
        <p style="margin:0;font-size:12px;color:var(--muted);line-height:1.6;">${escapeHtml(item.deskripsiSingkat || "-")}</p>
      </div>
      <div>
        <p class="eyebrow" style="margin-bottom:4px;">Deskripsi</p>
        <p style="margin:0;font-size:12px;color:var(--muted);line-height:1.6;white-space:pre-wrap;">${escapeHtml(item.deskripsi || "-")}</p>
      </div>
      <div><p class="eyebrow" style="margin-bottom:2px;">Materi</p>${list(item.materi)}</div>
      <div><p class="eyebrow" style="margin-bottom:2px;">Benefit</p>${list(item.benefit)}</div>
      ${item.modulUrl ? `<div><p class="eyebrow" style="margin-bottom:4px;">Modul</p><a class="btn btn-secondary" href="${escapeHtml(item.modulUrl)}" target="_blank" rel="noopener"><i data-lucide="download"></i> ${escapeHtml(item.modulFileName || "Download modul")}</a></div>` : ""}
      ${item.adminNotes ? `<div class="auth-error" style="margin:0;">Catatan: ${escapeHtml(item.adminNotes)}</div>` : ""}
      ${item.status === "pending_review" ? `<div style="display:flex;gap:8px;justify-content:flex-end;border-top:1px solid var(--line);padding-top:14px;">
        <button class="btn btn-danger" type="button" data-reject="${escapeHtml(item.id)}"><i data-lucide="x"></i> Tolak</button>
        <button class="btn btn-primary" type="button" data-approve="${escapeHtml(item.id)}"><i data-lucide="check"></i> Setujui</button>
      </div>` : ""}
    </div>`;
}

export default {
  key: "program-submissions",
  render() {
    return {
      crumbs: "Review Usulan",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Kursus</p>
            <h1>Review Usulan Program</h1>
            <p>Usulan program dari tentor yang menunggu persetujuan.</p>
          </div>
        </div>
        <div class="tray" style="grid-template-columns:repeat(4,minmax(0,1fr));">
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Total</span><span class="tray-icon"><i data-lucide="inbox"></i></span></div><div class="tray-value" id="sTotal">--</div><div class="tray-foot"><span>Semua usulan</span></div></div>
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Menunggu</span><span class="tray-icon"><i data-lucide="clock"></i></span></div><div class="tray-value" id="sPending">--</div><div class="tray-foot"><span>Perlu ditinjau</span></div></div>
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Disetujui</span><span class="tray-icon"><i data-lucide="check"></i></span></div><div class="tray-value" id="sApproved">--</div><div class="tray-foot"><span>Siap dipublikasi</span></div></div>
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Tayang</span><span class="tray-icon"><i data-lucide="book-open"></i></span></div><div class="tray-value" id="sPublished">--</div><div class="tray-foot"><span>Sudah jadi program</span></div></div>
        </div>
        <div class="toolbar">
          <select class="select" id="statusFilter">
            <option value="pending_review">Menunggu</option>
            <option value="approved">Disetujui</option>
            <option value="published">Tayang</option>
            <option value="rejected">Ditolak</option>
            <option value="all">Semua</option>
          </select>
          <button class="btn btn-secondary" id="refreshBtn"><i data-lucide="refresh-cw"></i> Muat Ulang</button>
          <p class="list-meta" id="subMeta">Memuat…</p>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Program</th><th>Tentor</th><th>Diajukan</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="subBody"><tr><td colspan="5" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("subBody");
    const filter = document.getElementById("statusFilter");
    const meta = document.getElementById("subMeta");
    let rows = [];

    const paint = () => {
      const status = filter.value;
      const list = (status === "all" ? rows : rows.filter((r) => r.status === status)).sort(
        (a, b) => new Date(b.updatedAt || b.submittedAt || 0) - new Date(a.updatedAt || a.submittedAt || 0)
      );
      body.innerHTML = list.length
        ? list.map(row).join("")
        : `<tr><td colspan="5"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="file-check"></i></div><strong>Tidak ada usulan</strong><p>Tidak ada usulan dengan status ini.</p></div></td></tr>`;
      meta.textContent = `Menampilkan ${list.length} dari ${rows.length} usulan`;
      const counts = {
        total: rows.length,
        pending: rows.filter((r) => r.status === "pending_review").length,
        approved: rows.filter((r) => r.status === "approved").length,
        published: rows.filter((r) => r.status === "published").length,
      };
      document.getElementById("sTotal").textContent = counts.total;
      document.getElementById("sPending").textContent = counts.pending;
      document.getElementById("sApproved").textContent = counts.approved;
      document.getElementById("sPublished").textContent = counts.published;
      refreshIcons();
    };

    const approve = async (id) => {
      const ok = await confirmAction({
        title: "Setujui usulan",
        message: "Usulan akan ditandai disetujui dan diarahkan ke form pembuatan program.",
        confirmLabel: "Setujui",
        danger: false,
      });
      if (!ok) return;
      try {
        await updateDocument("programSubmissions", id, {
          status: "approved",
          approvedAt: nowISO(),
          approvedBy: auth.currentUser?.uid || "",
          updatedAt: nowISO(),
        });
        toast("Usulan disetujui");
        go(`#/programs/new?submissionId=${encodeURIComponent(id)}`);
      } catch (error) {
        console.error(error);
        toast("Gagal menyetujui", "err");
      }
    };

    const reject = async (id) => {
      const reason = await promptAction({
        title: "Tolak usulan",
        label: "Alasan penolakan *",
        placeholder: "Jelaskan alasan agar tentor bisa memperbaiki.",
        confirmLabel: "Tolak Usulan",
        required: true,
      });
      if (reason === null) return;
      try {
        await updateDocument("programSubmissions", id, {
          status: "rejected",
          adminNotes: reason,
          rejectedAt: nowISO(),
          rejectedBy: auth.currentUser?.uid || "",
          updatedAt: nowISO(),
        });
        toast("Usulan ditolak");
        rows = await fetchCollection("programSubmissions");
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menolak", "err");
      }
    };

    const openDetail = (id) => {
      const item = rows.find((r) => r.id === id);
      if (!item) return;
      const el = openModal({
        title: "Detail Usulan",
        body: detailBody(item),
        footer: `<button class="btn btn-secondary" data-modal-close type="button">Tutup</button>`,
      });
      el.querySelectorAll("[data-approve]").forEach((btn) =>
        btn.addEventListener("click", () => {
          el.querySelector("[data-modal-close]")?.click();
          approve(btn.dataset.approve);
        })
      );
      el.querySelectorAll("[data-reject]").forEach((btn) =>
        btn.addEventListener("click", () => {
          el.querySelector("[data-modal-close]")?.click();
          reject(btn.dataset.reject);
        })
      );
    };

    body.addEventListener("click", (event) => {
      const detail = event.target.closest("[data-detail]");
      if (detail) return openDetail(detail.dataset.detail);
      const approveBtn = event.target.closest("[data-approve]");
      if (approveBtn) return approve(approveBtn.dataset.approve);
    });

    filter.addEventListener("change", paint);
    document.getElementById("refreshBtn").addEventListener("click", async () => {
      rows = await fetchCollection("programSubmissions");
      paint();
    });

    try {
      rows = await fetchCollection("programSubmissions");
      paint();
    } catch (error) {
      console.error(error);
      body.innerHTML = `<tr><td colspan="5"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div></td></tr>`;
      refreshIcons();
    }
  },
};
