// Mudanza de librerías al servidor: el servidor lee por un acceso limitado (sin la clave de la base), una sola
// lectura por tienda corra donde corra, vueltas que sobreviven a un reinicio y vuelta atrás a GitHub.
// Todo contra una base simulada: no toca datos reales ni sale a internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import * as cat from '../../scripts/librerias/catalogo.mjs';
import {FUENTES} from '../../scripts/librerias/fuentes.mjs';
import {EN_SERVIDOR} from '../../scripts/librerias/corre-en.mjs';
import {correr} from '../../scripts/librerias/leer.mjs';
import {catalogoRemoto} from '../../scripts/librerias/catalogo-remoto.mjs';
import {RITMO, SEPARACION_MIN, vuelta, atenderTienda, servicio} from '../../scripts/librerias/servidor.mjs';
import * as acceso from '../../worker-librerias/index.js';

const leerArchivo = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const LLAVE = 'k'.repeat(64), T0 = Date.parse('2026-12-27T12:00:00Z'), MIN = 60000;
// mudadas: qué librerías lee el servidor en esta prueba (en el repositorio la lista real arranca vacía).
function mundo(t, {llave = LLAVE, mudadas = ['gestalt']} = {}) {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  const query = async (sql, params = []) => (await db.prepare(sql).bind(...params).all()).results ?? [];
  const env = {DB: db, LIBRERIAS_TOKEN: llave};
  const pedidos = [], reloj = {ahora: undefined};
  const worker = req => acceso.responder(req, env, {mudadas: mudadas ?? undefined, ahora: reloj.ahora});
  // El "internet" entre el servidor y Cloudflare: cada pedido pasa por el Worker de verdad. `red.perder` deja que el
  // Worker atienda el próximo pedido pero pierde la respuesta, como un corte de conexión.
  const red = {perder: 0};
  const fetcher = async (url, init) => {
    pedidos.push(JSON.parse(init.body).op);
    const r = await worker(new Request(url, init));
    if (red.perder > 0) { red.perder--; throw new Error('corte'); }
    return r;
  };
  const remoto = (token = LLAVE) => catalogoRemoto({url: 'https://acceso.test', token, fetcher, esperar: async () => {}});
  const op = async (nombre, args, {token = LLAVE} = {}) => {
    const r = await worker(new Request('https://acceso.test/op', {method: 'POST', headers: {authorization: 'Bearer ' + token}, body: JSON.stringify({op: nombre, args})}));
    return {status: r.status, ...(await r.json())};
  };
  return {db, query, env, pedidos, remoto, op, red, reloj};
}
const FICHA = n => `<html><h1>Libro ${n}</h1></html>`;
// Una web de mentira para la librería de Gestalt: mapa con 3 fichas y un lector que devuelve datos fijos.
function web(fuente = FUENTES.gestalt) {
  const base = `https://${fuente.host}`, urls = [1, 2, 3].map(n => `${base}/libro/titulo-${n}_${1000 + n}`), vistos = [];
  const leer = async url => {
    vistos.push(url);
    if (url.endsWith('/robots.txt')) return {status: 200, html: `Sitemap: ${base}/sitemap.xml`};
    if (url.endsWith('/sitemap.xml')) return {status: 200, html: `<sitemapindex><sitemap><loc>${base}/sitemaplibros1.xml</loc></sitemap></sitemapindex>`};
    if (url.includes('sitemaplibros')) return {status: 200, html: urls.map(u => `<url><loc>${u}</loc><lastmod>2026-12-0${u.at(-1)}</lastmod></url>`).join('')};
    return {status: 200, html: FICHA(url.at(-1))};
  };
  return {urls, leer, vistos};
}
const lectorFijo = {trevenque: html => ({isbn: '978849' + html.match(/Libro (\d)/)[1].padStart(7, '0'), titulo: 'T' + html.match(/Libro (\d)/)[1], autor: 'A', pvp: 20, disponible: true, paginas: 200})};

test('el lector real guarda por el acceso limitado lo mismo que guardaría directo en la base', async t => {
  const m = mundo(t), w = web();
  const {LECTORES} = await import('../../scripts/librerias/lectores.mjs'), original = LECTORES.trevenque;
  LECTORES.trevenque = lectorFijo.trevenque; t.after(() => { LECTORES.trevenque = original; });
  let reloj = T0;
  await cat.preparar(m.query); // las tablas las crea el lector de GitHub; el acceso no puede
  const r = await correr({id: 'gestalt', catalogo: m.remoto(), dueno: 'servidor-gestalt-a1', leer: w.leer, esperar: async ms => { reloj += ms; }, minutos: 30, max: 3, ahora: () => reloj, log: () => {}});
  assert.equal(r.leidas, 3); assert.equal(r.descubiertas, 3);
  const filas = await m.query(`SELECT url,estado,isbn,titulo,pvp,disponible,paginas FROM ${cat.TABLA} ORDER BY url`);
  assert.deepEqual(filas.map(f => [f.estado, f.titulo, f.pvp, f.disponible, f.paginas]), [['leido', 'T1', 20, 1, 200], ['leido', 'T2', 20, 1, 200], ['leido', 'T3', 20, 1, 200]]);
  assert.ok(m.pedidos.includes('guardarUrls') && m.pedidos.includes('proximas') && m.pedidos.filter(p => p === 'guardarFicha').length === 3);
});

