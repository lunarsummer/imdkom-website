export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

export function val(id) {
  const el = document.getElementById(id);
  return el ? el.value : "";
}

export function setVal(id, value) {
  const el = document.getElementById(id);
  if (el) el.value = value ?? "";
}

export function isChecked(id) {
  const el = document.getElementById(id);
  return Boolean(el?.checked);
}

export function setChecked(id, checked) {
  const el = document.getElementById(id);
  if (el) el.checked = Boolean(checked);
}

export function go(hash) {
  window.location.hash = hash;
}

export function numberOr(id, fallback = 1) {
  const num = Number(String(val(id)).replace(",", "."));
  return Number.isFinite(num) ? num : fallback;
}

export function textOr(id, fallback = "") {
  const text = String(val(id)).trim();
  return text || fallback;
}
