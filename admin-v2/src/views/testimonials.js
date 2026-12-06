import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nowISO } from "../lib/db.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go, numberOr } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field } from "../components/forms.js";

function card(item) {
  const foto = item.foto
    ? item.foto.startsWith("http")
      ? item.foto
      : `../${String(item.foto).replace(/^\.\.\//, "")}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(item.nama || "?")}&background=0059ff&color=ffffff`;
  return `
    <article class="media-card">
      <div class="media-card-cover" style="aspect-ratio:1/1;">
        <img src="${escapeHtml(foto)}" alt="" loading="lazy" style="object-fit:cover;" />
        <span class="cover-badge">${item.aktif !== false ? "Tampil" : "Off"}</span>
      </div>
      <div class="media-card-body">
        <div class="media-meta">
          <span style="color:var(--color-accent-deep);letter-spacing:1px;font-size:10px;">★★★★★</span>
        </div>
        <h3>${escapeHtml(item.nama || "-")}</h3>
        ${item.program ? `<p style="color:var(--faint);-webkit-line-clamp:1;">${escapeHtml(item.program)}</p>` : ""}
        <p style="font-style:italic;">"${escapeHtml(item.teks || "")}"</p>
        <div class="media-foot">
          <span class="mono" style="color:var(--faint);">Urutan ${escapeHtml(item.order ?? 1)}</span>
          <div class="row-actions">
            <a class="icon-btn" href="#/testimonials/${encodeURIComponent(item.id)}" title="Edit"><i data-lucide="pencil"></i></a>
            <button class="icon-btn danger" type="button" data-del="${escapeHtml(item.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
          </div>
        </div>
      </div>
    </article>`;
}

export default {
  key: "testimonials",
  render() {
    return {
      crumbs: "Testimoni",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1>Testimoni</h1>
            <p>Kelola testimoni pelanggan yang tampil di website.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/testimonials/new"><i data-lucide="plus"></i> Tambah Testimoni</a>
          </div>
        </div>
        <div id="testiGrid" class="card-grid">
          ${Array.from({ length: 6 }).map(() => `<div class="skeleton" style="height:260px;border-radius:10px;"></div>`).join("")}
        </div>`,
    };
  },
  async mount() {
    refreshIcons();
    const grid = document.getElementById("testiGrid");
    const load = async () => {
      try {
        const rows = sortByOrder(await fetchCollection("testimonials"));
        grid.innerHTML = rows.length
          ? rows.map(card).join("")
          : `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="message-square"></i></div><strong>Belum ada testimoni</strong><p>Tambahkan testimoni pertama pelanggan.</p></div>`;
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
        title: "Hapus testimoni",
        message: "Testimoni ini akan dihapus permanen dari website.",
      });
      if (!ok) return;
      try {
        await deleteDocument("testimonials", btn.dataset.del);
        toast("Testimoni dihapus");
        load();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    load();
  },
};

export const form = {
  key: "testimonial-form",
  render() {
    return {
      crumbs: "Testimoni / Form",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1 id="formTitle">Tambah Testimoni</h1>
            <p>Isi kutipan pelanggan dan atur urutan tampilnya.</p>
          </div>
        </div>
        <form id="testiForm" class="stack" style="max-width:720px;">
          <section class="form-card">
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Nama Lengkap *", id: "nama", required: true, placeholder: "Nama pelanggan" })}
                ${field({ label: "Program / Layanan", id: "program", placeholder: "Contoh: Kursus Komputer" })}
                ${field({ label: "Testimoni *", id: "teks", type: "textarea", rows: 5, required: true, span: true, attrs: 'maxlength="500"', help: '<span id="charCount">0/500</span> karakter' })}
                ${field({ label: "Foto Pelanggan", id: "foto", placeholder: "assets/images/testimonials/user-1.jpg atau https://...", span: true, help: "Kosongkan untuk memakai avatar otomatis dari nama." })}
                ${field({ label: "Urutan Tampil", id: "order", type: "number", value: 1, min: 1, step: 1 })}
                <div class="field">
                  <label>Tampilkan</label>
                  <label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif di website</label>
                </div>
              </div>
            </div>
          </section>
          <div class="form-actions">
            <a class="btn btn-secondary" href="#/testimonials"><i data-lucide="arrow-left"></i> Kembali</a>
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
        existing = await fetchDoc("testimonials", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit Testimoni";
          setVal("nama", existing.nama);
          setVal("program", existing.program);
          setVal("teks", existing.teks);
          setVal("foto", existing.foto);
          setVal("order", existing.order ?? 1);
          setChecked("aktif", existing.aktif !== false);
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat testimoni", "err");
      }
    }

    const teks = document.getElementById("teks");
    const counter = document.getElementById("charCount");
    const syncCount = () => {
      counter.textContent = `${teks.value.length}/500`;
    };
    teks.addEventListener("input", syncCount);
    syncCount();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const nama = val("nama").trim();
      const isi = val("teks").trim();
      if (!nama || !isi) {
        toast("Nama dan testimoni wajib diisi", "err");
        return;
      }
      const payload = {
        nama,
        program: val("program").trim(),
        teks: isi.slice(0, 500),
        foto: val("foto").trim(),
        order: numberOr("order", 1),
        aktif: isChecked("aktif"),
        updatedAt: nowISO(),
      };
      try {
        if (id) {
          await updateDocument("testimonials", id, payload);
        } else {
          await createDoc("testimonials", { ...payload, createdAt: nowISO() });
        }
        toast("Testimoni disimpan");
        go("#/testimonials");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
