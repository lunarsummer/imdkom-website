import { fetchCollection, fetchDoc, setDocument, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction, openModal, closeModal } from "../components/modal.js";
import { field, selectField, orderButtons } from "../components/forms.js";

const CATEGORIES = [
  { value: "cpu", label: "CPU" },
  { value: "mainboard", label: "Mainboard" },
  { value: "ram", label: "RAM" },
  { value: "storage", label: "Storage" },
  { value: "vga", label: "VGA" },
  { value: "psu", label: "PSU" },
  { value: "casing", label: "Casing" },
];
const CAT_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label]));

const SPECS = {
  cpu: [
    { key: "socket", label: "Socket *", type: "text", placeholder: "LGA1700" },
    { key: "generasi", label: "Generasi", type: "text", placeholder: "Intel 13th Gen" },
    { key: "core", label: "Core *", type: "number", min: 1 },
    { key: "thread", label: "Thread *", type: "number", min: 1 },
    { key: "baseClock", label: "Base Clock", type: "text", placeholder: "3.4 GHz" },
    { key: "boostClock", label: "Boost Clock", type: "text", placeholder: "4.8 GHz" },
    { key: "tdp", label: "TDP (W) *", type: "number", min: 0 },
    { key: "igpu", label: "Memiliki iGPU", type: "bool" },
    { key: "ramSupport", label: "Dukungan RAM *", type: "multi", options: ["DDR3", "DDR4", "DDR5"] },
  ],
  mainboard: [
    { key: "socket", label: "Socket *", type: "text", placeholder: "AM5" },
    { key: "chipset", label: "Chipset *", type: "text", placeholder: "B650" },
    { key: "ramType", label: "Tipe RAM", type: "select", options: ["DDR3", "DDR4", "DDR5"] },
    { key: "ramSlot", label: "Slot RAM", type: "number", min: 1 },
    { key: "maxRam", label: "Max RAM (GB)", type: "number", min: 1 },
    { key: "formFactor", label: "Form Factor *", type: "select", options: ["ITX", "mATX", "ATX", "E-ATX"] },
    { key: "storageSupport", label: "Dukungan Storage *", type: "multi", options: ["SATA", "M.2 NVMe", "M.2 SATA"] },
  ],
  ram: [
    { key: "type", label: "Tipe *", type: "select", options: ["DDR3", "DDR4", "DDR5"] },
    { key: "capacity", label: "Kapasitas (GB) *", type: "number", min: 1 },
    { key: "speed", label: "Kecepatan", type: "text", placeholder: "3200 MHz" },
    { key: "kit", label: "Kit", type: "text", placeholder: "2x8GB" },
  ],
  storage: [
    { key: "type", label: "Tipe *", type: "select", options: ["SSD", "HDD", "SSHD"] },
    { key: "interface", label: "Interface *", type: "select", options: ["SATA", "M.2 NVMe", "M.2 SATA"] },
    { key: "capacity", label: "Kapasitas (GB) *", type: "number", min: 1 },
    { key: "speed", label: "Kecepatan", type: "text", placeholder: "500 MB/s" },
  ],
  vga: [
    { key: "chipset", label: "Chipset", type: "text", placeholder: "RTX 4060" },
    { key: "vram", label: "VRAM", type: "text", placeholder: "8GB GDDR6" },
    { key: "tdp", label: "TDP (W) *", type: "number", min: 0 },
    { key: "length", label: "Panjang (mm)", type: "number", min: 0 },
    { key: "powerConnector", label: "Power Connector", type: "text", placeholder: "8-pin" },
  ],
  psu: [
    { key: "wattage", label: "Daya (W) *", type: "number", min: 1 },
    { key: "efficiency", label: "Efisiensi", type: "text", placeholder: "80+ Bronze" },
    { key: "modular", label: "Modular", type: "select", options: ["Non-Modular", "Semi-Modular", "Full Modular"] },
  ],
  casing: [
    { key: "maxGpuLength", label: "Max GPU (mm)", type: "number", min: 0 },
    { key: "maxCoolerHeight", label: "Max Cooler (mm)", type: "number", min: 0 },
    { key: "psuSupport", label: "Dukungan PSU", type: "text", placeholder: "ATX" },
    { key: "formFactor", label: "Form Factor *", type: "multi", options: ["ITX", "mATX", "ATX", "E-ATX"] },
  ],
};

