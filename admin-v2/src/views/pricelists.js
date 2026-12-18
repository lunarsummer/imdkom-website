import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO, serviceLabel } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, orderButtons } from "../components/forms.js";

const SERVICE_OPTIONS = [
  { value: "laptop", label: "Service Laptop" },
  { value: "pc", label: "Service PC" },
  { value: "network", label: "Service Jaringan" },
  { value: "printer", label: "Service Printer" },
  { value: "panggil", label: "Service Panggil" },
  { value: "sparepart", label: "Sparepart" },
];
const KATEGORI_SUGGEST = [
  "Perbaikan Hardware",
  "Software",
  "Upgrade",
  "Instalasi",
  "Refill",
  "Biaya Kunjungan",
  "RAM",
  "Storage",
  "OS",
  "Sparepart",
  "Instalasi Jaringan",
  "Perbaikan Jaringan",
  "Perluasan Jaringan",
  "Konfigurasi Jaringan",
];
const ESTIMASI = [
  "15 menit", "30 menit", "45 menit", "1 jam", "2 jam", "3 jam", "4 jam",
  "1-2 jam", "1-3 jam", "1 hari", "2 hari", "3 hari", "1-2 hari", "1-3 hari",
  "2-3 hari", "1 minggu", "2 minggu", "Ready", "Fleksibel", "Sesuai Jadwal",
];
const GARANSI = [
  "-", "1 minggu", "2 minggu", "3 minggu", "1 bulan", "2 bulan", "3 bulan",
  "6 bulan", "1 tahun", "2 tahun",
];

function priceCell(item) {
  const main = Number(item.harga) || 0;
  if (item.hargaPromo && Number(item.hargaPromo) < main) {
    return `<span class="cell-strong">Rp ${Number(item.hargaPromo).toLocaleString("id-ID")}</span><span class="cell-sub" style="text-decoration:line-through;">Rp ${main.toLocaleString("id-ID")}</span>`;
  }
  return `<span class="cell-strong">Rp ${main.toLocaleString("id-ID")}</span>`;
}

function row(item, position = { index: 0, total: 1 }) {
  return `
    <tr>
      <td data-label="Layanan"><span class="stamp stamp-info">${escapeHtml(serviceLabel(item.serviceSlug))}</span></td>
      <td data-label="Kategori">${escapeHtml(item.kategori || "-")}</td>
      <td data-label="Item">
        <span class="cell-strong">${escapeHtml(item.nama || "-")}</span>
        ${item.deskripsi ? `<span class="cell-sub">${escapeHtml(item.deskripsi)}</span>` : ""}
      </td>
      <td data-label="Harga">${priceCell(item)}</td>
      <td data-label="Estimasi">${escapeHtml(item.estimasi || "-")}</td>
      <td data-label="Status"><span class="stamp ${item.aktif !== false ? "stamp-ok" : "stamp-gray"}">${item.aktif !== false ? "Aktif" : "Nonaktif"}</span></td>
      <td data-label="Aksi">
        <div class="row-actions">
          ${orderButtons(item.id, { canUp: position.index > 0, canDown: position.index < position.total - 1 })}
          <a class="icon-btn" href="#/pricelists/${encodeURIComponent(item.id)}" title="Edit"><i data-lucide="pencil"></i></a>
          <button class="icon-btn danger" type="button" data-del="${escapeHtml(item.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
        </div>
      </td>
    </tr>`;
}

