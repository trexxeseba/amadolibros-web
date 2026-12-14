// Guía de Stephen King: libros en stock tomados del catálogo, packs que
// muestran qué tomos hay y cuáles van por encargo, sin precio de pack propio.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isStephenKingBook, KING_PACKS, packStatus, kingPacksHtml,
} from '../_shared/stephen-king.js';
import { guideById } from '../_shared/seo-guides.js';
import { renderGuidePage, selectGuideBooks } from '../_shared/guide-page.js';

const book = (id, title, extra = {}) => ({
  id, title, author: 'Stephen King', price: 1000, status: 'active',
  available_quantity: 1, isbn: null, pictures: [], ...extra,
});

const torre = KING_PACKS.find(pack => pack.id === 'torre-oscura');
const SAGA = [
  book('T1', 'El Pistolero (La Torre Oscura 1)'),
  book('T2', 'Stephen King Llegada De Los Tres Torre Oscura 2', { author: '' }),
  book('T3', 'Las Tierras Baldías (La Torre Oscura 3)'),
  book('T4', 'Mago Y Cristal (La Torre Oscura 4)'),
  book('T45', 'Torre Oscura Viento Por La Cerradura Stephen King', { author: '' }),
  book('T5', 'Lobos Del Calla ( La Torre Oscura 5 ), De King, Stephen', { author: 'King, Stephen' }),
  book('T6', 'Canción De Susannah (La Torre Oscura 6)'),
  book('T7', 'La Torre Oscura (La Torre Oscura 7)'),
];

test('reconoce a King por autor o por título, y nada más', () => {
  assert.equal(isStephenKingBook({ author: 'King, Stephen', title: 'Misery' }), true);
  assert.equal(isStephenKingBook({ author: '', title: 'Stephen King La Vida De Chuck' }), true);
  assert.equal(isStephenKingBook({ author: 'Martin Luther King', title: 'Tengo un sueño' }), false);
  assert.equal(isStephenKingBook({ author: 'Stephenie Meyer', title: 'Crepúsculo' }), false);
});

test('cada tomo de La Torre Oscura cae en su lugar', () => {
  const status = packStatus(torre, SAGA);
  assert.deepEqual(status.volumes.map(volume => volume.book?.id), ['T1', 'T2', 'T3', 'T4', 'T45', 'T5', 'T6', 'T7']);
  assert.equal(status.complete, true);
  assert.equal(status.listTotal, 8000);
  assert.equal(status.total, 7200);
});

test('un tomo sin stock, pausado o en cómic queda por encargo y el pack no muestra total', () => {
  const books = [
    ...SAGA.filter(item => !['T3', 'T6', 'T7'].includes(item.id)),
    book('T3', 'Las Tierras Baldías', { available_quantity: 0 }),
    book('T6', 'Canción De Susannah', { status: 'paused' }),
    book('C8', 'La Torre Oscura 7 Novela Gráfica Stephen King'),
  ];
  const status = packStatus(torre, books);
  assert.equal(status.complete, false);
  assert.equal(status.total, null);
  assert.equal(status.inStock, 5);
  const html = kingPacksHtml(books);
  assert.match(html, /5 de 8 en stock hoy/);
  assert.match(html, /Completar el pack por encargo/);
  assert.doesNotMatch(html, /\/libro\/C8\//);
});

test('con dos ediciones del mismo tomo enlaza la más barata', () => {
  const status = packStatus(torre, [book('A', 'El Pistolero', { price: 1500 }), book('B', 'El Pistolero Debolsillo', { price: 900 })]);
  assert.equal(status.volumes[0].book.id, 'B');
  assert.equal(status.volumes[0].editions, 2);
});

test('la guía muestra los libros de King en stock y los packs', () => {
  const guide = guideById('stephen-king');
  const catalog = [...SAGA, book('X', 'Rayuela', { author: 'Julio Cortázar' })];
  assert.deepEqual(selectGuideBooks(catalog, guide).map(item => item.id), SAGA.map(item => item.id));
  const html = renderGuidePage(guide, catalog, false);
  assert.match(html, /Hoy hay 8 publicaciones de Stephen King en stock/);
  assert.match(html, /Packs y sagas de Stephen King/);
  assert.match(html, /Pack completo con 10% de descuento: \$7\.200 UYU \(por separado, \$8\.000\)/);
  assert.match(decodeURIComponent(html.match(/class="king-pack-cta" href="([^"]+)"/)[1].replace(/&amp;/g, '&')), /10% de descuento: \$7\.200 UYU/);
  assert.doesNotMatch(html, /\/libro\/X\//);
  const empty = renderGuidePage(guide, [], false);
  assert.match(empty, /0 de 8 en stock hoy/);
  assert.doesNotMatch(empty, /guide-books-title/);
});

test('la guía de King muestra 20 ejemplares para traer, cada uno con tapa y consulta', async () => {
  const fs = await import('node:fs');
  const { KING_TRAEMOS, kingTraemosHtml, traemosWhatsAppMessage } = await import('../_shared/stephen-king.js');
  assert.equal(KING_TRAEMOS.length, 20);
  assert.equal(new Set(KING_TRAEMOS.map(edition => edition.id)).size, 20);
  for (const edition of KING_TRAEMOS) {
    assert.ok(fs.existsSync(new URL(`../../astro-front/public${edition.image}`, import.meta.url)), edition.image);
    const message = traemosWhatsAppMessage(edition);
    assert.match(message, new RegExp(edition.publisher.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')));
  }
  const html = kingTraemosHtml();
  assert.equal((html.match(/class="king-ed"/g) || []).length, 20);
  assert.match(html, /Podemos traerte estos ejemplares/);
  assert.match(html, /¿Buscás otra edición\?/);
  assert.doesNotMatch(html, /únicamente|sólo/);
  const page = renderGuidePage(guideById('stephen-king'), []);
  assert.match(page, /id="ejemplares"/);
});
