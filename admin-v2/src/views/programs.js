import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, sortByOrder, nextOrder, nowISO } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml, formatRupiah } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go, numberOr } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, checkboxField, imageField, wireImageField, thumb, mountListEditor, attachRupiahMask, rupiahOrEmpty, orderButtons } from "../components/forms.js";
import { updateDocument as updateSub } from "../lib/db.js";
import { auth } from "../lib/firebase.js";

const KATEGORI = [
  "Kursus Reguler",
  "Kursus Privat",
  "Kursus Singkat",
  "Kursus Online",
  "Sertifikasi",
  "Microsoft Office",
  "Lainnya",
];
const LEVEL = [
  { value: "", label: "Tidak ditentukan" },
  { value: "Pemula", label: "Pemula" },
  { value: "Menengah", label: "Menengah" },
  { value: "Mahir", label: "Mahir" },
];

function row(item, index, total) {
  return `
    <tr>
      <td data-label="Urutan"><span class="mono">${escapeHtml(item.order ?? 1)}</span></td>
      <td data-label="Gambar">${thumb(item.gambar, 46)}</td>
      <td data-label="Program">
        <span class="cell-strong">${escapeHtml(item.nama || "-")}</span>
        ${item.durasi ? `<span class="cell-sub">${escapeHtml(item.durasi)}</span>` : ""}
      </td>
      <td data-label="Kategori">${escapeHtml(item.kategori || "-")}</td>
      <td data-label="Harga">${item.harga ? escapeHtml(item.harga) : "-"}</td>
      <td data-label="Status"><span class="stamp ${item.aktif !== false ? "stamp-ok" : "stamp-gray"}">${item.aktif !== false ? "Aktif" : "Nonaktif"}</span></td>
      <td data-label="Aksi">
        <div class="row-actions">
          ${orderButtons(item.id, { canUp: index > 0, canDown: index < total - 1 })}
          <a class="icon-btn" href="#/programs/${encodeURIComponent(item.id)}" title="Edit"><i data-lucide="pencil"></i></a>
          <button class="icon-btn danger" type="button" data-del="${escapeHtml(item.id)}" title="Hapus"><i data-lucide="trash-2"></i></button>
        </div>
      </td>
    </tr>`;
}