test('sin la llave no se entra, y sin llave configurada el acceso está apagado', async t => {
  const m = mundo(t);
  assert.equal((await m.op('resumen', {fuente: 'gestalt'}, {token: 'otra'})).status, 401);
  assert.equal((await m.op('resumen', {fuente: 'gestalt'}, {token: ''})).status, 401);
  await assert.rejects(() => m.remoto('x'.repeat(64)).resumen(null, 'gestalt'), e => e.code === 'acceso_401_sin_permiso' && !e.message.includes('xxxx'));
  const apagado = mundo(t, {llave: null});
  assert.equal((await apagado.op('resumen', {fuente: 'gestalt'})).status, 503);
  assert.equal((await mundo(t, {llave: 'corta'}).op('resumen', {fuente: 'gestalt'}, {token: 'corta'})).status, 503);
});

test('el acceso sólo deja hacer lo del lector: ni consultas propias, ni otras tablas, ni webs ajenas', async t => {
  const m = mundo(t), D = 'servidor-gestalt-a1';
  await cat.preparar(m.query);
  assert.deepEqual(Object.keys(acceso.OPERACIONES).sort(), ['estado', 'guardarFicha', 'guardarUrls', 'hayQueDescubrir', 'latido', 'proximas', 'resumen', 'soltarTurno', 'tomarTurno'], 'sin crear ni cambiar tablas');
  assert.equal((await m.op('tomarTurno', {fuente: 'gestalt', dueno: D, ms: 30 * MIN})).resultado, true);
  const rechaza = async (op, args, error) => { const r = await m.op(op, args); assert.equal(r.ok, false, op); assert.equal(r.error, error); };
  await rechaza('query', {sql: 'SELECT * FROM orders'}, 'operacion_desconocida');
  await rechaza('__proto__', {}, 'operacion_desconocida');
  await rechaza('resumen', {fuente: 'orders'}, 'fuente_desconocida');
  await rechaza('resumen', {fuente: "gestalt' OR 1=1 --"}, 'fuente_desconocida');
  await rechaza('guardarUrls', {fuente: 'gestalt', dueno: D, urls: [{url: 'https://otra-web.com/libro/x_1'}]}, 'url_de_otra_web');
  await rechaza('guardarUrls', {fuente: 'gestalt', dueno: D, urls: [{url: `https://${FUENTES.sanz.host}/libro/x_1`}]}, 'url_de_otra_web');
  await rechaza('guardarUrls', {fuente: 'gestalt', dueno: D, urls: [{url: `http://${FUENTES.gestalt.host}/libro/x_1`}]}, 'url_de_otra_web');
  await rechaza('guardarUrls', {fuente: 'gestalt', dueno: D, urls: Array.from({length: 501}, (_, i) => ({url: `https://${FUENTES.gestalt.host}/libro/x_${i}`}))}, 'demasiadas_urls');
  await rechaza('guardarFicha', {dueno: D, seq: 1, url: 'https://otra-web.com/a', ficha: {estado: 'sin_ficha'}}, 'url_de_otra_web');
  await rechaza('guardarFicha', {dueno: D, seq: 1, url: `https://${FUENTES.gestalt.host}/libro/x_1`, ficha: {estado: 'publicado'}}, 'estado_invalido');
  await rechaza('guardarFicha', {dueno: D, seq: 1, url: `https://${FUENTES.gestalt.host}/libro/x_1`, ficha: {isbn: '9788400000001', titulo: {x: 1}}}, 'ficha_invalida');
  await rechaza('latido', {fuente: 'gestalt', dueno: 'Con Espacios; DROP'}, 'dueno_invalido');
  // Lo que no es una columna de la ficha se descarta, y el texto largo se corta.
  const u = `https://${FUENTES.gestalt.host}/libro/x_1`;
  await m.op('guardarUrls', {fuente: 'gestalt', dueno: D, urls: [{url: u, lastmod: '2026-12-01'}]});
  assert.equal((await m.op('guardarFicha', {url: u, dueno: D, seq: 5, ficha: {isbn: '9788400000001', titulo: 'T'.repeat(5000), estado_ml: 'x', fuente: 'sanz', disponible: 1}})).ok, true);
  const [f] = await m.query(`SELECT fuente,length(titulo) n,estado FROM ${cat.TABLA} WHERE url=?`, [u]);
  assert.deepEqual([f.fuente, f.n, f.estado], ['gestalt', 600, 'leido']);
  const r = await acceso.default.fetch(new Request('https://acceso.test/otra', {method: 'POST', headers: {authorization: 'Bearer ' + LLAVE}, body: '{}'}), m.env);
  assert.equal(r.status, 404);
});

