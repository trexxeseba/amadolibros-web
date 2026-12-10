import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBookEnrichment, getBookEnrichmentByIsbn } from '../_shared/book-enrichment-registry.js';
import { renderPage } from '../libro/[[path]].js';

const referencias = [
  ['9781496438317', 'Santa Biblia NTV', /1\.704 páginas/],
  ['9788433024831', 'Los trastornos de la alimentación', /3\.ª edición de noviembre de 2022/],
  ['9788433026958', 'Terapia de aceptación y compromiso', /2\.ª edición de 2015/],
  ['9788433027375', 'Manual de terapia sistémica', /2\.ª edición de 2015/],
  ['9788433015600', 'La práctica de la psicoterapia', /2\.ª edición de 2002/],
  ['9788433020185', 'Invitación a amar', /2\.ª edición publicada en Bilbao en 2006, de 212 páginas/],
];

for (const [isbn, title, reference] of referencias) {
  test(`ficha publicada con edición de referencia y sin prometer una tirada: ${isbn}`, () => {
    const record = getBookEnrichmentByIsbn(isbn);
    const bible = isbn === '9781496438317';
    assert.equal(record.decision, 'auto_publish');
    assert.ok(new Set(record.provenance.map(source => source.provider)).size >= 2);
    const original = {
      id: record.sample_listing_id, title, isbn, price: 1490, currency: 'UYU',
      status: 'active', available_quantity: 2, condition: 'new', pictures: [],
      bibliographic: { language: 'Español' },
    };
    if (!bible) {
      // Los atributos originales pueden describir una tirada distinta.
      Object.assign(original.bibliographic, { edition: 'Tirada anterior', publication_year: '1998' });
      original.pages = 333;
      assert.equal(record.facts.pages, undefined);
      assert.equal(record.facts.bibliographic.publication_year, undefined);
    }
    const snapshot = structuredClone(original);
    const item = applyBookEnrichment(original);
    assert.deepEqual(original, snapshot);
    for (const key of ['id', 'title', 'isbn', 'price', 'available_quantity', 'pictures']) {
      assert.deepEqual(item[key], original[key]);
    }
    assert.equal(item.bibliographic.language, 'Español');
    const html = renderPage(item, 'prueba', false, '');
    assert.match(html, reference);
    assert.match(html, /edición de referencia/i);
    assert.match(html, /consultanos antes de comprar/);
    assert.doesNotMatch(html, /edición verificada/i);
    if (bible) {
      assert.equal(item.pages, 1704);
      assert.match(html, /"numberOfPages":\s*1704/);
    } else {
      assert.match(html, /otra edición o reimpresión/);
      assert.doesNotMatch(html, /Tirada anterior|"(bookEdition|datePublished|numberOfPages)"\s*:/);
      assert.equal(item.bibliographic.publication_year, undefined);
      assert.equal(item.pages, undefined);
    }
    if (isbn === '9788433024831') assert.match(html, /Serendipity de Desclée De Brouwer, n.º 154/);
  });
}
