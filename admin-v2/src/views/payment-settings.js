import { db, doc, getDoc, setDoc } from "../lib/firebase.js";
import { fetchCollection, deleteDocument, setDocument, nowISO } from "../lib/db.js";
import { escapeAttr, escapeHtml } from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";
import { toast, setBusy } from "../components/ui.js";
import { openCloudinaryUpload, optimizeCloudinaryUrl } from "../lib/cloudinary.js";
import { DOMAIN_CONFIG } from "../lib/auth.js";

let rekeningSeq = 0;

function rekeningRow(rek = {}) {
  const id = `rek-${++rekeningSeq}`;
  const el = document.createElement("div");
  el.className = "rek-row";
  el.dataset.row = id;
  el.style.cssText =
    "display:grid;grid-template-columns:1fr 1fr 1.2fr auto;gap:10px;align-items:end;border:1px solid var(--line);border-radius:10px;padding:12px;";
  el.innerHTML = `
    <div class="field" style="margin:0;">
      <label>Bank</label>
      <input class="input rek-bank" type="text" placeholder="Mis. BCA" value="${escapeAttr(rek.bank || "")}" />
    </div>
    <div class="field" style="margin:0;">
      <label>Nama Pemilik</label>
      <input class="input rek-nama" type="text" placeholder="Nama pemilik" value="${escapeAttr(rek.nama || "")}" />
    </div>
    <div class="field" style="margin:0;">
      <label>Nomor Rekening</label>
      <input class="input rek-nomor" type="text" placeholder="1234567890" value="${escapeAttr(rek.nomor || "")}" />
    </div>
    <div style="display:flex;align-items:center;gap:10px;padding-bottom:2px;">
      <label class="checkline">
        <input class="rek-active" type="checkbox" ${rek.active !== false ? "checked" : ""} />
        Aktif
      </label>
      <button type="button" class="btn btn-ghost rek-remove" aria-label="Hapus rekening" style="height:34px;padding:0 9px;color:var(--danger);">
        <i data-lucide="trash-2"></i>
      </button>
    </div>`;
  el.querySelector(".rek-remove").addEventListener("click", () => el.remove());
  return el;
}