test('un solo lector por tienda: el turno no se comparte, se retoma al vencer y se suelta al terminar', async t => {
  const m = mundo(t); await cat.preparar(m.query);
  assert.equal(await cat.tomarTurno(m.query, 'gestalt', 'github-1', 30 * MIN, T0), true);
  assert.equal(await cat.tomarTurno(m.query, 'gestalt', 'servidor-gestalt', 30 * MIN, T0 + MIN), false, 'otro lector no entra');
  assert.equal(await cat.tomarTurno(m.query, 'sanz', 'servidor-sanz', 30 * MIN, T0 + MIN), true, 'cada tienda tiene su turno');
  assert.equal(await cat.tomarTurno(m.query, 'gestalt', 'github-1', 30 * MIN, T0 + 2 * MIN), true, 'el mismo lector lo renueva');
  assert.equal(await cat.latido(m.query, 'gestalt', 'github-1', T0 + 3 * MIN), true);
  assert.equal(await cat.latido(m.query, 'gestalt', 'servidor-gestalt', T0 + 3 * MIN), false);
  assert.equal(await cat.tomarTurno(m.query, 'gestalt', 'servidor-gestalt', 30 * MIN, T0 + 40 * MIN), true, 'vencido, lo toma otro');
  assert.equal(await cat.latido(m.query, 'gestalt', 'github-1', T0 + 41 * MIN), false, 'el que lo perdió deja de leer');
  await cat.soltarTurno(m.query, 'gestalt', 'servidor-gestalt', {corte: 'tiempo', leidas: 7}, T0 + 50 * MIN);
  assert.equal(await cat.tomarTurno(m.query, 'gestalt', 'github-2', 30 * MIN, T0 + 51 * MIN), true, 'suelto, queda libre');
});
test('el lector no lee si otro tiene el turno, y lo suelta aunque la web lo corte', async t => {
  const m = mundo(t), w = web(); await cat.preparar(m.query);
  await cat.tomarTurno(m.query, 'gestalt', 'github-9', 60 * MIN, T0);
  const r = await correr({id: 'gestalt', query: m.query, dueno: 'servidor-gestalt', leer: w.leer, esperar: async () => {}, minutos: 30, ahora: () => T0 + MIN, log: () => {}});
  assert.equal(r.corte, 'otro_lector'); assert.equal(w.vistos.length, 0, 'ni un pedido a la librería');
  const corte = await correr({id: 'sanz', query: m.query, dueno: 'servidor-sanz', leer: async () => ({status: 403, html: ''}), esperar: async () => {}, minutos: 30, ahora: () => T0, log: () => {}});
  assert.equal(corte.corte, 'robots_403');
  assert.equal(await cat.tomarTurno(m.query, 'sanz', 'github-3', MIN, T0 + 1000), true, 'el turno quedó libre');
});
test('el acceso sólo da turno al servidor para las tiendas mudadas; hoy, todas las activas', async t => {
  const m = mundo(t, {mudadas: null}); await cat.preparar(m.query);
  assert.deepEqual([...EN_SERVIDOR].sort(), Object.keys(FUENTES).filter(f => FUENTES[f].activa).sort());
  assert.equal((await mundo(t, {mudadas: ['gestalt']}).op('tomarTurno', {fuente: 'sanz', dueno: 'servidor-sanz', ms: 30 * MIN})).resultado, false, 'una sin mudar no recibe turno');
  for (const fuente of Object.keys(FUENTES)) assert.equal((await m.op('tomarTurno', {fuente, dueno: 'servidor-' + fuente, ms: 30 * MIN})).resultado, EN_SERVIDOR.includes(fuente), fuente);
  assert.equal(await servicio({tiendas: [], catalogo: m.remoto(), log: () => {}}), 'sin_tiendas');
});

test('una web que contesta "no existe" a todo corta la lectura y no agota el catálogo; en las numeradas es normal', async t => {
  const m = mundo(t); await cat.preparar(m.query);
  for (const id of ['gestalt', 'desvan']) await cat.guardarUrls(m.query, id, Array.from({length: 30}, (_, i) => ({url: `https://${FUENTES[id].host}/libro/DV${i}`, lastmod: String(i)})), T0);
  const leer = async u => u.endsWith('/robots.txt') ? {status: 200, html: ''} : {status: 404, html: ''};
  const correrId = id => correr({id, query: m.query, leer, esperar: async () => {}, minutos: 30, ahora: () => T0 + MIN, log: () => {}});
  const g = await correrId('gestalt');
  assert.deepEqual([g.corte, g.sin_ficha], ['la_web_dijo_404', 10]);
  const d = await correrId('desvan');
  assert.deepEqual([d.corte, d.sin_ficha], ['al_dia', 30]);
});

test('una lectura cuenta una sola vez aunque el pedido se repita, y una vieja no pisa a una nueva', async t => {
  const m = mundo(t), D = 'servidor-gestalt-a1', u = `https://${FUENTES.gestalt.host}/libro/x_1`, r = m.remoto();
  const fila = async () => (await m.query(`SELECT racha,fallos,disponible,estado,titulo FROM ${cat.TABLA} WHERE url=?`, [u]))[0];
  const SIN_STOCK = {isbn: '9788400000001', titulo: 'T', disponible: false};
  await cat.preparar(m.query);
  await r.tomarTurno(null, 'gestalt', D, 30 * MIN);
  await r.guardarUrls(null, 'gestalt', [{url: u, lastmod: null}]);
  // El acceso guarda, la respuesta se pierde y el cliente reintenta: sigue siendo UNA lectura.
  m.red.perder = 1; m.pedidos.length = 0;
  await r.guardarFicha(null, u, SIN_STOCK);
  assert.equal(m.pedidos.filter(p => p === 'guardarFicha').length, 2, 'hubo reintento');
  assert.equal((await fila()).racha, 1, 'una observación, racha 1');
  // Una segunda lectura independiente sí suma.
  await r.guardarFicha(null, u, SIN_STOCK);
  assert.equal((await fila()).racha, 2);
  // La primera, reenviada tarde (después de la segunda), no cambia nada. Tampoco la segunda repetida.
  const viejo = await m.op('guardarFicha', {url: u, dueno: D, seq: 1, ficha: {isbn: '9788400000001', titulo: 'VIEJO', disponible: true}});
  assert.deepEqual([viejo.status, viejo.resultado], [200, {guardada: false}]);
  assert.deepEqual([(await fila()).racha, (await fila()).titulo, (await fila()).disponible], [2, 'T', 0]);
  // Lo mismo con las fichas que no se pudieron leer: un fallo repetido cuenta uno.
  m.red.perder = 1;
  await r.guardarFicha(null, u, null);
  assert.equal((await fila()).fallos, 1);
});

