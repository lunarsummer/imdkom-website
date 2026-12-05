import { refreshIcons } from "./icons.js";

let wrap;

function ensureWrap() {
  if (wrap) return wrap;
  wrap = document.createElement("div");
  wrap.className = "toast-wrap";
  document.body.appendChild(wrap);
  return wrap;
}

export function toast(message, type = "ok") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<i data-lucide="${type === "err" ? "alert-circle" : "check-circle-2"}"></i><span>${message}</span>`;
  ensureWrap().appendChild(el);
  refreshIcons();
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    el.style.transition = "opacity .2s ease, transform .2s ease";
    setTimeout(() => el.remove(), 220);
  }, 3600);
}

export function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    button.dataset.label = button.innerHTML;
    button.classList.add("is-busy");
    button.disabled = true;
    if (label) button.textContent = label;
  } else {
    button.classList.remove("is-busy");
    button.disabled = false;
    if (button.dataset.label) button.innerHTML = button.dataset.label;
  }
}
