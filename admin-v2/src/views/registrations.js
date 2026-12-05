import {
  db,
  collection,
  getDocs,
  query,
  where,
  orderBy,
  startAfter,
  limit,
} from "../lib/firebase.js";
import {
  escapeHtml,
  fmtDateTime,
  initials,
  debounce,
} from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";

const PAGE_SIZE = 15;

export default {
  key: "registrations",
  render() {
    return {
      crumbs: "Registrasi",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Kursus</p>
            <h1>Registrasi Peserta</h1>
            <p>Antrean pendaftar terbaru. Klik detail untuk verifikasi pembayaran, data, dan jadwal.</p>
          </div>
          <div class="page-actions">
            <button class="btn btn-secondary" id="refreshBtn">
              <i data-lucide="refresh-cw"></i> Muat Ulang
            </button>
          </div>
        </div>

        <form class="search-row" id="searchForm" role="search">
          <div class="search-box" id="searchBox">
            <i data-lucide="search"></i>
            <input id="searchInput" type="text" autocomplete="off" spellcheck="false"
                   placeholder="Cari nama, token (IMDKOM-…), atau WhatsApp…" aria-label="Cari pendaftaran" />
            <button type="button" class="search-clear" id="searchClear" aria-label="Hapus pencarian">
              <i data-lucide="x"></i>
            </button>
          </div>
          <p class="list-meta" id="listMeta" role="status" aria-live="polite">Memuat…</p>
        </form>

        <div class="queue" id="registrationsList" aria-live="polite"></div>

        <div style="display:flex;justify-content:center;margin-top:14px;">
          <button class="btn btn-secondary hidden" id="loadMoreBtn" style="display:none;">
            <i data-lucide="plus"></i> Muat 15 lagi
          </button>
        </div>`,
    };
  },

  mount() {
    refreshIcons();

    const listEl = document.getElementById("registrationsList");
    const loadMoreBtn = document.getElementById("loadMoreBtn");
    const listMeta = document.getElementById("listMeta");
    const searchInput = document.getElementById("searchInput");
    const searchBox = document.getElementById("searchBox");
    const searchClear = document.getElementById("searchClear");
    const refreshBtn = document.getElementById("refreshBtn");

    const state = {
      docs: [],
      lastDoc: null,
      hasMore: false,
      loading: false,
      mode: "latest",
      query: "",
    };

    const syncSearchUI = () => {
      searchBox.classList.toggle("has-value", Boolean(searchInput.value));
    };

    function modeFromInput(raw) {
      const t = String(raw || "").trim();
      if (!t) return "latest";
      if (/^IMDKOM/i.test(t)) return "token";
      if (/[a-zA-Z]/.test(t)) return "nama";
      const digits = t.replace(/[^0-9]/g, "");
      if (digits.length >= 9) return "wa";
      return "nama";
    }

    function buildConstraints(mode, q, cursor) {
      const constraints = [];
      if (mode === "token") {
        constraints.push(where("token", "==", String(q).trim().toUpperCase()));
      } else if (mode === "wa") {
        const digits = String(q).replace(/[^0-9]/g, "");
        constraints.push(orderBy("whatsapp"));
        constraints.push(where("whatsapp", ">=", digits));
        constraints.push(where("whatsapp", "<=", digits + "\uFFFF"));
      } else if (mode === "nama") {
        const t = String(q).trim().toUpperCase();
        constraints.push(orderBy("nama"));
        constraints.push(where("nama", ">=", t));
        constraints.push(where("nama", "<=", t + "\uFFFF"));
      } else {
        constraints.push(orderBy("createdAt", "desc"));
      }
      if (cursor) constraints.push(startAfter(cursor));
      constraints.push(limit(PAGE_SIZE + 1));
      return constraints;
    }

    async function fetchPage(reset) {
      if (state.loading) return;
      state.loading = true;

      if (reset) {
        state.docs = [];
        state.lastDoc = null;
        refreshBtn.disabled = true;
        listEl.innerHTML = Array.from({ length: 4 })
          .map(() => '<div class="skeleton skel-row"></div>')
          .join("");
        listMeta.textContent = "Memuat…";
        loadMoreBtn.style.display = "none";
      } else {
        loadMoreBtn.disabled = true;
        loadMoreBtn.textContent = "Memuat…";
      }

      try {
        const snap = await getDocs(
          query(
            collection(db, "registrations"),
            ...buildConstraints(state.mode, state.query, reset ? null : state.lastDoc)
          )
        );
        const docs = snap.docs.slice(0, PAGE_SIZE);
        state.hasMore = snap.docs.length > PAGE_SIZE;
        state.docs = reset ? docs : state.docs.concat(docs);
        state.lastDoc = docs.length ? docs[docs.length - 1] : null;
        renderQueue();
      } catch (error) {
        console.error("Gagal memuat registrasi:", error);
        listEl.innerHTML = `
          <div class="empty">
            <div class="empty-icon"><i data-lucide="alert-circle"></i></div>
            <strong>Gagal memuat pendaftaran</strong>
            <p>Periksa koneksi lalu muat ulang.</p>
          </div>`;
        listMeta.textContent = "Gagal memuat.";
      } finally {
        state.loading = false;
        refreshBtn.disabled = false;
        loadMoreBtn.disabled = false;
        loadMoreBtn.innerHTML = '<i data-lucide="plus"></i> Muat 15 lagi';
        refreshIcons();
      }
    }

    function renderQueue() {
      const q = String(state.query || "").trim();
      if (state.docs.length === 0) {
        listEl.innerHTML = `
          <div class="empty">
            <div class="empty-icon"><i data-lucide="inbox"></i></div>
            <strong>${q ? `Tidak ada hasil untuk "${escapeHtml(q)}"` : "Belum ada pendaftaran"}</strong>
            <p>${q ? "Periksa ejaan, atau cari memakai token / nomor WhatsApp." : "Pendaftar baru akan muncul di sini."}</p>
          </div>`;
        listMeta.textContent = q ? "0 hasil" : "0 pendaftar";
        loadMoreBtn.style.display = "none";
        refreshIcons();
        return;
      }

      listEl.innerHTML = state.docs
        .map((d) => {
          const r = d.data();
          const token = r.token || "-";
          const bayarOk = String(r.statusPembayaran || "") === "Terverifikasi";
          const dataOk = String(r.statusVerifikasiData || "") === "Terverifikasi";
          const program = r.programNama || (r.programId ? String(r.programId) : "-");

          return `
            <a class="queue-row" href="#/registrations/${encodeURIComponent(d.id)}">
              <span class="queue-main">
                <span class="queue-avatar">${escapeHtml(initials(r.nama))}</span>
                <span class="queue-copy">
                  <span class="queue-program">${escapeHtml(program)}</span>
                  <span class="queue-name">${escapeHtml(r.nama || "-")}</span>
                  <span class="queue-meta">
                    <span class="token">${escapeHtml(token)}</span>
                    <span>${escapeHtml(r.whatsapp || "-")}</span>
                  </span>
                </span>
              </span>
              <span class="queue-pills">
                <span class="stamp ${bayarOk ? "stamp-ok" : "stamp-wait"}">
                  <i data-lucide="${bayarOk ? "check" : "clock"}"></i>Bayar
                </span>
                <span class="stamp ${dataOk ? "stamp-ok" : "stamp-wait"}">
                  <i data-lucide="${dataOk ? "check" : "clock"}"></i>Data
                </span>
              </span>
              <span class="queue-time">${escapeHtml(fmtDateTime(r.createdAt))}</span>
              <span class="queue-go">Detail <i data-lucide="arrow-right"></i></span>
            </a>`;
        })
        .join("");

      const total = state.docs.length;
      listMeta.textContent = q
        ? `${total} hasil${state.hasMore ? " (sebagian)" : ""} untuk "${q}"`
        : `${total} terbaru${state.hasMore ? " (sebagian)" : ""}`;
      loadMoreBtn.style.display = state.hasMore ? "inline-flex" : "none";
      refreshIcons();
    }

    const runSearch = debounce(() => {
      state.query = searchInput.value;
      state.mode = modeFromInput(state.query);
      syncSearchUI();
      fetchPage(true);
    }, 300);

    searchInput.addEventListener("input", runSearch);
    document.getElementById("searchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.query = searchInput.value;
      state.mode = modeFromInput(state.query);
      fetchPage(true);
    });
    searchClear.addEventListener("click", () => {
      searchInput.value = "";
      state.query = "";
      state.mode = "latest";
      syncSearchUI();
      fetchPage(true);
      searchInput.focus();
    });
    loadMoreBtn.addEventListener("click", () => fetchPage(false));
    refreshBtn.addEventListener("click", () => fetchPage(true));

    fetchPage(true);
  },
};
