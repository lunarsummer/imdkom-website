import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, orderButtons } from "../components/forms.js";

function item(row, position = { index: 0, total: 1 }) {
  return `
    <div class="faq-item" data-id="${escapeHtml(row.id)}" style="border-bottom:1px solid var(--line);">
      <div style="display:flex;align-items:flex-start;gap:12px;padding:14px 18px;">
        <span class="mono" style="color:var(--faint);padding-top:2px;">${String(position.index + 1).padStart(2, "0")}</span>
        <button type="button" data-toggle style="flex:1;text-align:left;background:none;border:0;padding:0;">
          <span class="cell-strong" style="display:block;font-size:12.5px;line-height:1.4;">${escapeHtml(row.pertanyaan || "-")}</span>
          <span class="cell-sub">Klik untuk melihat jawaban</span>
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
            <p>Kelola pertanyaan yang sering diajukan.</p>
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
        <section class="panel"><div id="faqList" style="padding:0;"></div></section>`,
    };
  },
  async mount() {
    refreshIcons();
    const listEl = document.getElementById("faqList");
    const meta = document.getElementById("faqMeta");
    const search = document.getElementById("faqSearch");
    let rows = [];

    const paint = () => {
      const q = search.value.trim().toLowerCase();
      const positions = new Map(
        rows.map((row, index) => [row.id, { index, total: rows.length }])
      );
      const filtered = q
        ? rows.filter(
            (r) =>
              String(r.pertanyaan || "").toLowerCase().includes(q) ||
              String(r.jawaban || "").toLowerCase().includes(q)
          )
        : rows;
      listEl.innerHTML = filtered.length
        ? filtered.map((row) => item(row, positions.get(row.id))).join("")
        : `<div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="help-circle"></i></div><strong>${q ? "Tidak ada hasil" : "Belum ada FAQ"}</strong><p>${q ? "Coba kata kunci lain." : "Tambahkan pertanyaan pertama."}</p></div>`;
      meta.textContent = `${filtered.length} pertanyaan`;
      refreshIcons();
    };

    listEl.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        try {
          const updates = await moveOrder("faqs", rows, move.dataset.id, move.dataset.move);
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
              ${field({ label: "Pertanyaan *", id: "pertanyaan", required: true, span: true, attrs: 'maxlength="200"', help: '<span id="qCount">0/200</span> karakter' })}
              ${field({ label: "Jawaban *", id: "jawaban", type: "textarea", rows: 6, required: true, span: true, attrs: 'maxlength="500"', help: '<span id="aCount">0/500</span> karakter' })}
              <div class="field"><label>Tampilkan</label><label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif di website</label></div>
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
    if (id) {
      try {
        const existing = await fetchDoc("faqs", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit FAQ";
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
      const pertanyaan = val("pertanyaan").trim();
      const jawaban = val("jawaban").trim();
      if (!pertanyaan || !jawaban) {
        toast("Pertanyaan dan jawaban wajib diisi", "err");
        return;
      }
      let order = 1;
      if (id) {
        const current = await fetchDoc("faqs", id);
        order = current?.order ?? 1;
      } else {
        try {
          order = nextOrder(await fetchCollection("faqs"));
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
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
