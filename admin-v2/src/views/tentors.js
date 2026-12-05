import { fetchCollection, updateDocument, nowISO } from "../lib/db.js";
import { escapeHtml, fmtDateTime, fmtDateID, toWaLink, initials } from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction, promptAction, openModal } from "../components/modal.js";
import { optimizeCloudinaryUrl } from "../lib/cloudinary.js";

const STATUS = {
  active: { label: "Aktif", cls: "stamp-ok" },
  pending: { label: "Menunggu", cls: "stamp-wait" },
  rejected: { label: "Nonaktif", cls: "stamp-danger" },
};

function statusOf(user) {
  return STATUS[user.status] || { label: user.status || "-", cls: "stamp-gray" };
}

function avatar(user, size = 38) {
  if (user.foto) {
    return `<img src="${escapeHtml(optimizeCloudinaryUrl(user.foto, { width: size * 2, height: size * 2 }))}" alt="" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;border:1px solid var(--line);flex:0 0 auto;" />`;
  }
  return `<span class="queue-avatar" style="width:${size}px;height:${size}px;flex:0 0 auto;">${escapeHtml(initials(user.nama))}</span>`;
}

function row(user) {
  const st = statusOf(user);
  return `
    <tr>
      <td data-label="Nama">
        <div style="display:flex;align-items:center;gap:10px;">
          ${avatar(user)}
          <div><span class="cell-strong">${escapeHtml(user.nama || "-")}</span><span class="cell-sub">${escapeHtml(user.email || "-")}</span></div>
        </div>
      </td>
      <td data-label="Keahlian">${(Array.isArray(user.keahlian) ? user.keahlian : []).slice(0, 3).map((k) => `<span class="stamp stamp-gray" style="margin:1px;">${escapeHtml(k)}</span>`).join("") || "-"}</td>
      <td data-label="Terdaftar">${escapeHtml(fmtDateID(user.createdAt))}</td>
      <td data-label="Status"><span class="stamp ${st.cls}">${escapeHtml(st.label)}</span></td>
      <td data-label="Aksi">
        <div class="row-actions" style="gap:4px;justify-content:flex-end;">
          <button class="btn btn-secondary" type="button" data-detail="${escapeHtml(user.id)}"><i data-lucide="eye"></i> Detail</button>
          ${user.status === "pending" ? `<button class="btn btn-primary" type="button" data-approve="${escapeHtml(user.id)}"><i data-lucide="check"></i> Acc</button>` : ""}
          ${user.status === "active" ? `<button class="btn btn-danger" type="button" data-reject="${escapeHtml(user.id)}"><i data-lucide="user-x"></i> Nonaktifkan</button>` : ""}
        </div>
      </td>
    </tr>`;
}

function detailBody(user, schedules) {
  const st = statusOf(user);
  const list = schedules.length
    ? schedules
        .map(
          (s) => `<div style="border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;gap:10px;">
              <strong style="font-size:12px;">${escapeHtml(s.pesertaNama || "-")}</strong>
              <span class="stamp stamp-gray">${escapeHtml(s.kelas || "-")}</span>
            </div>
            <p style="margin:4px 0 0;font-size:10.5px;color:var(--muted);">${escapeHtml(s.programNama || "-")} · ${Array.isArray(s.sesi) ? s.sesi.length : 0} sesi${s.penilaian?.rataRata ? ` · Nilai ${escapeHtml(s.penilaian.rataRata)}` : ""}</p>
          </div>`
        )
        .join("")
    : `<p style="margin:0;font-size:11.5px;color:var(--faint);">Belum ada jadwal peserta.</p>`;

  return `
    <div class="stack" style="gap:14px;">
      <div style="display:flex;align-items:center;gap:12px;">
        ${avatar(user, 54)}
        <div>
          <h3 style="margin:0;font-size:15px;font-weight:700;">${escapeHtml(user.nama || "-")}</h3>
          <p style="margin:3px 0 0;font-size:11px;color:var(--muted);">${escapeHtml(user.email || "-")}</p>
          <div class="media-meta" style="margin-top:6px;"><span class="stamp ${st.cls}">${escapeHtml(st.label)}</span></div>
        </div>
      </div>
      <div class="form-grid">
        <div><p class="eyebrow" style="margin-bottom:3px;">WhatsApp</p><p style="margin:0;font-size:12px;">${user.whatsapp ? `<a class="text-link" href="${toWaLink(user.whatsapp)}" target="_blank" rel="noopener">${escapeHtml(user.whatsapp)}</a>` : "-"}</p></div>
        <div><p class="eyebrow" style="margin-bottom:3px;">Terdaftar</p><p style="margin:0;font-size:12px;">${escapeHtml(fmtDateTime(user.createdAt))}</p></div>
      </div>
      <div><p class="eyebrow" style="margin-bottom:4px;">Keahlian</p><div class="media-meta">${(Array.isArray(user.keahlian) ? user.keahlian : []).map((k) => `<span class="stamp stamp-gray">${escapeHtml(k)}</span>`).join("") || "-"}</div></div>
      <div><p class="eyebrow" style="margin-bottom:4px;">Bio</p><p style="margin:0;font-size:12px;color:var(--muted);line-height:1.6;white-space:pre-wrap;">${escapeHtml(user.bio || "-")}</p></div>
      <div><p class="eyebrow" style="margin-bottom:6px;">Jadwal Peserta</p>${list}</div>
      ${user.rejectReason ? `<div class="auth-error" style="margin:0;">Alasan nonaktif: ${escapeHtml(user.rejectReason)}</div>` : ""}
      <div style="display:flex;gap:8px;justify-content:flex-end;border-top:1px solid var(--line);padding-top:14px;">
        ${user.status === "pending" ? `<button class="btn btn-primary" type="button" data-approve="${escapeHtml(user.id)}"><i data-lucide="check"></i> Aktifkan</button>` : ""}
        ${user.status === "active" ? `<button class="btn btn-danger" type="button" data-reject="${escapeHtml(user.id)}"><i data-lucide="user-x"></i> Nonaktifkan</button>` : ""}
        <button class="btn btn-secondary" data-modal-close type="button">Tutup</button>
      </div>
    </div>`;
}