export default {
  key: "programs",
  render() {
    return {
      crumbs: "Daftar Program",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Kursus</p>
            <h1>Daftar Program</h1>
            <p>Program kursus yang tampil di website.</p>
          </div>
          <div class="page-actions">
            <a class="btn btn-primary" href="#/programs/new"><i data-lucide="plus"></i> Tambah Program</a>
          </div>
        </div>
        <section class="panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Urutan</th><th>Gambar</th><th>Program</th><th>Kategori</th><th>Harga</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody id="programsBody"><tr><td colspan="7" class="empty-sm" style="text-align:center;color:var(--faint);">Memuat…</td></tr></tbody>
            </table>
          </div>
        </section>`,
    };
  },
  async mount() {
    refreshIcons();
    const body = document.getElementById("programsBody");
    let rows = [];
    const paint = () => {
      body.innerHTML = rows.length
        ? rows.map((item, index) => row(item, index, rows.length)).join("")
        : `<tr><td colspan="7"><div class="empty" style="border:0;"><div class="empty-icon"><i data-lucide="book-open"></i></div><strong>Belum ada program</strong><p>Tambahkan program pertama.</p></div></td></tr>`;
      refreshIcons();
    };
    const load = async () => {
      try {
        rows = sortByOrder(await fetchCollection("programs"));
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
          const updates = await moveOrder("programs", rows, move.dataset.id, move.dataset.move);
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
        title: "Hapus program",
        message: "Program ini akan dihapus permanen dari website.",
      });
      if (!ok) return;
      try {
        await deleteDocument("programs", btn.dataset.del);
        toast("Program dihapus");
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
  key: "program-form",
  render() {
    return {
      crumbs: "Daftar Program / Form",
      html: `
        <div class="page-head">
          <div><p class="eyebrow">Kursus</p><h1 id="formTitle">Tambah Program</h1><div id="submissionBanner"></div></div>
        </div>
        <form id="programForm" class="stack" style="max-width:900px;">
          <section class="form-card">
            <div class="form-card-head"><div><h2>Informasi Program</h2></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Nama Program *", id: "nama", required: true, placeholder: "Contoh: Kursus Komputer Dasar" })}
                ${selectField({ label: "Kategori *", id: "kategori", required: true, options: KATEGORI, placeholder: "Pilih kategori" })}
                ${field({ label: "Deskripsi Singkat", id: "deskripsiSingkat", type: "textarea", rows: 2, span: true, attrs: 'maxlength="100"' })}
                ${field({ label: "Deskripsi", id: "deskripsi", type: "textarea", rows: 4, span: true })}
                ${field({ label: "Harga", id: "harga", placeholder: "Rp 1.500.000" })}
                ${field({ label: "Durasi", id: "durasi", placeholder: "3 bulan" })}
                ${selectField({ label: "Level", id: "level", options: LEVEL })}
                ${field({ label: "Total Pertemuan", id: "totalPertemuan", type: "number", min: 1, step: 1 })}
                ${field({ label: "Jam per Sesi", id: "jamPerSesi", type: "number", min: 0.5, step: 0.5 })}
                ${field({ label: "Harga Promo", id: "hargaPromo", placeholder: "Rp 1.200.000" })}
                ${field({ label: "Label Promo", id: "labelPromo", placeholder: "PROMO", attrs: 'maxlength="20"' })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Kelas</h2><p>Atur ketersediaan kelas reguler dan privat.</p></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                <div class="field"><label>Kelas Reguler</label><label class="checkline" style="height:38px;"><input type="checkbox" id="kelasRegulerAktif" checked /> Tersedia</label></div>
                <div class="field"><label>Kelas Privat</label><label class="checkline" style="height:38px;"><input type="checkbox" id="kelasPrivatAktif" /> Tersedia</label></div>
                ${field({ label: "Persen Biaya Privat (%)", id: "persenPrivat", type: "number", value: 25, min: 0, max: 200, step: 1 })}
                ${field({ label: "Harga Promo Privat", id: "hargaPromoPrivat", placeholder: "Rp 1.500.000" })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Materi & Benefit</h2></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                <div class="field"><label>Materi *</label><div id="materiList"></div></div>
                <div class="field"><label>Benefit *</label><div id="benefitList"></div></div>
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-body">
              ${imageField({ id: "gambar", label: "Gambar Program", help: "Opsional. Otomatis dioptimasi Cloudinary." })}
              ${checkboxField({ label: "Aktif di website", id: "aktif", checked: true })}
            </div>
          </section>

          <div class="form-actions">
            <a class="btn btn-secondary" href="#/programs"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan Program</button>
          </div>
        </form>`,
    };
  },
  async mount(ctx) {
    const id = ctx.params?.id || null;
    const submissionId = ctx.query?.submissionId || null;
    let existing = null;
    let submission = null;

    if (id) {
      try {
        existing = await fetchDoc("programs", id);
      } catch (error) {
        console.error(error);
      }
    }

    if (!existing && submissionId) {
      try {
        submission = await fetchDoc("programSubmissions", submissionId);
        if (submission) {
          document.getElementById("submissionBanner").innerHTML = `
            <div class="cover-strip" style="margin-top:10px;">
              <i data-lucide="file-check"></i>
              <div style="font-size:11.5px;color:var(--muted);">Membuat program dari usulan <strong>${escapeHtml(submission.judul || "")}</strong> oleh ${escapeHtml(submission.tentorNama || "tentor")}.</div>
            </div>`;
        }
      } catch (error) {
        console.error(error);
      }
    }

    let materiEditor;
    let benefitEditor;

    const fill = (data) => {
      ["nama", "kategori", "deskripsiSingkat", "deskripsi", "durasi", "level", "harga", "hargaPromo", "labelPromo", "hargaPromoPrivat", "gambar"].forEach((key) =>
        setVal(key, data[key] ?? "")
      );
      setVal("totalPertemuan", data.totalPertemuan ?? "");
      setVal("jamPerSesi", data.jamPerSesi ?? "");
      setVal("persenPrivat", data.persenPrivat ?? 25);
      setChecked("kelasRegulerAktif", data.kelasRegulerAktif !== false);
      setChecked("kelasPrivatAktif", Boolean(data.kelasPrivatAktif));
      setChecked("aktif", data.aktif !== false);
    };

    if (existing) {
      document.getElementById("formTitle").textContent = "Edit Program";
      fill(existing);
    } else if (submission) {
      fill({
        nama: submission.judul || "",
        deskripsi: submission.deskripsi || "",
        deskripsiSingkat: submission.deskripsiSingkat || "",
        level: submission.level || "",
        gambar: submission.thumbnailUrl || "",
      });
    }

    const initialMateri = existing?.materi || submission?.materi || [];
    const initialBenefit = existing?.benefit || submission?.benefit || [];
    materiEditor = mountListEditor(document.getElementById("materiList"), {
      values: Array.isArray(initialMateri) ? initialMateri : [],
      placeholder: "Tambah materi",
    });
    benefitEditor = mountListEditor(document.getElementById("benefitList"), {
      values: Array.isArray(initialBenefit) ? initialBenefit : [],
      placeholder: "Tambah benefit",
    });

    attachRupiahMask(document.getElementById("harga"));
    attachRupiahMask(document.getElementById("hargaPromo"));
    attachRupiahMask(document.getElementById("hargaPromoPrivat"));
    wireImageField({ id: "gambar", folder: "programs", maxFileSize: 5000000 });
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const nama = val("nama").trim();
      const kategori = val("kategori");
      const materi = materiEditor.getValues();
      const benefit = benefitEditor.getValues();
      if (!nama || !kategori) {
        toast("Nama dan kategori wajib diisi", "err");
        return;
      }
      if (!materi.length || !benefit.length) {
        toast("Minimal satu materi dan satu benefit", "err");
        return;
      }
      if (!isChecked("kelasRegulerAktif") && !isChecked("kelasPrivatAktif")) {
        toast("Aktifkan minimal satu kelas", "err");
        return;
      }
      let order = existing?.order ?? 1;
      if (!id) {
        try {
          order = nextOrder(await fetchCollection("programs"));
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        nama,
        kategori,
        deskripsi: val("deskripsi").trim(),
        deskripsiSingkat: val("deskripsiSingkat").trim(),
        harga: rupiahOrEmpty(val("harga")),
        durasi: val("durasi").trim(),
        order,
        materi,
        benefit,
        gambar: val("gambar").trim(),
        aktif: isChecked("aktif"),
        totalPertemuan: val("totalPertemuan") === "" ? null : Number(val("totalPertemuan")),
        jamPerSesi: val("jamPerSesi") === "" ? null : Number(val("jamPerSesi")),
        level: val("level"),
        hargaPromo: rupiahOrEmpty(val("hargaPromo")),
        labelPromo: val("labelPromo").trim(),
        kelasRegulerAktif: isChecked("kelasRegulerAktif"),
        kelasPrivatAktif: isChecked("kelasPrivatAktif"),
        persenPrivat: numberOr("persenPrivat", 25),
        hargaPromoPrivat: rupiahOrEmpty(val("hargaPromoPrivat")),
        updatedAt: nowISO(),
      };

      try {
        if (id) {
          await updateDocument("programs", id, payload);
        } else {
          const created = await createDoc("programs", {
            ...payload,
            createdAt: nowISO(),
            ...(submissionId ? { submissionId } : {}),
          });
          if (submissionId && submission) {
            await updateSub("programSubmissions", submissionId, {
              status: "published",
              programId: created.id,
              publishedAt: nowISO(),
              publishedBy: auth.currentUser?.uid || "",
              updatedAt: nowISO(),
            });
          }
        }
        toast("Program disimpan");
        go("#/programs");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
