import test from 'node:test';
import assert from 'node:assert/strict';

import { BOOK_FACT_ENRICHMENTS as BOOK_FACT_ENRICHMENTS_1000 } from '../_shared/book-enrichment-facts-1000.js';
import { BOOK_FACT_ENRICHMENTS as BOOK_FACT_ENRICHMENTS_333 } from '../_shared/book-enrichment-facts-333.js';
import {
  applyBookEnrichment,
  getBookEnrichmentByIsbn,
  listBookEnrichments,
  validateBookEnrichment,
} from '../_shared/book-enrichment-registry.js';
import { renderFeedItem } from '../feed.xml.js';
import { BOOK_EDITORIAL_SEO_FICHAS } from '../_shared/book-editorial-seo-fichas.js';
import { BOOK_EDITORIAL_SEO_FICHAS_2 } from '../_shared/book-editorial-seo-fichas-2.js';
import { BOOK_EDITORIAL_SEO_FICHAS_3 } from '../_shared/book-editorial-seo-fichas-3.js';
import { BOOK_EDITORIAL_SEO_FICHAS_5 } from '../_shared/book-editorial-seo-fichas-5.js';
import { BOOK_EDITORIAL_SEO_FICHAS_4 } from '../_shared/book-editorial-seo-fichas-4.js';
import { BOOK_EDITORIAL_SEO_FICHAS_6 } from '../_shared/book-editorial-seo-fichas-6.js';
import { BOOK_EDITORIAL_SEO_FICHAS_7 } from '../_shared/book-editorial-seo-fichas-7.js';
import { BOOK_EDITORIAL_SEO_FICHAS_8 } from '../_shared/book-editorial-seo-fichas-8.js';
import { BOOK_EDITORIAL_SEO_FICHAS_9 } from '../_shared/book-editorial-seo-fichas-9.js';
import { SEO_FICHAS_EN_ESPERA } from '../_shared/book-editorial-seo-fichas-en-espera.js';

// SEO-FICHAS: estas ediciones suman copy editorial verificado en la página de la
// editorial; sus hechos pueden precisar (nunca contradecir sin fuente) los del
// lote y la descripción deja de ser la original a propósito.
const SEO_EDITORIAL_ISBNS = new Set([...BOOK_EDITORIAL_SEO_FICHAS, ...BOOK_EDITORIAL_SEO_FICHAS_2, ...BOOK_EDITORIAL_SEO_FICHAS_3, ...BOOK_EDITORIAL_SEO_FICHAS_5, ...BOOK_EDITORIAL_SEO_FICHAS_4, ...BOOK_EDITORIAL_SEO_FICHAS_6, ...BOOK_EDITORIAL_SEO_FICHAS_7, ...BOOK_EDITORIAL_SEO_FICHAS_8, ...BOOK_EDITORIAL_SEO_FICHAS_9].filter(record => !SEO_FICHAS_EN_ESPERA.has(record.isbn)).map(record => record.isbn));

// La fusión de lotes hace que el registry devuelva un objeto COMBINADO, no el
// del módulo: un lote posterior puede completarle campos a la misma edición.
// Lo que hay que garantizar es que ningún hecho del lote se perdió ni cambió.
function conservaLosHechos(resolved, entry) {
  if (SEO_EDITORIAL_ISBNS.has(entry.isbn)) {
    assert.ok(resolved.editorial, entry.isbn);
    return;
  }
  for (const [field, value] of Object.entries(entry.facts || {})) {
    if (field === 'bibliographic') {
      for (const [key, bibValue] of Object.entries(value || {})) {
        assert.deepEqual(resolved.facts.bibliographic[key], bibValue, `${entry.isbn}.${key}`);
      }
      continue;
    }
    assert.deepEqual(resolved.facts[field], value, `${entry.isbn}.${field}`);
  }
}


test('la segunda cohorte contiene exactamente 333 ISBN nuevos y verificables', () => {
  const firstCohort = new Set(BOOK_FACT_ENRICHMENTS_1000.map(entry => entry.isbn));
  assert.equal(BOOK_FACT_ENRICHMENTS_333.length, 333);
  assert.equal(new Set(BOOK_FACT_ENRICHMENTS_333.map(entry => entry.isbn)).size, 333);
  for (const entry of BOOK_FACT_ENRICHMENTS_333) {
    assert.equal(firstCohort.has(entry.isbn), false, `ISBN repetido: ${entry.isbn}`);
    assert.equal(validateBookEnrichment(entry), true, entry.isbn);
    conservaLosHechos(getBookEnrichmentByIsbn(entry.isbn), entry);
  }
  const firstTwoCohorts = new Set([
    ...BOOK_FACT_ENRICHMENTS_1000,
    ...BOOK_FACT_ENRICHMENTS_333,
  ].map(entry => entry.isbn));
  assert.equal(listBookEnrichments().filter(entry => firstTwoCohorts.has(entry.isbn)).length, 1333);
});

test('las 333 proyecciones no contienen datos comerciales ni sinopsis externas', () => {
  const forbidden = /"(?:price|available_quantity|stock|slug|canonical|pictures|thumbnail|description)"\s*:/;
  assert.equal(forbidden.test(JSON.stringify(BOOK_FACT_ENRICHMENTS_333)), false);

  for (const entry of BOOK_FACT_ENRICHMENTS_333) {
    const original = {
      id: entry.sample_listing_id || 'MLU999999999',
      isbn: entry.isbn,
      title: `Título original ${entry.isbn}`,
      author: 'Desconocido',
      description: 'Descripción comercial original.',
      publisher: null,
      pages: null,
      price: 1490,
      currency_id: 'UYU',
      status: 'active',
      available_quantity: 2,
      condition: 'new',
      pictures: [{ url: 'https://example.com/portada.jpg' }],
      canonical: `/libro/${entry.sample_listing_id || 'MLU999999999'}/titulo-original`,
    };
    const enriched = applyBookEnrichment(original);
    assert.notEqual(enriched, original, entry.isbn);
    assert.equal(enriched.title, original.title, entry.isbn);
    if (SEO_EDITORIAL_ISBNS.has(entry.isbn)) {
      assert.notEqual(enriched.description, original.description, entry.isbn);
    } else {
      assert.equal(enriched.description, original.description, entry.isbn);
    }
    assert.equal(enriched.price, original.price, entry.isbn);
    assert.equal(enriched.available_quantity, original.available_quantity, entry.isbn);
    assert.equal(enriched.condition, original.condition, entry.isbn);
    assert.equal(enriched.canonical, original.canonical, entry.isbn);
    assert.deepEqual(enriched.pictures, original.pictures, entry.isbn);
  }
});

test('Merchant conserva páginas verificadas aunque la descripción original supere 5.000 caracteres', () => {
  const xml = renderFeedItem({
    id: 'MLU636632851',
    isbn: '9788478856459',
    title: 'Psicofarmacología y psiquiatría: casos clínicos',
    author: 'Desconocido',
    description: 'Descripción comercial original muy extensa. '.repeat(160),
    publisher: null,
    pages: null,
    price: 1490,
    currency_id: 'UYU',
    status: 'active',
    available_quantity: 1,
    condition: 'new',
  });

  const description = xml.match(/<g:description>([\s\S]*?)<\/g:description>/)?.[1] || '';
  assert.ok(description.length <= 5000);
  assert.match(description, /345 páginas/);
  assert.match(description, /^Descripción comercial original muy extensa\./);
});