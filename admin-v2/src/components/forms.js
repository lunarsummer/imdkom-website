import { escapeHtml, escapeAttr, formatRupiah } from "../lib/format.js";
import { openCloudinaryUpload, optimizeCloudinaryUrl } from "../lib/cloudinary.js";
import { refreshIcons } from "./icons.js";

export function digitsOnly(value) {
  return String(value ?? "").replace(/[^0-9]/g, "");
}

export function parseRupiah(value) {
  const digits = digitsOnly(value);
  return digits ? Number(digits) : 0;
}

export function rupiahOrEmpty(value) {
  const digits = digitsOnly(value);
  return digits ? formatRupiah(digits) : "";
}

export function attachRupiahMask(input) {
  if (!input) return;
  input.addEventListener("blur", () => {
    if (input.value.trim()) input.value = rupiahOrEmpty(input.value);
  });
}

export function field({
  label,
  id,
  value = "",
  type = "text",
  placeholder = "",
  required = false,
  span = false,
  min,
  max,
  step,
  rows,
  help = "",
  attrs = "",
}) {
  const attrsList = [
    `id="${id}"`,
    `class="${type === "textarea" ? "textarea" : type === "select" ? "select" : "input"}"`,
    required ? "required" : "",
    min !== undefined ? `min="${min}"` : "",
    max !== undefined ? `max="${max}"` : "",
    step !== undefined ? `step="${step}"` : "",
    rows ? `rows="${rows}"` : "",
    attrs,
  ]
    .filter(Boolean)
    .join(" ");

  const control =
    type === "textarea"
      ? `<textarea ${attrsList} placeholder="${escapeAttr(placeholder)}">${escapeHtml(value)}</textarea>`
      : `<input ${attrsList} type="${type}" value="${escapeAttr(value)}" placeholder="${escapeAttr(placeholder)}" />`;

  return `
    <div class="field${span ? " span-2" : ""}">
      <label for="${id}">${label}</label>
      ${control}
      ${help ? `<p class="field-help">${help}</p>` : ""}
    </div>`;
}

export function selectField({
  label,
  id,
  options = [],
  value = "",
  required = false,
  span = false,
  placeholder = "",
}) {
  const opts = options
    .map((opt) => {
      const val = typeof opt === "string" ? opt : opt.value;
      const text = typeof opt === "string" ? opt : opt.label;
      return `<option value="${escapeAttr(val)}"${String(val) === String(value) ? " selected" : ""}>${escapeHtml(text)}</option>`;
    })
    .join("");
  return `
    <div class="field${span ? " span-2" : ""}">
      <label for="${id}">${label}</label>
      <select class="select" id="${id}"${required ? " required" : ""}>
        ${placeholder ? `<option value="">${escapeHtml(placeholder)}</option>` : ""}
        ${opts}
      </select>
    </div>`;
}

export function checkboxField({ label, id, checked = false, help = "" }) {
  return `
    <label class="checkline" style="margin:4px 0 14px;">
      <input type="checkbox" id="${id}"${checked ? " checked" : ""} />
      <span>${label}</span>
    </label>
    ${help ? `<p class="field-help" style="margin-top:-8px;">${help}</p>` : ""}`;
}

export function formCard({ title, desc = "", body, footer = "" }) {
  return `
    <section class="form-card">
      ${
        title
          ? `<div class="form-card-head"><div><h2>${title}</h2>${desc ? `<p>${desc}</p>` : ""}</div></div>`
          : ""
      }
      <div class="form-card-body">${body}</div>
      ${footer}
    </section>`;
}

export function formActions({ saveLabel = "Simpan", backHref, backLabel = "Kembali", id = "saveBtn" }) {
  return `
    <div class="form-actions">
      ${backHref ? `<a class="btn btn-secondary" href="${backHref}"><i data-lucide="arrow-left"></i> ${backLabel}</a>` : ""}
      <button class="btn btn-primary" id="${id}" type="button">
        <i data-lucide="check"></i> ${saveLabel}
      </button>
    </div>`;
}

export function orderButtons(id, { canUp = true, canDown = true } = {}) {
  return `
    <button class="icon-btn" type="button" data-move="up" data-id="${escapeAttr(id)}" title="Naik" ${canUp ? "" : "disabled"}><i data-lucide="arrow-up"></i></button>
    <button class="icon-btn" type="button" data-move="down" data-id="${escapeAttr(id)}" title="Turun" ${canDown ? "" : "disabled"}><i data-lucide="arrow-down"></i></button>`;
}

