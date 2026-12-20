import { fetchCollection, fetchDoc, createDoc, updateDocument, deleteDocument, setDocument, sortByOrder, nextOrder, nowISO } from "../lib/db.js";
import { moveOrder, applyOrderUpdates } from "../lib/reorder.js";
import { escapeHtml, fmtDateID } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go, numberOr } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { confirmAction } from "../components/modal.js";
import { field, selectField, orderButtons } from "../components/forms.js";
import { GOOGLE_REVIEWS } from "../data/google-reviews.js";

const GOOGLE_MAPS_URL_HELP = "Tempel link Google Maps (maps.app.goo.gl atau google.com/maps). Sumber otomatis diset ke Google; nama, rating, tanggal, dan teks ulasan tetap manual.";

function isGoogleMapsUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return false;

  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return false;

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname.toLowerCase();
  const googleDomain = /^google\.(?:com|com\.[a-z]{2}|co\.[a-z]{2}|[a-z]{2,3})$/;
  const mapsDomain = /^maps\.google\.(?:com|com\.[a-z]{2}|co\.[a-z]{2}|[a-z]{2,3})$/;

  if (host === "maps.app.goo.gl") return true;
  if (host === "goo.gl") return path.startsWith("/maps");
  if (mapsDomain.test(host)) return true;
  if (googleDomain.test(host)) return path.startsWith("/maps");
  return false;
}

function starRow(rating) {
  const count = Math.max(0, Math.min(5, Number(rating) || 0));
  return "★".repeat(count) + "☆".repeat(5 - count);
}

