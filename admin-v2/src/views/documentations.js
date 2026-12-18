import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO, DOC_SERVICE_LABELS } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, mountGallery, orderButtons } from "../components/forms.js";
import { optimizeCloudinaryUrl } from "../lib/cloudinary.js";

const SERVICE_OPTIONS = [
  { value: "laptop", label: "Service Laptop" },
  { value: "pc", label: "Service PC" },
  { value: "network", label: "Service Jaringan" },
  { value: "printer", label: "Service Printer" },
  { value: "panggil", label: "Service Panggil" },
  { value: "sparepart", label: "Sparepart" },
  { value: "kursus", label: "Kursus & Pelatihan" },
];

function cover(doc) {
  return (Array.isArray(doc.gambarList) && doc.gambarList[0]) || doc.gambar || "";
}

function card(doc, position = { index: 0, total: 1 }) {
  const photos = Array.isArray(doc.gambarList) ? doc.gambarList : doc.gambar ? [doc.gambar] : [];
  const url = cover(doc);
  return `
    <article class="media-card">
      <div class="media-card-cover">
        ${url ? `<img src="${escapeHtml(optimizeCloudinaryUrl(url, { width: 400, height: 250 }))}" alt="" loading="lazy" />` : `<span class="cover-empty"><i data-lucide="image"></i></span>`}
        ${photos.length > 1 ? `<span class="cover-badge">${photos.length} foto</span>` : ""}
      </div>
      <div class="media-card-body">
        <div class="media-meta">
          <span class="stamp stamp-info">${escapeHtml(DOC_SERVICE_LABELS[doc.serviceSlug] || doc.serviceSlug || "-")}</span>
          <span class="stamp ${doc.aktif !== false ? "stamp-ok" : "stamp-gray"}">${doc.aktif !== false ? "Aktif" : "Off"}</span>
        </div>
        <h3>${escapeHtml(doc.nama || "-")}</h3>
        <p>${escapeHtml(doc.keterangan || "Tanpa keterangan")}</p>
        <div class="media-foot">
          <span class="mono" style="color:var(--faint);">Urutan ${escapeHtml(doc.order ?? 1)}</span>
          <div class="row-actions">
            ${orderButtons(doc.id, { canUp: position.index > 0, canDown: position.index < position.total - 1 })}
            <a class="icon-btn" href="#/documentations/${encodeURIComponent(doc.id)}" title="Edit"><i data-lucide="pencil"></i></a>
            <button class="icon-btn danger" type="button" data-del="${escapeHtml(doc.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
          </div>
        </div>
      </div>
    </article>`;
}

