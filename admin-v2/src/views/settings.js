import { fetchDoc, setDocument, nowISO } from "../lib/db.js";
import { escapeHtml } from "../lib/format.js";
import { val, setVal, isChecked, setChecked, go } from "../lib/dom.js";
import { refreshIcons } from "../components/icons.js";
import { toast } from "../components/ui.js";
import { field, checkboxField } from "../components/forms.js";

function tariffPreview(radius, base, perKm) {
  const distances = [5, 10, 15, 20];
  return distances
    .map((km) => {
      const value =
        km <= radius ? "GRATIS" : `Rp ${(base + Math.ceil(km - radius) * perKm).toLocaleString("id-ID")}`;
      return `<div style="display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid var(--line);font-size:11.5px;">
        <span style="color:var(--muted);">${km} km</span>
        <strong>${value}</strong>
      </div>`;
    })
    .join("");
}

export default {
  key: "settings",
  render() {
    return {
      crumbs: "Pengaturan",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Sistem</p>
            <h1>Pengaturan</h1>
            <p>Kontak, legalitas, dan tarif service panggil.</p>
          </div>
        </div>
        <form id="settingsForm" class="stack" style="max-width:820px;">
          <section class="form-card">
            <div class="form-card-head"><div><h2>Kontak</h2><p>Tampil di halaman publik.</p></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "WhatsApp *", id: "whatsapp", placeholder: "62812xxxxxxx" })}
                ${field({ label: "Instagram", id: "instagram", placeholder: "@imdkom" })}
                ${field({ label: "Alamat", id: "alamat", type: "textarea", rows: 2, span: true })}
                ${field({ label: "Jam Operasional", id: "jamOperasional", placeholder: "Senin–Sabtu, 08.00–20.00" })}
                ${field({ label: "Google Maps URL", id: "googleMaps", placeholder: "https://maps.google.com/..." })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Legalitas</h2></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "NPSN", id: "npsn", placeholder: "K0560748" })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Mode Maintenance</h2><p>Tutup halaman publik sementara tanpa menghentikan admin, aset, maupun webhook pembayaran.</p></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${checkboxField({ label: "Aktifkan mode maintenance", id: "maintenanceMode", help: "Halaman publik akan menampilkan halaman pemeliharaan. Tracking, payment-success, dan webhook DOKU tetap dapat diakses." })}
                ${field({ label: "Pesan Maintenance", id: "maintenanceMessage", type: "textarea", rows: 3, span: true, placeholder: "Kami sedang melakukan pemeliharaan...", attrs: 'maxlength="300"' })}
              </div>
            </div>
          </section>

          <section class="form-card">
            <div class="form-card-head"><div><h2>Tarif Service Panggil</h2><p>Dasar perhitungan biaya kunjungan.</p></div></div>
            <div class="form-card-body">
              <div class="form-grid">
                ${field({ label: "Radius Gratis (km)", id: "radiusGratis", type: "number", value: 5, min: 0, step: 0.5 })}
                ${field({ label: "Biaya Dasar (Rp)", id: "biayaDasar", type: "number", value: 0, min: 0, step: 1000 })}
                ${field({ label: "Biaya per Km (Rp)", id: "biayaPerKm", type: "number", value: 0, min: 0, step: 500 })}
              </div>
              <div style="margin-top:6px;">
                <p class="field-help" style="margin-bottom:8px;">Pratinjau tarif</p>
                <div id="tariffPreview"></div>
              </div>
            </div>
          </section>

          <div class="form-actions">
            <a class="btn btn-secondary" href="#/dashboard"><i data-lucide="arrow-left"></i> Kembali</a>
            <button class="btn btn-primary" id="saveBtn" type="button"><i data-lucide="check"></i> Simpan Pengaturan</button>
          </div>
        </form>`,
    };
  },
  async mount() {
    refreshIcons();
    const preview = document.getElementById("tariffPreview");
    const syncPreview = () => {
      const radius = Number(val("radiusGratis")) || 0;
      const base = Number(val("biayaDasar")) || 0;
      const perKm = Number(val("biayaPerKm")) || 0;
      preview.innerHTML = tariffPreview(radius, base, perKm);
    };

    try {
      const data = await fetchDoc("settings", "general");
      if (data) {
        setVal("whatsapp", data.whatsapp);
        setVal("instagram", data.instagram);
        setVal("alamat", data.alamat);
        setVal("jamOperasional", data.jamOperasional);
        setVal("googleMaps", data.googleMaps);
        setVal("npsn", data.npsn || data.izinDiknas || "K0560748");
        setVal("maintenanceMessage", data.maintenanceMessage || "");
        setChecked("maintenanceMode", data.maintenanceMode === true);
        setVal("radiusGratis", data.radiusGratis ?? 5);
        setVal("biayaDasar", data.biayaDasar ?? 0);
        setVal("biayaPerKm", data.biayaPerKm ?? 0);
      } else {
        setVal("npsn", "K0560748");
      }
    } catch (error) {
      console.error(error);
      toast("Gagal memuat pengaturan", "err");
    }

    ["radiusGratis", "biayaDasar", "biayaPerKm"].forEach((id) =>
      document.getElementById(id).addEventListener("input", syncPreview)
    );
    syncPreview();

    document.getElementById("saveBtn").addEventListener("click", async () => {
      const whatsapp = val("whatsapp").trim();
      if (!whatsapp) {
        toast("WhatsApp wajib diisi", "err");
        return;
      }
      const radius = Number(val("radiusGratis")) || 0;
      const base = Number(val("biayaDasar")) || 0;
      const perKm = Number(val("biayaPerKm")) || 0;
      if (radius < 0 || base < 0 || perKm < 0) {
        toast("Nilai tarif tidak boleh negatif", "err");
        return;
      }
      try {
        await setDocument(
          "settings",
          "general",
          {
            whatsapp,
            instagram: val("instagram").trim(),
            alamat: val("alamat").trim(),
            jamOperasional: val("jamOperasional").trim(),
            googleMaps: val("googleMaps").trim(),
            npsn: val("npsn").trim(),
            maintenanceMode: isChecked("maintenanceMode"),
            maintenanceMessage: val("maintenanceMessage").trim().slice(0, 300),
            radiusGratis: radius,
            biayaDasar: base,
            biayaPerKm: perKm,
            updatedAt: nowISO(),
          },
          true
        );
        toast("Pengaturan disimpan");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan", "err");
      }
    });
  },
};
