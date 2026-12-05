import { fetchDoc, setDocument, nowISO } from "../lib/db.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { field, imageField, wireImageField } from "../components/forms.js";

const ICONS = [
  "book-open", "wrench", "laptop", "graduation-cap", "users", "award",
  "shield-check", "clock", "monitor", "printer", "cpu", "sparkles",
  "heart", "thumbs-up", "star",
];

function highlightCard(item = {}, index = 0) {
  return `
    <div class="form-card" data-highlight style="margin-bottom:10px;">
      <div class="form-card-body" style="padding:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">
          <span class="eyebrow" style="margin:0;">Highlight ${index + 1}</span>
          <div class="row-actions">
            <button class="icon-btn" type="button" data-h-move="up" title="Naik"><i data-lucide="arrow-up"></i></button>
            <button class="icon-btn" type="button" data-h-move="down" title="Turun"><i data-lucide="arrow-down"></i></button>
            <button class="icon-btn danger" type="button" data-h-remove title="Hapus"><i data-lucide="trash-2"></i></button>
          </div>
        </div>
        <div class="form-grid">
          ${field({ label: "Judul", id: `h-judul-${index}`, value: item.judul || "", attrs: `data-h-field="judul"` })}
          ${field({ label: "Icon (Lucide)", id: `h-icon-${index}`, value: item.icon || "", attrs: `data-h-field="icon" list="landingIcons"` })}
          <div class="field span-2"><label>Deskripsi</label><textarea class="textarea" rows="2" data-h-field="deskripsi">${escapeHtml(item.deskripsi || "")}</textarea></div>
          ${field({ label: "Urutan", id: `h-order-${index}`, type: "number", min: 1, value: item.order ?? index + 1, attrs: `data-h-field="order"` })}
        </div>
      </div>
    </div>`;
}