export default {
  key: "pricelists",
  render() {
    return {
      crumbs: "Pricelist",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Layanan</p>
            <h1>Pricelist</h1>
            <p>Daftar harga item untuk setiap layanan.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/pricelists/new"><i data-lucide="plus"></i> Tambah Item</a>
          </div>
        </div>
        <div class="toolbar">
          <select class="select" id="filterService">
            <option value="">Semua Layanan</option>
            ${SERVICE_OPTIONS.map((o) => `<option value="${o.value}">${o.label}</option>`).join("")}
          </select>
          <p class="list-meta" id="priceMeta">Memuat…</p>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Layanan</th><th>Kategori</th><th>Item</th><th>Harga</th><th>Estimasi</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="priceBody"><tr><td colspan="7" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("priceBody");
    const filter = document.getElementById("filterService");
    const meta = document.getElementById("priceMeta");
    let rows = [];

    const scopeKey = (item) => `${item.serviceSlug || ""}::${item.kategori || ""}`;

    const paint = () => {
      const slug = filter.value;
      const groups = new Map();
      rows.forEach((item) => {
        const key = scopeKey(item);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
      });
      const positions = new Map();
      groups.forEach((group) => {
        sortByOrder(group).forEach((item, index) => {
          positions.set(item.id, { index, total: group.length });
        });
      });
      const list = (slug ? rows.filter((r) => r.serviceSlug === slug) : [...rows]).sort((a, b) => {
        const s = String(a.serviceSlug || "").localeCompare(String(b.serviceSlug || ""));
        if (s !== 0) return s;
        const k = String(a.kategori || "").localeCompare(String(b.kategori || ""));
        if (k !== 0) return k;
        return (Number(a.order) || 1) - (Number(b.order) || 1);
      });
      body.innerHTML = list.length
        ? list.map((item) => row(item, positions.get(item.id))).join("")
        : `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="tag"></i></div><strong>Belum ada item harga</strong><p>Tambahkan item pricelist pertama.</p></div></td></tr>`;
      meta.textContent = `${list.length} item`;
      refreshIcons();
    };

    body.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        const item = rows.find((entry) => entry.id === move.dataset.id);
        if (!item) return;
        try {
          const updates = await moveOrder(
            "pricelists",
            rows,
            move.dataset.id,
            move.dataset.move,
            (entry) => scopeKey(entry) === scopeKey(item)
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
        title: "Hapus item pricelist",
        message: "Item ini akan dihapus permanen.",
      });
      if (!ok) return;
      try {
        await deleteDocument("pricelists", btn.dataset.del);
        toast("Item dihapus");
        rows = rows.filter((r) => r.id !== btn.dataset.del);
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    filter.addEventListener("change", paint);

    try {
      rows = await fetchCollection("pricelists");
      paint();
    } catch (error) {
      console.error(error);
      body.innerHTML = `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div></td></tr>`;
      refreshIcons();
    }
  },
};

export const form = {
  key: "pricelist-form",
  render() {
    return {
      crumbs: "Pricelist / Form",
      html: `
        <div class="page-head">
          <div><p class="eyebrow">Layanan</p><h1 id="formTitle">Tambah Item Pricelist</h1></div>
        </div>
        <form id="priceForm" class="stack" style="max-width:760px;">
          <section class="form-card"><div class="form-card-body">
            <div class="form-grid">
              ${selectField({ label: "Layanan *", id: "serviceSlug", required: true, options: SERVICE_OPTIONS, placeholder: "Pilih layanan" })}
              ${field({ label: "Kategori *", id: "kategori", required: true, placeholder: "Perbaikan Hardware", attrs: 'list="kategoriOptions"' })}
              <datalist id="kategoriOptions">${KATEGORI_SUGGEST.map((k) => `<option value="${k}"></option>`).join("")}</datalist>
              ${field({ label: "Nama Item *", id: "nama", required: true, placeholder: "Contoh: Ganti LCD" })}
              ${field({ label: "Deskripsi", id: "deskripsi", type: "textarea", rows: 2, span: true })}
              ${field({ label: "Harga (Rp) *", id: "harga", type: "number", required: true, min: 0, step: 1000, placeholder: "150000" })}
              ${field({ label: "Harga Promo (Rp)", id: "hargaPromo", type: "number", min: 0, step: 1000, placeholder: "Kosongkan jika tidak ada" })}
              ${selectField({ label: "Estimasi", id: "estimasi", options: ESTIMASI, placeholder: "Pilih estimasi" })}
              ${selectField({ label: "Garansi", id: "garansi", options: GARANSI, placeholder: "Pilih garansi" })}
              <div class="field"><label>Tampilkan</label><label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif di website</label></div>
            </div>
          </div></section>
          <div class="form-actions">
            <a class="btn btn-secondary" href="#/pricelists"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan</button>
          </div>
        </form>`,
    };
  },
  async mount(ctx) {
    const id = ctx.params?.id || null;
    if (id) {
      try {
        const existing = await fetchDoc("pricelists", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit Item Pricelist";
          ["serviceSlug", "kategori", "nama", "deskripsi", "harga", "hargaPromo", "estimasi", "garansi"].forEach((key) =>
            setVal(key, existing[key] ?? "")
          );
          setChecked("aktif", existing.aktif !== false);
          ["estimasi", "garansi"].forEach((key) => {
            const el = document.getElementById(key);
            if (existing[key] && ![...el.options].some((o) => o.value === existing[key])) {
              const opt = document.createElement("option");
              opt.value = existing[key];
              opt.textContent = existing[key];
              el.appendChild(opt);
            }
            setVal(key, existing[key] ?? "");
          });
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat item", "err");
      }
    }
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const serviceSlug = val("serviceSlug");
      const kategori = val("kategori").trim();
      const nama = val("nama").trim();
      const harga = Number(val("harga"));
      if (!serviceSlug || !kategori || !nama || !Number.isFinite(harga) || harga <= 0) {
        toast("Layanan, kategori, nama, dan harga wajib diisi", "err");
        return;
      }
      const promoRaw = val("hargaPromo");
      let order = 1;
      if (id) {
        const current = await fetchDoc("pricelists", id);
        order = current?.order ?? 1;
      } else {
        try {
          order = nextOrder(
            await fetchCollection("pricelists"),
            (entry) => entry.serviceSlug === serviceSlug && (entry.kategori || "") === kategori
          );
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        serviceSlug,
        kategori,
        nama,
        deskripsi: val("deskripsi").trim(),
        harga,
        hargaPromo: promoRaw === "" ? null : Number(promoRaw),
        estimasi: val("estimasi"),
        garansi: val("garansi"),
        order,
        aktif: isChecked("aktif"),
        updatedAt: nowISO(),
      };
      try {
        if (id) await updateDocument("pricelists", id, payload);
        else await createDoc("pricelists", { ...payload, createdAt: nowISO() });
        toast("Item pricelist disimpan");
        go("#/pricelists");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