test('sólo escribe quien tiene el turno de una tienda mudada; lo rechazado deja la fila intacta', async t => {
  const m = mundo(t), D = 'servidor-gestalt-a1', u = `https://${FUENTES.gestalt.host}/libro/x_1`, u2 = `https://${FUENTES.gestalt.host}/libro/x_2`;
  const fila = async url => (await m.query(`SELECT racha,fallos,estado,titulo FROM ${cat.TABLA} WHERE url=?`, [url]))[0];
  const ficha = {isbn: '9788400000001', titulo: 'T', disponible: true};
  await cat.preparar(m.query);
  await cat.guardarUrls(m.query, 'gestalt', [{url: u, lastmod: null}], T0);
  await cat.guardarUrls(m.query, 'sanz', [{url: `https://${FUENTES.sanz.host}/libro/x_1`, lastmod: null}], T0);
  const antes = await fila(u);
  const rechaza = async (op, args, error, status = 409) => { const r = await m.op(op, args); assert.deepEqual([r.status, r.error], [status, error], op + ' ' + error); };
  // Sin turno tomado.
  await rechaza('guardarFicha', {url: u, dueno: D, seq: 1, ficha}, 'sin_turno');
  await rechaza('guardarUrls', {fuente: 'gestalt', dueno: D, urls: [{url: u2}]}, 'sin_turno');
  // Tienda que no está mudada: ni turno ni escritura, aunque la llave sea buena.
  await rechaza('guardarFicha', {url: `https://${FUENTES.sanz.host}/libro/x_1`, dueno: 'servidor-sanz-a1', seq: 1, ficha}, 'tienda_no_mudada');
  await rechaza('guardarUrls', {fuente: 'sanz', dueno: 'servidor-sanz-a1', urls: []}, 'tienda_no_mudada');
  // Sin nombre de lector, sin número de lectura o con un "disponible" que no es sí o no.
  await rechaza('guardarFicha', {url: u, seq: 1, ficha}, 'dueno_invalido', 400);
  await rechaza('guardarFicha', {url: u, dueno: D, ficha}, 'seq_invalido', 400);
  await rechaza('guardarFicha', {url: u, dueno: D, seq: 1, ficha: {...ficha, disponible: 'false'}}, 'disponible_invalido', 400);
  // El turno es de otro lector (GitHub, o un arranque anterior del servidor).
  m.reloj.ahora = T0;
  assert.equal((await m.op('tomarTurno', {fuente: 'gestalt', dueno: 'servidor-gestalt-viejo', ms: 30 * MIN})).resultado, true);
  await rechaza('guardarFicha', {url: u, dueno: D, seq: 1, ficha}, 'sin_turno');
  // Turno vencido: el que lo tenía ya no escribe.
  m.reloj.ahora = T0 + 31 * MIN;
  await rechaza('guardarFicha', {url: u, dueno: 'servidor-gestalt-viejo', seq: 2, ficha}, 'sin_turno');
  await rechaza('guardarUrls', {fuente: 'gestalt', dueno: 'servidor-gestalt-viejo', urls: [{url: u2}]}, 'sin_turno');
  assert.deepEqual(await fila(u), antes, 'nada de lo rechazado tocó la fila');
  assert.equal(await fila(u2), undefined, 'ni anotó direcciones');
  // Con el turno en regla, sí.
  assert.equal((await m.op('tomarTurno', {fuente: 'gestalt', dueno: D, ms: 30 * MIN})).resultado, true);
  assert.deepEqual((await m.op('guardarFicha', {url: u, dueno: D, seq: 3, ficha})).resultado, {guardada: true});
  assert.equal((await fila(u)).estado, 'leido');
});

test('el turno del servidor es corto y se renueva con la señal de vida; cada arranque usa un nombre nuevo', async t => {
  const m = mundo(t), D = 'servidor-gestalt-a1';
  await cat.preparar(m.query);
  m.reloj.ahora = T0;
  await m.op('tomarTurno', {fuente: 'gestalt', dueno: D, ms: 335 * MIN});
  const vence = async () => (await m.query(`SELECT vence FROM ${cat.TABLA_TURNOS} WHERE fuente='gestalt'`))[0].vence;
  assert.equal(await vence(), T0 + 90 * MIN, 'aunque pida más, dura 90 minutos');
  m.reloj.ahora = T0 + 60 * MIN;
  assert.equal((await m.op('latido', {fuente: 'gestalt', dueno: D})).resultado, true);
  assert.equal(await vence(), T0 + 150 * MIN, 'la señal de vida lo estira');
  // Si el lector muere, a los 90 minutos de su última señal lo toma el arranque siguiente.
  m.reloj.ahora = T0 + 151 * MIN;
  assert.equal((await m.op('tomarTurno', {fuente: 'gestalt', dueno: 'servidor-gestalt-b2', ms: 30 * MIN})).resultado, true);
  // El lector de GitHub (base directa) no cambia: su señal de vida no toca el vencimiento.
  await cat.tomarTurno(m.query, 'sanz', 'github-1-sanz', 30 * MIN, T0);
  await cat.latido(m.query, 'sanz', 'github-1-sanz', T0 + 10 * MIN);
  assert.equal((await m.query(`SELECT vence FROM ${cat.TABLA_TURNOS} WHERE fuente='sanz'`))[0].vence, T0 + 30 * MIN);
  const duenos = [];
  for (const arranque of ['a1', 'b2']) await servicio({tiendas: ['gestalt'], catalogo: {}, arranque, correr: async ({dueno}) => { duenos.push(dueno); return {corte: 'al_dia'}; }, ahora: () => vuelta(undefined, T0).inicio, esperar: async () => {}, log: () => {}, seguir: (() => { let n = 0; return () => n++ < 1; })()});
  assert.deepEqual(duenos, ['servidor-gestalt-a1', 'servidor-gestalt-b2']);
});