function specSummary(item) {
  const spec = item.spesifikasi || {};
  return Object.entries(spec)
    .filter(([, v]) => v !== "" && v !== null && v !== undefined && !(Array.isArray(v) && !v.length))
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : v}`)
    .join(" · ");
}

function row(item, position = { index: 0, total: 1 }) {
  return `
    <tr>
      <td data-label="Urutan"><span class="mono">${escapeHtml(item.order ?? 1)}</span></td>
      <td data-label="Komponen">
        <span class="cell-strong">${escapeHtml(item.nama || "-")}</span>
        <span class="cell-sub mono">${escapeHtml(item.id || "")}</span>
      </td>
      <td data-label="Kategori"><span class="stamp stamp-info">${escapeHtml(CAT_LABEL[item.kategori] || item.kategori || "-")}</span></td>
      <td data-label="Brand">${escapeHtml(item.brand || "-")}</td>
      <td data-label="Spesifikasi"><span class="cell-sub" style="margin:0;max-width:320px;">${escapeHtml(specSummary(item) || "-")}</span></td>
      <td data-label="Status"><span class="stamp ${item.aktif !== false ? "stamp-ok" : "stamp-gray"}">${item.aktif !== false ? "Aktif" : "Nonaktif"}</span></td>
      <td data-label="Aksi">
        <div class="row-actions">
          ${orderButtons(item.id, { canUp: position.index > 0, canDown: position.index < position.total - 1 })}
          <a class="icon-btn" href="#/pc-components/${encodeURIComponent(item.id)}" title="Edit"><i data-lucide="pencil"></i></a>
          <button class="icon-btn danger" type="button" data-del="${escapeHtml(item.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
        </div>
      </td>
    </tr>`;
}

export default {
  key: "pc-components",
  render() {
    return {
      crumbs: "PC Components",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Layanan</p>
            <h1>PC Components</h1>
            <p>Database komponen untuk fitur rakit komputer.</p>
          </div>
          <div class="page-actions">
            <button class="btn btn-secondary" id="importBtn"><i data-lucide="upload"></i> Import JSON</button>
            <a class="btn btn-primary" href="#/pc-components/new"><i data-lucide="plus"></i> Tambah Komponen</a>
          </div>
        </div>
        <div class="toolbar">
          <select class="select" id="filterKategori">
            <option value="">Semua Kategori</option>
            ${CATEGORIES.map((c) => `<option value="${c.value}">${c.label}</option>`).join("")}
          </select>
          <div class="search-box" style="max-width:24rem;">
            <i data-lucide="search"></i>
            <input id="searchInput" type="text" placeholder="Cari nama atau brand..." />
          </div>
          <p class="list-meta" id="pcMeta">Memuat…</p>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Urutan</th><th>Komponen</th><th>Kategori</th><th>Brand</th><th>Spesifikasi</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="pcBody"><tr><td colspan="7" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("pcBody");
    const filter = document.getElementById("filterKategori");
    const search = document.getElementById("searchInput");
    const meta = document.getElementById("pcMeta");
    let rows = [];

    const paint = () => {
      const cat = filter.value;
      const q = search.value.trim().toLowerCase();
      const groups = new Map();
      rows.forEach((item) => {
        if (!groups.has(item.kategori)) groups.set(item.kategori, []);
        groups.get(item.kategori).push(item);
      });
      const positions = new Map();
      groups.forEach((group) => {
        sortByOrder(group).forEach((item, index) => {
          positions.set(item.id, { index, total: group.length });
        });
      });
      const list = rows
        .filter((r) => (cat ? r.kategori === cat : true))
        .filter((r) =>
          q
            ? String(r.nama || "").toLowerCase().includes(q) ||
              String(r.brand || "").toLowerCase().includes(q)
            : true
        )
        .sort((a, b) => {
          const c = String(a.kategori || "").localeCompare(String(b.kategori || ""));
          if (c !== 0) return c;
          return (Number(a.order) || 1) - (Number(b.order) || 1);
        });
      body.innerHTML = list.length
        ? list.map((item) => row(item, positions.get(item.id))).join("")
        : `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="cpu"></i></div><strong>Belum ada komponen</strong><p>Tambahkan komponen pertama.</p></div></td></tr>`;
      meta.textContent = `${list.length} komponen`;
      refreshIcons();
    };

    body.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        const item = rows.find((entry) => entry.id === move.dataset.id);
        if (!item) return;
        try {
          const updates = await moveOrder(
            "pc_components",
            rows,
            move.dataset.id,
            move.dataset.move,
            (entry) => entry.kategori === item.kategori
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
        title: "Hapus komponen",
        message: "Komponen ini akan dihapus permanen.",
      });
      if (!ok) return;
      try {
        await deleteDocument("pc_components", btn.dataset.del);
        toast("Komponen dihapus");
        rows = rows.filter((r) => r.id !== btn.dataset.del);
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    filter.addEventListener("change", paint);
    search.addEventListener("input", paint);

    document.getElementById("importBtn").addEventListener("click", () => {
      const el = openModal({
        title: "Import Komponen (JSON)",
        body: `
          <p class="modal-text" style="margin-bottom:10px;">Tempel array JSON. Setiap item wajib memiliki <span class="mono">id</span>. Item dengan id yang sama akan ditimpa.</p>
          <textarea class="textarea" id="importJson" rows="10" placeholder='[{"id":"cpu-i5-13400","kategori":"cpu","nama":"Intel Core i5-13400"}]' style="font-family:var(--font-mono);font-size:11px;"></textarea>
          <div id="importStatus" class="field-help" style="margin-top:8px;"></div>`,
        footer: `
          <button class="btn btn-secondary" data-modal-close type="button">Batal</button>
          <button class="btn btn-primary" id="doImport" type="button">Import</button>`,
      });
      el.querySelector("#doImport").addEventListener("click", async () => {
        const status = el.querySelector("#importStatus");
        let data;
        try {
          data = JSON.parse(el.querySelector("#importJson").value);
        } catch {
          status.textContent = "JSON tidak valid.";
          return;
        }
        if (!Array.isArray(data) || !data.length) {
          status.textContent = "Harus berupa array dan tidak kosong.";
          return;
        }
        const invalid = data.find((item) => !item.id);
        if (invalid) {
          status.textContent = "Semua item wajib memiliki id.";
          return;
        }
        status.textContent = `Mengimpor ${data.length} item…`;
        let done = 0;
        for (const item of data) {
          const { id, ...rest } = item;
          await setDocument("pc_components", id, rest, false);
          done += 1;
        }
        toast(`${done} komponen diimpor`);
        closeModal();
        rows = await fetchCollection("pc_components");
        paint();
      });
    });

    try {
      rows = await fetchCollection("pc_components");
      paint();
    } catch (error) {
      console.error(error);
      body.innerHTML = `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div></td></tr>`;
      refreshIcons();
    }
  },
};

function specFieldHtml(fieldDef, cat) {
  const id = `spec-${cat}-${fieldDef.key}`;
  if (fieldDef.type === "bool") {
    return `<div class="field"><label>${fieldDef.label}</label><label class="checkline" style="height:38px;"><input type="checkbox" id="${id}" /> Ya</label></div>`;
  }
  if (fieldDef.type === "multi") {
    return `<div class="field"><label>${fieldDef.label}</label><div style="display:flex;gap:14px;flex-wrap:wrap;padding:10px 0;">
      ${fieldDef.options
        .map(
          (opt) =>
            `<label class="checkline"><input type="checkbox" data-spec-multi="${fieldDef.key}" value="${escapeHtml(opt)}" /> ${escapeHtml(opt)}</label>`
        )
        .join("")}
    </div></div>`;
  }
  if (fieldDef.type === "select") {
    return `<div class="field">
      <label for="${id}">${fieldDef.label}</label>
      <select class="select" id="${id}" data-spec="${fieldDef.key}">
        <option value="">Pilih</option>
        ${fieldDef.options
          .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
          .join("")}
      </select>
    </div>`;
  }
  return field({
    label: fieldDef.label,
    id,
    type: fieldDef.type,
    min: fieldDef.min,
    placeholder: fieldDef.placeholder || "",
  }).replace(`<input class="input"`, `<input class="input" data-spec="${fieldDef.key}"`);
}

export const form = {
  key: "pc-component-form",
  render() {
    return {
      crumbs: "PC Components / Form",
      html: `
        <div class="page-head">
          <div><p class="eyebrow">Layanan</p><h1 id="formTitle">Tambah Komponen</h1></div>
        </div>
        <form id="pcForm" class="stack" style="max-width:900px;">
          <section class="form-card">
            <div class="form-card-body">
              <div class="form-grid">
                ${selectField({ label: "Kategori *", id: "kategori", required: true, options: CATEGORIES, placeholder: "Pilih kategori" })}
                ${field({ label: "ID Dokumen *", id: "docId", required: true, placeholder: "cpu-i5-13400", help: "Format: kategori-nama. Tidak bisa diubah saat edit." })}
                ${field({ label: "Nama Komponen *", id: "nama", required: true, placeholder: "Intel Core i5-13400" })}
                ${field({ label: "Brand", id: "brand", placeholder: "Intel" })}
                <div class="field"><label>Tampilkan</label><label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif</label></div>
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Spesifikasi</h2><p>Field mengikuti kategori yang dipilih.</p></div></div>
            <div class="form-card-body">
              ${Object.entries(SPECS)
                .map(
                  ([cat, fields]) => `
                <div class="spec-section" data-spec-section="${cat}" hidden>
                  <div class="spec-grid">${fields.map((f) => specFieldHtml(f, cat)).join("")}</div>
                </div>`
                )
                .join("")}
            </div>
          </section>

          <div class="form-actions">
            <a class="btn btn-secondary" href="#/pc-components"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan</button>
          </div>
        </form>`,
    };
  },
  async mount(ctx) {
    const id = ctx.params?.id || null;
    const kategori = document.getElementById("kategori");
    const docId = document.getElementById("docId");
    let existing = null;

    const showSpec = () => {
      document.querySelectorAll("[data-spec-section]").forEach((section) => {
        section.hidden = section.dataset.specSection !== kategori.value;
      });
    };

    if (id) {
      try {
        existing = await fetchDoc("pc_components", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit Komponen";
          setVal("kategori", existing.kategori);
          setVal("docId", existing.id);
          docId.disabled = true;
          setVal("nama", existing.nama);
          setVal("brand", existing.brand);
          setChecked("aktif", existing.aktif !== false);
          const spec = existing.spesifikasi || {};
          const section = document.querySelector(`[data-spec-section="${existing.kategori}"]`);
          Object.entries(spec).forEach(([key, value]) => {
            const single = section?.querySelector(`#spec-${existing.kategori}-${key}`);
            if (single) {
              if (single.type === "checkbox") single.checked = Boolean(value);
              else single.value = value ?? "";
            }
            if (Array.isArray(value)) {
              section
                ?.querySelectorAll(`[data-spec-multi="${key}"]`)
                .forEach((box) => (box.checked = value.includes(box.value)));
            }
          });
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat komponen", "err");
      }
    }

    kategori.addEventListener("change", showSpec);
    showSpec();
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const cat = kategori.value;
      const docIdValue = docId.value.trim();
      const nama = val("nama").trim();
      if (!cat || !docIdValue || !nama) {
        toast("Kategori, ID, dan nama wajib diisi", "err");
        return;
      }

      const spec = {};
      const section = document.querySelector(`[data-spec-section="${cat}"]`);
      (SPECS[cat] || []).forEach((f) => {
        if (f.type === "multi") {
          spec[f.key] = [...section.querySelectorAll(`[data-spec-multi="${f.key}"]:checked`)].map(
            (box) => box.value
          );
        } else if (f.type === "bool") {
          spec[f.key] = section.querySelector(`#spec-${cat}-${f.key}`).checked;
        } else if (f.type === "number") {
          const raw = section.querySelector(`#spec-${cat}-${f.key}`).value;
          if (raw !== "") spec[f.key] = Number(raw);
        } else {
          spec[f.key] = section.querySelector(`#spec-${cat}-${f.key}`).value.trim();
        }
      });

      let order = existing?.order ?? 1;
      if (!id) {
        try {
          order = nextOrder(
            await fetchCollection("pc_components"),
            (entry) => entry.kategori === cat
          );
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        kategori: cat,
        nama,
        brand: val("brand").trim(),
        order,
        aktif: isChecked("aktif"),
        spesifikasi: spec,
        updatedAt: nowISO(),
      };

      try {
        if (id) {
          await updateDocument("pc_components", id, payload);
        } else {
          const exists = await fetchDoc("pc_components", docIdValue);
          if (exists) {
            toast("ID dokumen sudah dipakai", "err");
            return;
          }
          await setDocument("pc_components", docIdValue, { ...payload, createdAt: nowISO() }, false);
        }
        toast("Komponen disimpan");
        go("#/pc-components");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
