// Revisión de plataforma previa al concurso (2/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATALOG_URL } from '../_shared/catalog.js';
import { onRequest as activeSitemap } from '../sitemap-books-active.xml.js';
import { onRequest as feed } from '../feed.xml.js';

function withCatalog(catalog, run) {
    const previous = { caches: globalThis.caches, fetch: globalThis.fetch };
    globalThis.caches = { default: {
        async match(request) { return catalog && request.url === CATALOG_URL ? Response.json(catalog) : null; },
        async put() {},
    } };
    globalThis.fetch = async () => new Response('Error 500', { status: 500 });
    const ctx = { request: new Request('https://www.amadolibros.com/x'), env: { APP_ENV: 'production', WEB_PROMO_OFF: '1' }, data: {}, params: {}, waitUntil() {} };
    return run(ctx).finally(() => { globalThis.caches = previous.caches; globalThis.fetch = previous.fetch; });
}

const ITEM = { id: 'MLU1', title: 'Libro de prueba', author: 'Autora', price: 1500, currency: 'UYU', status: 'active', available_quantity: 2, thumbnail: 'https://img.example/1.jpg', pictures: ['https://img.example/1.jpg'], isbn: '9780000000001' };

test('sin catálogo, el sitemap de libros responde 503 y no un sitemap vacío', () => withCatalog(null, async ctx => {
    const response = await activeSitemap(ctx);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('retry-after'), '120');
    assert.doesNotMatch(await response.text(), /<urlset/);
}));

test('con catálogo, el sitemap de libros sigue respondiendo 200 con las fichas', () => withCatalog({ items: [ITEM] }, async ctx => {
    const response = await activeSitemap(ctx);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<loc>https:\/\/www\.amadolibros\.com\/libro\/MLU1\//);
}));

test('sin catálogo, el feed de Merchant responde 503 sin caché y no un feed vacío con 200', () => withCatalog(null, async ctx => {
    const response = await feed(ctx);
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('retry-after'), '120');
}));

test('las respuestas llevan nosniff y Permissions-Policy, sin restringir payment', () => {
    const middleware = readFileSync(new URL('../_middleware.js', import.meta.url), 'utf8');
    const headers = readFileSync(new URL('../../astro-front/public/_headers', import.meta.url), 'utf8');
    for (const source of [middleware, headers]) {
        assert.match(source, /X-Content-Type-Options'?: '?nosniff/);
        assert.match(source, /Permissions-Policy'?: '?camera=\(\), microphone=\(\), geolocation=\(\), usb=\(\)/);
        assert.doesNotMatch(source, /Permissions-Policy.*payment/);
    }
});