test('las vueltas salen del reloj: un reinicio retoma la misma vuelta y nunca arranca una de más', () => {
  assert.deepEqual(RITMO, {ES: {minutos: 80, cada_min: 360}, AR: {minutos: 25, cada_min: 480}}, 'el mismo ritmo que tienen en GitHub');
  const a = vuelta(undefined, T0 + 10 * MIN), b = vuelta(undefined, T0 + 200 * MIN);
  assert.deepEqual(a, b, 'misma vuelta antes y después del reinicio');
  assert.equal(a.fin - a.inicio, 80 * MIN); assert.equal(a.proxima - a.inicio, 360 * MIN);
  const ar = vuelta('AR', T0);
  assert.equal(ar.fin - ar.inicio, 25 * MIN); assert.equal(ar.proxima - ar.inicio, 480 * MIN);
  assert.equal(vuelta('AR', T0, 4 * MIN).inicio - vuelta('AR', T0 + 4 * MIN).inicio, 4 * MIN, 'cada tienda arranca corrida');
});
test('nunca leen más de tres argentinas a la vez, ni al dar la vuelta', () => {
  const ar = EN_SERVIDOR.map((id, i) => [id, i]).filter(([id]) => FUENTES[id].pais === 'AR');
  for (let m = 0; m < 960; m++) {
    const leyendo = ar.filter(([, i]) => T0 + m * MIN < vuelta('AR', T0 + m * MIN, i * SEPARACION_MIN * MIN).fin);
    assert.ok(leyendo.length <= 3, `minuto ${m}: ${leyendo.length}`);
  }
});
test('el servicio lee una vez por vuelta con el tiempo que queda, y espera fuera de la ventana', async () => {
  let reloj = vuelta(undefined, T0).inicio + 60 * MIN; const corridas = [], esperas = [];
  const esperar = async ms => { esperas.push(Math.round(ms / MIN)); reloj += ms; };
  const correrFalso = async ({id, minutos, dueno}) => { corridas.push([id, minutos, dueno]); reloj += 2 * MIN; if (corridas.length === 2) throw Object.assign(new Error('x'), {code: 'acceso_503_apagado'}); return {corte: 'al_dia'}; };
  const logs = [];
  const fin = await atenderTienda({id: 'gestalt', catalogo: {}, dueno: 'servidor-gestalt', ahora: () => reloj, esperar, correr: correrFalso, log: l => logs.push(l), seguir: () => corridas.length < 3});
  assert.equal(fin, 'fin');
  assert.deepEqual(corridas.map(c => c[1]), [20, 80, 80], 'arrancó tarde: sólo los 20 minutos que quedaban de esa vuelta');
  assert.deepEqual(esperas, [298, 358, 358], 'después de cada lectura espera hasta la vuelta siguiente');
  assert.match(logs.join(''), /fallo_acceso_503_apagado/, 'un fallo queda anotado y el servicio sigue');
  // Fuera de la ventana de lectura no lee: espera a la vuelta siguiente.
  reloj = vuelta(undefined, T0).inicio + 85 * MIN; corridas.length = 0; esperas.length = 0; let vueltas = 0;
  await atenderTienda({id: 'gestalt', catalogo: {}, dueno: 'd', ahora: () => reloj, esperar, correr: correrFalso, log: () => {}, seguir: () => vueltas++ < 1});
  assert.deepEqual([corridas.length, esperas], [0, [275]]);
});

test('una tienda colgada termina el servicio entero, suelta los turnos y el arranque siguiente retoma todas', async t => {
  const m = mundo(t, {mudadas: ['gestalt', 'sanz']}); await cat.preparar(m.query);
  const inicio = vuelta(undefined, T0).inicio + 10 * MIN; m.reloj.ahora = inicio; // diez minutos adentro de la ventana de las dos tiendas
  const logs = [], vueltas = {gestalt: 0, sanz: 0};
  const base = {tiendas: ['gestalt', 'sanz'], catalogo: m.remoto(), log: l => logs.push(l), ahora: () => inicio, esperar: async () => { await new Promise(r => setImmediate(r)); }};
  // Primer arranque: gestalt toma el turno y no termina nunca; sanz lee y sigue dando vueltas.
  const fin = await servicio({...base, arranque: 'a1',
    correr: async ({id, catalogo, dueno}) => { await catalogo.tomarTurno(null, id, dueno, 90 * MIN); vueltas[id]++; return id === 'gestalt' ? new Promise(() => {}) : {corte: 'tiempo'}; },
    // El tiempo máximo de gestalt se cumple cuando sanz ya dio tres vueltas.
    alVencer: (_ms, f) => { let vivo = true; (async () => { while (vivo && vueltas.sanz < 3) await new Promise(r => setImmediate(r)); if (vivo && vueltas.gestalt) f(); })(); return () => { vivo = false; }; }});
  assert.equal(fin, 'colgada', 'no se queda esperando a la otra tienda');
  assert.match(logs.join('\n'), /"librerias_servidor":"colgada","tienda":"gestalt"/);
  const turnos = Object.fromEntries((await cat.turnos(m.query)).map(r => [r.fuente, [r.vence <= inicio, r.ultimo?.corte]]));
  assert.deepEqual(turnos, {gestalt: [true, 'colgada'], sanz: [true, 'reinicio']}, 'los dos turnos quedan libres');
  assert.equal((await acceso.estado(m.query, inicio + MIN, ['gestalt']))[0].estado, 'corte_malo', 'la señal de vida lo muestra');
  // Arranque siguiente (otro nombre), un minuto después: toma los dos turnos enseguida, sin esperar a que venzan.
  // Se mira la primera toma de cada tienda: cuál da más vueltas antes de parar depende de la máquina.
  const tomados = new Map(); let ya; const lasDos = new Promise(r => { ya = r; }); m.reloj.ahora = inicio + MIN;
  const fin2 = await servicio({...base, ahora: () => inicio + MIN, arranque: 'b2', correr: async ({id, catalogo, dueno}) => { const mio = await catalogo.tomarTurno(null, id, dueno, 90 * MIN); if (!tomados.has(id)) tomados.set(id, mio); if (tomados.size === 2) ya(); return {corte: 'al_dia'}; }, parar: lasDos});
  assert.equal(fin2, 'parado', 'systemd pidió parar');
  assert.deepEqual([...tomados].sort(), [['gestalt', true], ['sanz', true]]);
  // Al parar ordenado también suelta los turnos.
  assert.ok((await cat.turnos(m.query)).every(r => r.vence <= inicio + MIN && r.ultimo?.corte === 'reinicio'));
  assert.match(leerArchivo('scripts/librerias/servidor.mjs'), /process\.exit\(fin === 'colgada' \? 1 : 0\)/);
  assert.match(leerArchivo('servidor/systemd/vintage-librerias.service'), /Restart=always[\s\S]*TimeoutStopSec=45/);
});

