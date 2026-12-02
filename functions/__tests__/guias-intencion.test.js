import test from 'node:test';
import assert from 'node:assert/strict';
import { GUIAS, findGuia, guiaPath, selectGuia, GUIA_MAX_POR_OPCION } from '../_shared/guias-intencion.js';
import { onRequest, guiaWhatsAppMessage } from '../guias/[slug].js';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';

const libro = (id, title, extra = {}) => ({
  id, title, author: 'Autor Prueba', status: 'active', available_quantity: 2, price: 2500,
  thumbnail: `http://x/${id}-I.jpg`, ...extra,
});

async function render(slug, items) {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async url => (String(url).includes('catalog.json')
    ? new Response(JSON.stringify({ items }), { headers: { 'content-type': 'application/json' } })
    : new Response('nope', { status: 404 }));
  try {
    return await onRequest({ request: new Request(`https://www.amadolibros.com/guias/${slug}`), params: { slug }, env: {}, waitUntil() {} });
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
}

test('guías: hay 5, con slug y código únicos y 4 opciones cada una', () => {
  assert.equal(GUIAS.length, 5);
  assert.equal(new Set(GUIAS.map(g => g.slug)).size, 5);
  assert.equal(new Set(GUIAS.map(g => g.codigo)).size, 5);
  for (const g of GUIAS) {
    assert.equal(g.opciones.length, 4, g.slug);
    assert.equal(g.preguntas.length, 3, g.slug);
    assert.match(g.codigo, /^GUIA-[A-Z]+$/);
    assert.equal(guiaPath(g), `/guias/${g.slug}`);
    assert.equal(findGuia(g.slug), g);
  }
  assert.equal(findGuia('no-existe'), null);
});

test('guías: el texto de cara al cliente es en positivo', () => {
  const textos = JSON.stringify(GUIAS.map(g => [g.h1, g.intro, g.eyebrow, g.noLoVeo, g.descripcion, g.preguntas, g.opciones.map(o => o.boton)]));
  assert.ok(!/únicamente|sólo|solo con/i.test(textos));
});

test('guías: Biblias separa opciones y solo toma libros activos con stock y precio', () => {
  const g = findGuia('biblias-como-elegir');
  const items = [
    libro('MLU1', 'Biblia Rvr 1960 Letra Grande Cierre'),
    libro('MLU2', 'Biblia Thompson Referencia Estudio'),
    libro('MLU3', 'La Biblia Católica Para Jóvenes'),
    libro('MLU4', 'Biblia Pausada Letra Grande', { status: 'paused' }),
    libro('MLU5', 'Biblia Sin Stock Letra Grande', { available_quantity: 0 }),
    libro('MLU6', 'Biblia Sin Precio Letra Grande', { price: 0 }),
    libro('MLU7', 'Atlas Didáctico De La Biblia'),
    libro('MLU8', 'Novela Cualquiera'),
    libro('MLU1', 'Biblia Rvr 1960 Letra Grande Cierre'),
  ];
  const { totalPool, opciones } = selectGuia(g, items);
  assert.equal(totalPool, 3);
  const por = Object.fromEntries(opciones.map(o => [o.id, o.items.map(i => i.id)]));
  assert.deepEqual(por['letra-grande'], ['MLU1']);
  assert.deepEqual(por.estudio, ['MLU2']);
  assert.deepEqual(por.catolicas, ['MLU3']);
});

test('guías: "autis" no se confunde con "Bautista"', () => {
  const g = findGuia('libros-desarrollo-infantil');
  const { opciones } = selectGuia(g, [
    libro('MLU1', 'La Biblia Libro Por Libro', { author: 'Casa Bautista De Publicaciones' }),
    libro('MLU2', 'Autismo Una Guia Practica Para Familias'),
  ]);
  const autismo = opciones.find(o => o.id === 'autismo-sensorial');
  assert.deepEqual(autismo.items.map(i => i.id), ['MLU2']);
});

test('guías: el resto de Oráculos toma lo que no cayó en las otras opciones y el límite por opción se respeta', () => {
  const g = findGuia('oraculos-y-cartas');
  const items = [
    libro('MLU1', 'Oráculo De Los Ángeles 44 Cartas'),
    libro('MLU2', 'Oráculo De Autocuidado Cartas'),
    libro('MLU3', 'Tarot De Marsella'),
    ...Array.from({ length: 40 }, (_, i) => libro(`MLU1${i}`, `Baraja De Meditación ${i}`)),
  ];
  const { opciones } = selectGuia(g, items);
  const otros = opciones.find(o => o.id === 'otros');
  assert.ok(!otros.items.some(i => i.id === 'MLU1'));
  assert.ok(!otros.items.some(i => i.id === 'MLU3'));
  assert.equal(otros.items.length, GUIA_MAX_POR_OPCION);
  assert.equal(otros.total, 41);
});

test('guías: el mensaje de WhatsApp dice la guía, la opción, la página y el código', () => {
  const g = findGuia('tarot-rider-waite-o-marsella');
  const msg = guiaWhatsAppMessage(g, g.opciones[0], libro('MLU9', 'Tarot Rider Waite Universal'));
  assert.match(msg, /^Hola, estuve en la guía de Tarot de amadolibros\.com y quiero consultar por: Rider-Waite/);
  assert.match(msg, /Libro: Tarot Rider Waite Universal/);
  assert.match(msg, /Precio publicado: \$2[.,]?500 UYU/);
  assert.match(msg, /Página: https:\/\/www\.amadolibros\.com\/guias\/tarot-rider-waite-o-marsella/);
  assert.match(msg, /Código: GUIA-TAROT$/);
});

test('guías: la página responde con opciones, preguntas, datos estructurados y enlaces de WhatsApp', async () => {
  const res = await render('biblias-como-elegir', [
    libro('MLU1', 'Biblia Rvr 1960 Letra Grande Cierre', { available_quantity: 1 }),
    libro('MLU2', 'Biblia Thompson Referencia Estudio'),
  ]);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-guia-total'), '2');
  const html = await res.text();
  assert.match(html, /<h1>Biblias: cómo elegir la tuya/);
  assert.match(html, /link rel="canonical" href="https:\/\/www\.amadolibros\.com\/guias\/biblias-como-elegir"/);
  for (const id of ['letra-grande', 'estudio', 'catolicas', 'ninos']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(html, /Último ejemplar/);
  assert.match(html, /wa\.me\/59899841325\?text=/);
  assert.match(html, /GUIA-BIBLIAS/);
  assert.match(html, /"@type":"FAQPage"/);
  assert.match(html, /data-cta-location="guia_card"/);
  assert.match(html, /¿Qué diferencia hay entre Reina-Valera 1960 y NTV\?/);
  assert.ok(!/únicamente|sólo/i.test(html));
  assert.ok(!/aggregateRating/i.test(html));
});

test('guías: la opción "pedir un título" no lista libros y ofrece WhatsApp', async () => {
  const res = await render('psicologia-clinica-y-psicoanalisis', [libro('MLU1', 'Introducción Al Psicoanálisis Freud')]);
  const html = await res.text();
  assert.match(html, /id="pedir"/);
  assert.match(html, /data-cta-location="guia_pedido"/);
  assert.match(html, /Pedir un libro por WhatsApp/);
});

test('guías: slug desconocido da 404 y catálogo caído da 503', async () => {
  assert.equal((await render('no-existe', [])).status, 404);
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  globalThis.fetch = async () => new Response('error', { status: 500 });
  try {
    const res = await onRequest({ request: new Request('https://www.amadolibros.com/guias/biblias-como-elegir'), params: { slug: 'biblias-como-elegir' }, env: {}, waitUntil() {} });
    assert.equal(res.status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test('guías: están en el sitemap de páginas', () => {
  for (const g of GUIAS) assert.ok(STATIC_SITEMAP_PAGES.includes(`https://www.amadolibros.com/guias/${g.slug}`), g.slug);
});
