import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, orderButtons } from "../components/forms.js";

const KATEGORI_OPTIONS = [
  { value: "kursus", label: "Kursus" },
  { value: "service", label: "Service" },
];

function kategoriOf(row) {
  return row?.kategori === "service" ? "service" : "kursus";
}

function kategoriLabel(row) {
  return kategoriOf(row) === "service" ? "Service" : "Kursus";
}

function item(row, position = { index: 0, total: 1 }) {
  return `
    <div class="faq-item" data-id="${escapeHtml(row.id)}" style="border-bottom:1px solid var(--line);">
      <div style="display:flex;align-items:flex-start;gap:12px;padding:14px 18px;">
        <span class="mono" style="color:var(--faint);padding-top:2px;">${String(position.index + 1).padStart(2, "0")}</span>
        <button type="button" data-toggle style="flex:1;text-align:left;background:none;border:0;padding:0;">
          <span class="cell-strong" style="display:block;font-size:12.5px;line-height:1.4;">${escapeHtml(row.pertanyaan || "-")}</span>
          <span class="cell-sub"><span style="color:var(--accent);font-weight:600;">${kategoriLabel(row)}</span> · Klik untuk melihat jawaban</span>
        </button>
        <span class="stamp ${row.aktif !== false ? "stamp-ok" : "stamp-gray"}">${row.aktif !== false ? "Aktif" : "Off"}</span>
        <div class="row-actions">
          ${orderButtons(row.id, { canUp: position.index > 0, canDown: position.index < position.total - 1 })}
          <a class="icon-btn" href="#/faq/${encodeURIComponent(row.id)}" title="Edit"><i data-lucide="pencil"></i></a>
          <button class="icon-btn danger" type="button" data-del="${escapeHtml(row.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
        </div>
      </div>
      <div data-answer hidden style="padding:0 18px 16px 44px;">
        <p style="margin:0;font-size:12px;color:var(--muted);line-height:1.65;white-space:pre-wrap;">${escapeHtml(row.jawaban || "")}</p>
      </div>
    </div>`;
}

