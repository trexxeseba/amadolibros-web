import test from 'node:test';
import assert from 'node:assert/strict';

import { BOOK_FACT_ENRICHMENTS as BOOK_FACT_ENRICHMENTS_1000 } from '../_shared/book-enrichment-facts-1000.js';
import { BOOK_FACT_ENRICHMENTS as BOOK_FACT_ENRICHMENTS_333 } from '../_shared/book-enrichment-facts-333.js';
import { BOOK_FACT_ENRICHMENTS as BOOK_FACT_ENRICHMENTS_LOTE_01 } from '../_shared/book-enrichment-facts-lote-01.js';
import {
  applyBookEnrichment,
  getBookEnrichmentByIsbn,
  listBookEnrichments,
  validateBookEnrichment,
} from '../_shared/book-enrichment-registry.js';
import { BOOK_TAROT_ENRICHMENTS } from '../_shared/book-tarot-enrichments.js';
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

// TAROT-FICHAS-1: estas ediciones suman copy editorial de la editorial sobre
// los hechos del lote; la descripción deja de ser la original a propósito.
const TAROT_EDITORIAL_ISBNS = new Set(BOOK_TAROT_ENRICHMENTS.map(record => record.isbn));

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


test('el lote 01 incorpora 187 ISBN nuevos con evidencia verificable', () => {
  // Dos corridas acumuladas del workflow b11-batch-research.yml: 19 ISBN
  // (Google Books sin cuota, solo BNE/Open Library) + 168 ISBN (Google
  // Books corregido, presupuesto ampliado al universo elegible completo).
  const previous = new Set([
    ...BOOK_FACT_ENRICHMENTS_1000,
    ...BOOK_FACT_ENRICHMENTS_333,
  ].map(entry => entry.isbn));

  assert.equal(BOOK_FACT_ENRICHMENTS_LOTE_01.length, 187);
  assert.equal(new Set(BOOK_FACT_ENRICHMENTS_LOTE_01.map(entry => entry.isbn)).size, 187);
  for (const entry of BOOK_FACT_ENRICHMENTS_LOTE_01) {
    assert.equal(previous.has(entry.isbn), false, `ISBN repetido: ${entry.isbn}`);
    assert.equal(validateBookEnrichment(entry), true, entry.isbn);
    conservaLosHechos(getBookEnrichmentByIsbn(entry.isbn), entry);
  }
  // El total global sube con cada lote posterior (los lotes 01, 02 y 03
  // final de B11.2 agregan 83 más).
  assert.equal(listBookEnrichments().length, 1924);
});

test('el lote 01 no contiene ni modifica títulos o datos comerciales', () => {
  const forbidden = /"(?:title|description|price|available_quantity|stock|slug|canonical|pictures|thumbnail|condition)"\s*:/;
  assert.equal(forbidden.test(JSON.stringify(BOOK_FACT_ENRICHMENTS_LOTE_01)), false);

  for (const entry of BOOK_FACT_ENRICHMENTS_LOTE_01) {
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
    if ((TAROT_EDITORIAL_ISBNS.has(entry.isbn) || SEO_EDITORIAL_ISBNS.has(entry.isbn))) {
      assert.notEqual(enriched.description, original.description, entry.isbn);
      assert.ok(enriched.description.length > 200, entry.isbn);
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
