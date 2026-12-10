import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyBookEnrichment,
  getBookEnrichmentByIsbn,
  validateBookEnrichment,
} from '../_shared/book-enrichment-registry.js';
import { BOOK_EDITORIAL_SEO_FICHAS_9 } from '../_shared/book-editorial-seo-fichas-9.js';
import { SEO_FICHAS_EN_ESPERA } from '../_shared/book-editorial-seo-fichas-en-espera.js';

test('las 12 fichas SEO del lote 9 son únicas, válidas y salen de la página de la editorial', () => {
  assert.equal(BOOK_EDITORIAL_SEO_FICHAS_9.length, 12);
  assert.equal(new Set(BOOK_EDITORIAL_SEO_FICHAS_9.map(record => record.isbn)).size, 12);
  for (const record of BOOK_EDITORIAL_SEO_FICHAS_9) {
    assert.equal(validateBookEnrichment(record), true, record.isbn);
    assert.ok(
      record.provenance.some(source => source.type === 'publisher' && source.isbn === record.isbn),
      `${record.isbn}: falta fuente de la editorial`,
    );
    // Las fichas en espera están escritas pero el registro todavía no las publica.
    if (SEO_FICHAS_EN_ESPERA.has(record.isbn)) continue;
    assert.equal(getBookEnrichmentByIsbn(record.isbn)?.editorial?.heading, record.editorial.heading, record.isbn);
  }
});

test('el copy no usa palabras vedadas ni datos comerciales', () => {
  const banned = /(?<![\p{L}])(?:solo|sólo|únicamente|inteligencia artificial|IA)(?![\p{L}])/iu;
  const commercial = /"(?:price|available_quantity|stock|slug|canonical|pictures|thumbnail|title)"\s*:/;
  for (const record of BOOK_EDITORIAL_SEO_FICHAS_9) {
    const text = JSON.stringify(record.editorial);
    assert.equal(banned.test(text), false, record.isbn);
    assert.equal(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text), false, `${record.isbn}: emoji`);
    assert.equal(commercial.test(JSON.stringify(record)), false, record.isbn);
    assert.ok(record.editorial.meta_description.length <= 170, record.isbn);
    assert.equal('merchant_description' in record.editorial, false, record.isbn);
  }
});

test('aplicar la ficha no toca título, precio, stock ni imágenes', () => {
  for (const record of BOOK_EDITORIAL_SEO_FICHAS_9) {
    if (SEO_FICHAS_EN_ESPERA.has(record.isbn)) continue;
    const original = {
      id: record.sample_listing_id,
      isbn: record.isbn,
      title: `Título comercial ${record.isbn}`,
      author: 'Autor original',
      description: 'Descripción comercial original.',
      publisher: null,
      pages: null,
      price: 1490,
      currency_id: 'UYU',
      status: 'active',
      available_quantity: 2,
      condition: 'new',
      pictures: [{ url: 'https://example.com/portada.jpg' }],
      canonical: `/libro/${record.sample_listing_id}/titulo`,
    };
    const enriched = applyBookEnrichment(original);
    assert.equal(enriched.title, original.title, record.isbn);
    assert.equal(enriched.author, original.author, record.isbn);
    assert.equal(enriched.price, original.price, record.isbn);
    assert.equal(enriched.available_quantity, original.available_quantity, record.isbn);
    assert.deepEqual(enriched.pictures, original.pictures, record.isbn);
    assert.equal(enriched.canonical, original.canonical, record.isbn);
    assert.notEqual(enriched.description, original.description, record.isbn);
    assert.equal(enriched._amadoEnrichmentLevel, 'editorial_curated', record.isbn);
  }
});

test('las fichas en espera no se publican hasta comprobar su fuente', async () => {
  const lotes = await Promise.all([4, 6, 7, 8, 9].map(async n => (await import(`../_shared/book-editorial-seo-fichas-${n}.js`))[`BOOK_EDITORIAL_SEO_FICHAS_${n}`]));
  const todas = lotes.flat();
  assert.equal(SEO_FICHAS_EN_ESPERA.size, 24);
  for (const isbn of SEO_FICHAS_EN_ESPERA) {
    const ficha = todas.find(record => record.isbn === isbn);
    assert.ok(ficha, `${isbn}: en espera pero no está en ningún lote`);
    assert.notEqual(getBookEnrichmentByIsbn(isbn)?.editorial?.heading, ficha.editorial.heading, isbn);
  }
  assert.equal(todas.filter(record => !SEO_FICHAS_EN_ESPERA.has(record.isbn)).length, 48);
});
