import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/bebas-neue/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import "./styles/main.css";

import { auth, onAuthStateChanged, signOut } from "./lib/firebase.js";
import { getUserProfile } from "./lib/auth.js";
import { shellMarkup, wireShell } from "./components/shell.js";
import { refreshIcons } from "./components/icons.js";
import logoUrl from "./assets/imd.svg";

import loginView from "./views/login.js";
import dashboardView from "./views/dashboard.js";
import registrationsView from "./views/registrations.js";
import registrationDetailView from "./views/registration-detail.js";
import paymentSettingsView from "./views/payment-settings.js";
import placeholderView from "./views/placeholder.js";

import programs, { form as programForm } from "./views/programs.js";
import services, { form as serviceForm } from "./views/services.js";
import pricelists, { form as pricelistForm } from "./views/pricelists.js";
import pcComponents, { form as pcComponentForm } from "./views/pc-components.js";
import testimonials, { form as testimonialForm } from "./views/testimonials.js";
import faq, { form as faqForm } from "./views/faq.js";
import documentations, { form as documentationForm } from "./views/documentations.js";
import jobs, { form as jobForm } from "./views/jobs.js";
import consultations from "./views/consultations.js";
import programSubmissions from "./views/program-submissions.js";
import tentors from "./views/tentors.js";
import settings from "./views/settings.js";
import landingPage from "./views/landing-page.js";

const app = document.getElementById("app");
const state = { ready: false, user: null, profile: null };

function parseRoute() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const path = raw.split("?")[0];
  return path.split("/").filter(Boolean);
}

function parseQuery() {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const queryString = raw.split("?")[1] || "";
  return Object.fromEntries(new URLSearchParams(queryString));
}

function crud(head, key, listView, formView, param) {
  if (!param) return { view: listView, params: {}, activeKey: key };
  const id = param === "new" ? null : decodeURIComponent(param);
  return { view: formView, params: { id }, activeKey: key };
}

function resolveRoute(segments) {
  const [head, param] = segments;
  if (!head) return { view: dashboardView, params: {}, activeKey: "dashboard" };
  if (head === "login") return { view: loginView, fullscreen: true, params: {} };
  if (head === "dashboard") return { view: dashboardView, params: {}, activeKey: "dashboard" };
  if (head === "registrations")
    return {
      view: param ? registrationDetailView : registrationsView,
      params: param ? { id: decodeURIComponent(param) } : {},
      activeKey: "registrations",
    };
  if (head === "payment-settings")
    return { view: paymentSettingsView, params: {}, activeKey: "payment-settings" };
  if (head === "programs") return crud(head, "programs", programs, programForm, param);
  if (head === "services") return crud(head, "services", services, serviceForm, param);
  if (head === "pricelists") return crud(head, "pricelists", pricelists, pricelistForm, param);
  if (head === "pc-components")
    return crud(head, "pc-components", pcComponents, pcComponentForm, param);
  if (head === "testimonials")
    return crud(head, "testimonials", testimonials, testimonialForm, param);
  if (head === "faq") return crud(head, "faq", faq, faqForm, param);
  if (head === "documentations")
    return crud(head, "documentations", documentations, documentationForm, param);
  if (head === "jobs") return crud(head, "jobs", jobs, jobForm, param);
  if (head === "consultations")
    return { view: consultations, params: {}, activeKey: "consultations" };
  if (head === "program-submissions")
    return { view: programSubmissions, params: {}, activeKey: "program-submissions" };
  if (head === "tentors") return { view: tentors, params: {}, activeKey: "tentors" };
  if (head === "settings") return { view: settings, params: {}, activeKey: "settings" };
  if (head === "landing-page")
    return { view: landingPage, params: {}, activeKey: "landing-page" };
  if (head === "soon")
    return { view: placeholderView, params: { key: param || "" }, activeKey: param || "soon" };
  return { view: dashboardView, params: {}, activeKey: "dashboard" };
}

function loadingScreen() {
  app.innerHTML = `
    <div style="min-height:100vh;display:grid;place-items:center;background:var(--bg);">
      <div style="text-align:center;">
        <div class="rail-mark" style="margin:0 auto 14px;"><img class="rail-logo" src="${logoUrl}" alt="IMDKOM" /></div>
        <p style="font-size:10px;letter-spacing:.22em;text-transform:uppercase;color:var(--muted);">Memuat console…</p>
      </div>
    </div>`;
}

async function paint(route, ctx) {
  const rendered = route.view.render(ctx);

  if (route.view.fullscreen || route.fullscreen) {
    app.innerHTML = rendered.html;
  } else {
    app.innerHTML = shellMarkup({
      profile: ctx.profile,
      user: ctx.user,
      activeKey: route.activeKey,
      crumbs: rendered.crumbs,
      content: rendered.html,
    });
    wireShell();
  }

  try {
    await route.view.mount?.(ctx);
  } catch (error) {
    console.error("Gagal memasang view:", error);
  }

  refreshIcons();
}

async function render() {
  const segments = parseRoute();

  if (!state.ready) {
    if (segments[0] === "login") {
      await paint(
        { view: loginView, fullscreen: true, params: {} },
        { user: null, profile: null, params: {} }
      );
    } else {
      loadingScreen();
    }
    return;
  }

  if (!state.user) {
    if (segments[0] !== "login") {
      window.location.hash = "#/login";
      return;
    }
  } else if (!segments.length || segments[0] === "login") {
    window.location.hash = "#/dashboard";
    return;
  }

  const route = resolveRoute(segments);
  await paint(route, {
    user: state.user,
    profile: state.profile,
    params: route.params || {},
    query: parseQuery(),
  });
}

let authSettled = false;
const authTimeout = setTimeout(() => {
  if (!authSettled) {
    authSettled = true;
    state.ready = true;
    render();
  }
}, 10000);

onAuthStateChanged(auth, async (user) => {
  authSettled = true;
  clearTimeout(authTimeout);
  if (user) {
    const profile = await getUserProfile(user.uid);
    if (!profile || profile.role !== "admin" || profile.status !== "active") {
      await signOut(auth);
      state.user = null;
      state.profile = null;
    } else {
      state.user = user;
      state.profile = profile;
    }
  } else {
    state.user = null;
    state.profile = null;
  }
  state.ready = true;
  render();
});

window.addEventListener("hashchange", render);

render();