export default {
  key: "payment-settings",
  render() {
    return {
      crumbs: "Kursus / Metode Pembayaran",
      html: `
        <div class="page-head">
          <div>
            <p class="eyebrow">Kursus</p>
            <h1>Metode Pembayaran</h1>
            <p>Atur QRIS statis, rekening transfer, dan channel DOKU yang tampil di halaman pendaftaran.</p>
          </div>
          <div class="page-actions">
            <button class="btn btn-secondary" id="reloadBtn"><i data-lucide="refresh-cw"></i> Muat Ulang</button>
          </div>
        </div>

        <div class="grid-2">
          <section class="panel">
            <div class="panel-head">
              <div>
                <h2>QRIS Statis</h2>
                <p>Tampil sebagai opsi pembayaran di halaman pendaftaran.</p>
              </div>
            </div>
            <div class="panel-body">
              <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start;">
                <div style="width:150px;height:150px;border:1px dashed var(--line-strong);border-radius:10px;display:grid;place-items:center;background:var(--surface-2);overflow:hidden;">
                  <img id="qrPreview" alt="QRIS" style="width:100%;height:100%;object-fit:contain;display:none;" />
                  <div id="qrEmpty" style="text-align:center;color:var(--faint);font-size:10px;">
                    <i data-lucide="qr-code" style="width:28px;height:28px;margin:0 auto 6px;"></i>
                    Belum ada QR
                  </div>
                </div>
                <div style="flex:1;min-width:180px;">
                  <label class="checkline" style="margin-bottom:14px;">
                    <input id="qrEnabled" type="checkbox" />
                    QRIS Statis Aktif
                  </label>
                  <div style="display:flex;flex-direction:column;gap:8px;max-width:220px;">
                    <button class="btn btn-primary" id="qrUploadBtn"><i data-lucide="upload"></i> Upload / Ganti QR</button>
                    <button class="btn btn-danger" id="qrDeleteBtn"><i data-lucide="trash-2"></i> Hapus QR</button>
                  </div>
                </div>
              </div>
              <p class="list-meta" style="margin-top:14px;">Jika nonaktif, peserta hanya memakai QR dinamis dari DOKU.</p>
            </div>
          </section>

          <section class="panel">
            <div class="panel-head">
              <div>
                <h2>Gateway Pembayaran</h2>
                <p>Status integrasi DOKU Checkout.</p>
              </div>
            </div>
            <div class="panel-body">
              <div style="display:flex;flex-direction:column;gap:10px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-bottom:1px solid var(--line);">
                  <span style="font-size:12px;">DOKU Checkout</span>
                  <span class="stamp stamp-ok"><i data-lucide="check"></i>Aktif</span>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;border-bottom:1px solid var(--line);">
                  <span style="font-size:12px;">Webhook Notifikasi</span>
                  <span class="stamp stamp-info"><i data-lucide="radio"></i>Terhubung</span>
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 0;">
                  <span style="font-size:12px;">QRIS Statis</span>
                  <span class="stamp stamp-gray" id="qrStatusStamp">Memuat…</span>
                </div>
              </div>
              <p class="list-meta" style="margin-top:12px;line-height:1.5;">
                Kredensial DOKU dikelola melalui environment Netlify, bukan dari halaman ini.
              </p>
            </div>
          </section>
        </div>

        <section class="panel" style="margin-top:12px;">
          <div class="panel-head">
            <div>
              <h2>Metode Pembayaran DOKU</h2>
              <p>Aktifkan channel yang tampil di halaman pendaftaran. Minimal satu metode harus aktif.</p>
            </div>
          </div>
          <div class="panel-body">
            <div id="dokuMethodRows" style="display:flex;flex-direction:column;gap:10px;">
              <p class="list-meta">Memuat metode...</p>
            </div>
            <div style="display:flex;align-items:center;gap:12px;margin-top:16px;flex-wrap:wrap;">
              <button class="btn btn-primary" id="saveDokuMethodsBtn" disabled><i data-lucide="save"></i> Simpan Metode DOKU</button>
              <span class="list-meta">Perubahan langsung dipakai halaman pendaftaran.</span>
            </div>
          </div>
        </section>

        <section class="panel" style="margin-top:12px;">
          <div class="panel-head">
            <div>
              <h2>Rekening Transfer</h2>
              <p>Tambah, ubah, atau nonaktifkan rekening yang tampil di halaman pendaftaran.</p>
            </div>
            <button class="btn btn-secondary" id="addRekBtn"><i data-lucide="plus"></i> Tambah</button>
          </div>
          <div class="panel-body">
            <div id="rekeningRows" style="display:flex;flex-direction:column;gap:10px;"></div>
            <div style="display:flex;align-items:center;gap:12px;margin-top:16px;flex-wrap:wrap;">
              <button class="btn btn-primary" id="saveBtn"><i data-lucide="save"></i> Simpan Perubahan</button>
              <span class="list-meta">Perubahan belum tersimpan sampai Anda menekan Simpan.</span>
            </div>
          </div>
        </section>

        <section class="panel" style="margin-top:12px;">
          <div class="panel-head">
            <div>
              <h2>Kode Referral</h2>
              <p>Potongan biaya pendaftaran untuk semua atau program tertentu.</p>
            </div>
            <button class="btn btn-secondary" id="addReferralBtn"><i data-lucide="plus"></i> Tambah Kode</button>
          </div>
          <div class="panel-body">
            <div id="referralRows" style="display:flex;flex-direction:column;gap:10px;"></div>
            <div style="display:flex;align-items:center;gap:12px;margin-top:16px;flex-wrap:wrap;">
              <button class="btn btn-primary" id="saveReferralBtn"><i data-lucide="save"></i> Simpan Kode Referral</button>
              <span class="list-meta">Kode dipakai peserta di halaman pendaftaran. Kedaluwarsa &amp; kuota pakai opsional.</span>
            </div>
          </div>
        </section>`,
    };
  },

  async mount() {
    refreshIcons();

    const qrPreview = document.getElementById("qrPreview");
    const qrEmpty = document.getElementById("qrEmpty");
    const qrEnabled = document.getElementById("qrEnabled");
    const qrStatusStamp = document.getElementById("qrStatusStamp");
    const rekeningRows = document.getElementById("rekeningRows");
    const dokuMethodRows = document.getElementById("dokuMethodRows");
    const saveDokuMethodsBtn = document.getElementById("saveDokuMethodsBtn");

    let qrUrl = "";
    let dokuMethodOptions = [];
    let dokuMethodsReady = false;

    function renderQr(url) {
      qrUrl = url || "";
      if (qrUrl) {
        qrPreview.src = optimizeCloudinaryUrl(qrUrl, { width: 360 });
        qrPreview.style.display = "block";
        qrEmpty.style.display = "none";
      } else {
        qrPreview.style.display = "none";
        qrPreview.removeAttribute("src");
        qrEmpty.style.display = "block";
      }
      qrStatusStamp.textContent = qrEnabled.checked ? "Aktif" : "Nonaktif";
      qrStatusStamp.className = `stamp ${qrEnabled.checked && qrUrl ? "stamp-ok" : "stamp-gray"}`;
    }

    function renderRekening(list) {
      rekeningRows.innerHTML = "";
      (list || []).forEach((r) => rekeningRows.appendChild(rekeningRow(r)));
      if (!rekeningRows.children.length) rekeningRows.appendChild(rekeningRow({}));
      refreshIcons();
    }

    function readRekening() {
      return Array.from(rekeningRows.querySelectorAll("[data-row]"))
        .map((row) => ({
          bank: row.querySelector(".rek-bank").value.trim(),
          nama: row.querySelector(".rek-nama").value.trim(),
          nomor: row.querySelector(".rek-nomor").value.trim(),
          active: row.querySelector(".rek-active").checked,
        }))
        .filter((r) => r.bank || r.nama || r.nomor);
    }

    function renderDokuMethods() {
      const groups = {};
      dokuMethodOptions.forEach((method) => {
        if (!groups[method.group]) groups[method.group] = [];
        groups[method.group].push(method);
      });
      dokuMethodRows.innerHTML = Object.keys(groups)
        .map((group) => {
          const options = groups[group]
            .map((method) => {
              const logoUrl = /^https?:\/\//i.test(method.logo)
                ? method.logo
                : DOMAIN_CONFIG.public + method.logo;
              const mark = method.logo
                ? `<img src="${escapeAttr(logoUrl)}" alt="" style="width:36px;height:36px;object-fit:contain;border:1px solid var(--line);border-radius:7px;background:var(--surface);padding:4px;flex-shrink:0;" />`
                : `<span style="width:36px;height:36px;border:1px solid var(--line);border-radius:7px;background:var(--surface);display:grid;place-items:center;font-size:9px;font-weight:700;color:var(--muted);flex-shrink:0;">${escapeHtml(
                    method.badge
                  )}</span>`;
              return `<label class="checkline" style="display:flex;align-items:flex-start;gap:10px;border:1px solid var(--line);border-radius:10px;padding:10px;background:var(--surface);">
                <input class="doku-method-toggle" type="checkbox" data-code="${escapeAttr(
                  method.code
                )}"${method.enabled ? " checked" : ""} style="margin-top:3px;" />
                ${mark}
                <span style="min-width:0;">
                  <span style="display:block;font-size:12px;font-weight:600;">${escapeHtml(
                    method.label
                  )}</span>
                  <span class="list-meta" style="display:block;">${escapeHtml(
                    method.note
                  )}</span>
                </span>
              </label>`;
            })
            .join("");
          return `<div style="border:1px solid var(--line);border-radius:10px;padding:12px;">
            <p style="margin:0 0 8px;font-size:9.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);">${escapeHtml(
              group
            )}</p>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;">${options}</div>
          </div>`;
        })
        .join("");
      refreshIcons();
    }

    async function loadDokuMethods() {
      dokuMethodsReady = false;
      dokuMethodOptions = [];
      saveDokuMethodsBtn.disabled = true;
      dokuMethodRows.innerHTML = '<p class="list-meta">Memuat metode...</p>';
      try {
        const res = await fetch(`${DOMAIN_CONFIG.public}/.netlify/functions/doku-methods?all=1`, {
          headers: { Accept: "application/json" },
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(data.methods)) {
          throw new Error(data.error || "Metode DOKU belum dapat dimuat.");
        }
        dokuMethodOptions = data.methods
          .filter((method) => method && method.code && method.label)
          .map((method) => ({
            code: String(method.code || ""),
            label: String(method.label || ""),
            group: String(method.group || "Lainnya"),
            badge: String(method.badge || "DOKU"),
            logo: String(method.logo || ""),
            note: String(method.note || ""),
            enabled: method.enabled !== false,
          }));
        if (!dokuMethodOptions.length) {
          throw new Error("Belum ada metode DOKU yang tersedia.");
        }
        renderDokuMethods();
        dokuMethodsReady = true;
        saveDokuMethodsBtn.disabled = false;
      } catch (error) {
        console.warn("Metode DOKU belum dapat dimuat:", error);
        dokuMethodRows.innerHTML = `<p class="list-meta" style="color:var(--danger);">Metode DOKU belum dapat dimuat: ${escapeHtml(
          error.message
        )}</p>`;
        refreshIcons();
      }
    }

    const referralRows = document.getElementById("referralRows");
    let referralPrograms = [];

    function isDead(ref) {
      const expired = ref.expiresAt ? new Date(ref.expiresAt).getTime() <= Date.now() : false;
      const full =
        Number(ref.maxUsage || 0) > 0 && Number(ref.usageCount || 0) >= Number(ref.maxUsage);
      return expired || full;
    }

    function programOptions(selectedId) {
      return (
        `<option value="">Semua Program</option>` +
        referralPrograms
          .map(
            (p) =>
              `<option value="${escapeAttr(p.id)}"${p.id === selectedId ? " selected" : ""}>${escapeHtml(
                p.nama
              )}</option>`
          )
          .join("")
      );
    }

    function referralRow(ref = {}) {
      const el = document.createElement("div");
      el.className = "ref-row";
      el.dataset.original = ref.code || "";
      const type = ref.type === "flat" ? "flat" : "percent";
      const expiresVal = (() => {
        if (!ref.expiresAt) return "";
        const d = new Date(ref.expiresAt);
        if (Number.isNaN(d.getTime())) return "";
        const pad = (n) => String(n).padStart(2, "0");
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
          d.getHours()
        )}:${pad(d.getMinutes())}`;
      })();
      const usage = Number(ref.usageCount || 0);
      const max = Number(ref.maxUsage || 0);
      const expired = ref.expiresAt ? new Date(ref.expiresAt).getTime() <= Date.now() : false;
      const full = max > 0 && usage >= max;
      el.innerHTML = `
        <div class="field" style="margin:0;">
          <label>Kode</label>
          <input class="input ref-code" type="text" maxlength="15" placeholder="SAHABAT10" value="${escapeAttr(
            ref.code || ""
          )}" />
        </div>
        <div class="field" style="margin:0;">
          <label>Tipe</label>
          <select class="select ref-type">
            <option value="percent"${type === "percent" ? " selected" : ""}>Persen (%)</option>
            <option value="flat"${type === "flat" ? " selected" : ""}>Nominal (Rp)</option>
          </select>
        </div>
        <div class="field" style="margin:0;">
          <label>Nilai</label>
          <input class="input ref-value" type="number" min="1" step="1" value="${escapeAttr(
            ref.value ?? ""
          )}" placeholder="${type === "flat" ? "50000" : "10"}" />
        </div>
        <div class="field" style="margin:0;">
          <label>Program</label>
          <select class="select ref-program">${programOptions(ref.programId || "")}</select>
        </div>
        <div class="field" style="margin:0;">
          <label>Kedaluwarsa</label>
          <input class="input ref-expires" type="datetime-local" value="${escapeAttr(expiresVal)}" />
        </div>
        <div class="field" style="margin:0;">
          <label>Kuota Pakai</label>
          <input class="input ref-max" type="number" min="0" step="1" value="${escapeAttr(
            ref.maxUsage ?? ""
          )}" placeholder="Tanpa batas" />
        </div>
        <div style="display:flex;align-items:center;gap:10px;padding-bottom:2px;">
          <label class="checkline">
            <input class="ref-active" type="checkbox"${ref.active !== false ? " checked" : ""} />
            Aktif
          </label>
          <button type="button" class="btn btn-ghost ref-remove" aria-label="Hapus kode" style="height:34px;padding:0 9px;color:var(--danger);">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
        <div class="ref-meta">
          <span class="list-meta">Terpakai ${usage}${max > 0 ? ` / ${max}` : ""}</span>
          ${
            ref.active === false
              ? `<span class="stamp stamp-gray">Nonaktif</span>`
              : expired
              ? `<span class="stamp stamp-danger">Kedaluwarsa</span>`
              : full
              ? `<span class="stamp stamp-danger">Kuota penuh</span>`
              : `<span class="stamp stamp-ok">Aktif</span>`
          }
        </div>`;
      const codeEl = el.querySelector(".ref-code");
      codeEl.addEventListener("input", () => {
        codeEl.value = codeEl.value.toUpperCase().replace(/\s+/g, "");
      });
      el.querySelector(".ref-remove").addEventListener("click", async () => {
        const code = el.dataset.original;
        if (code) {
          if (!confirm(`Hapus kode referral "${code}"?`)) return;
          try {
            await deleteDocument("referrals", code);
            toast(`Kode ${code} dihapus.`);
          } catch (error) {
            console.error(error);
            toast("Gagal menghapus kode: " + error.message, "err");
            return;
          }
        }
        el.remove();
      });
      return el;
    }

    async function loadReferrals() {
      try {
        const [refs, programs] = await Promise.all([
          fetchCollection("referrals"),
          fetchCollection("programs"),
        ]);
        referralPrograms = programs
          .map((p) => ({ id: p.id, nama: p.nama || p.judul || "Program" }))
          .sort((a, b) => String(a.nama).localeCompare(String(b.nama), "id"));
        const list = refs.sort((a, b) =>
          String(a.code || a.id).localeCompare(String(b.code || b.id))
        );
        referralRows.innerHTML = "";
        list.forEach((r) =>
          referralRows.appendChild(referralRow({ ...r, code: r.code || r.id }))
        );
        if (!referralRows.children.length) referralRows.appendChild(referralRow({}));
        refreshIcons();
      } catch (error) {
        console.error("Gagal memuat referral:", error);
        toast("Gagal memuat kode referral.", "err");
      }
    }

    async function load() {
      try {
        const snap = await getDoc(doc(db, "settings", "paymentInfo"));
        const data = snap.exists()
          ? snap.data()
          : { qrisImage: "", rekening: [], qrisEnabled: true };
        qrEnabled.checked = data.qrisEnabled !== false;
        renderQr(data.qrisImage || "");
        renderRekening(Array.isArray(data.rekening) ? data.rekening : []);
      } catch (error) {
        console.error("Gagal memuat pengaturan pembayaran:", error);
        qrEnabled.checked = true;
        renderQr("");
        renderRekening([]);
        toast("Gagal memuat pengaturan.", "err");
      }
    }

    document.getElementById("addRekBtn").addEventListener("click", () => {
      rekeningRows.appendChild(rekeningRow({}));
      refreshIcons();
    });

    document.getElementById("qrUploadBtn").addEventListener("click", (e) => {
      const btn = e.currentTarget;
      setBusy(btn, true);
      openCloudinaryUpload({
        folder: "pembayaran",
        onSuccess: async (url) => {
          renderQr(url);
          qrEnabled.checked = true;
          try {
            await setDoc(
              doc(db, "settings", "paymentInfo"),
              { qrisImage: url, qrisEnabled: true, updatedAt: new Date().toISOString() },
              { merge: true }
            );
            renderQr(url);
            toast("QRIS statis diperbarui dan diaktifkan.");
          } catch (error) {
            console.error(error);
            toast("QR terunggah tapi gagal disimpan.", "err");
          } finally {
            setBusy(btn, false);
          }
        },
        onError: (err) => {
          setBusy(btn, false);
          toast("Gagal upload QR: " + err.message, "err");
        },
      });
    });

    qrEnabled.addEventListener("change", async () => {
      renderQr(qrUrl);
      try {
        await setDoc(
          doc(db, "settings", "paymentInfo"),
          { qrisEnabled: qrEnabled.checked, updatedAt: new Date().toISOString() },
          { merge: true }
        );
        toast(qrEnabled.checked ? "QRIS statis diaktifkan." : "QRIS statis dinonaktifkan.");
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan status QRIS.", "err");
      }
    });

    document.getElementById("qrDeleteBtn").addEventListener("click", async () => {
      if (!qrUrl) {
        toast("Belum ada QR untuk dihapus.", "err");
        return;
      }
      if (!confirm("Hapus gambar QRIS statis? Peserta hanya memakai QR dinamis.")) return;
      try {
        await setDoc(
          doc(db, "settings", "paymentInfo"),
          { qrisImage: "", qrisEnabled: false, updatedAt: new Date().toISOString() },
          { merge: true }
        );
        qrEnabled.checked = false;
        renderQr("");
        toast("QRIS statis dihapus.");
      } catch (error) {
        console.error(error);
        toast("Gagal menghapus QR.", "err");
      }
    });

    saveDokuMethodsBtn.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      if (!dokuMethodsReady) {
        toast("Metode DOKU belum selesai dimuat.", "err");
        return;
      }
      const codes = Array.from(
        dokuMethodRows.querySelectorAll(".doku-method-toggle:checked")
      )
        .map((input) => String(input.dataset.code || ""))
        .filter(Boolean);
      if (!codes.length) {
        toast("Aktifkan minimal satu metode pembayaran DOKU.", "err");
        return;
      }
      setBusy(btn, true);
      try {
        await setDoc(
          doc(db, "settings", "paymentInfo"),
          { dokuEnabledMethods: codes, updatedAt: nowISO() },
          { merge: true }
        );
        dokuMethodOptions.forEach((method) => {
          method.enabled = codes.includes(method.code);
        });
        toast(`${codes.length} metode DOKU aktif dan berhasil disimpan.`);
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan metode DOKU: " + error.message, "err");
      } finally {
        setBusy(btn, false);
      }
    });

    document.getElementById("saveBtn").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      setBusy(btn, true);
      try {
        await setDoc(
          doc(db, "settings", "paymentInfo"),
          {
            qrisImage: qrUrl || "",
            rekening: readRekening(),
            qrisEnabled: qrEnabled.checked,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );
        toast("Metode pembayaran berhasil disimpan.");
        renderQr(qrUrl);
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan: " + error.message, "err");
      } finally {
        setBusy(btn, false);
      }
    });

    document.getElementById("reloadBtn").addEventListener("click", () => {
      load();
      loadDokuMethods();
      loadReferrals();
    });

    document.getElementById("addReferralBtn").addEventListener("click", () => {
      referralRows.appendChild(referralRow({}));
      refreshIcons();
    });

    document.getElementById("saveReferralBtn").addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      const rows = Array.from(referralRows.querySelectorAll(".ref-row"));
      setBusy(btn, true);
      let saved = 0;
      try {
        for (const row of rows) {
          const code = row
            .querySelector(".ref-code")
            .value.trim()
            .toUpperCase()
            .replace(/\s+/g, "");
          if (!code) continue;
          const type = row.querySelector(".ref-type").value === "flat" ? "flat" : "percent";
          let value = Math.round(Number(row.querySelector(".ref-value").value) || 0);
          if (type === "percent") value = Math.min(100, value);
          if (value <= 0) {
            toast(`Nilai potongan untuk kode "${code}" harus lebih dari 0.`, "err");
            return;
          }
          const programSel = row.querySelector(".ref-program");
          const programId = programSel.value || "";
          const programNama = programId
            ? programSel.options[programSel.selectedIndex]?.text || ""
            : "";
          const active = row.querySelector(".ref-active").checked;
          const expiresRaw = row.querySelector(".ref-expires").value;
          const expiresAt = expiresRaw ? new Date(expiresRaw).toISOString() : null;
          const maxRaw = row.querySelector(".ref-max").value;
          const maxUsage =
            maxRaw !== "" ? Math.max(0, Math.round(Number(maxRaw) || 0)) : null;
          const original = row.dataset.original || "";
          await setDocument(
            "referrals",
            code,
            {
              code,
              type,
              value,
              active,
              programId,
              programNama,
              expiresAt,
              maxUsage,
              updatedAt: nowISO(),
            },
            true
          );
          if (original && original !== code) {
            try {
              await deleteDocument("referrals", original);
            } catch (error) {
              console.error("Gagal menghapus kode lama:", error);
            }
          }
          row.dataset.original = code;
          saved += 1;
        }
        if (!saved) {
          toast("Isi minimal satu kode referral.", "err");
          return;
        }
        toast(`${saved} kode referral disimpan.`);
        await loadReferrals();
      } catch (error) {
        console.error(error);
        toast("Gagal menyimpan kode referral: " + error.message, "err");
      } finally {
        setBusy(btn, false);
      }
    });

    await load();
    loadDokuMethods();
    await loadReferrals();
    refreshIcons();
  },
};