export default {
  key: "landing-page",
  render() {
    return {
      crumbs: "Landing Page",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Kursus</p>
            <h1>Landing Page</h1>
            <p>Konten utama halaman depan website.</p>
          </div>
        </div>
        <form id="landingForm" class="stack" style="max-width:860px;">
          <section class="form-card">
            <div class="form-card-head"><div><h2>Hero</h2><p>Bagian pembuka halaman.</p></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Heading", id: "heroHeading", placeholder: "Judul besar" })}
                ${field({ label: "Subheading", id: "heroSubheading", placeholder: "Subjudul" })}
                ${field({ label: "Deskripsi", id: "heroDeskripsi", type: "textarea", rows: 3, span: true })}
                ${field({ label: "Subtext", id: "heroSubtext", placeholder: "Teks kecil di bawah deskripsi" })}
                ${field({ label: "CTA Text", id: "heroCta", placeholder: "Daftar Sekarang" })}
              </div>
              ${imageField({ id: "heroGambar", label: "Gambar Hero", buttonLabel: "Upload Gambar Hero" })}
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Tentang</h2></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Judul", id: "aboutJudul", span: true })}
                ${field({ label: "Deskripsi", id: "aboutDeskripsi", type: "textarea", rows: 4, span: true })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Highlight Tentang</h2><p>Kartu keunggulan di section tentang.</p></div></div>
            <div class="form-card-body">
              <div id="highlightList"></div>
              <button class="btn btn-secondary" type="button" id="addHighlight"><i data-lucide="plus"></i> Tambah Highlight</button>
              <datalist id="landingIcons">${ICONS.map((i) => `<option value="${i}"></option>`).join("")}</datalist>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Kontak</h2></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "WhatsApp", id: "contactWhatsapp" })}
                ${field({ label: "Instagram", id: "contactInstagram" })}
                ${field({ label: "Alamat", id: "contactAlamat", type: "textarea", rows: 2, span: true })}
                ${field({ label: "Jam Operasional", id: "contactJam" })}
                ${field({ label: "Google Maps URL", id: "contactMaps" })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Footer</h2></div></div>
            <div class="form-card-body">
              ${field({ label: "Copyright", id: "footerCopyright", span: true })}
              <p class="field-help">Editor stiker dekoratif lanjutan masih menggunakan admin versi lama; data stiker yang ada tetap dipertahankan.</p>
            </div>
          </section>

          <div class="form-actions">
            <a class="btn btn-secondary" href="#/dashboard"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan Landing Page</button>
          </div>
        </form>`,
    };
  },
  async mount() {
    refreshIcons();
    let data = {};
    try {
      data = (await fetchDoc("landingPage", "content")) || {};
    } catch (error) {
      console.error(error);
      toast("Gagal memuat landing page", "err");
    }

    const hero = data.hero || {};
    const about = data.about || {};
    const contact = data.contact || {};
    const footer = data.footer || {};

    setVal("heroHeading", hero.heading);
    setVal("heroSubheading", hero.subheading);
    setVal("heroDeskripsi", hero.deskripsi);
    setVal("heroSubtext", hero.subtext);
    setVal("heroCta", hero.ctaText);
    setVal("heroGambar", hero.gambar);
    setVal("aboutJudul", about.judul);
    setVal("aboutDeskripsi", about.deskripsi);
    setVal("contactWhatsapp", contact.whatsapp);
    setVal("contactInstagram", contact.instagram);
    setVal("contactAlamat", contact.alamat);
    setVal("contactJam", contact.jamOperasional);
    setVal("contactMaps", contact.googleMaps);
    setVal("footerCopyright", footer.copyright);

    let highlights = Array.isArray(data.aboutHighlights) ? [...data.aboutHighlights] : [];
    const highlightList = document.getElementById("highlightList");

    const renderHighlights = () => {
      highlightList.innerHTML = highlights.length
        ? highlights.map((item, index) => highlightCard(item, index)).join("")
        : `<p class="field-help" style="margin-bottom:10px;">Belum ada highlight.</p>`;
      refreshIcons();
    };

    const readHighlights = () => {
      highlightList.querySelectorAll("[data-highlight]").forEach((card, index) => {
        const get = (key) => card.querySelector(`[data-h-field="${key}"]`)?.value ?? "";
        highlights[index] = {
          ...highlights[index],
          judul: get("judul").trim(),
          icon: get("icon").trim(),
          deskripsi: get("deskripsi").trim(),
          order: Number(get("order")) || index + 1,
        };
      });
    };

    highlightList.addEventListener("input", readHighlights);
    highlightList.addEventListener("click", (event) => {
      readHighlights();
      const card = event.target.closest("[data-highlight]");
      if (!card) return;
      const index = [...highlightList.querySelectorAll("[data-highlight]")].indexOf(card);
      if (event.target.closest("[data-h-remove]")) {
        highlights.splice(index, 1);
        renderHighlights();
      } else if (event.target.closest("[data-h-move]")) {
        const dir = event.target.closest("[data-h-move]").dataset.hMove === "up" ? -1 : 1;
        const target = index + dir;
        if (target < 0 || target >= highlights.length) return;
        [highlights[index], highlights[target]] = [highlights[target], highlights[index]];
        renderHighlights();
      }
    });
    document.getElementById("addHighlight").addEventListener("click", () => {
      readHighlights();
      highlights.push({ judul: "", deskripsi: "", icon: "sparkles", order: highlights.length + 1 });
      renderHighlights();
    });

    renderHighlights();
    wireImageField({ id: "heroGambar", folder: "landing/hero", maxFileSize: 5000000 });
    refreshIcons();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      readHighlights();
      const payload = {
        hero: {
          ...hero,
          heading: val("heroHeading").trim(),
          subheading: val("heroSubheading").trim(),
          deskripsi: val("heroDeskripsi").trim(),
          subtext: val("heroSubtext").trim(),
          ctaText: val("heroCta").trim(),
          gambar: val("heroGambar").trim(),
        },
        about: {
          ...about,
          judul: val("aboutJudul").trim(),
          deskripsi: val("aboutDeskripsi").trim(),
        },
        aboutHighlights: highlights
          .filter((h) => h.judul || h.deskripsi)
          .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)),
        contact: {
          ...contact,
          whatsapp: val("contactWhatsapp").trim(),
          instagram: val("contactInstagram").trim(),
          alamat: val("contactAlamat").trim(),
          jamOperasional: val("contactJam").trim(),
          googleMaps: val("contactMaps").trim(),
        },
        footer: {
          ...footer,
          copyright: val("footerCopyright").trim(),
        },
        updatedAt: nowISO(),
      };
      try {
        await setDocument("landingPage", "content", payload, true);
        toast("Landing page disimpan");
        go("#/dashboard");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
