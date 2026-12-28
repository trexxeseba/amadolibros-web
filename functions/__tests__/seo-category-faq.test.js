// Lote 2b: las categorías que responden una pregunta del control mensual
// muestran la respuesta directa debajo del título y sus preguntas frecuentes,
// marcadas como FAQPage con el mismo texto que se ve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest, categoryFaqHtml, categoryFaqSchema, categoryAnswerHtml } from '../libros/[[path]].js';
import { SEO_CATEGORIES, findSeoCategory } from '../_shared/seo-categories.js';
import { R2_BASE, PRODUCTION_MANIFEST_URL } from '../_shared/catalog.js';

const WITH_ANSWER = ['biblias', 'biblias/reina-valera', 'esoterismo-tarot/mazos', 'psicologia'];

function mockCatalog(category) {
  const active = Array.from({ length: 4 }, (_, i) => [
    `MLU${10000 + i}`, `Disponible ${i}`, 'Autor', String(9780000000000 + i), '', 1000 + i, 1,
  ]);
  const classification = (category.classificationIds || [category.classificationId || category.id])[0];
  const paths = Object.fromEntries(active.map(row => [row[0], [classification]]));
  globalThis.caches = { default: {
    async match(request) {
      if (request.url.endsWith('/data/active-categories.json')) return Response.json({ categories: [], items: paths });
      if (request.url === PRODUCTION_MANIFEST_URL) return Response.json({ schema_version: 1, current: {
        version: 'faq', index_key: 'faq/index.json', active_index_key: 'faq/active-index.json', block_prefix: 'faq', block_count: 128,
      } });
      if (request.url === `${R2_BASE}/faq/active-index.json`) return Response.json({ schema_version: 1,
        fields: ['id', 'title', 'author', 'isbn', 'image', 'price', 'available_quantity'],
        derived_fields: { slug: 'slugify-v1', status: 'active' }, items: active,
      });
      if (request.url === `${R2_BASE}/faq/index.json`) return Response.json({ schema_version: 1,
        fields: ['id', 'title', 'author', 'isbn', 'image'], block_count: 128,
        derived_fields: { slug: 'slugify-v1', status: 'paused', block: 'numeric-id-mod-block-count' }, items: [],
      });
      return undefined;
    }, async put() {},
  } };
}

async function render(id, query = '') {
  const category = findSeoCategory(id);
  mockCatalog(category);
  const response = await onRequest({
    request: new Request(`https://www.amadolibros.com/libros/${id}${query}`),
    params: { path: id.split('/') }, env: { APP_ENV: 'production' }, data: {}, waitUntil() {},
  });
  return { status: response.status, html: await response.text() };
}

test('las categorías elegidas declaran respuesta directa y preguntas frecuentes', () => {
  for (const id of WITH_ANSWER) {
    const category = findSeoCategory(id);
    assert.match(category.answer, /^En Amado Libros comprás /, id);
    assert.match(category.answer, /099 841 325/, id);
    assert.match(category.answer, /entrega en el día/, id);
    assert.ok(category.faqs.length >= 5, id);
    const text = [category.answer, ...category.faqs.flat()].join(' ');
    assert.doesNotMatch(text, /únicamente|\bs[oó]lo\b|solo con|según el artículo|inteligencia artificial/i, id);
    assert.doesNotMatch(text, /Rinc[oó]n 608/, id);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, id);
  }
});

for (const id of WITH_ANSWER) {
  test(`${id}: la respuesta va debajo del título y las preguntas quedan marcadas`, async () => {
    const category = findSeoCategory(id);
    const { status, html } = await render(id);
    assert.equal(status, 200);
    const h1 = html.indexOf('<h1>');
    const answer = html.indexOf('class="category-answer"');
    assert.ok(h1 > 0 && answer > h1, 'la respuesta va después del h1');
    assert.ok(answer < html.indexOf('class="results-head"'), 'y antes de la grilla');
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));
    const faq = blocks.find(block => block['@type'] === 'FAQPage');
    assert.ok(faq, 'falta FAQPage');
    assert.equal(faq.mainEntity.length, category.faqs.length);
    for (const entry of faq.mainEntity) {
      assert.ok(html.includes(`<dt>${entry.name}</dt>`), entry.name);
    }
  });
}

test('las vistas filtradas y las páginas siguientes no repiten las preguntas', async () => {
  const filtered = await render('psicologia', '?disponibilidad=disponibles');
  assert.doesNotMatch(filtered.html, /"FAQPage"/);
  assert.doesNotMatch(filtered.html, /category-faq-title/);
});

test('una categoría sin respuesta ni preguntas queda igual que antes', () => {
  const plain = SEO_CATEGORIES.find(category => !category.answer && !category.faqs);
  assert.equal(categoryAnswerHtml(plain), '');
  assert.equal(categoryFaqHtml(plain), '');
  assert.equal(categoryFaqSchema(plain, 'https://www.amadolibros.com/x'), null);
});