export default {
  key: "documentations",
  render() {
    return {
      crumbs: "Dokumentasi",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1>Dokumentasi</h1>
            <p>Galeri foto pekerjaan dan kegiatan.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/documentations/new"><i data-lucide="plus"></i> Tambah Dokumentasi</a>
          </div>
        </div>
        <div class="toolbar">
          <select class="select" id="filterService">
            <option value="">Semua Layanan</option>
            ${SERVICE_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join("")}
          </select>
          <p class="list-meta" id="docMeta">Memuat…</p>
        </div>
        <div id="docGrid" class="card-grid"></div>`,
    };
  },
  async mount() {
    refreshIcons();
    const grid = document.getElementById("docGrid");
    const filter = document.getElementById("filterService");
    const meta = document.getElementById("docMeta");
    let rows = [];

    const paint = () => {
      const slug = filter.value;
      const groups = new Map();
      rows.forEach((item) => {
        if (!groups.has(item.serviceSlug)) groups.set(item.serviceSlug, []);
        groups.get(item.serviceSlug).push(item);
      });
      const positions = new Map();
      groups.forEach((group) => {
        sortByOrder(group).forEach((item, index) => {
          positions.set(item.id, { index, total: group.length });
        });
      });
      const filtered = slug ? rows.filter((r) => r.serviceSlug === slug) : [...rows];
      filtered.sort((a, b) => {
        const s = String(a.serviceSlug || "").localeCompare(String(b.serviceSlug || ""));
        if (s !== 0) return s;
        return (Number(a.order) || 1) - (Number(b.order) || 1);
      });
      grid.innerHTML = filtered.length
        ? filtered.map((item) => card(item, positions.get(item.id))).join("")
        : `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="image"></i></div><strong>Belum ada dokumentasi</strong><p>Tambahkan dokumentasi pertama.</p></div>`;
      meta.textContent = `${filtered.length} dokumentasi`;
      refreshIcons();
    };

    grid.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        const item = rows.find((entry) => entry.id === move.dataset.id);
        if (!item) return;
        try {
          const updates = await moveOrder(
            "documentations",
            rows,
            move.dataset.id,
            move.dataset.move,
            (entry) => entry.serviceSlug === item.serviceSlug
          );
          if (updates) {
            rows = applyOrderUpdates(rows, updates);
            paint();
          }
        } catch (error) {
          console.error(error);
          toast("Gagal mengubah urutan", "err");
        }
        return;
      }

      const btn = event.target.closest("[data-del]");
      if (!btn) return;
      const ok = await confirmAction({
        title: "Hapus dokumentasi",
        message: "Dokumentasi beserta daftar fotonya akan dihapus dari tampilan.",
      });
      if (!ok) return;
      try {
        await deleteDocument("documentations", btn.dataset.del);
        toast("Dokumentasi dihapus");
        rows = rows.filter((r) => r.id !== btn.dataset.del);
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    filter.addEventListener("change", paint);

    try {
      rows = await fetchCollection("documentations");
      paint();
    } catch (error) {
      console.error(error);
      grid.innerHTML = `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div>`;
      refreshIcons();
    }
  },
};

export const form = {
  key: "documentation-form",
  render() {
    return {
      crumbs: "Dokumentasi / Form",
      html: `
        <div class="page-head">
          <div><p class="eyebrow">Konten</p><h1 id="formTitle">Tambah Dokumentasi</h1></div>
        </div>
        <form id="docForm" class="stack" style="max-width:820px;">
          <section class="form-card">
            <div class="form-card-body">
              <div class="form-grid">
                ${selectField({ label: "Layanan *", id: "serviceSlug", required: true, options: SERVICE_OPTIONS, placeholder: "Pilih layanan" })}
                ${field({ label: "Nama Dokumentasi *", id: "nama", required: true, placeholder: "Contoh: Servis laptop mati total" })}
                ${field({ label: "Keterangan", id: "keterangan", type: "textarea", rows: 2, span: true })}
                <div class="field"><label>Tampilkan</label><label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif di website</label></div>
              </div>
              <div class="field" data-gallery="gambarList" style="margin-top:4px;">
                <label>Foto Dokumentasi *</label>
                <input type="hidden" id="gambarList" />
                <div class="gallery-grid" data-gallery-list></div>
                <button class="btn btn-secondary" type="button" data-gallery-upload><i data-lucide="upload"></i> Upload Foto (Bisa Banyak)</button>
                <div class="gallery-link-row">
                  <input class="input" data-gallery-link placeholder="Atau tempel URL https://..." />
                  <button class="btn btn-secondary" type="button" data-gallery-apply><i data-lucide="link"></i> Tambah Link</button>
                </div>
              </div>
            </div>
          </section>
          <div class="form-actions">
            <a class="btn btn-secondary" href="#/documentations"><i data-lucide="arrow-left"></i> Kembali</a>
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
        existing = await fetchDoc("documentations", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit Dokumentasi";
          setVal("serviceSlug", existing.serviceSlug);
          setVal("nama", existing.nama);
          setVal("keterangan", existing.keterangan);
          setChecked("aktif", existing.aktif !== false);
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat dokumentasi", "err");
      }
    }

    const initialImages =
      Array.isArray(existing?.gambarList) && existing.gambarList.length
        ? existing.gambarList
        : existing?.gambar
        ? [existing.gambar]
        : [];
    const gallery = mountGallery({ id: "gambarList", values: initialImages, folder: "documentations" });
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const serviceSlug = val("serviceSlug");
      const nama = val("nama").trim();
      const images = gallery.getValues();
      if (!serviceSlug || !nama) {
        toast("Layanan dan nama wajib diisi", "err");
        return;
      }
      if (!images.length) {
        toast("Minimal satu foto dokumentasi", "err");
        return;
      }
      let order = existing?.order ?? 1;
      if (!id) {
        try {
          order = nextOrder(
            await fetchCollection("documentations"),
            (entry) => entry.serviceSlug === serviceSlug
          );
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        serviceSlug,
        nama,
        keterangan: val("keterangan").trim(),
        gambarList: images,
        order,
        aktif: isChecked("aktif"),
        updatedAt: nowISO(),
      };
      try {
        if (id) await updateDocument("documentations", id, payload);
        else await createDoc("documentations", { ...payload, createdAt: nowISO() });
        toast("Dokumentasi disimpan");
        go("#/documentations");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
