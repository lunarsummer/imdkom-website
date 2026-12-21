import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';

const PUBLIC = fileURLToPath(new URL('..', import.meta.url));
const PROJECT_ID = 'imdkomyk-9695a';
const SITE = 'https://imdkomputer.com';
const WHATSAPP = '6285601913435';
const FALLBACK_IMAGE = '/assets/images/hero/hero-default.png';
const PAGE_SIZE = 8;

const PAGES = [
  {
    file: 'kursus.html',
    collection: 'programs',
    cardsStart: '<!-- SEO:PROGRAM_CARDS:START -->',
    cardsEnd: '<!-- SEO:PROGRAM_CARDS:END -->',
    indexStart: '<!-- SEO:PROGRAM_INDEX:START -->',
    indexEnd: '<!-- SEO:PROGRAM_INDEX:END -->',
    schemaStart: '<!-- SEO:PROGRAM_SCHEMA:START -->',
    schemaEnd: '<!-- SEO:PROGRAM_SCHEMA:END -->',
    heroStart: '<!-- SEO:PROGRAM_HERO_ART:START -->',
    heroEnd: '<!-- SEO:PROGRAM_HERO_ART:END -->',
    listSummary: 'Lihat daftar lengkap program'
  },
  {
    file: 'service.html',
    collection: 'services',
    cardsStart: '<!-- SEO:SERVICE_CARDS:START -->',
    cardsEnd: '<!-- SEO:SERVICE_CARDS:END -->',
    indexStart: '<!-- SEO:SERVICE_INDEX:START -->',
    indexEnd: '<!-- SEO:SERVICE_INDEX:END -->',
    schemaStart: '<!-- SEO:SERVICE_SCHEMA:START -->',
    schemaEnd: '<!-- SEO:SERVICE_SCHEMA:END -->',
    listSummary: 'Lihat daftar lengkap layanan'
  }
];

function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.stringValue !== undefined) return value.stringValue;
  if (value.booleanValue !== undefined) return value.booleanValue;
  if (value.integerValue !== undefined) return Number(value.integerValue);
  if (value.doubleValue !== undefined) return Number(value.doubleValue);
  if (value.timestampValue !== undefined) return value.timestampValue;
  if (value.nullValue !== undefined) return null;
  if (value.arrayValue !== undefined) {
    return (value.arrayValue.values || []).map(decodeValue);
  }
  if (value.mapValue !== undefined) {
    return decodeFields(value.mapValue.fields);
  }
  return null;
}

function decodeFields(fields = {}) {
  const output = {};
  for (const [key, value] of Object.entries(fields)) {
    output[key] = decodeValue(value);
  }
  return output;
}

async function fetchCollection(collectionName) {
  const documents = [];
  let pageToken = '';

  do {
    const params = new URLSearchParams({ pageSize: '100' });
    if (pageToken) params.set('pageToken', pageToken);

    const response = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}?${params}`,
      { signal: AbortSignal.timeout(20000) }
    );

    if (!response.ok) {
      throw new Error(`${collectionName}: HTTP ${response.status}`);
    }

    const payload = await response.json();
    for (const document of payload.documents || []) {
      documents.push({
        id: document.name.split('/').pop(),
        ...decodeFields(document.fields)
      });
    }
    pageToken = payload.nextPageToken || '';
  } while (pageToken);

  return documents;
}

function getActiveItems(items) {
  return items
    .filter((item) => item.aktif === true)
    .sort((a, b) => {
      const orderA = Number(a.order) || 0;
      const orderB = Number(b.order) || 0;
      if (orderA !== orderB) return orderA - orderB;
      return String(a.nama || '').localeCompare(String(b.nama || ''), 'id');
    });
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseRupiah(value) {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  const amount = Number(digits);
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function absoluteUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${SITE}/${raw.replace(/^\/+/, '')}`;
}

function escapeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

function truncate(value, length = 160) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= length) return text;
  return `${text.slice(0, length - 1).trimEnd()}…`;
}