export function mountListEditor(container, { values = [], placeholder = "Tambah item" } = {}) {
  const items = values.length ? [...values] : [""];

  const render = () => {
    container.innerHTML = `
      <div class="list-rows">
        ${items
          .map(
            (value, index) => `
          <div class="list-row" data-index="${index}">
            <input class="input" data-list-input value="${escapeAttr(value)}" placeholder="${escapeAttr(placeholder)}" />
            <button class="icon-btn" type="button" data-move="up" title="Naik" ${index === 0 ? "disabled" : ""}><i data-lucide="arrow-up"></i></button>
            <button class="icon-btn" type="button" data-move="down" title="Turun" ${index === items.length - 1 ? "disabled" : ""}><i data-lucide="arrow-down"></i></button>
            <button class="icon-btn" type="button" data-remove title="Hapus"><i data-lucide="x"></i></button>
          </div>`
          )
          .join("")}
      </div>
      <button class="btn btn-secondary" type="button" data-add style="margin-top:8px;">
        <i data-lucide="plus"></i> Tambah
      </button>`;
    refreshIconsSafe(container);
  };

  container.addEventListener("click", (event) => {
    const row = event.target.closest(".list-row");
    if (event.target.closest("[data-add]")) {
      items.push("");
      render();
      return;
    }
    if (!row) return;
    const index = Number(row.dataset.index);
    if (event.target.closest("[data-remove]")) {
      items.splice(index, 1);
      if (!items.length) items.push("");
      render();
      return;
    }
    const move = event.target.closest("[data-move]");
    if (move) {
      const dir = move.dataset.move === "up" ? -1 : 1;
      const target = index + dir;
      if (target < 0 || target >= items.length) return;
      [items[index], items[target]] = [items[target], items[index]];
      render();
    }
  });

  container.addEventListener("input", (event) => {
    const row = event.target.closest(".list-row");
    if (!row) return;
    items[Number(row.dataset.index)] = event.target.value;
  });

  render();

  return {
    getValues() {
      return items.map((v) => v.trim()).filter(Boolean);
    },
  };
}

export function imageField({
  id,
  label = "Gambar",
  value = "",
  help = "",
  buttonLabel = "Upload Gambar",
}) {
  return `
    <div class="field" data-image-field="${id}">
      <label>${label}</label>
      <input type="hidden" id="${id}" value="${escapeAttr(value)}" />
      <div class="image-field">
        <div class="image-preview" data-image-preview>
          ${value ? `<img src="${escapeAttr(optimizeCloudinaryUrl(value, { width: 400 }))}" alt="" />` : `<span class="image-empty"><i data-lucide="image"></i> Belum ada gambar</span>`}
        </div>
        <div class="image-actions">
          <button class="btn btn-secondary" type="button" data-image-upload><i data-lucide="upload"></i> ${buttonLabel}</button>
          <button class="btn btn-ghost" type="button" data-image-remove><i data-lucide="trash-2"></i> Hapus</button>
        </div>
        ${help ? `<p class="field-help">${help}</p>` : ""}
      </div>
    </div>`;
}

export function wireImageField({ id, folder, aspect = null, maxFileSize = 5000000, formats }) {
  const root = document.querySelector(`[data-image-field="${id}"]`);
  if (!root) return;
  const hidden = root.querySelector(`#${id}`);
  const preview = root.querySelector("[data-image-preview]");
  const upload = root.querySelector("[data-image-upload]");
  const remove = root.querySelector("[data-image-remove]");

  const paint = (url) => {
    preview.innerHTML = url
      ? `<img src="${escapeAttr(optimizeCloudinaryUrl(url, { width: 400 }))}" alt="" />`
      : `<span class="image-empty"><i data-lucide="image"></i> Belum ada gambar</span>`;
    refreshIconsSafe(root);
  };

  upload.addEventListener("click", () => {
    openCloudinaryUpload({
      folder,
      cropping: Boolean(aspect),
      croppingAspectRatio: aspect || null,
      maxFileSize,
      ...(formats ? { clientAllowedFormats: formats } : {}),
      onSuccess: (url) => {
        hidden.value = url;
        paint(url);
      },
    });
  });
  remove.addEventListener("click", () => {
    hidden.value = "";
    paint("");
  });
}

export function mountGallery({ id, values = [], folder, maxFileSize = 5000000 }) {
  const root = document.querySelector(`[data-gallery="${id}"]`);
  if (!root) return { getValues: () => [...values] };
  const hidden = root.querySelector(`#${id}`);
  const list = root.querySelector("[data-gallery-list]");
  const upload = root.querySelector("[data-gallery-upload]");
  const linkInput = root.querySelector("[data-gallery-link]");
  const applyLink = root.querySelector("[data-gallery-apply]");
  let images = [...values];

  const sync = () => {
    hidden.value = JSON.stringify(images);
    list.innerHTML = images.length
      ? images
          .map(
            (url, index) => `
        <div class="gallery-item">
          <img src="${escapeAttr(optimizeCloudinaryUrl(url, { width: 300, height: 200 }))}" alt="" />
          <button class="gallery-remove" type="button" data-gallery-remove="${index}" aria-label="Hapus"><i data-lucide="x"></i></button>
        </div>`
          )
          .join("")
      : `<div class="gallery-empty"><i data-lucide="image"></i> Belum ada foto</div>`;
    refreshIconsSafe(root);
  };

  const add = (url) => {
    if (!url) return;
    images.push(url);
    sync();
  };

  list.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-gallery-remove]");
    if (!btn) return;
    images.splice(Number(btn.dataset.galleryRemove), 1);
    sync();
  });
  upload.addEventListener("click", () =>
    openCloudinaryUpload({
      folder,
      maxFileSize,
      multiple: true,
      onSuccess: (url) => add(url),
    })
  );
  applyLink.addEventListener("click", () => {
    const url = linkInput.value.trim();
    if (!/^https?:\/\//i.test(url)) {
      linkInput.focus();
      return;
    }
    add(url);
    linkInput.value = "";
  });

  sync();
  return { getValues: () => [...images] };
}

export function thumb(url, size = 52) {
  if (!url) return `<span class="thumb thumb-empty"><i data-lucide="image"></i></span>`;
  return `<img class="thumb" src="${escapeAttr(optimizeCloudinaryUrl(url, { width: size * 2, height: size * 2 }))}" alt="" loading="lazy" style="width:${size}px;height:${size}px;" />`;
}

function refreshIconsSafe() {
  refreshIcons();
}