test('señal de vida: sólo da verde si el servidor leyó bien cada tienda mudada, y no publica el detalle', async t => {
  const m = mundo(t), D = 'servidor-gestalt-a1'; await cat.preparar(m.query);
  const de = async (ahora, mudadas = ['gestalt']) => (await acceso.estado(m.query, ahora, mudadas))[0].estado;
  const verde = async (ahora, mudadas = ['gestalt'], esperadas = null) => (await acceso.salud(m.query, ahora, mudadas, esperadas)).status === 200;
  // Sin tiendas mudadas no hay nada que vigilar... salvo que el monitor esperara alguna.
  assert.deepEqual(await acceso.salud(m.query, T0, []), {status: 200, json: {ok: true, mudadas: 0, con_problema: 0}});
  assert.deepEqual(await acceso.salud(m.query, T0, [], ['gestalt']), {status: 503, json: {ok: false, mudadas: 0, con_problema: 1}});
  assert.equal(await de(T0), 'sin_senal'); assert.equal(await verde(T0), false);
  // El caso de la revisión: el último turno fue de GitHub y la web lo cortó con cero lecturas. Antes daba verde.
  await cat.tomarTurno(m.query, 'gestalt', 'github-123-gestalt', 30 * MIN, T0);
  await cat.soltarTurno(m.query, 'gestalt', 'github-123-gestalt', {corte: 'robots_403', leidas: 0, ilegibles: 0}, T0 + MIN);
  assert.equal(await de(T0 + 60 * MIN), 'lee_otro'); assert.equal(await verde(T0 + 60 * MIN), false);
  // El servidor leyendo ahora: bien.
  await cat.tomarTurno(m.query, 'gestalt', D, 90 * MIN, T0 + 2 * MIN);
  assert.equal(await de(T0 + 30 * MIN), 'leyendo'); assert.equal(await verde(T0 + 30 * MIN), true);
  // Murió sin cerrar: el turno venció y no hay resumen de esa lectura (el de la anterior se borró al tomar el turno).
  assert.equal(await de(T0 + 100 * MIN), 'sin_cerrar'); assert.equal(await verde(T0 + 100 * MIN), false);
  // Terminó bien, también con cero pendientes; pasada una vuelta y una hora sin otra lectura, está atrasada.
  const cierra = async (corte, cuando) => { await cat.tomarTurno(m.query, 'gestalt', D, 90 * MIN, cuando - MIN); await cat.soltarTurno(m.query, 'gestalt', D, {corte, leidas: 0, ilegibles: 0}, cuando); };
  await cierra('al_dia', T0 + 200 * MIN);
  assert.equal(await de(T0 + 201 * MIN), 'bien'); assert.equal(await verde(T0 + 201 * MIN), true);
  assert.equal(await de(T0 + (200 + 420) * MIN), 'bien', 'España: 6 horas de vuelta más una de margen');
  assert.equal(await de(T0 + (200 + 421) * MIN), 'atrasada');
  // La web cortó, o el servicio falló: problema aunque la señal sea reciente.
  for (const corte of ['la_web_dijo_403', 'robots_403', 'cinco_fallas_seguidas', 'colgada', 'turno_perdido']) { await cierra(corte, T0 + 700 * MIN); assert.equal(await de(T0 + 701 * MIN), 'corte_malo', corte); }
  await cierra('tiempo', T0 + 800 * MIN);
  // Dos tiendas: una mal alcanza para avisar. La señal pública no nombra tiendas ni da minutos; el detalle, con llave.
  const dos = await acceso.salud(m.query, T0 + 801 * MIN, ['gestalt', 'paidos']);
  assert.deepEqual(dos, {status: 503, json: {ok: false, mudadas: 2, con_problema: 1}});
  m.reloj.ahora = T0 + 801 * MIN;
  const publica = await acceso.responder(new Request('https://acceso.test/salud?esperadas=gestalt,sanz'), m.env, {mudadas: ['gestalt'], ahora: T0 + 801 * MIN});
  assert.deepEqual([publica.status, await publica.json()], [503, {ok: false, mudadas: 1, con_problema: 1}], 'esperaba sanz y no está mudada');
  assert.equal((await acceso.responder(new Request('https://acceso.test/salud?esperadas=gestalt'), m.env, {mudadas: ['gestalt'], ahora: T0 + 801 * MIN})).status, 200);
  const detalle = (await m.op('estado', {})).resultado;
  assert.deepEqual(detalle, [{fuente: 'gestalt', minutos_sin_senal: 1, corte: 'tiempo', leidas: 0, estado: 'bien', bien: true}]);
  assert.equal((await m.op('estado', {}, {token: 'otra'})).status, 401);
  // Sin base, no hay verde.
  assert.equal((await acceso.salud(async () => { throw new Error('caida'); }, T0, ['gestalt'])).status, 503);
});

