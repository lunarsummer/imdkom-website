import { refreshIcons } from "./icons.js";

let active = null;

function overlay() {
  if (!active) {
    active = document.createElement("div");
    active.className = "modal-overlay";
    document.body.appendChild(active);
  }
  return active;
}

export function closeModal() {
  if (!active) return;
  const el = active;
  active = null;
  el.classList.remove("open");
  setTimeout(() => el.remove(), 160);
}

function shell(content) {
  const el = overlay();
  el.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${content}</div>`;
  requestAnimationFrame(() => el.classList.add("open"));
  refreshIcons();
  el.addEventListener("click", (event) => {
    if (event.target === el) closeModal();
  });
  return el;
}

export function openModal({ title, body, footer = "" }) {
  const el = shell(`
    <div class="modal-head">
      <h3>${title}</h3>
      <button class="icon-btn" data-modal-close type="button" aria-label="Tutup">
        <i data-lucide="x"></i>
      </button>
    </div>
    <div class="modal-body">${body}</div>
    ${footer ? `<div class="modal-foot">${footer}</div>` : ""}`);
  el.querySelectorAll("[data-modal-close]").forEach((btn) =>
    btn.addEventListener("click", closeModal)
  );
  return el;
}

export function confirmAction({
  title,
  message,
  confirmLabel = "Hapus",
  cancelLabel = "Batal",
  danger = true,
}) {
  return new Promise((resolve) => {
    const el = openModal({
      title,
      body: `<p class="modal-text">${message}</p>`,
      footer: `
        <button class="btn btn-secondary" data-cancel type="button">${cancelLabel}</button>
        <button class="btn ${danger ? "btn-danger" : "btn-primary"}" data-confirm type="button">${confirmLabel}</button>`,
    });
    const done = (value) => {
      closeModal();
      resolve(value);
    };
    el.querySelector("[data-cancel]").addEventListener("click", () => done(false));
    el.querySelector("[data-confirm]").addEventListener("click", () => done(true));
  });
}

export function promptAction({
  title,
  label,
  placeholder = "",
  confirmLabel = "Simpan",
  required = false,
  value = "",
}) {
  return new Promise((resolve) => {
    const el = openModal({
      title,
      body: `
        <div class="field" style="margin:0;">
          <label for="modalPromptInput">${label}</label>
          <textarea class="textarea" id="modalPromptInput" rows="4" placeholder="${placeholder}">${value}</textarea>
        </div>`,
      footer: `
        <button class="btn btn-secondary" data-cancel type="button">Batal</button>
        <button class="btn btn-primary" data-confirm type="button">${confirmLabel}</button>`,
    });
    const input = el.querySelector("#modalPromptInput");
    input.focus();
    const done = (result) => {
      closeModal();
      resolve(result);
    };
    el.querySelector("[data-cancel]").addEventListener("click", () => done(null));
    el.querySelector("[data-confirm]").addEventListener("click", () => {
      const text = input.value.trim();
      if (required && !text) {
        input.focus();
        return;
      }
      done(text);
    });
  });
}