function card(item, position = { index: 0, total: 1 }) {
  const foto = item.foto
    ? item.foto.startsWith("http")
      ? item.foto
      : `../${String(item.foto).replace(/^\.\.\//, "")}`
    : `https://ui-avatars.com/api/?name=${encodeURIComponent(item.nama || "?")}&background=0059ff&color=ffffff`;
  const sumber = item.sumber === "google" ? "Google" : item.sumber || "Manual";
  const tanggal = item.tanggal ? fmtDateID(item.tanggal) : "";
  return `
    <article class="media-card">
      <div class="media-card-cover" style="aspect-ratio:1/1;">
        <img src="${escapeHtml(foto)}" alt="" loading="lazy" style="object-fit:cover;" />
        <span class="cover-badge">${item.aktif !== false ? "Tampil" : "Off"}</span>
      </div>
      <div class="media-card-body">
        <div class="media-meta">
          <span style="color:var(--color-accent-deep);letter-spacing:1px;font-size:10px;">${starRow(item.rating)}</span>
        </div>
        <h3>${escapeHtml(item.nama || "-")}</h3>
        ${item.program ? `<p style="color:var(--faint);-webkit-line-clamp:1;">${escapeHtml(item.program)}</p>` : ""}
        <p style="font-style:italic;">"${escapeHtml(item.teks || "")}"</p>
        <div class="media-foot">
          <span class="mono" style="color:var(--faint);">${escapeHtml(sumber)}${tanggal ? ` · ${escapeHtml(tanggal)}` : ""}</span>
          <span class="mono" style="color:var(--faint);">Urutan ${escapeHtml(item.order ?? 1)}</span>
          <div class="row-actions">
            ${orderButtons(item.id, { canUp: position.index > 0, canDown: position.index < position.total - 1 })}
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
            <button class="btn btn-secondary" id="importGoogleBtn" type="button"><i data-lucide="download"></i> Impor 7 Ulasan Google</button>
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
    let rows = [];
    const paint = () => {
      grid.innerHTML = rows.length
        ? rows.map((item, index) => card(item, { index, total: rows.length })).join("")
        : `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="message-square"></i></div><strong>Belum ada testimoni</strong><p>Tambahkan testimoni pertama pelanggan.</p><a class="btn btn-primary" href="#/testimonials/new" style="margin-top:8px;"><i data-lucide="plus"></i> Tambah Testimoni</a></div>`;
      refreshIcons();
    };
    const load = async () => {
      try {
        rows = sortByOrder(await fetchCollection("testimonials"));
        paint();
      } catch (error) {
        console.error(error);
        grid.innerHTML = `<div class="empty" style="grid-column:1/-1;"><div class="empty-icon"><i data-lucide="alert-circle"></i></div><strong>Gagal memuat</strong><p>Periksa koneksi.</p></div>`;
        refreshIcons();
      }
    };

    grid.addEventListener("click", async (event) => {
      const move = event.target.closest("[data-move]");
      if (move) {
        try {
          const updates = await moveOrder("testimonials", rows, move.dataset.id, move.dataset.move);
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
        title: "Hapus testimoni",
        message: "Testimoni ini akan dihapus permanen dari website.",
      });
      if (!ok) return;
      try {
        await deleteDocument("testimonials", btn.dataset.del);
        toast("Testimoni dihapus");
        rows = rows.filter((item) => item.id !== btn.dataset.del);
        paint();
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus", "err");
      }
    });

    document.getElementById("importGoogleBtn")?.addEventListener("click", async () => {
      const ok = await confirmAction({
        title: "Impor ulasan Google",
        message: `Menambahkan atau memperbarui ${GOOGLE_REVIEWS.length} ulasan Google. Testimoni lain tidak dihapus.`,
        confirmLabel: "Impor",
        danger: false,
      });
      if (!ok) return;
      try {
        const updatedAt = nowISO();
        const existingRows = await fetchCollection("testimonials");
        const existingById = new Map(existingRows.map((item) => [item.id, item]));
        let next = nextOrder(existingRows);
        await Promise.all(
          GOOGLE_REVIEWS.map((review) => {
            const current = existingById.get(review.id);
            const order = current?.order ?? next++;
            return setDocument("testimonials", review.id, {
              ...review,
              order,
              aktif: current ? current.aktif !== false : true,
              updatedAt,
            });
          })
        );
        toast(`${GOOGLE_REVIEWS.length} ulasan Google disimpan`);
        load();
      } catch (error) {
        console.error(error);
        toast("Gagal mengimpor ulasan Google", "err");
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
                ${selectField({ label: "Rating", id: "rating", value: "5", options: [{ value: "5", label: "5 bintang" }, { value: "4", label: "4 bintang" }, { value: "3", label: "3 bintang" }, { value: "2", label: "2 bintang" }, { value: "1", label: "1 bintang" }] })}
                ${field({ label: "Tanggal Ulasan", id: "tanggal", type: "date" })}
                ${selectField({ label: "Sumber", id: "sumber", value: "manual", options: [{ value: "manual", label: "Manual" }, { value: "google", label: "Google" }] })}
                ${field({ label: "URL Ulasan / Link Google Maps", id: "ulasanUrl", placeholder: "https://maps.app.goo.gl/...", attrs: 'aria-describedby="ulasanUrlHelp" autocomplete="url" inputmode="url"', help: `<span id="ulasanUrlHelp" role="status" aria-live="polite">${GOOGLE_MAPS_URL_HELP}</span>` })}
                ${field({ label: "Testimoni *", id: "teks", type: "textarea", rows: 5, required: true, span: true, attrs: 'maxlength="500"', help: '<span id="charCount">0/500</span> karakter' })}
                ${field({ label: "Foto Pelanggan", id: "foto", placeholder: "assets/images/testimonials/user-1.jpg atau https://...", span: true, help: "Kosongkan untuk memakai avatar otomatis dari nama." })}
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
          setVal("rating", String(existing.rating ?? 5));
          setVal("tanggal", existing.tanggal);
          setVal("sumber", existing.sumber || "manual");
          setVal("ulasanUrl", existing.ulasanUrl);
          setVal("teks", existing.teks);
          setVal("foto", existing.foto);
          setChecked("aktif", existing.aktif !== false);
        }
      } catch (error) {
        console.error(error);
        toast("Gagal memuat testimoni", "err");
      }
    }

    const urlInput = document.getElementById("ulasanUrl");
    const sumberSelect = document.getElementById("sumber");
    const urlHelp = document.getElementById("ulasanUrlHelp");
    let sourceTouched = false;
    let autoSourceSet = false;
    let wasGoogleUrl = false;

    const setUrlHelp = (state, message) => {
      if (!urlHelp) return;
      urlHelp.textContent = message;
      if (state) urlHelp.dataset.state = state;
      else delete urlHelp.dataset.state;
    };

    const initialUrl = urlInput ? urlInput.value.trim() : "";
    wasGoogleUrl = isGoogleMapsUrl(initialUrl);
    if (!initialUrl) {
      setUrlHelp("", GOOGLE_MAPS_URL_HELP);
    } else if (wasGoogleUrl) {
      if (val("sumber") === "google") {
        setUrlHelp("ok", "Link Google Maps terdeteksi (Sumber: Google). Nama, rating, tanggal, dan teks ulasan tetap diisi manual.");
      } else {
        setUrlHelp("", "Link Google Maps terdeteksi, Sumber saat ini Manual. Ubah Sumber bila perlu.");
      }
    } else {
      setUrlHelp("warn", "URL tersimpan, tetapi bukan link Google Maps yang dikenali. Atur Sumber manual bila perlu.");
    }

    sumberSelect?.addEventListener("change", () => {
      sourceTouched = true;
      autoSourceSet = false;
    });

    const syncGoogleUrl = () => {
      const raw = urlInput ? urlInput.value.trim() : "";
      const isGoogle = isGoogleMapsUrl(raw);
      const currentSource = val("sumber");

      if (isGoogle) {
        if (!wasGoogleUrl && !sourceTouched) {
          setVal("sumber", "google");
          autoSourceSet = true;
          setUrlHelp("ok", "Link Google Maps terdeteksi. Sumber diset ke Google; nama, rating, tanggal, dan teks ulasan tetap diisi manual.");
        } else if (currentSource === "google") {
          setUrlHelp("ok", "Link Google Maps terdeteksi. Sumber: Google; nama, rating, tanggal, dan teks ulasan tetap diisi manual.");
        } else {
          setUrlHelp("ok", "Link Google Maps terdeteksi. Sumber saat ini Manual; ubah bila perlu. Nama, rating, tanggal, dan teks ulasan tetap diisi manual.");
        }
        wasGoogleUrl = true;
        return;
      }

      wasGoogleUrl = false;
      if (!raw) {
        if (autoSourceSet && !sourceTouched) {
          setVal("sumber", "manual");
          autoSourceSet = false;
          setUrlHelp("", "Link Google Maps dihapus. Sumber dikembalikan ke Manual.");
        } else {
          setUrlHelp("", GOOGLE_MAPS_URL_HELP);
        }
        return;
      }

      if (autoSourceSet && !sourceTouched) {
        setVal("sumber", "manual");
        autoSourceSet = false;
        setUrlHelp("warn", "Link bukan Google Maps yang dikenali. Sumber dikembalikan ke Manual; URL tetap disimpan apa adanya.");
      } else {
        setUrlHelp("warn", "Link bukan Google Maps yang dikenali. URL tetap disimpan apa adanya; atur Sumber manual bila perlu.");
      }
    };

    urlInput?.addEventListener("input", syncGoogleUrl);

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
      let order = existing?.order ?? 1;
      if (!id) {
        try {
          order = nextOrder(await fetchCollection("testimonials"));
        } catch (error) {
          console.error(error);
        }
      }
      const payload = {
        nama,
        program: val("program").trim(),
        rating: numberOr("rating", 5),
        tanggal: val("tanggal").trim(),
        sumber: val("sumber").trim() || "manual",
        ulasanUrl: val("ulasanUrl").trim(),
        teks: isi.slice(0, 500),
        foto: val("foto").trim(),
        order,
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