test('vuelta atrás y separación: GitHub saltea sólo lo mudado, y el servidor no recibe la clave de la base', () => {
  for (const w of ['librerias-lectura.yml', 'librerias-lectura-ar.yml']) assert.match(leerArchivo('.github/workflows/' + w), /leer\.mjs "\$\{\{ matrix\.fuente \}\}" --minutos="\$MINUTOS" --donde=github/);
  assert.match(leerArchivo('scripts/librerias/leer.mjs'), /--donde=github'\) && EN_SERVIDOR\.includes\(id\)/);
  for (const f of ['scripts/librerias/servidor.mjs', 'scripts/librerias/catalogo-remoto.mjs', 'servidor/systemd/vintage-librerias.service', 'servidor/librerias.secret.example'])
    assert.doesNotMatch(leerArchivo(f), /CLOUDFLARE_|d1Client|SBS_|MELI|RESEND/, f + ' no nombra claves amplias');
  const toml = leerArchivo('worker-librerias/wrangler.toml');
  assert.doesNotMatch(toml, /\[vars\]|TOKEN *=|AVISO_URL *=/, 'el acceso no tiene llaves escritas');
  const w = leerArchivo('worker-librerias/index.js');
  assert.doesNotMatch(w, /api\.mercadolibre|(await|return|=) fetch\(|env\.(?!DB\b|LIBRERIAS_TOKEN\b|LIBRERIAS_AVISO_URL\b)/, 'el acceso usa la base, su llave y la dirección del monitor; a internet sale sólo ese aviso');
  assert.equal(w.match(/\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|CREATE)\b/g), null, 'el acceso no tiene consultas propias: usa las del catálogo');
  const servicioSd = leerArchivo('servidor/systemd/vintage-librerias.service');
  assert.match(servicioSd, /^ConditionPathExists=\/etc\/vintage\/librerias-encendido$/m, 'nace apagado');
  assert.match(servicioSd, /^User=librerias$/m, 'el lector no comparte usuario con los publicadores'); assert.match(servicioSd, /^RuntimeMaxSec=/m);
});

test('arranque del servidor y scripts de Windows: sigue la versión aprobada, nace apagado y la llave nunca se muestra', () => {
  const arranque = leerArchivo('servidor/arranque.yml');
  assert.match(arranque, /^ssh_pwauth: false$/m);
  assert.match(arranque, /git clone -q --depth=1 --branch servidor-aprobado /, 'no sigue main');
  assert.doesNotMatch(arranque, /ufw allow|http\.server|librerias-encendido|sbs-encendido|vintage-librerias|vintage-sbs/, 'no abre puertos ni enciende lectores o publicadores');
  for (const f of ['1-llave-ssh.ps1', '2-llave-librerias.ps1', '3-estado.ps1', '4-claves-publicadores.ps1']) {
    const ps = leerArchivo('servidor/windows/' + f);
    // Windows PowerShell 5 lee el archivo sin acentos seguros: fuera de los comentarios, solo letras simples.
    for (const l of ps.split('\n')) if (!/^\s*#/.test(l)) assert.doesNotMatch(l, /[^\x00-\x7F]/, f + ': ' + l);
    assert.doesNotMatch(ps, /\b(Write-Host|Write-Output|echo)[^\n]*\$llave\b(?!Ssh)/, f + ' no muestra la llave');
  }
  const carga = leerArchivo('servidor/windows/2-llave-librerias.ps1');
  assert.doesNotMatch(carga, /& npx|\*> \$null/, 'wrangler corre dentro de cmd: PowerShell 5 toma sus avisos como falla');
  assert.match(arranque, /chpasswd:\n  expire: false/);
  assert.match(arranque, /chage -d /, 'sin contraseña vencida al reinstalar');
  assert.match(carga, /RandomNumberGenerator/, 'la llave sale del generador seguro');
  assert.doesNotMatch(carga, /Set-Content|Out-File|Set-Clipboard|Add-Content/, 'la llave no se guarda en la computadora');
  assert.match(carga, /\$llave \| & cmd \/d \/c "\$wrangler secret put LIBRERIAS_TOKEN/, 'a Cloudflare va por la entrada del comando, no como argumento');
  assert.doesNotMatch(leerArchivo('servidor/windows/3-estado.ps1'), /cat [^\n]*secret|LIBRERIAS_TOKEN=\$|printenv|systemctl (start|stop|enable|restart)/, 'el estado solo mira');
});

test('seguir la versión aprobada: si la instalación falla, no se da por instalada, vuelve a la anterior y reintenta', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'version-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const git = (donde, ...a) => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba@example.invalid', '-c', 'commit.gpgsign=false', ...a], {cwd: donde, encoding: 'utf8'}).trim();
  const origen = path.join(dir, 'origen'), repo = path.join(dir, 'repo'), bin = path.join(dir, 'bin'), marca = path.join(dir, 'estado', 'instalada'), registro = path.join(dir, 'registro');
  fs.mkdirSync(path.join(origen, 'servidor'), {recursive: true}); fs.mkdirSync(bin);
  // Un instalador de mentira: anota que corrió y falla si existe el archivo "romper".
  const instalador = v => `echo "instala ${v}" >> "${registro}"\n[ ! -e "${path.join(dir, 'romper')}" ] || exit 7\n`;
  const publicar = v => { fs.writeFileSync(path.join(origen, 'servidor', 'instalar.sh'), instalador(v)); git(origen, 'add', '-A'); git(origen, 'commit', '-q', '-m', v); return git(origen, 'rev-parse', 'HEAD'); };
  git(origen, 'init', '-q', '-b', 'servidor-aprobado');
  const v1 = publicar('v1');
  git(dir, 'clone', '-q', '--branch', 'servidor-aprobado', 'file://' + origen, repo);
  fs.writeFileSync(path.join(bin, 'systemctl'), `#!/bin/bash\necho "systemctl $*" >> "${registro}"\n[ "$1" != is-active ] || { echo inactive; exit 3; }\n`, {mode: 0o755});
  const correr = () => spawnSync('bash', [new URL('../../servidor/seguir-version.sh', import.meta.url).pathname], {encoding: 'utf8', env: {...process.env, PATH: bin + ':' + process.env.PATH, VINTAGE_REPO_SERVIDOR: repo, VINTAGE_VERSION_ARCHIVO: path.join(dir, 'no-existe'), VINTAGE_VERSION_LOCK: path.join(dir, 'candado'), VINTAGE_VERSION_MARCA: marca, VINTAGE_EJECUTABLES: path.join(dir, 'guiones'), VINTAGE_UNIDADES: path.join(dir, 'unidades'), VINTAGE_ETC: path.join(dir, 'etc')}});
  const leido = () => fs.existsSync(registro) ? fs.readFileSync(registro, 'utf8').trim().split('\n') : [];
  const instalada = () => fs.existsSync(marca) ? fs.readFileSync(marca, 'utf8').trim() : null;
  // Primera vez: instala y anota. Segunda, sin cambios: no hace nada.
  assert.equal(correr().status, 0); assert.equal(instalada(), v1);
  // Antes de instalar mira si el lector corre, para dejarlo igual si hay que volver atrás.
  assert.deepEqual(leido(), ['systemctl is-active vintage-librerias.service', 'instala v1', 'systemctl try-restart vintage-librerias.service']);
  assert.equal(correr().status, 0); assert.equal(leido().length, 3, 'sin versión nueva no reinstala');
  // Versión nueva cuya instalación falla: no se anota, el código vuelve a v1 y no se reinicia el lector.
  const v2 = publicar('v2'); fs.writeFileSync(path.join(dir, 'romper'), '');
  const falla = correr();
  assert.equal(falla.status, 1); assert.match(falla.stdout, /La instalación falló/);
  assert.equal(instalada(), v1); assert.equal(git(repo, 'rev-parse', 'HEAD'), v1);
  // Además repone los guiones y unidades de antes, recarga systemd y mira si el lector quedó corriendo con el código nuevo
  // (acá no corre: no hay nada que reiniciar). Ver functions/__tests__/servidor-vuelta-atras*.test.js.
  assert.deepEqual(leido().slice(3), ['systemctl is-active vintage-librerias.service', 'instala v2', 'systemctl daemon-reload', 'systemctl is-active vintage-librerias.service']);
  // A la hora siguiente se intenta de nuevo (antes veía "ya estoy en esa versión" y salía sin reparar).
  assert.equal(correr().status, 1); assert.deepEqual(leido().slice(3), [...['systemctl is-active vintage-librerias.service', 'instala v2', 'systemctl daemon-reload', 'systemctl is-active vintage-librerias.service'], ...['systemctl is-active vintage-librerias.service', 'instala v2', 'systemctl daemon-reload', 'systemctl is-active vintage-librerias.service']]);
  fs.rmSync(path.join(dir, 'romper'));
  assert.equal(correr().status, 0);
  assert.equal(instalada(), v2); assert.equal(git(repo, 'rev-parse', 'HEAD'), v2);
  assert.deepEqual(leido().slice(11), ['systemctl is-active vintage-librerias.service', 'instala v2', 'systemctl try-restart vintage-librerias.service']);
});

