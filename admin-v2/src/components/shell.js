import { escapeHtml, initials } from "../lib/format.js";
import { logout } from "../lib/auth.js";
import { refreshIcons } from "./icons.js";
import logoUrl from "../assets/imd.svg";

const NAV = [
  { section: "Ringkasan", items: [
    { key: "dashboard", label: "Dashboard", icon: "layout-dashboard", href: "#/dashboard" },
  ]},
  { section: "Kursus", items: [
    { key: "landing-page", label: "Landing Page", icon: "home", href: "#/landing-page" },
    { key: "programs", label: "Daftar Program", icon: "list", href: "#/programs" },
    { key: "program-submissions", label: "Review Usulan", icon: "file-check", href: "#/program-submissions" },
    { key: "tentors", label: "Tentor", icon: "graduation-cap", href: "#/tentors" },
    { key: "registrations", label: "Registrasi", icon: "user-plus", href: "#/registrations" },
    { key: "payment-settings", label: "Metode Pembayaran", icon: "credit-card", href: "#/payment-settings" },
  ]},
  { section: "Layanan", items: [
    { key: "services", label: "Computer Service", icon: "wrench", href: "#/services" },
    { key: "pc-components", label: "PC Components", icon: "cpu", href: "#/pc-components" },
    { key: "pricelists", label: "Pricelist", icon: "tag", href: "#/pricelists" },
  ]},
  { section: "Konten", items: [
    { key: "documentations", label: "Dokumentasi", icon: "image", href: "#/documentations" },
    { key: "testimonials", label: "Testimoni", icon: "message-square", href: "#/testimonials" },
    { key: "faq", label: "FAQ", icon: "help-circle", href: "#/faq" },
    { key: "consultations", label: "Konsultasi", icon: "inbox", href: "#/consultations" },
    { key: "jobs", label: "Karir", icon: "briefcase", href: "#/jobs" },
  ]},
  { section: "Sistem", items: [
    { key: "settings", label: "Pengaturan", icon: "settings", href: "#/settings" },
  ]},
];

function navItem(item, activeKey) {
  const isActive = activeKey === item.key;
  const href = item.soon ? `#/soon/${item.key}` : item.href;
  return `
    <a href="${href}" class="nav-item${isActive ? " active" : ""}" data-nav="${item.key}">
      <i data-lucide="${item.icon}"></i>
      <span>${escapeHtml(item.label)}</span>
      ${item.soon ? '<span class="nav-badge">Segera</span>' : ""}
    </a>`;
}

function navSection(group, activeKey) {
  return `
    <div class="nav-section">${escapeHtml(group.section)}</div>
    ${group.items.map((item) => navItem(item, activeKey)).join("")}`;
}

export function shellMarkup({ profile, user, activeKey, crumbs, content }) {
  const email = user?.email || "admin@imdkom.com";
  const name = profile?.nama || profile?.name || email.split("@")[0];
  const role = profile?.role || "admin";
  const crumbTail = crumbs || "Dashboard";

  return `
    <div class="app-shell">
      <aside class="rail" id="rail">
        <div class="rail-brand">
          <div class="rail-mark"><img class="rail-logo" src="${logoUrl}" alt="IMDKOM" /></div>
          <div class="rail-brand-copy">
            <strong>IMDKOM</strong>
            <span>Console</span>
          </div>
        </div>
        <nav class="rail-nav">
          ${NAV.map((group) => navSection(group, activeKey)).join("")}
        </nav>
        <div class="rail-foot">
          <div class="rail-user">
            <div class="rail-user-avatar">${escapeHtml(initials(name))}</div>
            <div class="rail-user-copy">
              <strong title="${escapeHtml(email)}">${escapeHtml(name)}</strong>
              <span>${escapeHtml(role)}</span>
            </div>
            <button class="rail-logout" id="logoutBtn" type="button" title="Keluar" aria-label="Keluar">
              <i data-lucide="log-out"></i>
            </button>
          </div>
        </div>
      </aside>

      <div class="scrim" id="scrim"></div>

      <div class="workspace">
        <header class="topbar">
          <button class="menu-toggle" id="menuToggle" type="button" aria-label="Buka menu">
            <i data-lucide="menu"></i>
          </button>
          <div class="crumbs">
            <span>Console</span>
            <i data-lucide="chevron-right"></i>
            <strong>${escapeHtml(crumbTail)}</strong>
          </div>
          <div class="topbar-spacer"></div>
          <span class="topbar-chip">
            <i data-lucide="shield-check"></i>
            ${escapeHtml(role)}
          </span>
        </header>
        <main class="content" id="view">
          ${content}
        </main>
      </div>
    </div>`;
}

export function wireShell() {
  const rail = document.getElementById("rail");
  const scrim = document.getElementById("scrim");
  const toggle = document.getElementById("menuToggle");

  const closeRail = () => {
    rail?.classList.remove("open");
    scrim?.classList.remove("open");
  };

  toggle?.addEventListener("click", () => {
    rail?.classList.toggle("open");
    scrim?.classList.toggle("open");
  });
  scrim?.addEventListener("click", closeRail);

  document.querySelectorAll(".rail-nav a").forEach((a) => {
    a.addEventListener("click", closeRail);
  });

  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    await logout();
  });

  refreshIcons();
}
