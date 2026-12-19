import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const BASE_HTML = `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8" />
    <link rel="canonical" href="https://imdkomputer.com/program-detail" />
    <meta property="og:title" content="Detail Program Kursus | IMDKOM Yogyakarta" />
    <meta property="og:description" content="Deskripsi generik." />
    <meta name="twitter:title" content="Detail Program Kursus | IMDKOM Yogyakarta" />
    <meta name="description" content="Deskripsi generik." />
    <title>Detail Program Kursus | IMDKOM Yogyakarta</title>
</head>
<body><h1>Detail</h1></body>
</html>`;

async function loadEdgeFunction(relativePath) {
    const source = await readFile(join(ROOT, relativePath), 'utf8');
    const url = `data:text/javascript;base64,${Buffer.from(source, 'utf8').toString('base64')}`;
    return import(url);
}

function makeContext(html = BASE_HTML) {
    let nextCalls = 0;
    return {
        get nextCalls() { return nextCalls; },
        next: async () => {
            nextCalls++;
            return new Response(html, { status: 200, headers: { 'Content-Type': 'text/html' } });
        }
    };
}

function fieldsFrom(values) {
    const fields = {};
    for (const [key, value] of Object.entries(values)) {
        fields[key] = { stringValue: value };
    }
    return { fields };
}

function count(html, pattern) {
    return (html.match(pattern) || []).length;
}

const realFetch = globalThis.fetch;
const realError = console.error;

try {
    console.error = () => {};

    const program = await loadEdgeFunction('public/netlify/edge-functions/program-detail.js');
    const service = await loadEdgeFunction('public/netlify/edge-functions/service-detail.js');

    {
        const requested = [];
        globalThis.fetch = async (url) => {
            requested.push(String(url));
            return new Response(JSON.stringify(fieldsFrom({
                nama: 'Kursus <Test> & "Quote"',
                deskripsiSingkat: 'Belajar <script>alert(1)</script> dengan aman & nyaman.',
                gambar: 'https://res.cloudinary.com/demo/image/upload/v123/program.png'
            })), { status: 200, headers: { 'Content-Type': 'application/json' } });
        };

        const context = makeContext();
        const response = await program.default(
            new Request('https://imdkomputer.com/program-detail?id=abc%20123'),
            context
        );
        const html = await response.text();

        assert.equal(response.status, 200);
        assert.equal(context.nextCalls, 1);
        assert.equal(count(html, /<title>/gi), 1);
        assert.equal(count(html, /<link\s+rel="canonical"/gi), 1);
        assert.match(html, /<link rel="canonical" href="https:\/\/imdkomputer\.com\/program-detail\?id=abc%20123" \/>/);
        assert.doesNotMatch(html, /href="https:\/\/imdkomputer\.com\/program-detail"/);
        assert.match(html, /<title>Kursus &lt;Test&gt; &amp; &quot;Quote&quot; \| IMDKOM Yogyakarta<\/title>/);
        assert.match(html, /<meta name="description" content="Belajar &lt;script&gt;alert\(1\)&lt;\/script&gt; dengan aman &amp; nyaman\." \/>/);
        assert.match(html, /<meta property="og:url" content="https:\/\/imdkomputer\.com\/program-detail\?id=abc%20123" \/>/);
        assert.match(html, /w_1200,h_630,c_fill/);
        assert.equal(requested.length, 1);
        assert.match(requested[0], /\/documents\/programs\/abc%20123$/);
    }

    {
        globalThis.fetch = async () => new Response(JSON.stringify(fieldsFrom({
            nama: 'Service Laptop',
            deskripsiSingkat: 'Perbaikan laptop berbagai merek.',
            gambar: 'https://res.cloudinary.com/demo/image/upload/v123/service.png'
        })), { status: 200, headers: { 'Content-Type': 'application/json' } });

        const context = makeContext();
        const response = await service.default(
            new Request('https://imdkomputer.com/service-detail?id=svc-1'),
            context
        );
        const html = await response.text();

        assert.equal(count(html, /<title>/gi), 1);
        assert.equal(count(html, /<link\s+rel="canonical"/gi), 1);
        assert.match(html, /<link rel="canonical" href="https:\/\/imdkomputer\.com\/service-detail\?id=svc-1" \/>/);
        assert.doesNotMatch(html, /href="https:\/\/imdkomputer\.com\/program-detail"/);
        assert.match(html, /<title>Service Laptop \| IMDKOM Yogyakarta<\/title>/);
        assert.match(html, /<meta property="og:url" content="https:\/\/imdkomputer\.com\/service-detail\?id=svc-1" \/>/);
    }

    {
        globalThis.fetch = async () => new Response('', { status: 404 });
        const context = makeContext();
        const response = await program.default(
            new Request('https://imdkomputer.com/program-detail?id=missing'),
            context
        );
        const html = await response.text();

        assert.equal(count(html, /<title>/gi), 1);
        assert.equal(count(html, /<link\s+rel="canonical"/gi), 1);
        assert.match(html, /<link rel="canonical" href="https:\/\/imdkomputer\.com\/program-detail\?id=missing" \/>/);
        assert.match(html, /<title>Detail Program Kursus \| IMDKOM Yogyakarta<\/title>/);
        assert.match(html, /<meta name="description" content="Deskripsi generik\." \/>/);
        assert.match(html, /<meta property="og:title" content="Detail Program Kursus \| IMDKOM Yogyakarta" \/>/);
    }

    {
        let fetchCalls = 0;
        globalThis.fetch = async () => {
            fetchCalls++;
            return new Response('', { status: 500 });
        };
        const context = makeContext();
        const result = await program.default(
            new Request('https://imdkomputer.com/program-detail'),
            context
        );

        assert.equal(result, undefined);
        assert.equal(context.nextCalls, 0);
        assert.equal(fetchCalls, 0);
    }

    console.log('detail canonical tests: 4 passed');
} finally {
    globalThis.fetch = realFetch;
    console.error = realError;
}
