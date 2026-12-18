// ============================================================
// NETLIFY EDGE FUNCTION - MODE MAINTENANCE
// Path: /* (didaftarkan paling awal di netlify.toml)
// Flag: Firestore settings/general.maintenanceMode
// ============================================================

const PROJECT_ID = "imdkomyk-9695a";
const CACHE_TTL_MS = 30000;
const FALLBACK_MESSAGE =
    "Kami sedang melakukan pemeliharaan untuk meningkatkan layanan. Silakan coba kembali beberapa saat lagi.";

let cachedFlag = null;
let cacheExpiresAt = 0;

const BYPASS_PREFIXES = [
    "/assets/",
    "/.netlify/functions/",
    "/netlify/",
    "/.well-known/",
    "/admin",
    "/maintenance.html",
    "/tracking",
    "/payment-success",
];

const BYPASS_EXACT = new Set([
    "/favicon.ico",
    "/favicon.svg",
    "/robots.txt",
    "/sitemap.xml",
    "/_redirects",
]);

function shouldBypass(url) {
    const host = url.hostname.toLowerCase();
    if (host.startsWith("admin.")) return true;

    const path = url.pathname;
    if (BYPASS_EXACT.has(path)) return true;
    return BYPASS_PREFIXES.some((prefix) => path.startsWith(prefix));
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

async function readMaintenanceFlag() {
    const now = Date.now();
    if (cachedFlag && cacheExpiresAt > now) return cachedFlag;

    try {
        const endpoint =
            `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}` +
            "/databases/(default)/documents/settings/general" +
            "?mask.fieldPaths=maintenanceMode&mask.fieldPaths=maintenanceMessage";
        const response = await fetch(endpoint, {
            headers: { accept: "application/json" },
        });
        if (!response.ok) {
            throw new Error(`Firestore responded with ${response.status}`);
        }
        const data = await response.json();
        const flag = {
            enabled: data.fields?.maintenanceMode?.booleanValue === true,
            message: data.fields?.maintenanceMessage?.stringValue || "",
        };
        cachedFlag = flag;
        cacheExpiresAt = now + CACHE_TTL_MS;
        return flag;
    } catch (error) {
        console.error("Maintenance flag fetch failed:", error);
        // Fail-open: jangan menutup website bila flag tidak bisa dibaca.
        return cachedFlag ?? { enabled: false, message: "" };
    }
}

async function loadMaintenanceHtml(request, message) {
    try {
        const response = await fetch(new URL("/maintenance.html", request.url));
        if (response.ok) {
            const html = await response.text();
            return html.replace(
                /<p id="maintenanceMessage">[\s\S]*?<\/p>/,
                `<p id="maintenanceMessage">${escapeHtml(message || FALLBACK_MESSAGE)}</p>`
            );
        }
    } catch (error) {
        console.error("Maintenance page fetch failed:", error);
    }

    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="robots" content="noindex, nofollow" />
<title>Sedang Maintenance | IMDKOM Yogyakarta</title>
</head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f8fafc;color:#0f172a;font-family:Inter,system-ui,sans-serif;text-align:center;">
<main>
<h1 style="font-size:24px;margin:0 0 12px;">Website sedang dalam perbaikan</h1>
<p style="color:#64748b;max-width:28rem;">${escapeHtml(message || FALLBACK_MESSAGE)}</p>
</main>
</body>
</html>`;
}

export default async (request, context) => {
    const url = new URL(request.url);
    if (shouldBypass(url)) {
        return context.next();
    }

    const flag = await readMaintenanceFlag();
    if (!flag.enabled) {
        return context.next();
    }

    const html = await loadMaintenanceHtml(request, flag.message);
    return new Response(request.method === "HEAD" ? null : html, {
        status: 503,
        headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "no-store, max-age=0",
            "retry-after": "120",
            "x-robots-tag": "noindex, nofollow",
        },
    });
};
