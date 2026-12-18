import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml, fmtDateID } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, imageField, wireImageField, thumb, orderButtons } from "../components/forms.js";

const TIPE = ["Full Time", "Part Time", "Freelance", "Magang", "Kontrak"];
const KATEGORI = [
  "IT Support",
  "Hardware Repair",
  "Networking",
  "Programming",
  "Administrasi",
  "Content & Marketing",
  "Pelayanan Pelanggan",
  "Lainnya",
];

function row(job, index, total) {
  return `
    <tr>
      <td data-label="Urutan"><span class="mono">${escapeHtml(job.order ?? 1)}</span></td>
      <td data-label="Thumbnail">${thumb(job.gambar, 46)}</td>
      <td data-label="Posisi">
        <span class="cell-strong">${escapeHtml(job.judul || "-")}</span>
        ${job.lokasi ? `<span class="cell-sub">${escapeHtml(job.lokasi)}</span>` : ""}
      </td>
      <td data-label="Tipe"><span class="stamp stamp-info">${escapeHtml(job.tipe || "-")}</span></td>
      <td data-label="Kategori">${escapeHtml(job.kategori || "-")}</td>
      <td data-label="Deadline">${job.deadline ? escapeHtml(fmtDateID(job.deadline)) : "-"}</td>
      <td data-label="Status"><span class="stamp ${job.aktif !== false ? "stamp-ok" : "stamp-gray"}">${job.aktif !== false ? "Aktif" : "Nonaktif"}</span></td>
      <td data-label="Aksi">
        <div class="row-actions">
          ${orderButtons(job.id, { canUp: index > 0, canDown: index < total - 1 })}
          <a class="icon-btn" href="#/jobs/${encodeURIComponent(job.id)}" title="Edit"><i data-lucide="pencil"></i></a>
          <button class="icon-btn danger" type="button" data-del="${escapeHtml(job.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
        </div>
      </td>
    </tr>`;
}

