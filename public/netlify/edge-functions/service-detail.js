// ============================================================
// NETLIFY EDGE FUNCTION — SERVICE DETAIL META & CANONICAL
// Path: /service-detail.html & /service-detail
// ============================================================

const PROJECT_ID = 'imdkomyk-9695a';
const SITE_ORIGIN = 'https://imdkomputer.com';
const FALLBACK_OG_IMAGE = 'https://imdkomputer.com/assets/images/logo/imdkom.svg';

export default async (request, context) => {
    const url = new URL(request.url);
    const serviceId = url.searchParams.get('id');
    if (!serviceId) {
        return;
    }

    const canonical = `${SITE_ORIGIN}/service-detail?id=${encodeURIComponent(serviceId)}`;

    try {
        const pagePromise = context.next();
        const fieldsPromise = fetch(
            `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/services/${encodeURIComponent(serviceId)}`
        )
            .then(async (response) => {
                if (!response.ok) return null;
                const data = await response.json();
                return data.fields || null;
            })
            .catch(() => null);

        const [response, fields] = await Promise.all([pagePromise, fieldsPromise]);
        let html = await response.text();

        html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '');

        let metaTags = `\n    <link rel="canonical" href="${escapeAttr(canonical)}" />`;

        if (fields) {
            html = html.replace(/<meta\s+name=["']description["'][^>]*>/gi, '');
            html = html.replace(/<meta\s+property=["']og:[^"']*["'][^>]*>/gi, '');
            html = html.replace(/<meta\s+name=["']twitter:[^"']*["'][^>]*>/gi, '');

            const nama = fields.nama?.stringValue || 'Layanan Service';
            const deskripsi = cleanText(
                fields.deskripsiSingkat?.stringValue
                || fields.deskripsi?.stringValue
                || 'Layanan service profesional di IMDKOM Yogyakarta.'
            ).slice(0, 160);
            const gambar = fields.gambar?.stringValue || '';
            const ogImage = buildOgImage(gambar);
            const pageTitle = `${nama} | IMDKOM Yogyakarta`;

            metaTags += `
    <meta name="description" content="${escapeAttr(deskripsi)}" />
    <meta property="og:type" content="article" />
    <meta property="og:title" content="${escapeAttr(pageTitle)}" />
    <meta property="og:description" content="${escapeAttr(deskripsi)}" />
    <meta property="og:image" content="${escapeAttr(ogImage)}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeAttr(nama)}" />
    <meta property="og:url" content="${escapeAttr(canonical)}" />
    <meta property="og:site_name" content="IMDKOM Yogyakarta" />
    <meta property="og:locale" content="id_ID" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeAttr(pageTitle)}" />
    <meta name="twitter:description" content="${escapeAttr(deskripsi)}" />
    <meta name="twitter:image" content="${escapeAttr(ogImage)}" />
    <meta name="twitter:image:alt" content="${escapeAttr(nama)}" />`;

            html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeAttr(pageTitle)}</title>`);
        }

        html = html.replace(/<head(\s[^>]*)?>/i, (match) => `${match}${metaTags}`);

        const headers = new Headers({
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=300, s-maxage=600'
        });

        return new Response(html, {
            status: response.status,
            headers
        });
    } catch (error) {
        console.error('Service detail edge function error:', error.message);
        return;
    }
};

function cleanText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
}

function buildOgImage(gambar) {
    if (!gambar) return FALLBACK_OG_IMAGE;
    if (gambar.includes('cloudinary.com') && gambar.includes('/upload/')) {
        return gambar.replace('/upload/', '/upload/f_auto,q_auto,w_1200,h_630,c_fill/');
    }
    return gambar.startsWith('http') ? gambar : `https://imdkomputer.com/${gambar.replace(/^\/+/, '')}`;
}

function escapeAttr(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export const config = {
    path: ["/service-detail.html", "/service-detail"]
};
