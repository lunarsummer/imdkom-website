const CLOUDINARY_CONFIG = {
  cloudName: "hrrdzqmn",
  uploadPreset: "imdkom_unsigned",
  defaultFolder: "imdkom",
};

let widgetPromise = null;

function loadWidget() {
  if (window.cloudinary) return Promise.resolve();
  if (widgetPromise) return widgetPromise;
  widgetPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://upload-widget.cloudinary.com/global/all.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      widgetPromise = null;
      reject(new Error("Gagal memuat Cloudinary Upload Widget."));
    };
    document.head.appendChild(script);
  });
  return widgetPromise;
}

const TEXT = {
  id: {
    or: "Atau",
    back: "Kembali",
    close: "Tutup",
    menu: { files: "File Saya", web: "Alamat Web", camera: "Kamera" },
    local: { browse: "Pilih File", dd_title_single: "Drag & Drop file di sini" },
    queue: { done: "Selesai", upload_more: "Upload Lagi" },
  },
};

const STYLES = {
  palette: {
    window: "#FFFFFF",
    windowBorder: "#0d0d0d",
    tabIcon: "#0d0d0d",
    menuIcons: "#0d0d0d",
    textDark: "#0d0d0d",
    textLight: "#FFFFFF",
    link: "#0040c0",
    action: "#0059ff",
    inactiveTabIcon: "#98a0ac",
    error: "#bf3a2f",
    inProgress: "#0040c0",
    complete: "#1f7a4d",
    sourceBg: "#f7f9fc",
  },
};

export async function openCloudinaryUpload(options = {}) {
  const {
    folder = "",
    onSuccess = () => {},
    onError = () => {},
    cropping = false,
    croppingAspectRatio = null,
    maxFileSize = 5000000,
    multiple = false,
    clientAllowedFormats = ["jpg", "jpeg", "png", "webp", "gif", "svg"],
  } = options;

  try {
    await loadWidget();
  } catch (error) {
    onError(error);
    return;
  }

  const widget = window.cloudinary.createUploadWidget(
    {
      cloudName: CLOUDINARY_CONFIG.cloudName,
      uploadPreset: CLOUDINARY_CONFIG.uploadPreset,
      folder: folder
        ? `${CLOUDINARY_CONFIG.defaultFolder}/${folder}`
        : CLOUDINARY_CONFIG.defaultFolder,
      sources: ["local", "url", "camera"],
      multiple,
      maxFileSize,
      clientAllowedFormats,
      cropping,
      croppingAspectRatio,
      showAdvancedOptions: false,
      showSkipCropButton: true,
      language: "id",
      text: TEXT,
      styles: STYLES,
    },
    (error, result) => {
      if (error) {
        onError(error);
        return;
      }
      if (result.event === "success") {
        onSuccess(result.info.secure_url, result.info.public_id);
      }
    }
  );

  widget.open();
}

export function optimizeCloudinaryUrl(url, options = {}) {
  if (!url || typeof url !== "string") return url;
  if (!url.includes("cloudinary.com") || !url.includes("/upload/")) return url;

  const { width = null, height = null, crop = "fill", quality = "auto" } = options;
  const transforms = ["f_auto"];
  if (quality === "auto") transforms.push("q_auto");
  if (width) transforms.push(`w_${width}`);
  if (height) transforms.push(`h_${height}`);
  if (width || height) transforms.push(`c_${crop}`);

  const afterUpload = url.substring(url.indexOf("/upload/") + 8);
  if (/^v\d+/.test(afterUpload)) {
    return url.replace("/upload/", `/upload/${transforms.join(",")}/`);
  }
  return url;
}