export default {
  key: "jobs",
  render() {
    return {
      crumbs: "Karir",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Konten</p>
            <h1>Karir</h1>
            <p>Kelola lowongan kerja yang tampil di halaman karir.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/jobs/new"><i data-lucide="plus"></i> Tambah Lowongan</a>
          </div>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Urutan</th><th>Thumbnail</th><th>Judul Posisi</th><th>Tipe</th><th>Kategori</th><th>Deadline</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="jobsBody"><tr><td colspan="8" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("jobsBody");
    let rows = [];
    const paint = () => {
      body.innerHTML = rows.length
        ? rows.map((job, index) => row(job, index, rows.length)).join("")
        : `<tr><td colspan="8"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="briefcase"></i></div><strong>Belum ada lowongan</strong><p>Tambahkan lowongan pertama.</p></div></td></tr>`;
      refreshIcons();
    };
    const load = async () => {
      try {
        rows = sortByOrder(await fetchCollection("jobs"));
        paint();
      } catch (error) {
        console.error(error);
        body.innerHTML = `<tr><td colspan="8"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div></td></tr>`;
        refreshIcons();
      }
    };

    body.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        try {
          const updates = await moveOrder("jobs", rows, move.dataset.id, move.dataset.move);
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
        title: "Hapus lowongan",
        message: "Lowongan ini akan dihapus permanen dari halaman karir.",
      });
      if (!ok) return;
      try {
        await deleteDocument("jobs", btn.dataset.del);
        toast("Lowongan dihapus");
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
  key: "job-form",
  render() {
    return {
      crumbs: "Karir / Form",
      html: `
        <div class="page-head">
          <div><p class="eyebrow">Konten</p><h1 id="formTitle">Tambah Lowongan</h1></div>
        </div>
        <form id="jobForm" class="stack">
          <section class="form-card">
            <div class="form-card-head"><div><h2>Informasi Lowongan</h2></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Judul Posisi *", id: "judul", required: true, placeholder: "Contoh: Teknisi Komputer" })}
                ${selectField({ label: "Tipe Kerja *", id: "tipe", required: true, options: TIPE, placeholder: "Pilih tipe" })}
                ${field({ label: "Kategori *", id: "kategori", required: true, placeholder: "IT Support", attrs: 'list="kategoriOptions"' })}
                <datalist id="kategoriOptions">${KATEGORI.map((k) => `<option value="${k}"></option>`).join("")}</datalist>
                ${field({ label: "Lokasi", id: "lokasi", placeholder: "Yogyakarta (On-site)" })}
                ${field({ label: "Gaji / Kompensasi", id: "gaji", placeholder: "Rp 3.500.000 – Rp 5.000.000", help: "Kosongkan jika dibicarakan saat interview." })}
                ${field({ label: "Deadline Lamaran", id: "deadline", type: "date" })}
                <div class="field"><label>Tampilkan</label><label class="checkline" style="height:38px;"><input type="checkbox" id="aktif" checked /> Aktif di halaman karir</label></div>
                ${field({ label: "Deskripsi Singkat", id: "deskripsiSingkat", type: "textarea", rows: 2, span: true, attrs: 'maxlength="200"' })}
                ${field({ label: "Deskripsi Lengkap", id: "deskripsi", type: "textarea", rows: 3, span: true })}
                ${field({ label: "Ketentuan & Persyaratan", id: "ketentuan", type: "textarea", rows: 4, span: true, help: "Satu poin per baris.", attrs: 'style="font-family:var(--font-mono);font-size:11px;"' })}
                ${field({ label: "Tanggung Jawab", id: "tanggungJawab", type: "textarea", rows: 4, span: true, help: "Satu poin per baris.", attrs: 'style="font-family:var(--font-mono);font-size:11px;"' })}
                ${field({ label: "Kriteria Kandidat", id: "kriteria", type: "textarea", rows: 4, span: true, help: "Satu poin per baris.", attrs: 'style="font-family:var(--font-mono);font-size:11px;"' })}
              </div>
            </div>
          </section>
          <section class="form-card">
            <div class="form-card-body">
              ${imageField({ id: "gambar", label: "Thumbnail / Cover", help: "Rasio 16:10, otomatis dioptimasi Cloudinary.", buttonLabel: "Upload Thumbnail" })}
            </div>
          </section>
          <div class="form-actions">
            <a class="btn btn-secondary" href="#/jobs"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan</button>
          </div>
        </form>`,
    };
  },
  async mount(ctx) {
    const id = ctx.params?.id || null;
    if (id) {
      try {
        const existing = await fetchDoc("jobs", id);
        if (existing) {
          document.getElementById("formTitle").textContent = "Edit Lowongan";
          ["judul", "tipe", "kategori", "lokasi", "gaji", "deadline", "deskripsiSingkat", "deskripsi", "ketentuan", "tanggungJawab", "kriteria", "gambar"].forEach((key) =>
            setVal(key, existing[key] ?? "")
          );
          setChecked("aktif", existing.aktif !== false);
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat lowongan", "err");
      }
    }
    wireImageField({ id: "gambar", folder: "lowongan", aspect: 1.6, maxFileSize: 5000000 });
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const judul = val("judul").trim();
      const tipe = val("tipe");
      const kategori = val("kategori").trim();
      if (!judul || !tipe || !kategori) {
        toast("Judul, tipe, dan kategori wajib diisi", "err");
        return;
      }
      let order = 1;
      if (id) {
        const current = await fetchDoc("jobs", id);
        order = current?.order ?? 1;
      } else {
        try {
          order = nextOrder(await fetchCollection("jobs"));
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        judul,
        tipe,
        kategori,
        lokasi: val("lokasi").trim(),
        gaji: val("gaji").trim(),
        deadline: val("deadline"),
        order,
        deskripsiSingkat: val("deskripsiSingkat").trim(),
        deskripsi: val("deskripsi").trim(),
        ketentuan: val("ketentuan").trim(),
        tanggungJawab: val("tanggungJawab").trim(),
        kriteria: val("kriteria").trim(),
        gambar: val("gambar").trim(),
        aktif: isChecked("aktif"),
        updatedAt: nowISO(),
      };
      try {
        if (id) await updateDocument("jobs", id, payload);
        else await createDoc("jobs", { ...payload, createdAt: nowISO() });
        toast("Lowongan disimpan");
        go("#/jobs");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