function optimizeCloudinary(url, width = 600, height = 750) {
  if (!url || typeof url !== 'string') return FALLBACK_IMAGE;
  if (!url.includes('cloudinary.com') || !url.includes('/upload/')) return url;
  if (/\/upload\/[^/]*(?:w_\d+|h_\d+|c_)/.test(url)) return url;
  return url.replace('/upload/', `/upload/f_auto,q_auto,w_${width},h_${height},c_fill/`);
}

function getPromo(item) {
  const hargaPromo = String(item.hargaPromo || '').trim();
  return {
    hasPromo: hargaPromo !== '',
    label: String(item.labelPromo || '').trim() || 'PROMO',
    harga: String(item.harga || '').trim(),
    hargaPromo
  };
}

function programCard(program) {
  const id = encodeURIComponent(program.id);
  const detailUrl = `/program-detail?id=${id}`;
  const imageUrl = optimizeCloudinary(program.gambar);
  const promo = getPromo(program);
  const kategori = String(program.kategori || '').trim();
  const nama = String(program.nama || 'Program Kursus').trim();
  const description = String(program.deskripsiSingkat || program.deskripsi || '').trim();
  const durasi = String(program.durasi || '').trim();
  const totalPertemuan = Number(program.totalPertemuan) || 0;
  const meta = [];

  if (durasi) meta.push(`<li><i data-lucide="clock" class="w-3 h-3 inline"></i> ${escapeHtml(durasi)}</li>`);
  if (totalPertemuan > 0) meta.push(`<li><i data-lucide="calendar-days" class="w-3 h-3 inline"></i> ${totalPertemuan}x</li>`);

  let priceHtml = '';
  if (promo.hasPromo) {
    priceHtml = `
                <div class="program-price">
                    ${promo.harga ? `<span class="price-asli">${escapeHtml(promo.harga)}</span>` : ''}
                    <span class="price-promo">${escapeHtml(promo.hargaPromo)}</span>
                </div>`;
  } else if (promo.harga) {
    priceHtml = `
                <div class="program-price">
                    <span class="price-normal">${escapeHtml(promo.harga)}</span>
                </div>`;
  }

  const waText = encodeURIComponent(`Halo IMDKOM, saya ingin bertanya tentang *${nama}*. Bisa dibantu?`);

  return `
    <div class="program-card">
        <a href="${escapeHtml(detailUrl)}" class="block program-image-link" aria-label="Lihat detail ${escapeHtml(nama)}">
            <div class="program-image-wrapper">
                <img src="${escapeHtml(imageUrl)}"
                     alt="${escapeHtml(nama)}"
                     loading="lazy"
                     onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';" />
                ${promo.hasPromo ? `<span class="badge-promo">${escapeHtml(promo.label)}</span>` : ''}
            </div>
        </a>
        <div class="program-card-body">
            ${kategori ? `
                <div class="program-topline">
                    <span class="program-badge program-badge-tipe">${escapeHtml(kategori)}</span>
                </div>` : ''}
            <a href="${escapeHtml(detailUrl)}" class="block group">
                <h3 class="program-card-title ant">${escapeHtml(nama)}</h3>
            </a>
            ${meta.length ? `<ul class="program-meta">${meta.join('')}</ul>` : ''}
            <p class="program-desc">${escapeHtml(description)}</p>
            ${priceHtml}
            <div class="program-card-actions">
                <a href="${escapeHtml(detailUrl)}" class="program-btn-primary" style="flex:1">
                    Detail
                    <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </a>
                <a href="https://wa.me/${WHATSAPP}?text=${escapeHtml(waText)}"
                   class="program-btn-wa"
                   target="_blank"
                   rel="noopener"
                   aria-label="Tanya WhatsApp tentang ${escapeHtml(nama)}">
                    <i data-lucide="message-circle" class="w-4 h-4"></i>
                </a>
            </div>
        </div>
    </div>`;
}

function programHeroArt(programs) {
  return programs.slice(0, 2).map((program, index) => {
    const nama = String(program.nama || 'Program Kursus').trim();
    const imageUrl = optimizeCloudinary(program.gambar, 720, 900);
    const loading = index === 0 ? 'eager' : 'lazy';
    const fetchPriority = index === 0 ? ' fetchpriority="high"' : '';
    return `<figure class="catalog-hero-poster catalog-hero-poster--${index + 1}">
                        <img src="${escapeHtml(imageUrl)}"
                             alt="${escapeHtml(nama)}"
                             loading="${loading}"${fetchPriority}
                             decoding="async"
                             onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';" />
                    </figure>`;
  }).join('\n                    ');
}

