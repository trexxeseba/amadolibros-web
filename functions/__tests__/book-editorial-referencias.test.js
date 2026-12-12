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

test('los encabezados verificados no cambian el título fuente ni se aplican a otros artículos', () => {
  for (const [isbn, title, visible, author] of [
    ['9788433026958', 'Libro - Terapia De Aceptación Y Compromiso Para Parejas',
      'Terapia de Aceptación y Compromiso', 'Steven C. Hayes, Kirk D. Strosahl y Kelly G. Wilson'],
    ['9788433027375', 'Manual De Terapia Sistemica - Moreno,alicia',
      'Manual de Terapia Sistémica', 'Alicia Moreno Fernández (editora) y colaboradores'],
    ['9788433020185', 'Libro Invitaci\u00c3\u00b3n A Amar. Camino A La Contemplaci\u00c3\u00b3n',
      'Invitación a Amar. Camino a la Contemplación Cristiana', 'Thomas Keating'],
  ]) {
    const id = getBookEnrichmentByIsbn(isbn).sample_listing_id;
    const original = { id, isbn, title, author: 'Autor de catálogo', price: 1500, pictures: [] };
    const html = renderPage(applyBookEnrichment(original), 'slug-original', false, '');
    assert.ok(html.includes('<h1>' + visible + '</h1>'), visible);
    assert.ok(html.includes(author), author);
    assert.ok(html.includes('<title>' + title + ' | Amado Libros</title>'));
    assert.ok(html.includes('/libro/' + id + '/slug-original'));
    for (const changed of [{ title: 'Pack ' + title }, { isbn: '9781496438317' }, { id: 'MLU1' }]) {
      const other = renderPage({ ...original, ...changed }, 'otro', false, '');
      assert.ok(!other.includes('<h1>' + visible + '</h1>'));
    }
  }
});
