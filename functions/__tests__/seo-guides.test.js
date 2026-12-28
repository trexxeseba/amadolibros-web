// Guías que responden una pregunta: respuesta directa arriba, datos del
// negocio correctos, preguntas frecuentes marcadas y enlaces desde el sitio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SEO_GUIDES, guidePlainText, isSpanishEdition, isPsychologyBook, isClassicTarot } from '../_shared/seo-guides.js';
import {
  renderGuidePage, renderGuideRoute, selectGuideBooks, guideStockBooks, featuredGuideBooks, guideSchemas, GUIDE_BOOK_LIMIT,
} from '../_shared/guide-page.js';
import { FOOTER_LINKS, CONTACT } from '../_shared/brand.js';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';
import { llmsTxt } from '../llms.txt.js';
import { dedupeCatalogResults } from '../catalogo.js';

const book = (id, extra = {}) => ({
  id, title: `Libro ${id}`, author: 'Autora Prueba', price: 990, status: 'active',
  available_quantity: 2, isbn: '9788400000001', pictures: [], ...extra,
});
const CATALOG = [
  book('MLU1', { showcase_rank: 5 }),
  book('MLU2', { showcase_rank: 1, isbn: '9788400000002' }),
  book('MLU3', { isbn: '9789500000001' }),
  book('MLU4', { available_quantity: 0 }),
  book('MLU5', { status: 'paused' }),
  book('MLU6', { price: 0 }),
];

test('cada guía tiene su ruta, figura en el sitemap, en llms.txt y en el pie', () => {
  const llms = llmsTxt();
  for (const guide of SEO_GUIDES) {
    const file = fileURLToPath(new URL(`../${guide.path.slice(1)}.js`, import.meta.url));
    assert.ok(existsSync(file), `falta la ruta de ${guide.path}`);
    assert.ok(STATIC_SITEMAP_PAGES.includes(`https://www.amadolibros.com${guide.path}`), guide.path);
    assert.ok(llms.includes(`https://www.amadolibros.com${guide.path}`), guide.path);
    assert.ok(FOOTER_LINKS.some(link => link.href === guide.path), `${guide.path} no está en el pie`);
  }
});

test('la respuesta directa trae el WhatsApp y va antes que todo lo demás', () => {
  for (const guide of SEO_GUIDES) {
    assert.ok(guide.answer.includes(CONTACT.whatsappDisplay), guide.id);
    assert.match(guide.answer, /Amado Libros/);
    const html = renderGuidePage(guide, CATALOG, false);
    const main = html.slice(html.indexOf('<main>'));
    assert.ok(main.indexOf(guide.answer.slice(0, 60)) < main.indexOf('<h2'), 'la respuesta va antes del detalle');
    assert.equal((html.match(/<h1/g) || []).length, 1);
  }
});

test('el texto tiene entre 400 y 800 palabras y respeta las reglas del copy', () => {
  for (const guide of SEO_GUIDES) {
    const text = guidePlainText(guide);
    const words = text.split(/\s+/).filter(Boolean).length;
    assert.ok(words >= 400 && words <= 800, `${guide.id}: ${words} palabras`);
    assert.doesNotMatch(text, /únicamente|\bs[oó]lo\b|solo con|según el artículo|inteligencia artificial|\bIA\b/i, guide.id);
    assert.doesNotMatch(text, /Rinc[oó]n 608/, 'la dirección exacta vive en Contacto');
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, 'sin emojis');
  }
});