function serviceCard(service) {
  const id = encodeURIComponent(service.id);
  const detailUrl = `/service-detail?id=${id}`;
  const imageUrl = optimizeCloudinary(service.gambar);
  const kategori = String(service.kategori || '').trim();
  const nama = String(service.nama || 'Layanan Service').trim();
  const description = String(service.deskripsiSingkat || service.deskripsi || '').trim();
  const hargaMulai = String(service.hargaMulai || '').trim();
  const waText = encodeURIComponent(`Halo IMDKOM, saya ingin bertanya tentang *${nama}*. Bisa dibantu?`);

  return `
    <div class="program-card">
        <a href="${escapeHtml(detailUrl)}" class="block program-image-link" aria-label="Lihat ${escapeHtml(nama)}">
            <div class="program-image-wrapper">
                <img src="${escapeHtml(imageUrl)}"
                     alt="${escapeHtml(nama)}"
                     loading="lazy"
                     onerror="this.onerror=null;this.src='${FALLBACK_IMAGE}';" />
            </div>
        </a>
        <div class="program-card-body">
            ${kategori ? `
                <div class="program-topline">
                    <span class="program-badge program-badge-tipe">${escapeHtml(kategori)}</span>
                </div>` : ''}
            <a href="${escapeHtml(detailUrl)}" class="block group">
                <h3 class="program-card-title ant">${escapeHtml(nama)}</h3>
            </a>
            <p class="program-desc">${escapeHtml(description)}</p>
            ${hargaMulai ? `
                <div class="program-price">
                    <span class="price-label">Mulai dari</span>
                    <span class="price-promo">${escapeHtml(hargaMulai)}</span>
                </div>` : ''}
            <div class="program-card-actions">
                <a href="${escapeHtml(detailUrl)}" class="program-btn-primary" style="flex:1">
                    Detail
                    <i data-lucide="arrow-right" class="w-4 h-4"></i>
                </a>
                <a href="https://wa.me/${WHATSAPP}?text=${escapeHtml(waText)}"
                   class="program-btn-wa"
                   target="_blank"
                   rel="noopener"
                   aria-label="Tanya WhatsApp tentang ${escapeHtml(nama)}">
                    <i data-lucide="message-circle" class="w-4 h-4"></i>
                </a>
            </div>
        </div>
    </div>`;
}

function catalogIndex(items, kind, summary) {
  const rows = items.map((item) => {
    const detailUrl = kind === 'programs'
      ? `/program-detail?id=${encodeURIComponent(item.id)}`
      : `/service-detail?id=${encodeURIComponent(item.id)}`;
    const description = truncate(item.deskripsiSingkat || item.deskripsi || '');
    return `
            <li>
                <a href="${escapeHtml(detailUrl)}">${escapeHtml(item.nama || '')}</a>
                ${description ? `<span>${escapeHtml(description)}</span>` : ''}
            </li>`;
  }).join('');

  return `
        <details class="seo-catalog-index">
            <summary>${escapeHtml(summary)} (${items.length})</summary>
            <ul>${rows}
            </ul>
        </details>`;
}

function programSchema(programs) {
  const provider = {
    '@type': 'EducationalOrganization',
    name: 'IMDKOM Yogyakarta',
    url: `${SITE}/`,
    telephone: '+6285601913435'
  };

  const items = programs.map((program, index) => {
    const course = {
      '@type': 'Course',
      name: String(program.nama || 'Program Kursus'),
      description: truncate(program.deskripsiSingkat || program.deskripsi || '', 300),
      url: `${SITE}/program-detail?id=${encodeURIComponent(program.id)}`,
      inLanguage: 'id-ID',
      provider
    };
    if (program.level) course.educationalLevel = String(program.level);

    return {
      '@type': 'ListItem',
      position: index + 1,
      item: course
    };
  });

  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${SITE}/kursus#programs`,
    name: 'Program Kursus Komputer IMDKOM Yogyakarta',
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    numberOfItems: items.length,
    itemListElement: items
  };
}