export default {
  key: "tentors",
  render() {
    return {
      crumbs: "Tentor",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Kursus</p>
            <h1>Tentor</h1>
            <p>Kelola akun tentor dan persetujuan pendaftaran.</p>
          </div>
        </div>
        <div class="tray" style="grid-template-columns:repeat(3,minmax(0,1fr));">
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Total Tentor</span><span class="tray-icon"><i data-lucide="graduation-cap"></i></span></div><div class="tray-value" id="tTotal">--</div><div class="tray-foot"><span>Seluruh akun</span></div></div>
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Menunggu Acc</span><span class="tray-icon"><i data-lucide="clock"></i></span></div><div class="tray-value" id="tPending">--</div><div class="tray-foot"><span>Perlu ditinjau</span></div></div>
          <div class="tray-card"><div class="tray-top"><span class="tray-label">Aktif</span><span class="tray-icon"><i data-lucide="check"></i></span></div><div class="tray-value" id="tActive">--</div><div class="tray-foot"><span>Siap mengajar</span></div></div>
        </div>
        <div class="toolbar">
          <select class="select" id="statusFilter">
            <option value="active">Aktif</option>
            <option value="pending">Menunggu</option>
            <option value="rejected">Nonaktif</option>
            <option value="all">Semua</option>
          </select>
          <button class="btn btn-secondary" id="refreshBtn"><i data-lucide="refresh-cw"></i> Muat Ulang</button>
          <p class="list-meta" id="tentorMeta">Memuat…</p>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Nama</th><th>Keahlian</th><th>Terdaftar</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="tentorBody"><tr><td colspan="5" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("tentorBody");
    const filter = document.getElementById("statusFilter");
    const meta = document.getElementById("tentorMeta");
    let users = [];
    let schedules = [];

    const paint = () => {
      const status = filter.value;
      const list = (status === "all" ? users : users.filter((u) => u.status === status)).sort(
        (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
      );
      body.innerHTML = list.length
        ? list.map(row).join("")
        : `<tr><td colspan="5"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="graduation-cap"></i></div><strong>Tidak ada tentor</strong><p>Tidak ada akun dengan status ini.</p></div></td></tr>`;
      meta.textContent = `${list.length} tentor`;
      document.getElementById("tTotal").textContent = users.length;
      document.getElementById("tPending").textContent = users.filter((u) => u.status === "pending").length;
      document.getElementById("tActive").textContent = users.filter((u) => u.status === "active").length;
      refreshIcons();
    };

    const approve = async (id) => {
      const ok = await confirmAction({
        title: "Aktifkan tentor",
        message: "Tentor akan dapat mengakses portal dan mengajar.",
        confirmLabel: "Aktifkan",
        danger: false,
      });
      if (!ok) return;
      try {
        await updateDocument("users", id, {
          status: "active",
          updatedAt: nowISO(),
          approvedAt: nowISO(),
        });
        toast("Tentor diaktifkan");
        users = users.map((u) => (u.id === id ? { ...u, status: "active" } : u));
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal mengaktifkan", "err");
      }
    };

    const reject = async (id) => {
      const reason = await promptAction({
        title: "Nonaktifkan tentor",
        label: "Alasan (opsional)",
        placeholder: "Alasan penonaktifan…",
        confirmLabel: "Nonaktifkan",
      });
      if (reason === null) return;
      try {
        await updateDocument("users", id, {
          status: "rejected",
          updatedAt: nowISO(),
          rejectedAt: nowISO(),
          ...(reason ? { rejectReason: reason } : {}),
        });
        toast("Tentor dinonaktifkan");
        users = users.map((u) => (u.id === id ? { ...u, status: "rejected", rejectReason: reason } : u));
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menonaktifkan", "err");
      }
    };

    const openDetail = (id) => {
      const user = users.find((u) => u.id === id);
      if (!user) return;
      const own = schedules.filter((s) => s.tentorId === id);
      const el = openModal({
        title: "Detail Tentor",
        body: detailBody(user, own),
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
      const rejectBtn = event.target.closest("[data-reject]");
      if (rejectBtn) return reject(rejectBtn.dataset.reject);
    });

    filter.addEventListener("change", paint);
    document.getElementById("refreshBtn").addEventListener("click", async () => {
      await load();
    });

    const load = async () => {
      try {
        const [allUsers, allSchedules] = await Promise.all([
          fetchCollection("users"),
          fetchCollection("schedules"),
        ]);
        users = allUsers.filter((u) => u.role === "tentor");
        schedules = allSchedules;
        paint();
      } catch (error) {
        console.error(error);
        body.innerHTML = `<tr><td colspan="5"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div></td></tr>`;
        refreshIcons();
      }
    };

    await load();
  },
};
