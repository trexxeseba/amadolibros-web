import test from 'node:test';
import assert from 'node:assert/strict';
import { leerRobots, leerLocs, muestra, revisarPagina, armarInforme } from './control-tecnico.mjs';

const pagina = ({ robots = 'index, follow', canonica = 'https://www.amadolibros.com/libro/x', titulo = 'Un libro | Amado Libros', descripcion = 'Descripción', ld = '{"@type":"Product","name":"x"}' } = {}) =>
  `<html><head><title>${titulo}</title><meta name="robots" content="${robots}"><meta name="description" content="${descripcion}">${canonica ? `<link rel="canonical" href="${canonica}">` : ''}</head><body><script type="application/ld+json">${ld}</script></body></html>`;
const revisar = extra => revisarPagina({ url: 'https://www.amadolibros.com/libro/x', status: 200, html: pagina(), esFicha: true, ...extra });

test('robots: encuentra el mapa y detecta un bloqueo total solo para todos los buscadores', () => {
  assert.deepEqual(leerRobots('User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://www.amadolibros.com/sitemap.xml'), { mapas: ['https://www.amadolibros.com/sitemap.xml'], bloqueaTodo: false });
  assert.equal(leerRobots('User-agent: *\nDisallow: /').bloqueaTodo, true);
  assert.equal(leerRobots('User-agent: BotMalo\nDisallow: /\n\nUser-agent: *\nAllow: /').bloqueaTodo, false);
});
test('mapa del sitio: lee las direcciones', () => {
  assert.deepEqual(leerLocs('<urlset><url><loc>https://a/1</loc></url><url><loc> https://a/2?x=1&amp;y=2 </loc></url></urlset>'), ['https://a/1', 'https://a/2?x=1&y=2']);
});
test('la muestra es estable dentro de la semana y cambia a la siguiente', () => {
  const lista = Array.from({ length: 500 }, (_, i) => 'u' + i);
  assert.deepEqual(muestra(lista, 30, 10), muestra(lista, 30, 10));
  assert.equal(new Set(muestra(lista, 30, 10)).size, 30);
  assert.notDeepEqual(muestra(lista, 30, 10), muestra(lista, 30, 11));
  assert.deepEqual(muestra(['a', 'b'], 30, 1), ['a', 'b']);
});
test('una ficha sana no da problemas', () => {
  assert.deepEqual(revisar(), { problemas: [], avisos: [] });
});
test('detecta noindex, dirección oficial equivocada o ausente, falta de título, descripción y datos de producto', () => {
  assert.match(revisar({ html: pagina({ robots: 'noindex' }) }).problemas[0], /noindex/);
  assert.match(revisar({ cabeceras: { 'x-robots-tag': 'noindex' } }).problemas[0], /noindex/);
  assert.match(revisar({ html: pagina({ canonica: 'https://www.amadolibros.com/otra' }) }).problemas[0], /otra página/);
  assert.match(revisar({ html: pagina({ canonica: '' }) }).problemas[0], /falta canonical/);
  assert.match(revisar({ html: pagina({ titulo: '' }) }).problemas[0], /título/);
  assert.match(revisar({ html: pagina({ descripcion: '' }) }).problemas[0], /descripción/);
  assert.match(revisar({ html: pagina({ ld: '{"@type":"WebPage"}' }) }).problemas[0], /datos de producto/);
  assert.match(revisar({ html: pagina({ ld: '{roto' }) }).problemas[0], /rotos/);
  assert.deepEqual(revisar({ status: 500 }).problemas, ['responde 500 en vez de 200']);
});
test('acepta datos de producto dentro de un grafo y la barra final en la dirección oficial', () => {
  assert.deepEqual(revisar({ html: pagina({ ld: '{"@graph":[{"@type":["Book","Product"]}]}', canonica: 'https://www.amadolibros.com/libro/x/' }) }).problemas, []);
});
test('respuesta lenta y título largo son avisos, no problemas', () => {
  const r = revisar({ ms: 4200, html: pagina({ titulo: 'x'.repeat(80) }) });
  assert.deepEqual(r.problemas, []);
  assert.equal(r.avisos.length, 2);
});
test('el informe lleva encabezado en mayúscula y negrita, y pie con cómo desactivarlo', () => {
  const base = { fecha: '07/12/2026', totales: { total: 10, detalle: '' }, corrida: '' };
  const bien = armarInforme({ ...base, generales: [{ nombre: 'robots.txt responde', ok: true, detalle: '' }], paginas: [{ url: 'u', problemas: [], avisos: [] }] });
  assert.match(bien.md, /^\*\*APP: GITHUB ACTIONS DE AMADOLIBROS-WEB\*\*\n\n\*\*PROYECTO: SEO DE AMADO LIBROS\*\*\n\n\*\*COMETIDO: /);
  assert.match(bien.md, /Cómo desactivarlo o modificarlo:\n\n- Apagarlo/);
  assert.equal(bien.estado, 'todo bien');
  const mal = armarInforme({ ...base, generales: [{ nombre: 'robots.txt responde', ok: false, detalle: 'responde 500' }], paginas: [{ url: 'u', problemas: ['no tiene título'], avisos: [] }] });
  assert.equal(mal.estado, '2 problemas para mirar');
  assert.match(mal.md, /PROBLEMA — robots\.txt responde: responde 500/);
});
