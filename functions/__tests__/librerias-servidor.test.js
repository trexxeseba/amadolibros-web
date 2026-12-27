// Mudanza de librerías al servidor: el servidor lee por un acceso limitado (sin la clave de la base), una sola
// lectura por tienda corra donde corra, vueltas que sobreviven a un reinicio y vuelta atrás a GitHub.
// Todo contra una base simulada: no toca datos reales ni sale a internet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import * as cat from '../../scripts/librerias/catalogo.mjs';
import {FUENTES} from '../../scripts/librerias/fuentes.mjs';
import {EN_SERVIDOR} from '../../scripts/librerias/corre-en.mjs';
import {correr} from '../../scripts/librerias/leer.mjs';
import {catalogoRemoto} from '../../scripts/librerias/catalogo-remoto.mjs';
import {RITMO, vuelta, atenderTienda, servicio} from '../../scripts/librerias/servidor.mjs';
import * as acceso from '../../worker-librerias/index.js';

const leerArchivo = f => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const LLAVE = 'k'.repeat(64), T0 = Date.parse('2026-12-27T12:00:00Z'), MIN = 60000;
function mundo(t, {llave = LLAVE} = {}) {
  const db = openDatabase(':memory:'); t.after(() => db.close());
  const query = async (sql, params = []) => (await db.prepare(sql).bind(...params).all()).results ?? [];
  const env = {DB: db, LIBRERIAS_TOKEN: llave};
  const pedidos = [];
  // El "internet" entre el servidor y Cloudflare: cada pedido pasa por el Worker de verdad.
  const fetcher = async (url, init) => { pedidos.push(JSON.parse(init.body).op); return acceso.default.fetch(new Request(url, init), env); };
  const remoto = (token = LLAVE) => catalogoRemoto({url: 'https://acceso.test', token, fetcher, esperar: async () => {}});
  const op = async (nombre, args, {token = LLAVE, mudadas = null} = {}) => {
    const r = await acceso.default.fetch(new Request('https://acceso.test/op', {method: 'POST', headers: {authorization: 'Bearer ' + token}, body: JSON.stringify({op: nombre, args})}), env);
    return {status: r.status, ...(await r.json())};
  };
  return {db, query, env, pedidos, remoto, op};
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
  // Sin turno pedido (dueno null) para probar sólo el guardado: el turno tiene su prueba aparte.
  const r = await correr({id: 'gestalt', catalogo: m.remoto(), leer: w.leer, esperar: async ms => { reloj += ms; }, minutos: 30, max: 3, ahora: () => reloj, log: () => {}});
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
  const m = mundo(t);
  await m.op('preparar', {});
  assert.deepEqual(Object.keys(acceso.OPERACIONES).sort(), ['guardarFicha', 'guardarUrls', 'hayQueDescubrir', 'latido', 'preparar', 'proximas', 'resumen', 'soltarTurno', 'tomarTurno']);
  const rechaza = async (op, args, error) => { const r = await m.op(op, args); assert.equal(r.ok, false, op); assert.equal(r.error, error); };
  await rechaza('query', {sql: 'SELECT * FROM orders'}, 'operacion_desconocida');
  await rechaza('__proto__', {}, 'operacion_desconocida');
  await rechaza('resumen', {fuente: 'orders'}, 'fuente_desconocida');
  await rechaza('resumen', {fuente: "gestalt' OR 1=1 --"}, 'fuente_desconocida');
  await rechaza('guardarUrls', {fuente: 'gestalt', urls: [{url: 'https://otra-web.com/libro/x_1'}]}, 'url_de_otra_web');
  await rechaza('guardarUrls', {fuente: 'gestalt', urls: [{url: `https://${FUENTES.sanz.host}/libro/x_1`}]}, 'url_de_otra_web');
  await rechaza('guardarUrls', {fuente: 'gestalt', urls: [{url: `http://${FUENTES.gestalt.host}/libro/x_1`}]}, 'url_de_otra_web');
  await rechaza('guardarUrls', {fuente: 'gestalt', urls: Array.from({length: 501}, (_, i) => ({url: `https://${FUENTES.gestalt.host}/libro/x_${i}`}))}, 'demasiadas_urls');
  await rechaza('guardarFicha', {url: 'https://otra-web.com/a', ficha: {estado: 'sin_ficha'}}, 'url_de_otra_web');
  await rechaza('guardarFicha', {url: `https://${FUENTES.gestalt.host}/libro/x_1`, ficha: {estado: 'publicado'}}, 'estado_invalido');
  await rechaza('guardarFicha', {url: `https://${FUENTES.gestalt.host}/libro/x_1`, ficha: {isbn: '9788400000001', titulo: {x: 1}}}, 'ficha_invalida');
  await rechaza('latido', {fuente: 'gestalt', dueno: 'Con Espacios; DROP'}, 'dueno_invalido');
  // Lo que no es una columna de la ficha se descarta, y el texto largo se corta.
  const u = `https://${FUENTES.gestalt.host}/libro/x_1`;
  await m.op('guardarUrls', {fuente: 'gestalt', urls: [{url: u, lastmod: '2026-12-01'}]});
  assert.equal((await m.op('guardarFicha', {url: u, ficha: {isbn: '9788400000001', titulo: 'T'.repeat(5000), estado_ml: 'x', fuente: 'sanz', disponible: 1}})).ok, true);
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
test('el acceso sólo da turno al servidor para las tiendas mudadas; hoy no hay ninguna', async t => {
  const m = mundo(t); await m.op('preparar', {});
  assert.deepEqual(EN_SERVIDOR, [], 'la mudanza arranca apagada: se pasa una tienda por PR');
  for (const fuente of Object.keys(FUENTES)) assert.equal((await m.op('tomarTurno', {fuente, dueno: 'servidor-' + fuente, ms: 30 * MIN})).resultado, false);
  assert.equal(await servicio({catalogo: m.remoto(), log: () => {}}), 'sin_tiendas');
});

test('las vueltas salen del reloj: un reinicio retoma la misma vuelta y nunca arranca una de más', () => {
  assert.deepEqual(RITMO, {ES: {minutos: 320, cada_min: 360}, AR: {minutos: 100, cada_min: 480}}, 'el ritmo que tenían en GitHub antes de acortarlo');
  const a = vuelta(undefined, T0 + 10 * MIN), b = vuelta(undefined, T0 + 200 * MIN);
  assert.deepEqual(a, b, 'misma vuelta antes y después del reinicio');
  assert.equal(a.fin - a.inicio, 320 * MIN); assert.equal(a.proxima - a.inicio, 360 * MIN);
  const ar = vuelta('AR', T0);
  assert.equal(ar.fin - ar.inicio, 100 * MIN); assert.equal(ar.proxima - ar.inicio, 480 * MIN);
  assert.equal(vuelta('AR', T0, 4 * MIN).inicio - vuelta('AR', T0 + 4 * MIN).inicio, 4 * MIN, 'cada tienda arranca corrida');
});
test('el servicio lee una vez por vuelta con el tiempo que queda, y espera fuera de la ventana', async () => {
  let reloj = vuelta(undefined, T0).inicio + 300 * MIN; const corridas = [], esperas = [];
  const esperar = async ms => { esperas.push(Math.round(ms / MIN)); reloj += ms; };
  const correrFalso = async ({id, minutos, dueno}) => { corridas.push([id, minutos, dueno]); reloj += 2 * MIN; if (corridas.length === 2) throw Object.assign(new Error('x'), {code: 'acceso_503_apagado'}); return {corte: 'al_dia'}; };
  const logs = [];
  const fin = await atenderTienda({id: 'gestalt', catalogo: {}, dueno: 'servidor-gestalt', ahora: () => reloj, esperar, correr: correrFalso, log: l => logs.push(l), seguir: () => corridas.length < 3});
  assert.equal(fin, 'fin');
  assert.deepEqual(corridas.map(c => c[1]), [20, 320, 320], 'arrancó tarde: sólo los 20 minutos que quedaban de esa vuelta');
  assert.deepEqual(esperas, [58, 358, 358], 'después de cada lectura espera hasta la vuelta siguiente');
  assert.match(logs.join(''), /fallo_acceso_503_apagado/, 'un fallo queda anotado y el servicio sigue');
  // Fuera de la ventana de lectura no lee: espera a la vuelta siguiente.
  reloj = vuelta(undefined, T0).inicio + 330 * MIN; corridas.length = 0; esperas.length = 0; let vueltas = 0;
  await atenderTienda({id: 'gestalt', catalogo: {}, dueno: 'd', ahora: () => reloj, esperar, correr: correrFalso, log: () => {}, seguir: () => vueltas++ < 1});
  assert.deepEqual([corridas.length, esperas], [0, [30]]);
});

test('señal de vida: dice qué tienda mudada está callada, sin llave y sin datos de libros', async t => {
  const m = mundo(t); await cat.preparar(m.query);
  assert.deepEqual(await acceso.salud(m.query, T0), {status: 200, json: {mudadas: 0}});
  assert.equal((await acceso.salud(m.query, T0, ['gestalt'])).status, 503, 'mudada y sin ninguna señal');
  await cat.tomarTurno(m.query, 'gestalt', 'servidor-gestalt', MIN, T0);
  const viva = await acceso.salud(m.query, T0 + 60 * MIN, ['gestalt']);
  assert.deepEqual(viva, {status: 200, json: {mudadas: 1, calladas: [], tiendas: [{fuente: 'gestalt', minutos_sin_senal: 60}]}});
  assert.deepEqual((await acceso.salud(m.query, T0 + 541 * MIN, ['gestalt'])).json.calladas, ['gestalt']);
  const r = await acceso.default.fetch(new Request('https://acceso.test/salud'), m.env);
  assert.equal(r.status, 200);
});

test('vuelta atrás y separación: GitHub saltea sólo lo mudado, y el servidor no recibe la clave de la base', () => {
  for (const w of ['librerias-lectura.yml', 'librerias-lectura-ar.yml']) assert.match(leerArchivo('.github/workflows/' + w), /leer\.mjs "\$\{\{ matrix\.fuente \}\}" --minutos="\$MINUTOS" --donde=github/);
  assert.match(leerArchivo('scripts/librerias/leer.mjs'), /--donde=github'\) && EN_SERVIDOR\.includes\(id\)/);
  for (const f of ['scripts/librerias/servidor.mjs', 'scripts/librerias/catalogo-remoto.mjs', 'servidor/systemd/vintage-librerias.service', 'servidor/librerias.secret.example'])
    assert.doesNotMatch(leerArchivo(f), /CLOUDFLARE_|d1Client|SBS_|MELI|RESEND/, f + ' no nombra claves amplias');
  const toml = leerArchivo('worker-librerias/wrangler.toml');
  assert.doesNotMatch(toml, /crons|\[vars\]|TOKEN *=/, 'el acceso no tiene horarios ni llaves escritas');
  const w = leerArchivo('worker-librerias/index.js');
  assert.doesNotMatch(w, /api\.mercadolibre|(await|return|=) fetch\(|env\.(?!DB\b|LIBRERIAS_TOKEN\b)/, 'el acceso no sale a internet ni usa otra cosa que la base y su llave');
  assert.deepEqual(w.match(/\b(SELECT|INSERT|UPDATE|DELETE|DROP)\b[^`]*/g), [`SELECT fuente,latido_at FROM ${'$'}{cat.TABLA_TURNOS}`], 'la única consulta propia es la de la señal de vida');
  const servicioSd = leerArchivo('servidor/systemd/vintage-librerias.service');
  assert.match(servicioSd, /^ConditionPathExists=\/etc\/vintage\/librerias-encendido$/m, 'nace apagado');
  assert.match(servicioSd, /^User=vintage$/m); assert.match(servicioSd, /^RuntimeMaxSec=/m);
});

test('arranque del servidor y scripts de Windows: sigue la versión aprobada, nace apagado y la llave nunca se muestra', () => {
  const arranque = leerArchivo('servidor/arranque.yml');
  assert.match(arranque, /^ssh_pwauth: false$/m);
  assert.match(arranque, /git clone -q --depth=1 --branch servidor-aprobado /, 'no sigue main');
  assert.doesNotMatch(arranque, /ufw allow|http\.server|librerias-encendido|sbs-encendido|vintage-librerias|vintage-sbs/, 'no abre puertos ni enciende lectores o publicadores');
  for (const f of ['1-llave-ssh.ps1', '2-llave-librerias.ps1', '3-estado.ps1']) {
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
  assert.match(carga, /\$llave \| & cmd \/c "\$wrangler secret put LIBRERIAS_TOKEN/, 'a Cloudflare va por la entrada del comando, no como argumento');
  assert.doesNotMatch(leerArchivo('servidor/windows/3-estado.ps1'), /cat [^\n]*secret|LIBRERIAS_TOKEN=\$|printenv|systemctl (start|stop|enable|restart)/, 'el estado solo mira');
});
