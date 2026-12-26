import test from 'node:test';
import assert from 'node:assert/strict';
import { BOOK_EDITORIAL_SEO_FICHAS_10 as batch } from '../_shared/book-editorial-seo-fichas-10.js';
import {
  applyBookEnrichment, getBookEnrichmentByIsbn, validateBookEnrichment,
} from '../_shared/book-enrichment-registry.js';
import { buildFeedDescription } from '../feed.xml.js';
import { renderPage } from '../libro/[[path]].js';
import { enrichAutomaticProductShowcaseHtml } from '../libro/_middleware.js';

const waite = {
  id: 'MLU658001378', isbn: '9780880794961', author: 'Patrick Valenza',
  title: 'Universal Waite Tarot Cards - Pamela Colman Smith',
  status: 'active', condition: 'new', currency_id: 'UYU', price: 1500,
  available_quantity: 1, pictures: ['https://example.org/cover.jpg'],
};

function page(item) {
  const html = renderPage(applyBookEnrichment(item), 'prueba', false, '', '', []);
  return enrichAutomaticProductShowcaseHtml(html, item.id);
}

test('SEO 10 conserva la fuente exacta, los datos comerciales y el texto en ficha y feed', () => {
  assert.equal(batch.length, 11);
  assert.equal(new Set(batch.map(entry => entry.isbn)).size, 11);
  for (const entry of batch) {
    const { isbn, editorial } = entry;
    assert.equal(validateBookEnrichment(entry), true, isbn);
    assert.ok(entry.provenance.some(source => source.type === 'publisher' &&
      source.isbn === isbn && source.relationship === 'exact_edition'), isbn);
    assert.ok(editorial.meta_description.length >= 80 && editorial.meta_description.length <= 170, isbn);
    assert.doesNotMatch(JSON.stringify(editorial), /\bs[oó]lo\b|únicamente|solamente|inteligencia artificial/iu);
    assert.doesNotMatch(JSON.stringify(entry), /"(?:price|stock|available_quantity|slug|canonical|pictures|title)"\s*:/);
    const item = { ...waite, id: entry.sample_listing_id, isbn, title: 'Título de prueba',
      author: 'Autor del catálogo', canonical: '/libro/prueba', description: '' };
    const enriched = applyBookEnrichment(item);
    for (const key of Object.keys(item).filter(key => key !== 'description')) {
      assert.deepEqual(enriched[key], item[key], isbn + '.' + key);
    }
    assert.equal(enriched.description, editorial.paragraphs.join('\n\n'));
    assert.ok(buildFeedDescription(enriched).includes(editorial.paragraphs[0]), isbn);
    const html = page(item);
    assert.equal((html.match(/class="editorial-enrichment"/g) || []).length, 1, isbn);
    assert.ok(html.includes(`<title>${editorial.seo_title} | Amado Libros</title>`), isbn);
    assert.ok(html.includes(`<meta name="description" content="${editorial.meta_description}">`), isbn);
    assert.doesNotMatch(html, /class="product-showcase"/);
    assert.doesNotMatch(html, /identifica esta versión concreta para compararla/);
  }
});

test('UW78 corrige la atribución observada sin mutar el catálogo ni reemplazar otros autores', () => {
  const enriched = applyBookEnrichment(waite);
  assert.equal(enriched.author, 'Pamela Colman Smith');
  assert.equal(waite.author, 'Patrick Valenza');
  for (const text of [page(waite), page({ ...waite, domain_id: 'MLU-TAROT_CARDS' }),
    buildFeedDescription(enriched)]) {
    assert.match(text, /Pamela Colman Smith/);
    assert.match(text, /Mary Hanson-Roberts/);
    assert.doesNotMatch(text, /Valenza/i);
  }
  for (const change of [{ id: 'MLU635754850' }, { isbn: '9781572814134' },
    { isbn: '9780880794962' }, { author: 'Mary Hanson-Roberts' }]) {
    const other = { ...waite, ...change };
    assert.equal(applyBookEnrichment(other).author, other.author);
  }
});

test('SEO 10 comparte cuaderno y separa versiones, códigos pendientes y registros anteriores', () => {
  const get = isbn => getBookEnrichmentByIsbn(isbn)?.editorial;
  for (const id of ['MLU680709454', 'MLU724853170']) {
    assert.match(page({ ...waite, id, title: 'Cuaderno', author: '', isbn: '9788409593262' }), /40 retos/);
  }
  assert.match(get('9788865277447').heading, /circular/);
  assert.match(get('9781572814134').heading, /estándar/);
  assert.match(get('9781572818033').heading, /en lata/);
  assert.match(get('9789878840703').heading, /kit/);
  assert.match(get('9789878840710').heading, /cuadernillo/);
  assert.equal(getBookEnrichmentByIsbn('850006058358'), null);
  assert.equal(batch.some(entry => entry.isbn === '9788449311956'), false);
  for (const [isbn, year] of [['9788491646457', '2019'], ['9788413570860', '2021']]) {
    const resolved = getBookEnrichmentByIsbn(isbn);
    assert.equal(String(resolved.facts.bibliographic.publication_year), year);
    assert.ok(resolved.provenance.length > 1);
  }
});
