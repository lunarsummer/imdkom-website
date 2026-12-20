import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { seedEmulator } from "./seed-emulator.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_URL = "http://127.0.0.1:4718/";
const VITE_PORT = 4718;
const CDP_PORT = 9224;

const results = [];
const consoleErrors = [];

function record(check, ok, extra = {}) {
  results.push({ check, ok, ...extra });
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    path.join(process.env.LOCALAPPDATA || "", "Google\\Chrome\\Application\\chrome.exe"),
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

async function waitHttp(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {}
    await sleep(400);
  }
  return false;
}

async function getPageTarget() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === "page");
      if (page && page.webSocketDebuggerUrl) return page;
    } catch {}
    await sleep(300);
  }
  throw new Error("Tidak menemukan target Chrome DevTools");
}

function connectCdp(url) {
  const ws = new WebSocket(url);
  let id = 0;
  const pending = new Map();
  const ready = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const mid = ++id;
      pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  return { ws, ready, send };
}

async function main() {
  const seed = await seedEmulator();
  record("seed:admin", Boolean(seed.admin.uid), { email: seed.admin.email });
  record("seed:data", seed.seededDocs > 0, { docs: seed.seededDocs });

  const vite = spawn(
    process.execPath,
    [path.join(ROOT, "node_modules", "vite", "bin", "vite.js"), "--port", String(VITE_PORT), "--strictPort", "--host", "127.0.0.1"],
    { cwd: ROOT, env: { ...process.env, VITE_USE_EMULATOR: "true" }, stdio: ["ignore", "pipe", "pipe"] }
  );
  let viteErr = "";
  vite.stderr.on("data", (d) => (viteErr += d.toString()));

  const chromePath = findChrome();
  if (!chromePath) throw new Error("Chrome/Edge tidak ditemukan");
  const profile = mkdtempSync(path.join(os.tmpdir(), "imdkom-emu-"));
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--no-default-browser-check",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] }
  );

  let cdp;
  try {
    if (!(await waitHttp(APP_URL, 30000))) {
      throw new Error(`Vite tidak siap. ${viteErr.slice(0, 400)}`);
    }
    const target = await getPageTarget();
    cdp = connectCdp(target.webSocketDebuggerUrl);
    await cdp.ready;
    const { send } = cdp;

    const evaluate = async (expression, awaitPromise = true) => {
      const res = await send("Runtime.evaluate", {
        expression,
        returnByValue: true,
        awaitPromise,
        userGesture: true,
      });
      if (res.result && res.result.exceptionDetails) {
        throw new Error(res.result.exceptionDetails.text || "evaluate error");
      }
      return res.result && res.result.result ? res.result.result.value : undefined;
    };

    const waitFor = async (expression, timeoutMs = 15000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        try {
          if (await evaluate(expression)) return true;
        } catch {}
        await sleep(250);
      }
      return false;
    };

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `
        window.__errs = [];
        addEventListener('error', (e) => window.__errs.push('error: ' + String(e.message)));
        addEventListener('unhandledrejection', (e) => window.__errs.push('unhandled: ' + String(e.reason && (e.reason.message || e.reason))));
        const __origErr = console.error;
        console.error = (...a) => { window.__errs.push(a.map((x) => (x && x.message) || String(x)).join(' ')); __origErr(...a); };
      `,
    });
    await send("Page.navigate", { url: APP_URL });

    const loginReady = await waitFor("!!document.getElementById('loginForm')", 20000);
    record("app:login-form", loginReady);
    if (!loginReady) throw new Error("Form login tidak muncul");

    await evaluate(`(async () => {
      const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      setVal('email', ${JSON.stringify(seed.admin.email)});
      setVal('password', ${JSON.stringify(seed.admin.password)});
      document.getElementById('loginForm').requestSubmit();
      return true;
    })()`);

    const loggedIn = await waitFor(
      "location.hash === '#/dashboard' && (document.querySelector('h1')||{}).textContent.trim().includes('Dashboard')",
      25000
    );
    record("auth:login", loggedIn);
    if (!loggedIn) {
      const err = await evaluate("document.getElementById('loginError') ? document.getElementById('loginError').textContent : ''");
      throw new Error(`Login gagal: ${err || "unknown"}`);
    }

    const routes = [
      ["#/dashboard", "Dashboard"],
      ["#/registrations", "Registrasi Peserta"],
      ["#/registrations/reg-seed-1", "Detail Pendaftar"],
      ["#/consultations", "Konsultasi"],
      ["#/program-submissions", "Review Usulan Program"],
      ["#/tentors", "Tentor"],
      ["#/programs", "Daftar Program"],
      ["#/programs/prog-seed-1", "Edit Program"],
      ["#/services", "Computer Service"],
      ["#/pricelists", "Pricelist"],
      ["#/pc-components", "PC Components"],
      ["#/pc-components/cpu-e2e-seed", "Edit Komponen"],
      ["#/testimonials", "Testimoni"],
      ["#/faq", "FAQ"],
      ["#/documentations", "Dokumentasi"],
      ["#/jobs", "Karir"],
      ["#/settings", "Pengaturan"],
      ["#/payment-settings", "Metode Pembayaran"],
      ["#/landing-page", "Landing Page"],
    ];

    for (const [hash, needle] of routes) {
      await evaluate(`location.hash = ${JSON.stringify(hash)}`);
      const ok = await waitFor(
        `(() => { const h = document.querySelector('h1'); return !!h && h.textContent.trim().includes(${JSON.stringify(needle)}); })()`,
        15000
      );
      await sleep(900);
      const state = await evaluate(
        `(() => { const t = document.body.innerText; return { loading: t.includes('Memuat'), failed: t.includes('Gagal memuat') }; })()`
      );
      record(`route:${hash}`, ok && !state.failed, {
        loading: state.loading,
        failed: state.failed,
      });
    }

    await evaluate(`location.hash = '#/programs'`);
    const listReady = await waitFor(
      "document.querySelectorAll('#programsBody [data-move]').length >= 4",
      12000
    );
    record("ui:program-order-controls", listReady);
    if (listReady) {
      await evaluate(
        "document.querySelector('[data-move=\"down\"][data-id=\"prog-seed-1\"]')?.click()"
      );
      const moved = await waitFor(`(async () => {
        const db = await import('/src/lib/db.js');
        const rows = await db.fetchCollection('programs');
        const first = rows.find((r) => r.id === 'prog-seed-1');
        return first?.order === 2 && rows.some((r) => r.id !== 'prog-seed-1' && r.order === 1);
      })()`, 12000);
      record("ui:program-reorder-down", moved);
      await waitFor(
        "!!document.querySelector('#programsBody [data-move=\"up\"][data-id=\"prog-seed-1\"]:not([disabled])')",
        5000
      );
      await evaluate(
        "document.querySelector('[data-move=\"up\"][data-id=\"prog-seed-1\"]')?.click()"
      );
      const restored = await waitFor(`(async () => {
        const db = await import('/src/lib/db.js');
        const first = await db.fetchDoc('programs', 'prog-seed-1');
        return first?.order === 1;
      })()`, 12000);
      record("ui:program-reorder-restore", restored);
    }

    await evaluate(`location.hash = '#/settings'`);
    const maintenanceFormReady = await waitFor(
      "!!document.getElementById('maintenanceMode') && String(document.getElementById('whatsapp')?.value || '').length > 0",
      15000
    );
    record("ui:maintenance-setting-form", maintenanceFormReady);
    if (maintenanceFormReady) {
      await evaluate(`(() => {
        const mode = document.getElementById('maintenanceMode');
        mode.checked = true;
        mode.dispatchEvent(new Event('change', { bubbles: true }));
        const message = document.getElementById('maintenanceMessage');
        message.value = 'E2E maintenance';
        message.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('saveBtn').click();
        return true;
      })()`);
      const maintenanceSaved = await waitFor(`(async () => {
        const db = await import('/src/lib/db.js');
        const s = await db.fetchDoc('settings', 'general');
        return s?.maintenanceMode === true && s?.maintenanceMessage === 'E2E maintenance';
      })()`, 12000);
      record("ui:maintenance-setting-save", maintenanceSaved);
      const maintenanceRestored = await evaluate(`(async () => {
        const db = await import('/src/lib/db.js');
        await db.setDocument('settings', 'general', {
          maintenanceMode: false,
          maintenanceMessage: '',
          updatedAt: db.nowISO(),
        }, true);
        const s = await db.fetchDoc('settings', 'general');
        return s?.maintenanceMode === false && s?.maintenanceMessage === '';
      })()`);
      record("ui:maintenance-setting-restore", maintenanceRestored);
    }

    await evaluate(`location.hash = '#/registrations'`);
    const exportUiReady = await waitFor("!!document.getElementById('exportBtn')", 12000);
    record("ui:export-button", exportUiReady);
    if (exportUiReady) {
      await evaluate("document.getElementById('exportBtn').click()");
      const exportModalReady = await waitFor(
        "!!document.getElementById('exportSubmit') && !!document.getElementById('exportStart') && !!document.getElementById('exportEnd')",
        12000
      );
      record("ui:export-modal", exportModalReady);
      const exportState = await evaluate(`(async () => {
        const lib = await import('/src/lib/registration-export.js');
        const rows = await lib.fetchRegistrationsForExport({
          startDate: '2020-01-01',
          endDate: '2099-12-31',
        });
        const wb = await lib.createRegistrationWorkbook({
          rows,
          startDate: '2020-01-01',
          endDate: '2099-12-31',
          programLabel: 'Semua Program',
          statusLabel: '',
        });
        const buf = await wb.xlsx.writeBuffer();
        const reg = wb.getWorksheet('Registrasi');
        return {
          rows: rows.length,
          sheets: wb.worksheets.map((s) => ({ name: s.name, rows: s.rowCount, cols: s.columnCount })),
          bytes: buf.byteLength || buf.length || 0,
          filter: rows.every((r) => r.nama !== undefined),
          style: {
            headerFill: reg.getCell('A6').fill?.fgColor?.argb,
            headerBold: !!reg.getCell('A6').font?.bold,
            freezeRows: reg.views?.[0]?.ySplit || 0,
            freezeCols: reg.views?.[0]?.xSplit || 0,
            autoFilter: Boolean(reg.autoFilter),
            nominalFmt: reg.getCell('L7').numFmt,
            dateFmt: reg.getCell('B7').numFmt,
          },
        };
      })()`);
      record(
        "ui:export-workbook",
        exportState.rows > 0 &&
          exportState.sheets.length === 3 &&
          exportState.bytes > 5000 &&
          exportState.filter &&
          exportState.style.headerFill === 'FF16181B' &&
          exportState.style.headerBold &&
          exportState.style.freezeRows === 6 &&
          exportState.style.freezeCols === 3 &&
          exportState.style.autoFilter &&
          String(exportState.style.nominalFmt).includes('#,##0') &&
          String(exportState.style.dateFmt).includes('yyyy'),
        exportState
      );
      await evaluate("document.querySelector('[data-modal-close]')?.click()");
    }

    await evaluate(`location.hash = '#/payment-settings'`);
    const refReady = await waitFor(
      "!!document.getElementById('addReferralBtn') && !!document.querySelector('#referralRows .ref-row')",
      12000
    );
    record("ui:referral-form", refReady);
    if (refReady) {
      await evaluate(`(() => {
        const rows = document.querySelectorAll('#referralRows .ref-row');
        const row = rows[rows.length - 1];
        const set = (sel, v) => { const el = row.querySelector(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('.ref-code', 'E2EREF');
        set('.ref-value', '10');
        return true;
      })()`);
      await evaluate("document.getElementById('saveReferralBtn').click()");
      const refSaved = await waitFor(`(async () => {
        const db = await import('/src/lib/db.js');
        const r = await db.fetchDoc('referrals', 'E2EREF');
        return !!r && r.value === 10 && r.type === 'percent';
      })()`, 12000);
      const refState = await evaluate(`(async () => {
        const db = await import('/src/lib/db.js');
        const r = await db.fetchDoc('referrals', 'E2EREF');
        if (r) await db.deleteDocument('referrals', 'E2EREF');
        return { code: r && r.code, value: r && r.value, type: r && r.type };
      })()`);
      record("ui:referral-create", refSaved && refState.code === "E2EREF", refState);
    }

    await evaluate(`location.hash = '#/testimonials/new'`);
    const formReady = await waitFor("!!document.getElementById('saveBtn')", 10000);
    record("ui:testimonial-form", formReady);
    if (formReady) {
      await evaluate(`(async () => {
        const setVal = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
        setVal('nama', 'UI E2E Testimonial');
        setVal('teks', 'Dibuat otomatis lewat form UI pada emulator.');
        document.getElementById('saveBtn').click();
        return true;
      })()`);
      const saved = await waitFor(
        "location.hash === '#/testimonials' && document.body.innerText.includes('UI E2E Testimonial')",
        15000
      );
      record("ui:testimonial-create", saved);
      const createdOrder = await evaluate(`(async () => {
        const db = await import('/src/lib/db.js');
        const rows = await db.fetchCollection('testimonials');
        const match = rows.find((r) => r.nama === 'UI E2E Testimonial');
        return match ? match.order : null;
      })()`);
      record(
        "ui:testimonial-auto-order",
        Number.isInteger(createdOrder) && createdOrder >= 2,
        { order: createdOrder }
      );
      const cleanup = await evaluate(`(async () => {
        const db = await import('/src/lib/db.js');
        const rows = await db.fetchCollection('testimonials');
        const match = rows.filter((r) => r.nama === 'UI E2E Testimonial');
        for (const r of match) await db.deleteDocument('testimonials', r.id);
        return { removed: match.length };
      })()`);
      record("ui:testimonial-cleanup", cleanup.removed >= 1, cleanup);

      const importReady = await waitFor("!!document.getElementById('importGoogleBtn')", 10000);
      if (importReady) {
        await evaluate("document.getElementById('importGoogleBtn').click()");
        const importModal = await waitFor(
          "!!document.querySelector('.modal-overlay.open [data-confirm]')",
          5000
        );
        const importModalState = await evaluate(`(() => {
          const overlay = document.querySelector('.modal-overlay.open');
          const confirm = overlay?.querySelector('[data-confirm]');
          const cancel = overlay?.querySelector('[data-cancel]');
          const state = {
            confirm: confirm?.textContent.trim(),
            cancel: cancel?.textContent.trim(),
            danger: confirm?.classList.contains('btn-danger') === true,
          };
          cancel?.click();
          return state;
        })()`);
        record(
          "ui:testimonial-import-modal",
          importModal &&
            importModalState.confirm === "Impor" &&
            importModalState.cancel === "Batal" &&
            importModalState.danger === false,
          importModalState
        );
      }
    }

    await evaluate(`location.hash = '#/faq'`);
    const faqListReady = await waitFor(
      "document.querySelectorAll('#faqList .faq-item').length >= 4 && !!document.getElementById('faqTabs')",
      12000
    );
    record("ui:faq-list", faqListReady);
    if (faqListReady) {
      const faqTabs = await evaluate(`(() => {
        const counts = Object.fromEntries([...document.querySelectorAll('#faqTabs [data-count]')].map((el) => [el.dataset.count, el.textContent.trim()]));
        return { counts, serviceTab: !!document.querySelector('#faqTabs [data-kategori="service"]') };
      })()`);
      await evaluate(`document.querySelector('#faqTabs [data-kategori="service"]')?.click()`);
      const faqServiceFilter = await waitFor(
        "document.querySelectorAll('#faqList .faq-item').length === 2 && document.getElementById('faqMeta').textContent.includes('kategori Service')",
        10000
      );
      record(
        "ui:faq-category-filter",
        faqTabs.serviceTab &&
          faqTabs.counts.all === "4" &&
          faqTabs.counts.kursus === "2" &&
          faqTabs.counts.service === "2" &&
          faqServiceFilter,
        { tabs: faqTabs, filtered: faqServiceFilter }
      );

      await evaluate(`document.querySelector('#faqList [data-move="up"][data-id="faq-seed-4"]')?.click()`);
      const faqScopedMove = await waitFor(`(async () => {
        const db = await import('/src/lib/db.js');
        const [a, b, c] = await Promise.all([db.fetchDoc('faqs', 'faq-seed-3'), db.fetchDoc('faqs', 'faq-seed-4'), db.fetchDoc('faqs', 'faq-seed-1')]);
        return b?.order === 1 && a?.order === 2 && c?.order === 1;
      })()`, 12000);
      record("ui:faq-reorder-scoped", faqScopedMove);
      await waitFor(
        `!!document.querySelector('#faqList [data-move="down"][data-id="faq-seed-4"]')`,
        5000
      );
      await evaluate(`document.querySelector('#faqList [data-move="down"][data-id="faq-seed-4"]')?.click()`);
      const faqScopedRestore = await waitFor(`(async () => {
        const db = await import('/src/lib/db.js');
        const [a, b] = await Promise.all([db.fetchDoc('faqs', 'faq-seed-3'), db.fetchDoc('faqs', 'faq-seed-4')]);
        return a?.order === 1 && b?.order === 2;
      })()`, 12000);
      record("ui:faq-reorder-scope-restore", faqScopedRestore);

      await evaluate(`location.hash = '#/faq/new'`);
      const faqFormReady = await waitFor(
        "!!document.getElementById('saveBtn') && !!document.getElementById('kategori')",
        10000
      );
      record("ui:faq-form", faqFormReady);
      if (faqFormReady) {
        const faqBlankState = await evaluate(`(() => {
          const sel = document.getElementById('kategori');
          const state = { value: sel.value, required: sel.required, options: [...sel.options].map((o) => o.value) };
          document.getElementById('pertanyaan').value = 'UI E2E FAQ Service';
          document.getElementById('jawaban').value = 'Jawaban uji kategori service.';
          document.getElementById('saveBtn').click();
          return state;
        })()`);
        await sleep(600);
        const faqBlocked = await evaluate(`(async () => {
          const db = await import('/src/lib/db.js');
          const rows = await db.fetchCollection('faqs');
          return { hash: location.hash, exists: rows.some((r) => r.pertanyaan === 'UI E2E FAQ Service') };
        })()`);
        record(
          "ui:faq-category-required",
          faqBlankState.required === true &&
            faqBlankState.value === "" &&
            faqBlankState.options.includes("kursus") &&
            faqBlankState.options.includes("service") &&
            faqBlocked.hash === "#/faq/new" &&
            faqBlocked.exists === false,
          { blank: faqBlankState, blocked: faqBlocked }
        );

        await evaluate(`(() => {
          const sel = document.getElementById('kategori');
          sel.value = 'service';
          sel.dispatchEvent(new Event('change', { bubbles: true }));
          document.getElementById('saveBtn').click();
        })()`);
        const faqCreated = await waitFor(`(async () => {
          if (location.hash !== '#/faq') return false;
          const db = await import('/src/lib/db.js');
          const rows = await db.fetchCollection('faqs');
          const match = rows.find((r) => r.pertanyaan === 'UI E2E FAQ Service');
          window.__e2eFaq = match || null;
          return !!match && match.kategori === 'service' && match.order === 3;
        })()`, 15000);
        const faqCreatedState = await evaluate(
          "window.__e2eFaq ? { kategori: window.__e2eFaq.kategori, order: window.__e2eFaq.order, aktif: window.__e2eFaq.aktif } : null"
        );
        record("ui:faq-create-service", faqCreated, faqCreatedState);
        const faqCleanup = await evaluate(`(async () => {
          const db = await import('/src/lib/db.js');
          const rows = await db.fetchCollection('faqs');
          const match = rows.filter((r) => r.pertanyaan === 'UI E2E FAQ Service');
          for (const r of match) await db.deleteDocument('faqs', r.id);
          return { removed: match.length };
        })()`);
        record("ui:faq-cleanup", faqCleanup.removed === 1, faqCleanup);
      }
    }

    await evaluate(`location.hash = '#/registrations/reg-seed-1'`);
    const printReady = await waitFor("!!document.getElementById('printFormBtn')", 12000);
    const receiptHidden = await evaluate("!document.getElementById('printReceiptBtn')");
    record("ui:print-form-button", printReady);
    record("ui:print-receipt-gated", printReady && receiptHidden);
    if (printReady) {
      await evaluate(`(() => {
        window.__prints = 0;
        window.print = () => { window.__prints += 1; };
        document.getElementById('printFormBtn').click();
        return true;
      })()`);
      const formPrinted = await waitFor(
        "(window.__prints || 0) > 0 && document.getElementById('printArea').textContent.includes('Form Pendaftaran Kursus')",
        12000
      );
      record("ui:print-form", formPrinted);
    }

    const verifyReady = await waitFor("!!document.getElementById('verifyPaymentBtn')", 12000);
    record("ui:verify-button", verifyReady);
    if (verifyReady) {
      await evaluate("document.getElementById('verifyPaymentBtn').click()");
      const verified = await waitFor("!document.getElementById('verifyPaymentBtn')", 12000);
      const dbState = await evaluate(`(async () => {
        const db = await import('/src/lib/db.js');
        const reg = await db.fetchDoc('registrations', 'reg-seed-1');
        const track = await db.fetchDoc('tracking', ${JSON.stringify(seed.token)});
        return {
          reg: reg && reg.statusPembayaran,
          track: track && track.statusPembayaran,
        };
      })()`);
      record("ui:verify-payment", verified && dbState.reg === 'Terverifikasi' && dbState.track === 'Terverifikasi', dbState);

      const receiptReady = await waitFor("!!document.getElementById('printReceiptBtn')", 12000);
      record("ui:print-receipt-button", receiptReady);
      if (receiptReady) {
        await evaluate(`(() => {
          window.__prints = 0;
          document.getElementById('printReceiptBtn').click();
          return true;
        })()`);
        const receiptPrinted = await waitFor(
          "(window.__prints || 0) > 0 && document.getElementById('printArea').textContent.includes('Kwitansi Pembayaran') && document.getElementById('printArea').textContent.includes('LUNAS')",
          12000
        );
        record("ui:print-receipt", receiptPrinted);
      }
    }

    const dataLayer = await evaluate(`(async () => {
      const db = await import('/src/lib/db.js');
      const out = {};
      const ref = await db.createDoc('testimonials', {
        nama: 'DL E2E', teks: 'data layer', program: 'QA', foto: '', order: 99, aktif: true,
        createdAt: db.nowISO(), updatedAt: db.nowISO(),
      });
      const id = ref.id;
      out.create = (await db.fetchDoc('testimonials', id))?.nama === 'DL E2E';
      await db.updateDocument('testimonials', id, { nama: 'DL E2E Updated' });
      out.update = (await db.fetchDoc('testimonials', id))?.nama === 'DL E2E Updated';
      await db.deleteDocument('testimonials', id);
      out.delete = (await db.fetchDoc('testimonials', id)) === null;

      const before = await db.fetchDoc('landingPage', 'content');
      await db.setDocument('landingPage', 'content', { __e2e: 'ok' }, true);
      const after = await db.fetchDoc('landingPage', 'content');
      out.merge = after?.__e2e === 'ok' && after?.hero?.heading === before?.hero?.heading;

      await db.setDocument('pc_components', 'cpu-e2e-write', {
        kategori: 'cpu', nama: 'E2E CPU', brand: 'QA', order: 999, aktif: true,
        spesifikasi: { socket: 'LGA1700', core: 8, thread: 16, ramSupport: ['DDR5'] },
        createdAt: db.nowISO(), updatedAt: db.nowISO(),
      }, false);
      const cpu = await db.fetchDoc('pc_components', 'cpu-e2e-write');
      out.pcWrite = cpu?.spesifikasi?.socket === 'LGA1700' && Array.isArray(cpu?.spesifikasi?.ramSupport);
      await db.deleteDocument('pc_components', 'cpu-e2e-write');
      out.pcDelete = (await db.fetchDoc('pc_components', 'cpu-e2e-write')) === null;

      return out;
    })()`);
    record("data:crud-testimonials", dataLayer.create && dataLayer.update && dataLayer.delete, dataLayer);
    record("data:merge-landing", dataLayer.merge, dataLayer);
    record("data:pc-components", dataLayer.pcWrite && dataLayer.pcDelete, dataLayer);

    const errs = await evaluate("window.__errs || []");
    consoleErrors.push(...errs);
  } finally {
    try {
      if (cdp) cdp.ws.close();
    } catch {}
    try {
      spawn("taskkill", ["/PID", String(chrome.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {}
    try {
      vite.kill();
    } catch {}
    await sleep(500);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  }

  const failed = results.filter((r) => !r.ok);
  const report = {
    summary: {
      total: results.length,
      passed: results.length - failed.length,
      failed: failed.length,
      consoleErrors: consoleErrors.length,
    },
    results,
    consoleErrors,
  };
  console.log("E2E_RESULT " + JSON.stringify(report, null, 2));
  process.exit(failed.length || consoleErrors.length ? 1 : 0);
}

main().catch((error) => {
  const report = {
    summary: { total: results.length, passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length, fatal: String(error) },
    results,
    consoleErrors,
  };
  console.log("E2E_RESULT " + JSON.stringify(report, null, 2));
  process.exit(1);
});