export default {
  key: "faq",
  render() {
    return {
      crumbs: "FAQ",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1>FAQ</h1>
            <p>Kelola pertanyaan kursus dan service yang tampil di beranda.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/faq/new"><i data-lucide="plus"></i> Tambah FAQ</a>
          </div>
        </div>
        <div class="search-row">
          <div class="search-box">
            <i data-lucide="search"></i>
            <input id="faqSearch" type="text" placeholder="Cari pertanyaan atau jawaban..." />
          </div>
          <p class="list-meta" id="faqMeta">Memuat…</p>
        </div>
        <div class="tabs" id="faqTabs" role="group" aria-label="Filter kategori FAQ" style="margin-bottom:14px;">
          <button class="tab active" type="button" data-kategori="all" aria-pressed="true">Semua <span class="mono" data-count="all" style="opacity:.65;margin-left:4px;font-size:10px;">0</span></button>
          <button class="tab" type="button" data-kategori="kursus" aria-pressed="false">Kursus <span class="mono" data-count="kursus" style="opacity:.65;margin-left:4px;font-size:10px;">0</span></button>
          <button class="tab" type="button" data-kategori="service" aria-pressed="false">Service <span class="mono" data-count="service" style="opacity:.65;margin-left:4px;font-size:10px;">0</span></button>
        </div>
        <section class="panel"><div id="faqList" style="padding:0;"></div></section>`,
    };
  },
  async mount() {
    refreshIcons();
    const listEl = document.getElementById("faqList");
    const meta = document.getElementById("faqMeta");
    const search = document.getElementById("faqSearch");
    const tabs = document.getElementById("faqTabs");
    let rows = [];
    let activeKategori = "all";

    const paint = () => {
      const q = search.value.trim().toLowerCase();
      const positions = new Map();
      const groupedRows = ["kursus", "service"].flatMap((kategori) => {
        const scoped = sortByOrder(rows.filter((row) => kategoriOf(row) === kategori));
        scoped.forEach((row, index) => {
          positions.set(row.id, { index, total: scoped.length });
        });
        return scoped;
      });
      const counts = { all: rows.length, kursus: 0, service: 0 };
      rows.forEach((row) => {
        counts[kategoriOf(row)] += 1;
      });
      tabs.querySelectorAll("[data-count]").forEach((el) => {
        el.textContent = String(counts[el.dataset.count] ?? 0);
      });
      tabs.querySelectorAll("[data-kategori]").forEach((btn) => {
        const active = btn.dataset.kategori === activeKategori;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", String(active));
      });

      const byKategori =
        activeKategori === "all"
          ? groupedRows
          : sortByOrder(rows.filter((row) => kategoriOf(row) === activeKategori));
      const filtered = q
        ? byKategori.filter(
            (r) =>
              String(r.pertanyaan || "").toLowerCase().includes(q) ||
              String(r.jawaban || "").toLowerCase().includes(q) ||
              kategoriLabel(r).toLowerCase().includes(q)
          )
        : byKategori;
      const activeLabel = activeKategori === "service" ? "Service" : "Kursus";
      const emptyTitle = q
        ? "Tidak ada hasil"
        : activeKategori === "all"
          ? "Belum ada FAQ"
          : `Belum ada FAQ ${activeLabel}`;
      const emptyText = q
        ? "Coba kata kunci lain."
        : "Tambahkan pertanyaan pertama untuk kategori ini.";
      listEl.innerHTML = filtered.length
        ? filtered.map((row) => item(row, positions.get(row.id))).join("")
        : `<div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="help-circle"></i></div><strong>${emptyTitle}</strong><p>${emptyText}</p></div>`;
      meta.textContent = `${filtered.length} pertanyaan${activeKategori === "all" ? "" : ` kategori ${activeLabel}`}`;
      refreshIcons();
    };

    tabs.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-kategori]");
      if (!btn) return;
      activeKategori = btn.dataset.kategori;
      paint();
    });

    listEl.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        const moved = rows.find((row) => row.id === move.dataset.id);
        try {
          const updates = await moveOrder(
            "faqs",
            rows,
            move.dataset.id,
            move.dataset.move,
            (row) => kategoriOf(row) === kategoriOf(moved)
          );
          if (updates) {
            rows = sortByOrder(applyOrderUpdates(rows, updates));
            paint();
          }
        } catch (error) {
          console.error(error);
          toast("Gagal mengubah urutan", "err");
        }
        return;
      }
      const toggle = event.target.closest("[data-toggle]");
      if (toggle) {
        const answer = toggle.closest(".faq-item").querySelector("[data-answer]");
        answer.hidden = !answer.hidden;
        return;
      }
      const btn = event.target.closest("[data-del]");
      if (!btn) return;
      const ok = await confirmAction({
        title: "Hapus FAQ",
        message: "Pertanyaan ini akan dihapus permanen.",
      });
      if (!ok) return;
      try {
        await deleteDocument("faqs", btn.dataset.del);
        toast("FAQ dihapus");
        rows = rows.filter((r) => r.id !== btn.dataset.del);
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    search.addEventListener("input", paint);

    try {
      rows = sortByOrder(await fetchCollection("faqs"));
      paint();
    } catch (error) {
      console.error(error);
      listEl.innerHTML = `<div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div>`;
      refreshIcons();
    }
  },
};

export const form = {
  key: "faq-form",
  render() {
    return {
      crumbs: "FAQ / Form",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1 id="formTitle">Tambah FAQ</h1>
          </div>
        </div>
        <form id="faqForm" class="stack" style="max-width:720px;">
          <section class="form-card"><div class="form-card-body">
            <div class="form-grid">
              ${selectField({ label: "Kategori *", id: "kategori", required: true, placeholder: "Pilih kategori", options: KATEGORI_OPTIONS })}
              <div class="field"><label>Tampilkan</label><label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif di website</label></div>
              ${field({ label: "Pertanyaan *", id: "pertanyaan", required: true, span: true, attrs: 'maxlength="200"', help: '<span id="qCount">0/200</span> karakter' })}
              ${field({ label: "Jawaban *", id: "jawaban", type: "textarea", rows: 6, required: true, span: true, attrs: 'maxlength="500"', help: '<span id="aCount">0/500</span> karakter' })}
            </div>
          </div></section>
          <div class="form-actions">
            <a class="btn btn-secondary" href="#/faq"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan</button>
          </div>
        </form>`,
    };
  },
  async mount(ctx) {
    refreshIcons();
    const id = ctx.params?.id || null;
    let existing = null;
    if (id) {
      try {
        existing = await fetchDoc("faqs", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit FAQ";
          setVal("kategori", kategoriOf(existing));
          setVal("pertanyaan", existing.pertanyaan);
          setVal("jawaban", existing.jawaban);
          setChecked("aktif", existing.aktif !== false);
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat FAQ", "err");
      }
    }
    const q = document.getElementById("pertanyaan");
    const a = document.getElementById("jawaban");
    const qCount = document.getElementById("qCount");
    const aCount = document.getElementById("aCount");
    const sync = () => {
      qCount.textContent = `${q.value.length}/200`;
      aCount.textContent = `${a.value.length}/500`;
    };
    q.addEventListener("input", sync);
    a.addEventListener("input", sync);
    sync();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const kategori = val("kategori");
      const pertanyaan = val("pertanyaan").trim();
      const jawaban = val("jawaban").trim();
      if (!kategori) {
        toast("Kategori wajib dipilih", "err");
        return;
      }
      if (!pertanyaan || !jawaban) {
        toast("Pertanyaan dan jawaban wajib diisi", "err");
        return;
      }
      let order = existing?.order ?? 1;
      if (!existing || kategoriOf(existing) !== kategori) {
        try {
          const rows = await fetchCollection("faqs");
          order = nextOrder(rows, (row) => kategoriOf(row) === kategori);
        } catch (error) {
          console.error(error);
          toast("Gagal menghitung urutan kategori", "err");
          return;
        }
      }
      const payload = {
        kategori,
        pertanyaan,
        jawaban,
        order,
        aktif: isChecked("aktif"),
        updatedAt: nowISO(),
      };
      try {
        if (id) await updateDocument("faqs", id, payload);
        else await createDoc("faqs", { ...payload, createdAt: nowISO() });
        toast("FAQ disimpan");
        go("#/faq");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