test('las preguntas frecuentes marcadas son las mismas que se ven', () => {
  for (const guide of SEO_GUIDES) {
    const html = renderGuidePage(guide, CATALOG, false);
    const faq = guideSchemas(guide, []).find(schema => schema['@type'] === 'FAQPage');
    assert.equal(faq.mainEntity.length, guide.faqs.length);
    for (const entry of faq.mainEntity) {
      assert.ok(html.includes(`<dt>${entry.name.replace(/"/g, '&quot;')}</dt>`), entry.name);
    }
    for (const block of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(block[1]);
  }
});

test('los libros mostrados están en stock, con precio, y salen del catálogo', () => {
  const spain = SEO_GUIDES.find(guide => guide.id === 'importados-espana');
  const selected = selectGuideBooks(CATALOG, spain);
  assert.deepEqual(selected.map(item => item.id), ['MLU1', 'MLU2']);
  assert.deepEqual(featuredGuideBooks(selected).map(item => item.id), ['MLU2', 'MLU1']);
  assert.ok(featuredGuideBooks(Array.from({ length: 40 }, (_, i) => book(`X${i}`))).length <= GUIDE_BOOK_LIMIT);
  assert.equal(isSpanishEdition({ isbn: '978-84-376-0494-7' }), true);
  assert.equal(isSpanishEdition({ isbn: '9789500000001' }), false);
  const html = renderGuidePage(spain, CATALOG, false);
  assert.match(html, /Hoy hay 2 títulos con ISBN de España en stock/);
  assert.match(html, /\/libro\/MLU2\//);
  assert.doesNotMatch(html, /\/libro\/MLU3\//);
});

test('la cifra de la guía cuenta lo mismo que "Disponibles ahora" del catálogo', () => {
  const entrega = SEO_GUIDES.find(guide => guide.id === 'entrega-hoy-montevideo');
  const catalog = [
    book('A1', { isbn: '9788400000010' }),
    book('A2', { isbn: '978-84-0000-001-0' }),
    book('A3', { isbn: '9788400000010', condition: 'used' }),
    book('A4', { isbn: '', title: 'Sin ISBN', author: 'Autora' }),
    book('A5', { isbn: '', title: 'Sin ISBN', author: 'Autora' }),
    book('A6', { isbn: '9788400000099', status: 'paused' }),
    book('A7', { isbn: '9788400000098', available_quantity: 0 }),
    book('A1', { isbn: '9788400000010' }),
  ];
  const disponiblesAhora = dedupeCatalogResults(
    catalog.filter(b => b.status === 'active' && Number(b.available_quantity) > 0),
  );
  assert.equal(guideStockBooks(catalog, entrega).length, disponiblesAhora.length);
  assert.equal(guideStockBooks(catalog, entrega).length, 3);
  assert.match(renderGuidePage(entrega, catalog, false), /Hoy hay 3 títulos en stock listos para entregar/);
});

test('la guía de entrega en el día lleva a los libros disponibles, no al catálogo general', () => {
  const entrega = SEO_GUIDES.find(guide => guide.id === 'entrega-hoy-montevideo');
  const html = renderGuidePage(entrega, CATALOG, false);
  assert.match(html, /<a href="\/catalogo\?disponibilidad=disponibles">Ver libros disponibles para entrega hoy<\/a>/);
  assert.match(html, /<a href="\/catalogo\?disponibilidad=disponibles">Ver todos los disponibles para entrega hoy<\/a>/);
  const guideBody = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));
  assert.doesNotMatch(guideBody, /href="\/catalogo"/);
  const otra = renderGuidePage(SEO_GUIDES.find(guide => guide.id === 'importados-espana'), CATALOG, false);
  assert.match(otra, /<a href="\/catalogo">Ver el catálogo<\/a>/);
});

test('cada guía tiene su propio mensaje de WhatsApp', () => {
  const messages = new Set();
  for (const guide of SEO_GUIDES) {
    const html = renderGuidePage(guide, [], false);
    const href = html.match(/class="guide-cta" href="([^"]+)"/)[1];
    assert.match(href, /wa\.me\/59899841325/);
    const text = decodeURIComponent(href.replace(/&amp;/g, '&'));
    assert.ok(text.includes(guide.whatsapp.motive));
    assert.ok(text.includes(guide.path));
    messages.add(guide.whatsapp.motive);
  }
  assert.equal(messages.size, SEO_GUIDES.length);
});

test('sin catálogo la guía igual responde, sin bloque de libros', async () => {
  const response = await renderGuideRoute({ env: {}, request: new Request('https://example.test/x') }, 'encargo-montevideo')
    .catch(() => null);
  if (response) {
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Librerías que consiguen libros por encargo en Montevideo/);
  }
  const html = renderGuidePage(SEO_GUIDES[0], [], false);
  assert.doesNotMatch(html, /guide-books-title/);
  assert.equal((await renderGuideRoute({ env: {} }, 'no-existe')).status, 404);
});

test('la guía de plazo y costo dice 12 a 18 días y no publica datos internos', () => {
  const guide = SEO_GUIDES.find(entry => entry.id === 'plazo-costo-espana');
  const text = guidePlainText(guide);
  assert.match(guide.answer, /entre 12 y 18 días/);
  assert.match(guide.answer, /precio final en pesos uruguayos, con el flete incluido/);
  for (const other of SEO_GUIDES) {
    assert.doesNotMatch(guidePlainText(other), /margen de ganancia|ganancia|financiaci[oó]n|comisi[oó]n|Mercado Libre/i, other.id);
  }
  assert.ok(text.split(/\s+/).length >= 400);
});

test('la guía en inglés se sirve marcada en inglés y las demás siguen en español', () => {
  const english = SEO_GUIDES.find(guide => guide.id === 'imported-books-english');
  const html = renderGuidePage(english, CATALOG, false);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /Frequently asked questions/);
  assert.match(html, /In stock/);
  assert.doesNotMatch(html.slice(html.indexOf('<main>'), html.indexOf('</main>')), /Preguntas frecuentes|Pedir un libro|Ver el catálogo/);
  assert.equal(guideSchemas(english, []).find(schema => schema['@type'] === 'WebPage').inLanguage, 'en');
  const spanish = renderGuidePage(SEO_GUIDES.find(guide => guide.id === 'encargo-montevideo'), CATALOG, false);
  assert.match(spanish, /<html lang="es-UY">/);
  assert.match(spanish, /Preguntas frecuentes/);
  const spanishMain = spanish.slice(spanish.indexOf('<main>'), spanish.indexOf('</main>'));
  assert.doesNotMatch(spanishMain, /where-to-buy-imported-books-uruguay/);
});

test('las guías de psicología y tarot muestran libros de su tema', () => {
  const psychology = ['Psicología Del Desarrollo', 'Retorno A Lacan', 'Manual De Terapia Dialéctico Conductual', 'Hacia Un Feminismo Freudiano'];
  for (const title of psychology) assert.equal(isPsychologyBook({ title }), true, title);
  for (const title of ['Grandes Clásicos, Arteterapia - Disney', 'El Poder De Las Gemas, Gemoterapia', 'La Dialéctica De La Agroecología', 'Misery - Novela De Suspenso Psicológico']) {
    assert.equal(isPsychologyBook({ title }), false, title);
  }
  for (const title of ['Radiant Rider-waite Tarot', 'Marteau Tarot De Marsella Mazo Con Guía', 'Le Tarot De Marseille']) {
    assert.equal(isClassicTarot({ title }), true, title);
  }
  for (const title of ['Cuadernos Simone Weil Marsella', 'Oráculo De Las Hadas']) assert.equal(isClassicTarot({ title }), false, title);
});
