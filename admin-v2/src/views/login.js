import {
  auth,
  signInWithEmailAndPassword,
  signOut,
} from "../lib/firebase.js";
import { getUserProfile } from "../lib/auth.js";
import { escapeHtml } from "../lib/format.js";
import { refreshIcons } from "../components/icons.js";
import logoUrl from "../assets/imd.svg";

export default {
  key: "login",
  fullscreen: true,
  render() {
    return {
      crumbs: "Masuk",
      html: `
        <div class="auth">
          <section class="auth-brand">
            <div class="auth-top">
              <div class="rail-mark"><img class="rail-logo" src="${logoUrl}" alt="IMDKOM" /></div>
              <div class="rail-brand-copy">
                <strong>IMDKOM</strong>
                <span>Console</span>
              </div>
            </div>
            <div class="auth-statement">
              <p class="eyebrow">Workshop &amp; Kursus</p>
              <h1>Kendali<br />operasional<br /><em>IMDKOM.</em></h1>
              <p>Kelola pendaftaran, verifikasi pembayaran, jadwal, dan konten dari satu ruang kerja.</p>
            </div>
            <div class="auth-note">
              <i data-lucide="shield-check"></i>
              Akses terbatas untuk administrator terverifikasi.
            </div>
          </section>

          <section class="auth-form-wrap">
            <div class="auth-card">
              <h2>Masuk ke Console</h2>
              <p>Gunakan akun administrator IMDKOM.</p>

              <div id="loginError" class="auth-error" hidden></div>

              <form id="loginForm" autocomplete="off">
                <div class="field">
                  <label for="email">Email Administrator</label>
                  <div class="input-affix">
                    <i data-lucide="mail"></i>
                    <input class="input" type="email" id="email" placeholder="admin@email.com" autocomplete="username" required />
                  </div>
                </div>
                <div class="field">
                  <label for="password">Kata Sandi</label>
                  <div class="input-affix">
                    <i data-lucide="key"></i>
                    <input class="input" type="password" id="password" placeholder="••••••••" autocomplete="current-password" required />
                  </div>
                </div>
                <button type="submit" class="btn btn-primary btn-block" id="submitBtn">
                  Masuk ke Console
                </button>
              </form>
            </div>
          </section>
        </div>`,
    };
  },

  mount(ctx) {
    refreshIcons();
    const form = document.getElementById("loginForm");
    const errorEl = document.getElementById("loginError");
    const submitBtn = document.getElementById("submitBtn");
    let processing = false;

    const showError = (message) => {
      errorEl.textContent = message;
      errorEl.hidden = false;
    };

    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (processing) return;
      processing = true;

      errorEl.hidden = true;
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;

      if (!email || !password) {
        showError("Email dan kata sandi wajib diisi.");
        processing = false;
        return;
      }

      submitBtn.classList.add("is-busy");
      submitBtn.disabled = true;

      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        const profile = await getUserProfile(cred.user.uid);

        if (!profile || profile.role !== "admin") {
          await signOut(auth);
          showError(
            profile?.role === "tentor"
              ? "Akun ini adalah tentor. Silakan masuk melalui portal tentor."
              : "Akun ini tidak memiliki akses ke console admin."
          );
          return;
        }
        if (profile.status !== "active") {
          await signOut(auth);
          showError("Status akun tidak aktif. Hubungi super admin.");
          return;
        }

        window.location.hash = "#/dashboard";
      } catch (error) {
        const map = {
          "auth/user-not-found": "Email tidak terdaftar.",
          "auth/wrong-password": "Email atau kata sandi salah.",
          "auth/invalid-credential": "Email atau kata sandi salah.",
          "auth/invalid-email": "Format email tidak valid.",
          "auth/too-many-requests": "Terlalu banyak percobaan. Coba lagi beberapa menit.",
        };
        showError(map[error.code] || error.message || "Gagal masuk. Coba lagi.");
      } finally {
        submitBtn.classList.remove("is-busy");
        submitBtn.disabled = false;
        processing = false;
        refreshIcons();
      }
    });
  },
};