test('aviso automático: manda bien o falla según la señal de vida, y sin dirección cargada no manda nada', async t => {
  const m = mundo(t), D = 'servidor-gestalt-a1', mandados = [], URL_AVISO = 'https://hc-ping.com/ficticio'; await cat.preparar(m.query);
  const avisar = (ahora, env = {...m.env, LIBRERIAS_AVISO_URL: URL_AVISO}) => acceso.avisar(env, {ahora, mudadas: ['gestalt'], avisador: async (e, tipo) => { mandados.push([e.SYNC_HEALTHCHECK_URL, tipo]); return {sent: true}; }});
  assert.deepEqual(await avisar(T0, m.env), {sent: false, reason: 'not-configured'});
  await avisar(T0); // mudada y sin señal
  await cat.tomarTurno(m.query, 'gestalt', D, 90 * MIN, T0);
  await avisar(T0 + MIN); // leyendo
  await cat.soltarTurno(m.query, 'gestalt', D, {corte: 'la_web_dijo_403', leidas: 0, ilegibles: 0}, T0 + 2 * MIN);
  await avisar(T0 + 3 * MIN); // la web la cortó
  assert.deepEqual(mandados, [[URL_AVISO, 'fail'], [URL_AVISO, 'success'], [URL_AVISO, 'fail']]);
  assert.match(leerArchivo('worker-librerias/wrangler.toml'), /crons = \["\*\/15 \* \* \* \*"\]/);
});
