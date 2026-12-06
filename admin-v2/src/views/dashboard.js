import {
  db,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
} from "../lib/firebase.js";
import { escapeHtml, fmtDateTime, initials } from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";

function trayCard(id, label, icon) {
  return `
    <div class="tray-card">
      <div class="tray-top">
        <span class="tray-label">${label}</span>
        <span class="tray-icon"><i data-lucide="${icon}"></i></span>
      </div>
      <div class="tray-value skeleton" id="${id}" style="color:transparent;border-radius:6px;min-height:38px;">00</div>
      <div class="tray-foot" id="${id}Foot"><span>Memuat</span></div>
    </div>`;
}

function setStat(id, value, foot) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove("skeleton");
    el.style.color = "";
    el.style.minHeight = "";
    el.textContent = value;
  }
  const footEl = document.getElementById(id + "Foot");
  if (footEl && foot) footEl.innerHTML = foot;
}

function skeletonRows(n = 5) {
  return Array.from({ length: n })
    .map(() => `<div class="skeleton skel-row" style="margin:10px 18px;"></div>`)
    .join("");
}

export default {
  key: "dashboard",
  render() {
    return {
      crumbs: "Dashboard",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Ringkasan</p>
            <h1>Dashboard</h1>
            <p>Pantau aktivitas pendaftaran dan konten IMDKOM hari ini.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-secondary" href="#/registrations">
              <i data-lucide="user-plus"></i> Lihat Registrasi
            </a>
          </div>
        </div>

        <div class="tray">
          ${trayCard("statRegistrations", "Pendaftar", "users")}
          ${trayCard("statPrograms", "Program Aktif", "book-open")}
          ${trayCard("statServices", "Layanan Aktif", "wrench")}
          ${trayCard("statPricelists", "Pricelist", "tag")}
        </div>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-head">
              <div>
                <h2>Pendaftar terbaru</h2>
                <p>Enam pendaftaran paling baru masuk.</p>
              </div>
              <a class="text-link" href="#/registrations">Semua <i data-lucide="arrow-right"></i></a>
            </div>
            <div id="recentList" style="padding:8px 0;">
              ${skeletonRows(5)}
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div>
                <h2>Ringkasan konten</h2>
                <p>Data pendukung di luar kursus.</p>
              </div>
            </div>
            <div class="panel-body">
              <div style="display:flex;flex-direction:column;gap:2px;">
                ${[
                  ["statPc", "PC Components", "cpu"],
                  ["statConsult", "Konsultasi", "inbox"],
                  ["statTentors", "Tentor", "graduation-cap"],
                  ["statTestimonials", "Testimoni", "message-square"],
                ]
                  .map(
                    ([id, label, icon]) => `
                  <div style="display:flex;align-items:center;gap:11px;padding:11px 0;border-bottom:1px solid var(--line);">
                    <span class="tray-icon" style="width:30px;height:30px;"><i data-lucide="${icon}"></i></span>
                    <span style="flex:1;font-size:12px;font-weight:500;">${label}</span>
                    <span class="skeleton" id="${id}" style="min-width:26px;height:16px;border-radius:5px;"></span>
                  </div>`
                  )
                  .join("")}
              </div>
              <a class="btn btn-secondary btn-block" href="#/payment-settings" style="margin-top:14px;">
                <i data-lucide="credit-card"></i> Metode Pembayaran
              </a>
            </div>
          </section>
        </div>`,
    };
  },

  async mount() {
    refreshIcons();

    try {
      const [regSnap, progSnap, servSnap, priceSnap, pcSnap, consultSnap, tentorSnap, testiSnap] =
        await Promise.all([
          getDocs(collection(db, "registrations")),
          getDocs(query(collection(db, "programs"), where("aktif", "==", true))),
          getDocs(query(collection(db, "services"), where("aktif", "==", true))),
          getDocs(collection(db, "pricelists")),
          getDocs(collection(db, "pc_components")),
          getDocs(collection(db, "consultations")),
          getDocs(query(collection(db, "users"), where("role", "==", "tentor"))),
          getDocs(collection(db, "testimonials")),
        ]);

      const regs = regSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const pending = regs.filter(
        (r) =>
          String(r.statusPembayaran || "") !== "Terverifikasi" ||
          String(r.statusVerifikasiData || "") !== "Terverifikasi"
      ).length;

      setStat(
        "statRegistrations",
        regs.length,
        `<span class="up">${pending}</span><span>perlu ditinjau</span>`
      );
      setStat("statPrograms", progSnap.size, `<span>Program aktif</span><span>kursus</span>`);
      setStat("statServices", servSnap.size, `<span>Layanan aktif</span><span>servis</span>`);
      setStat("statPricelists", priceSnap.size, `<span>Item harga</span><span>pricelist</span>`);

      const setSmall = (id, size) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.remove("skeleton");
        el.removeAttribute("style");
        el.style.fontSize = "12px";
        el.style.fontWeight = "600";
        el.textContent = size;
      };
      setSmall("statPc", pcSnap.size);
      setSmall("statConsult", consultSnap.size);
      setSmall("statTentors", tentorSnap.size);
      setSmall("statTestimonials", testiSnap.size);

      const recentSnap = await getDocs(
        query(collection(db, "registrations"), orderBy("createdAt", "desc"), limit(6))
      );
      const list = document.getElementById("recentList");
      if (!recentSnap.size) {
        list.innerHTML = `
          <div class="empty" style="border:0;padding:36px 18px;">
            <div class="empty-icon"><i data-lucide="inbox"></i></div>
            <strong>Belum ada pendaftar</strong>
            <p>Pendaftaran baru akan muncul di sini.</p>
          </div>`;
      } else {
        list.innerHTML = recentSnap.docs
          .map((d) => {
            const r = d.data();
            const ok = String(r.statusPembayaran || "") === "Terverifikasi";
            return `
              <a href="#/registrations/${encodeURIComponent(d.id)}" class="queue-row" style="margin:8px 14px;border-color:var(--line);">
                <span class="queue-main">
                  <span class="queue-avatar">${escapeHtml(initials(r.nama))}</span>
                  <span class="queue-copy">
                    <span class="queue-name">${escapeHtml(r.nama || "-")}</span>
                    <span class="queue-meta">
                      <span class="token">${escapeHtml(r.token || "-")}</span>
                      <span>${escapeHtml(r.programNama || "-")}</span>
                    </span>
                  </span>
                </span>
                <span class="queue-pills">
                  <span class="stamp ${ok ? "stamp-ok" : "stamp-wait"}">
                    <i data-lucide="${ok ? "check" : "clock"}"></i>${ok ? "Bayar" : "Menunggu"}
                  </span>
                </span>
                <span class="queue-time">${escapeHtml(fmtDateTime(r.createdAt))}</span>
              </a>`;
          })
          .join("");
      }
    } catch (error) {
      console.error("Gagal memuat dashboard:", error);
      document.getElementById("recentList").innerHTML = `
        <div class="empty" style="border:0;padding:36px 18px;">
          <div class="empty-icon"><i data-lucide="alert-circle"></i></div>
          <strong>Gagal memuat data</strong>
          <p>Periksa koneksi lalu muat ulang halaman.</p>
        </div>`;
    }

    refreshIcons();
  },
};
