import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { serviceSchema } = await import(pathToFileURL(join(ROOT, 'public', 'scripts', 'prerender-katalog.mjs')).href);

let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};

const baseUrl = 'https://imdkomputer.com/service-detail?id=';

const sampleSchema = serviceSchema([
  {
    id: 'svc-1',
    nama: 'Service Laptop',
    kategori: 'Service Laptop',
    deskripsiSingkat: 'Perbaikan laptop berbagai merek.',
    hargaMulai: 'Rp 75.000',
    gambar: 'https://res.cloudinary.com/demo/image/upload/v1/service.png'
  },
  {
    id: 'prod-1',
    nama: 'Tinta & Toner',
    kategori: 'Sparepart',
    deskripsiSingkat: 'Tersedia tinta epson dan toner berbagai merk',
    hargaMulai: 'Rp 30.000',
    gambar: 'https://res.cloudinary.com/demo/image/upload/v1/tinta.png'
  },
  {
    id: 'prod-no-price',
    nama: 'Adaptor Tanpa Harga',
    kategori: 'Sparepart',
    deskripsiSingkat: 'Adaptor tanpa harga.',
    hargaMulai: '',
    gambar: '/assets/images/adaptor.png'
  }
]);
const sampleList = sampleSchema['@graph'].find((node) => node['@type'] === 'ItemList');
const [serviceItem, productItem, noPriceItem] = sampleList.itemListElement.map((entry) => entry.item);

ok(serviceItem['@type'] === 'Service', 'non-sparepart harus tetap Service');
ok(serviceItem.provider?.name === 'IMDKOM Yogyakarta', 'Service harus memiliki provider');
ok(productItem['@type'] === 'Product', 'sparepart dengan harga valid harus Product');
ok(productItem.url === `${baseUrl}prod-1`, 'url Product harus mengarah ke detail');
ok(productItem.image === 'https://res.cloudinary.com/demo/image/upload/v1/tinta.png', 'Product harus menyertakan image absolut');
ok(productItem.offers?.['@type'] === 'Offer', 'Product harus memiliki Offer');
ok(productItem.offers?.price === '30000', 'harga Rp 30.000 harus menjadi price 30000');
ok(productItem.offers?.priceCurrency === 'IDR', 'mata uang Offer harus IDR');
ok(productItem.offers?.availability === 'https://schema.org/InStock', 'availability Offer harus InStock');
ok(productItem.offers?.url === productItem.url, 'url Offer harus sama dengan url Product');
ok(noPriceItem['@type'] === 'Service', 'sparepart tanpa harga tidak boleh menjadi Product invalid');
ok(noPriceItem.provider?.name === 'IMDKOM Yogyakarta', 'fallback Service harus memiliki provider');

const html = await readFile(join(ROOT, 'public', 'service.html'), 'utf8');
const match = html.match(/<!-- SEO:SERVICE_SCHEMA:START -->\s*<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>\s*<!-- SEO:SERVICE_SCHEMA:END -->/);
ok(Boolean(match), 'blok schema service.html harus ditemukan');

const staticSchema = JSON.parse(match[1]);
const staticList = staticSchema['@graph'].find((node) => node['@type'] === 'ItemList');
const staticItems = staticList.itemListElement.map((entry) => entry.item);
const staticProducts = staticItems.filter((item) => item['@type'] === 'Product');
const staticServices = staticItems.filter((item) => item['@type'] === 'Service');

ok(staticProducts.length >= 5, 'schema statis harus memuat Product sparepart');
ok(staticServices.every((item) => item.provider?.name === 'IMDKOM Yogyakarta'), 'semua Service statis harus memiliki provider');
ok(
  staticProducts.every((item) =>
    item.offers?.['@type'] === 'Offer' &&
    /^[1-9][0-9]*$/.test(String(item.offers?.price || '')) &&
    item.offers?.priceCurrency === 'IDR' &&
    item.offers?.availability === 'https://schema.org/InStock' &&
    item.offers?.url === item.url &&
    /^https:\/\//.test(String(item.image || ''))
  ),
  'semua Product statis harus memiliki offers dan image valid'
);

console.log(`service schema tests: ${checks} passed (${staticProducts.length} Product di service.html)`);
