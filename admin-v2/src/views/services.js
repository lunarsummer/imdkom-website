import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO, SERVICE_LABELS } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml, formatRupiah } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, checkboxField, imageField, wireImageField, thumb, attachRupiahMask, rupiahOrEmpty, orderButtons } from "../components/forms.js";

const SLUGS = [
  { value: "laptop", label: "laptop — Service Laptop" },
  { value: "pc", label: "pc — Service PC" },
  { value: "network", label: "network — Service Jaringan" },
  { value: "printer", label: "printer — Service Printer" },
  { value: "panggil", label: "panggil — Service Panggil" },
  { value: "sparepart", label: "sparepart — Sparepart" },
];

function row(item, index, total) {
  return `
    <tr>
      <td data-label="Urutan"><span class="mono">${escapeHtml(item.order ?? 1)}</span></td>
      <td data-label="Gambar">${thumb(item.gambar, 46)}</td>
      <td data-label="Layanan">
        <span class="cell-strong">${escapeHtml(item.nama || "-")}</span>
        ${item.deskripsiSingkat ? `<span class="cell-sub">${escapeHtml(item.deskripsiSingkat)}</span>` : ""}
      </td>
      <td data-label="Slug"><span class="mono">${escapeHtml(item.slug || "-")}</span></td>
      <td data-label="Harga Mulai">${item.hargaMulai ? escapeHtml(item.hargaMulai) : "-"}</td>
      <td data-label="Status"><span class="stamp ${item.aktif !== false ? "stamp-ok" : "stamp-gray"}">${item.aktif !== false ? "Aktif" : "Nonaktif"}</span></td>
      <td data-label="Aksi">
        <div class="row-actions">
          ${orderButtons(item.id, { canUp: index > 0, canDown: index < total - 1 })}
          <a class="icon-btn" href="#/services/${encodeURIComponent(item.id)}" title="Edit"><i data-lucide="pencil"></i></a>
          <button class="icon-btn danger" type="button" data-del="${escapeHtml(item.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
        </div>
      </td>
    </tr>`;
}

export default {
  key: "services",
  render() {
    return {
      crumbs: "Computer Service",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Layanan</p>
            <h1>Computer Service</h1>
            <p>Kategori layanan service yang tampil di website.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/services/new"><i data-lucide="plus"></i> Tambah Layanan</a>
          </div>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Urutan</th><th>Gambar</th><th>Layanan</th><th>Slug</th><th>Harga Mulai</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="servicesBody"><tr><td colspan="7" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("servicesBody");
    let rows = [];
    const paint = () => {
      body.innerHTML = rows.length
        ? rows.map((item, index) => row(item, index, rows.length)).join("")
        : `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="wrench"></i></div><strong>Belum ada layanan</strong><p>Tambahkan layanan pertama.</p></div></td></tr>`;
      refreshIcons();
    };
    const load = async () => {
      try {
        rows = sortByOrder(await fetchCollection("services"));
        paint();
      } catch (error) {
        console.error(error);
        body.innerHTML = `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div></td></tr>`;
        refreshIcons();
      }
    };

    body.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        try {
          const updates = await moveOrder("services", rows, move.dataset.id, move.dataset.move);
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

      const btn = event.target.closest("[data-del]");
      if (!btn) return;
      const ok = await confirmAction({
        title: "Hapus layanan",
        message: "Layanan ini akan dihapus permanen.",
      });
      if (!ok) return;
      try {
        await deleteDocument("services", btn.dataset.del);
        toast("Layanan dihapus");
        rows = rows.filter((item) => item.id !== btn.dataset.del);
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    load();
  },
};

export const form = {
  key: "service-form",
  render() {
    return {
      crumbs: "Computer Service / Form",
      html: `
        <div class="page-head">
          <div><p class="eyebrow">Layanan</p><h1 id="formTitle">Tambah Layanan</h1></div>
        </div>
        <form id="serviceForm" class="stack" style="max-width:820px;">
          <section class="form-card">
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Nama Layanan *", id: "nama", required: true, placeholder: "Service Laptop" })}
                ${selectField({ label: "Slug *", id: "slug", required: true, options: SLUGS, placeholder: "Pilih slug" })}
                ${field({ label: "Kategori *", id: "kategori", required: true, placeholder: "Service Laptop" })}
                ${field({ label: "Icon (Lucide)", id: "icon", placeholder: "laptop, monitor, printer", value: "wrench" })}
                ${field({ label: "Harga Mulai", id: "hargaMulai", placeholder: "Rp 100.000" })}
                ${field({ label: "Deskripsi Singkat", id: "deskripsiSingkat", type: "textarea", rows: 2, span: true })}
                ${field({ label: "Deskripsi", id: "deskripsi", type: "textarea", rows: 4, span: true })}
                ${field({ label: "Pricelist URL", id: "pricelistUrl", span: true, placeholder: "Kosongkan untuk otomatis dari slug" })}
                ${checkboxField({ label: "Aktif di website", id: "aktif", checked: true })}
              </div>
              ${imageField({ id: "gambar", label: "Gambar Layanan", help: "Opsional. Rasio bebas, otomatis dioptimasi." })}
            </div>
          </section>
          <div class="form-actions">
            <a class="btn btn-secondary" href="#/services"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan</button>
          </div>
        </form>`,
    };
  },
  async mount(ctx) {
    const id = ctx.params?.id || null;
    const slug = document.getElementById("slug");
    const kategori = document.getElementById("kategori");

    slug.addEventListener("change", () => {
      if (SERVICE_LABELS[slug.value]) kategori.value = SERVICE_LABELS[slug.value];
    });

    if (id) {
      try {
        const existing = await fetchDoc("services", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit Layanan";
          ["nama", "kategori", "icon", "deskripsiSingkat", "deskripsi", "pricelistUrl", "gambar"].forEach((key) =>
            setVal(key, existing[key] ?? "")
          );
          if (existing.slug && ![...slug.options].some((o) => o.value === existing.slug)) {
            const opt = document.createElement("option");
            opt.value = existing.slug;
            opt.textContent = existing.slug;
            slug.appendChild(opt);
          }
          setVal("slug", existing.slug);
          setVal("hargaMulai", existing.hargaMulai || "");
          setChecked("aktif", existing.aktif !== false);
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat layanan", "err");
      }
    }

    attachRupiahMask(document.getElementById("hargaMulai"));
    wireImageField({ id: "gambar", folder: "services", maxFileSize: 5000000 });
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const nama = val("nama").trim();
      const slugValue = val("slug");
      const kategoriValue = val("kategori").trim();
      if (!nama || !slugValue || !kategoriValue) {
        toast("Nama, slug, dan kategori wajib diisi", "err");
        return;
      }
      let order = 1;
      if (id) {
        const current = await fetchDoc("services", id);
        order = current?.order ?? 1;
      } else {
        try {
          order = nextOrder(await fetchCollection("services"));
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        nama,
        slug: slugValue.toLowerCase(),
        kategori: kategoriValue,
        icon: val("icon").trim() || "wrench",
        deskripsi: val("deskripsi").trim(),
        deskripsiSingkat: val("deskripsiSingkat").trim(),
        pricelistUrl: val("pricelistUrl").trim(),
        hargaMulai: rupiahOrEmpty(val("hargaMulai")),
        gambar: val("gambar").trim(),
        order,
        aktif: isChecked("aktif"),
        updatedAt: nowISO(),
      };
      try {
        if (id) await updateDocument("services", id, payload);
        else await createDoc("services", { ...payload, createdAt: nowISO() });
        toast("Layanan disimpan");
        go("#/services");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