function serviceSchema(services) {
  const provider = {
    '@type': 'LocalBusiness',
    name: 'IMDKOM Yogyakarta',
    url: `${SITE}/`,
    telephone: '+6285601913435'
  };

  const items = services.map((service, index) => {
    const isProduct = String(service.kategori || '').toLowerCase().includes('sparepart');
    const price = isProduct ? parseRupiah(service.hargaMulai) : null;
    const name = String(service.nama || 'Layanan Service');
    const description = truncate(service.deskripsiSingkat || service.deskripsi || '', 300);
    const url = `${SITE}/service-detail?id=${encodeURIComponent(service.id)}`;
    let item;

    if (isProduct && price) {
      item = {
        '@type': 'Product',
        name,
        description,
        url
      };
      const image = absoluteUrl(service.gambar);
      if (image) item.image = image;
      item.offers = {
        '@type': 'Offer',
        url,
        price: String(price),
        priceCurrency: 'IDR',
        availability: 'https://schema.org/InStock'
      };
    } else {
      item = {
        '@type': 'Service',
        name,
        description,
        url,
        provider
      };
    }

    return {
      '@type': 'ListItem',
      position: index + 1,
      item
    };
  });

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': `${SITE}/service#service`,
        name: 'Service Komputer Jogja',
        serviceType: 'Service laptop, PC, printer, dan jaringan',
        description: 'Layanan service laptop, PC, printer, dan jaringan di Yogyakarta dengan diagnosa jujur, harga transparan, dan garansi service 2 bulan.',
        provider,
        areaServed: {
          '@type': 'City',
          name: 'Yogyakarta'
        }
      },
      {
        '@type': 'ItemList',
        '@id': `${SITE}/service#services`,
        name: 'Layanan Service IMDKOM Yogyakarta',
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: items.length,
        itemListElement: items
      }
    ]
  };
}

function replaceBlock(html, start, end, content) {
  const startIndex = html.indexOf(start);
  const endIndex = html.indexOf(end, startIndex);
  if (startIndex === -1 || endIndex === -1) {
    throw new Error(`Marker tidak ditemukan: ${start}`);
  }
  const cleanContent = String(content).replace(/[ \t]+$/gm, '');
  return `${html.slice(0, startIndex)}${start}\n${cleanContent}\n${end}${html.slice(endIndex + end.length)}`;
}

async function updatePage(page, items) {
  const file = join(PUBLIC, page.file);
  let html = await readFile(file, 'utf8');
  const isProgram = page.collection === 'programs';
  const cards = items.slice(0, PAGE_SIZE).map(isProgram ? programCard : serviceCard).join('\n');
  const index = catalogIndex(items, page.collection, page.listSummary);
  const schema = `<script type="application/ld+json">\n${escapeJson(isProgram ? programSchema(items) : serviceSchema(items))}\n    </script>`;

  html = replaceBlock(html, page.cardsStart, page.cardsEnd, cards || '<!-- Tidak ada item aktif -->');
  html = replaceBlock(html, page.indexStart, page.indexEnd, index);
  html = replaceBlock(html, page.schemaStart, page.schemaEnd, schema);
  if (page.heroStart && page.heroEnd) {
    html = replaceBlock(html, page.heroStart, page.heroEnd, programHeroArt(items));
  }

  await writeFile(file, html, 'utf8');
  console.log(`${page.file}: ${items.length} item aktif, ${Math.min(items.length, PAGE_SIZE)} kartu awal`);
}

async function main() {
  const results = await Promise.allSettled([
    fetchCollection('programs'),
    fetchCollection('services')
  ]);

  for (const [index, page] of PAGES.entries()) {
    const result = results[index];
    if (result.status === 'rejected') {
      console.warn(`${page.collection}: gagal mengambil data (${result.reason.message}). Blok lama dipertahankan.`);
      continue;
    }

    const items = getActiveItems(result.value);
    if (!items.length) {
      console.warn(`${page.collection}: tidak ada item aktif. Blok lama dipertahankan.`);
      continue;
    }

    await updatePage(page, items);
  }
}

export { serviceSchema };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.warn(`Prerender katalog dilewati: ${error.message}`);
  });
}
