import test from 'node:test';
import assert from 'node:assert/strict';
import { PAUSED_SEO_COHORT } from '../_shared/paused-seo-cohort.js';
import { PRODUCT_SEO_OVERRIDES } from '../_shared/seo-products.js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { analyzeSitemapBody } = require('../../scripts/smoke-production.js');

const BASE = 'https://www.amadolibros.com';
const xml = body => `<?xml version="1.0" encoding="UTF-8"?>\n${body}`;
const loc = value => `<loc>${value}</loc>`;

test('acepta el sitemap index segmentado de producción', () => {
  const body = xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <sitemap>${loc(`${BASE}/sitemap-pages.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-categories.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-books-active.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-books-paused.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-books-encargo.xml`)}</sitemap>
  </sitemapindex>`);
  assert.deepEqual(analyzeSitemapBody(body, 'sitemap-index'), { ok: true });
});

test('rechaza el sitemap raíz legacy tipo urlset', () => {
  const body = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${loc(`${BASE}/`)}</urlset>`);
  const result = analyzeSitemapBody(body, 'sitemap-index');
  assert.equal(result.ok, false);
  assert.match(result.reason, /sitemapindex/);
});

test('el índice admite la cohorte pausada pero rechaza segmentos inesperados', () => {
  const body = xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <sitemap>${loc(`${BASE}/sitemap-pages.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-categories.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-books-active.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-books-paused.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-books-encargo.xml`)}</sitemap>
    <sitemap>${loc(`${BASE}/sitemap-inventado.xml`)}</sitemap>
  </sitemapindex>`);
  const result = analyzeSitemapBody(body, 'sitemap-index');
  assert.equal(result.ok, false);
  assert.match(result.reason, /segmentos/);
});

test('pages exige todas las páginas estáticas relevantes', () => {
  const pages = [
    '/', '/catalogo', '/pedir-libro/', '/libros-maria-montessori-uruguay', '/politicas/', '/envios/',
    '/devoluciones/', '/terminos/', '/privacidad/', '/contacto/',
  ];
  const valid = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((path, index) => `<url>${loc(`${BASE}${path}`)}${index === 0 ? '<lastmod>2026-08-12</lastmod>' : ''}</url>`).join('')}</urlset>`);
  assert.deepEqual(analyzeSitemapBody(valid, 'sitemap-pages'), { ok: true });

  const missing = valid.replace(`<url>${loc(`${BASE}/privacidad/`)}</url>`, '');
  const result = analyzeSitemapBody(missing, 'sitemap-pages');
  assert.equal(result.ok, false);
  assert.match(result.reason, /privacidad/);
});

test('categorías y libros activos deben ser urlsets no vacíos y del espacio correcto', () => {
  const categories = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url>${loc(`${BASE}/libros/literatura`)}</url></urlset>`);
  const books = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url>${loc(`${BASE}/libro/MLU1/libro-uno`)}</url></urlset>`);
  assert.deepEqual(analyzeSitemapBody(categories, 'sitemap-categories'), { ok: true });
  assert.deepEqual(analyzeSitemapBody(books, 'sitemap-books-active'), { ok: true });
  assert.deepEqual(analyzeSitemapBody(books, 'sitemap-books-paused'), { ok: true });
});

test('el mapa de categorías acepta categorías y temas por encargo, y nada más', () => {
  const mapa = (...rutas) => analyzeSitemapBody(xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${rutas.map(r => `<url>${loc(BASE + r)}</url>`).join('')}</urlset>`), 'sitemap-categories');
  assert.deepEqual(mapa('/libros/literatura', '/libros-por-encargo/historia'), { ok: true });
  for (const ajena of ['/libro/MLU1/x', '/libros-por-encargo', '/libros-por-encargo/', '/libros-usados/x', '/carrito'])
    assert.equal(mapa('/libros/literatura', ajena).ok, false, ajena);
});

test('el sitemap pausado acepta la lista aprobada completa y rechaza una URL de más', () => {
  const tope = new Set([...PAUSED_SEO_COHORT.map(e => e.id), ...Object.keys(PRODUCT_SEO_OVERRIDES).filter(id => PRODUCT_SEO_OVERRIDES[id].indexWhenPaused)]).size;
  const conUrls = length => analyzeSitemapBody(
    xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.from({ length }, (_, i) => `<url>${loc(`${BASE}/libro/MLU${i + 1}/libro-${i + 1}`)}</url>`).join('')}</urlset>`),
    'sitemap-books-paused',
  );
  assert.deepEqual(conUrls(tope), { ok: true });
  // Murdoku está en las dos listas: el tope del control queda una ficha por encima.
  const pasado = conUrls(tope + 2);
  assert.equal(pasado.ok, false);
  assert.match(pasado.reason, /between 1 and 4\d{3} URLs/);
});

test('rechaza priority y changefreq ficticios reintroducidos en sitemaps', () => {
  const body = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url>${loc(`${BASE}/libros/literatura`)}<priority>1.0</priority></url></urlset>`);
  const result = analyzeSitemapBody(body, 'sitemap-categories');
  assert.equal(result.ok, false);
  assert.match(result.reason, /priority|changefreq/);
});

test('lastmod exige fecha válida y queda limitado a páginas con revisión fiable', () => {
  const invalidDate = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url>${loc(`${BASE}/`)}<lastmod>2026-02-31</lastmod></url></urlset>`);
  const categoryDate = xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url>${loc(`${BASE}/libros/literatura`)}<lastmod>2026-08-12</lastmod></url></urlset>`);

  assert.match(analyzeSitemapBody(invalidDate, 'sitemap-pages').reason, /invalid lastmod/);
  assert.match(analyzeSitemapBody(categoryDate, 'sitemap-categories').reason, /reliable static-page revision/);
});
