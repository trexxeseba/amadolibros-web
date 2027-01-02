// La lista de Hermes en D1 (scripts/vintage-cloud/hermes-lista.mjs) y el turno entre GitHub y el servidor (hermes-turno.mjs).
// Corre el publicador de verdad en un proceso aparte, con D1 y Mercado Libre simulados (helpers/hermes-sin-altas-sim.mjs) y
// libros ficticios. Nada sale a internet: un pedido fuera del simulador queda anotado como fuga y hace fallar la prueba.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {LISTAS_FICTICIAS} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import {CLOUD_STOCK_SCHEMA} from '../../scripts/vintage-cloud/d1.mjs';
import {esquema as esquemaRegistro, reservar, confirmar, RESERVA_MS, PUBLICADOS} from '../../scripts/vintage-cloud/publicados.mjs';
import {LISTA, META, MAX_HORAS, modoLista, esquema, leerFilas, guardarFilas, comparar, soloLectura, subir, traer, racha, escribirEntero, altasSinAnotar} from '../../scripts/vintage-cloud/hermes-lista.mjs';
import {TURNO, PLAZO_MS, preparar, tomar, soltar, pasar, ver} from '../../scripts/vintage-cloud/hermes-turno.mjs';
import {inicioDiaUy, TOPE_ARNOIA, TOPE_DIARIO_COMPARTIDO} from '../../hermes-monitor/lib.mjs';

globalThis.fetch = async () => { throw new Error('la red está prohibida en esta prueba'); };
const RAIZ = fileURLToPath(new URL('../../', import.meta.url)), SIM = fileURLToPath(new URL('./helpers/hermes-sin-altas-sim.mjs', import.meta.url));
const HORA = 3600000, MEDIA_HORA = RESERVA_MS + 60000;
const isbn13 = n => { const s = '97884' + String(n).padStart(7, '0'); return s + (10 - [...s].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10; };
const LIBROS = [1, 2, 3, 4, 5].map(n => ({ean: isbn13(n), titulo: `Libro de prueba ${n}`, autor: 'Autora Ficticia', editorial: 'Editorial de Prueba', precio: 1500 + n, peso_g: 400}));
const DOBLE = {HERMES_LISTA_D1: 'doble'}, D1 = {HERMES_LISTA_D1: 'd1'};
const entrada = (n, extra = {}) => ({item_id: 'MLU8' + String(n).padStart(8, '0'), precio: 1000 + n, ean: isbn13(n), fuente: 'arnoia', fecha: '2026-12-20', ts: Date.UTC(2026, 11, 20), cuenta: 'vintage', ...extra});
const listaDe = (desde, cuantos, extra) => Object.fromEntries(Array.from({length: cuantos}, (_, i) => ['arnoia:' + isbn13(desde + i), entrada(desde + i, extra)]));

function caja(t, lista = {}, libros = LIBROS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-lista-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const c = {dir, db: path.join(dir, 'd1.sqlite'), fichas: path.join(dir, 'fichas.json'), pub: path.join(dir, 'publicadas-vintage.json'), listas: path.join(dir, 'listas.json')};
  fs.writeFileSync(c.fichas, JSON.stringify({libros}));
  fs.writeFileSync(c.pub, JSON.stringify(lista, null, 1));
  fs.writeFileSync(c.listas, JSON.stringify(LISTAS_FICTICIAS));
  const db = new DatabaseSync(c.db);
  db.exec('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,created_at INTEGER,updated_at INTEGER)');
  db.exec(CLOUD_STOCK_SCHEMA);
  db.close();
  return c;
}
const consulta = c => async (sql, params = []) => { const db = new DatabaseSync(c.db); try { db.exec('PRAGMA busy_timeout=5000'); const p = db.prepare(sql); return /^\s*(SELECT|PRAGMA)|RETURNING/i.test(sql) ? p.all(...params) : (p.run(...params), []); } finally { db.close(); } };
const filas = (c, sql, params = []) => { const db = new DatabaseSync(c.db); try { db.exec('PRAGMA busy_timeout=5000'); return db.prepare(sql).all(...params); } catch (e) { if (/no such table/.test(e.message)) return []; throw e; } finally { db.close(); } };
const altas = c => filas(c, 'SELECT id,sku FROM _sim_items ORDER BY id'), isbns = c => altas(c).map(a => a.sku.split('-').pop());
const archivo = c => JSON.parse(fs.readFileSync(c.pub, 'utf8'));
const bitacora = c => filas(c, 'SELECT destino,metodo,ruta,tipo FROM _sim_log ORDER BY n');
const entorno = (c, env) => ({PATH: process.env.PATH, SIM_DB: c.db, IP_RISK_LISTS_FILE: c.listas, EN_RIESGO_MAILS: 'off', CLOUDFLARE_ACCOUNT_ID: 'cuenta-ficticia', CLOUDFLARE_API_TOKEN: 'clave-ficticia', GITHUB_RUN_ID: 'prueba', ...env});
const argumentos = (c, max, pub = c.pub) => ['--experimental-sqlite', '--import', SIM, 'hermes-monitor/publicar.mjs', c.fichas, pub, '--fuente=arnoia', '--real', `--max=${max}`];
const sinFugas = c => assert.deepEqual(bitacora(c).filter(x => x.destino === 'fuga' || x.tipo === 'escritura_no_simulada'), [], 'hubo un pedido de red fuera del simulador');
function correr(c, {env = {}, max = 3, fugas = false} = {}) {
  const r = spawnSync(process.execPath, argumentos(c, max), {cwd: RAIZ, encoding: 'utf8', timeout: 120000, env: entorno(c, env)});
  if (!fugas) sinFugas(c);
  return {...r, salida: r.stdout + r.stderr};
}
const correrSuelto = (c, {env = {}, max = 3, pub} = {}) => new Promise(listo => {
  const p = spawn(process.execPath, argumentos(c, max, pub), {cwd: RAIZ, env: entorno(c, env)});
  let salida = ''; p.stdout.on('data', d => salida += d); p.stderr.on('data', d => salida += d);
  p.on('close', status => listo({status, salida}));
});
const cli = (c, guion, ...args) => { const r = spawnSync(process.execPath, ['--experimental-sqlite', '--import', SIM, `scripts/vintage-cloud/${guion}.mjs`, ...args], {cwd: RAIZ, encoding: 'utf8', env: entorno(c, {})}); return {...r, dato: JSON.parse(r.stdout.trim().split('\n').pop() || 'null')}; };
const enD1 = async c => Object.fromEntries(await leerFilas(consulta(c)));

test('apagada: D1 no se entera y la lista sale igual que siempre; un valor mal escrito corta', t => {
  for (const v of [undefined, '', 'off', ' OFF ']) assert.equal(modoLista({HERMES_LISTA_D1: v}), 'off');
  const c = caja(t), r = correr(c);
  assert.equal(r.status, 0, r.salida);
  assert.equal(altas(c).length, 3);
  assert.equal(filas(c, "SELECT name FROM sqlite_master WHERE name LIKE 'hermes_%'").length, 0, 'no creó ninguna tabla nueva');
  assert.equal(bitacora(c).filter(x => x.destino === 'd1' && /hermes_/.test(x.ruta) && x.metodo !== 'POST').length, 0);
  const d = caja(t), mal = correr(d, {env: {HERMES_LISTA_D1: 'si'}});
  assert.notEqual(mal.status, 0);
  assert.match(mal.salida, /hermes_lista_modo_desconocido/);
  assert.deepEqual(altas(d), []);
});

test('etapa 1: la carga inicial pasa todo, se puede cortar y repetir, y no da por buena una a medias', async t => {
  const lista = {...listaDe(1000, 180), ['arnoia:' + isbn13(5000)]: {sin_catalogo: true, fecha: '2026-12-20'}, MLU900001: entrada(6000), ['arnoia:' + isbn13(5001)]: {omitido: 'riesgo_pi_copia', cerrada: 'MLU1', fecha: '2026-12-20'}};
  const c = caja(t, lista), q = consulta(c);
  await esquemaRegistro(q);
  let n = 0;
  const cortada = async (sql, p) => { if (sql.startsWith(`INSERT INTO ${LISTA}`) && ++n > 3) throw Object.assign(new Error('x'), {code: 'cloudflare_transporte'}); return q(sql, p); };
  await assert.rejects(subir({query: cortada, lista}));
  assert.ok((await leerFilas(q)).size > 0 && (await leerFilas(q)).size < 183, 'quedó a medias');
  await assert.rejects(traer({query: q}), {code: 'lista_d1_sin_carga'}, 'una carga a medias no sirve para publicar');
  const r = await subir({query: q, lista});
  assert.equal(r.en_github, 183);
  assert.deepEqual(await enD1(c), lista);
  assert.equal((await comparar({query: q, lista})).coinciden, true);
  assert.equal((await subir({query: q, lista})).subidas, 0, 'repetirla no escribe nada');
  await assert.rejects(subir({query: q, lista: {}}), {code: 'lista_github_vacia'});
  assert.equal((await leerFilas(q)).size, 183, 'una lista vacía de GitHub no borra D1');
});

test('etapa 1: Hermes escribe en los dos lados y el comparador, que sólo lee, dice que coinciden', async t => {
  const c = caja(t, listaDe(1000, 40)), historial = path.join(c.dir, 'h.json');
  assert.equal(cli(c, 'hermes-lista', 'subir', c.pub).status, 0);
  assert.equal(correr(c, {env: DOBLE}).status, 0);
  assert.equal(altas(c).length, 3);
  const antes = fs.readFileSync(c.db), r = cli(c, 'hermes-lista', 'comparar', c.pub, historial);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual([r.dato.hermes_lista.coinciden, r.dato.hermes_lista.en_github, r.dato.hermes_lista.en_d1, r.dato.hermes_lista.publicadas_d1], [true, 43, 43, 43]);
  assert.doesNotMatch(r.stdout, /MLU\d|97884/, 'en la salida van sólo conteos');
  assert.equal(filas(c, `SELECT COUNT(*) n FROM ${LISTA}`)[0].n, 43);
  assert.ok(antes.length > 0);
  assert.equal(JSON.parse(fs.readFileSync(historial)).length, 1);
  const solo = soloLectura(async () => []);
  for (const sql of [`INSERT INTO ${LISTA} VALUES(1)`, `DELETE FROM ${LISTA}`, 'SELECT 1; DROP TABLE x', 'UPDATE x SET y=1']) assert.throws(() => solo(sql), {code: 'solo_lectura'});
});

test('etapa 1: si D1 falla sólo para la lista, manda GitHub: se publica igual, el comparador lo marca y la corrida siguiente lo repara', async t => {
  const c = caja(t, listaDe(1000, 5)), q = consulta(c);
  cli(c, 'hermes-lista', 'subir', c.pub);
  const r = correr(c, {env: {...DOBLE, SIM_D1_FALLA: `INSERT INTO ${LISTA}\\(`}});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, /sigue mandando la de GitHub/);
  assert.equal(altas(c).length, 3);
  const dif = cli(c, 'hermes-lista', 'comparar', c.pub);
  assert.equal(dif.status, 1);
  assert.deepEqual([dif.dato.hermes_lista.coinciden, dif.dato.hermes_lista.faltan_en_d1], [false, 3]);
  cli(c, 'hermes-lista', 'subir', c.pub);
  assert.equal((await comparar({query: q, lista: archivo(c)})).coinciden, true);
});

test('etapa 1: si la corrida no llega a guardar en GitHub, lo anotado en D1 vuelve a la lista; ante un choque vale GitHub', async t => {
  const c = caja(t, listaDe(1000, 5)), q = consulta(c), vieja = fs.readFileSync(c.pub, 'utf8');
  cli(c, 'hermes-lista', 'subir', c.pub);
  correr(c, {env: DOBLE});
  const buena = archivo(c);
  fs.writeFileSync(c.pub, vieja); // el envío a GitHub falló: la corrida siguiente baja la lista vieja
  const dif = cli(c, 'hermes-lista', 'comparar', c.pub);
  assert.deepEqual([dif.dato.hermes_lista.coinciden, dif.dato.hermes_lista.sobran_en_d1], [false, 3]);
  assert.equal(cli(c, 'hermes-lista', 'subir', c.pub).dato.hermes_lista.rescatadas, 3);
  assert.deepEqual(archivo(c), buena);
  const clave = 'arnoia:' + isbn13(1000), cambiada = {...archivo(c), [clave]: {...buena[clave], precio: 7}};
  await subir({query: q, lista: cambiada});
  assert.equal((await enD1(c))[clave].precio, 7);
});

test('una entrada con publicación no la pisa otra que no la tiene', async t => {
  const c = caja(t), q = consulta(c), clave = 'arnoia:' + isbn13(1);
  await esquema(q);
  await guardarFilas(q, [[clave, entrada(1)]]);
  await guardarFilas(q, [[clave, {sin_catalogo: true}]]);
  assert.equal((await enD1(c))[clave].item_id, entrada(1).item_id);
  await guardarFilas(q, [['arnoia:' + isbn13(2), {sin_catalogo: true}]]);
  await guardarFilas(q, [['arnoia:' + isbn13(2), entrada(2)]]);
  assert.equal((await enD1(c))['arnoia:' + isbn13(2)].item_id, entrada(2).item_id);
});

test('tres días seguidos: hace falta que TODAS las comparaciones de cada día den igual', () => {
  const ahora = Date.UTC(2027, 0, 10, 15), dia = n => Date.UTC(2027, 0, 10 - n, 12);
  const h = (n, k, x = {coinciden: true}) => Array.from({length: k}, (_, i) => ({cuando: dia(n) + i * 60000, ...x}));
  const bien = [...h(3, 50), ...h(2, 48), ...h(1, 20)];
  assert.equal(racha(bien, ahora).tres_dias_iguales, true);
  assert.equal(racha([...bien, {cuando: dia(2), coinciden: false}], ahora).tres_dias_iguales, false, 'una sola distinta rompe el día');
  assert.equal(racha([...h(3, 50), ...h(1, 50)], ahora).tres_dias_iguales, false, 'falta un día');
  assert.equal(racha([...h(3, 50), ...h(2, 11), ...h(1, 50)], ahora).tres_dias_iguales, false, 'con pocas comparaciones el día no vale');
  assert.equal(racha([...bien, {cuando: dia(2), error: 'cloudflare_http_500'}], ahora).tres_dias_iguales, true, 'una sin respuesta no dice nada de la lista');
  assert.equal(racha([...h(3, 20, {error: 'x'}), ...h(2, 50), ...h(1, 50)], ahora).tres_dias_iguales, false);
  assert.equal(racha([...h(2, 50), ...h(1, 50), ...h(0, 50)], ahora).tres_dias_iguales, false, 'el día de hoy todavía no cuenta');
  assert.equal(racha(null, ahora).tres_dias_iguales, false);
});

test('etapa 2: se publica con la lista de D1, aunque en la máquina no haya ninguna', async t => {
  const c = caja(t, {...listaDe(1000, 30), ['arnoia:' + LIBROS[0].ean]: {sin_catalogo: true, fecha: '2026-12-20'}}), q = consulta(c);
  cli(c, 'hermes-lista', 'subir', c.pub);
  fs.rmSync(c.pub);
  const r = correr(c, {env: {...D1, HERMES_EJECUTOR: ''}});
  assert.equal(r.status, 0, r.salida);
  assert.deepEqual(isbns(c), LIBROS.slice(1, 4).map(l => l.ean), 'respetó un descarte que sólo estaba en D1');
  assert.deepEqual(await enD1(c), archivo(c));
  assert.equal(Object.keys(archivo(c)).length, 34);
  assert.ok(Date.now() - filas(c, `SELECT visto FROM ${META}`)[0].visto < 60000, 'quedó confirmada');
  assert.equal((await comparar({query: q, lista: archivo(c)})).coinciden, true);
  // SBS y las demás: la misma lista, con la misma comprobación.
  const destino = path.join(c.dir, 'sbs.json');
  assert.equal(cli(c, 'hermes-lista', 'traer', destino).status, 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(destino)), archivo(c));
});

test('etapa 2: si la lista de D1 falta, está vacía, incompleta, vieja o dañada, o D1 no contesta, NO se publica', async t => {
  const casos = {
    lista_d1_sin_carga: q => q(`DELETE FROM ${META}`),
    lista_d1_vacia: q => q(`DELETE FROM ${LISTA}`),
    lista_d1_incompleta: q => q(`DELETE FROM ${LISTA} WHERE clave=?`, ['arnoia:' + isbn13(1007)]),
    lista_d1_vieja: q => q(`UPDATE ${META} SET visto=?`, [Date.now() - (MAX_HORAS + 1) * HORA]),
    lista_d1_ilegible: q => q(`UPDATE ${LISTA} SET datos='{"item' WHERE clave=?`, ['arnoia:' + isbn13(1007)]),
  };
  for (const [codigo, romper] of Object.entries(casos)) {
    const c = caja(t, listaDe(1000, 30)), destino = path.join(c.dir, 'sbs.json');
    cli(c, 'hermes-lista', 'subir', c.pub);
    await romper(consulta(c));
    const antes = fs.readFileSync(c.pub, 'utf8'), r = correr(c, {env: D1});
    assert.equal(r.status, 1, codigo + r.salida);
    assert.match(r.salida, new RegExp(codigo));
    assert.deepEqual(altas(c), [], codigo);
    assert.equal(bitacora(c).filter(x => x.destino === 'ml' && x.metodo !== 'GET').length, 0);
    assert.equal(fs.readFileSync(c.pub, 'utf8'), antes, 'no pisa la copia buena de la máquina');
    fs.writeFileSync(destino, 'vieja');
    assert.equal(cli(c, 'hermes-lista', 'traer', destino).status, 1);
    assert.equal(fs.existsSync(destino), false, 'a SBS no le queda ningún archivo para usar');
  }
  // D1 caída: toda la base, o sólo la lista; contestando con error o sin contestar.
  for (const SIM_D1_MODO of ['500', 'sin_respuesta']) for (const SIM_D1_FALLA of ['.', `FROM ${LISTA} `, `FROM ${META}`, TURNO + '|sqlite_master']) {
    const c = caja(t, listaDe(1000, 30));
    cli(c, 'hermes-lista', 'subir', c.pub);
    const r = correr(c, {env: {...D1, SIM_D1_FALLA, SIM_D1_MODO}});
    assert.equal(r.status, 1, SIM_D1_FALLA + r.salida);
    assert.deepEqual(altas(c), []);
  }
});

test('etapa 2: D1 tiene menos altas que el registro compartido. Unas pocas se recuperan solas; muchas es una lista vieja', async t => {
  const c = caja(t, listaDe(1000, 30)), q = consulta(c);
  await esquemaRegistro(q);
  cli(c, 'hermes-lista', 'subir', c.pub);
  const alta = async n => { await reservar(q, {isbn: isbn13(n), origen: 'hermes', dueno: 'hermes-x'}); await confirmar(q, {isbn: isbn13(n), dueno: 'hermes-x', itemId: 'MLU66' + n}); };
  await alta(3000); await alta(3001);
  const r = await traer({query: q});
  assert.equal(r.agregadas, 2);
  assert.deepEqual([r.lista['arnoia:' + isbn13(3000)].item_id, r.lista['arnoia:' + isbn13(3000)].recuperada], ['MLU663000', true]);
  for (let n = 3100; n < 3121; n++) await alta(n);
  await assert.rejects(traer({query: q}), {code: 'lista_d1_vieja'});
});

test('etapa 2: si D1 cae justo después de un alta se corta la tanda, y esa alta no se pierde ni se repite', async t => {
  const c = caja(t, listaDe(1000, 5));
  cli(c, 'hermes-lista', 'subir', c.pub);
  let r = correr(c, {env: {...D1, SIM_D1_FALLA: `INSERT INTO ${LISTA}\\(`}});
  assert.equal(r.status, 1);
  assert.match(r.salida, /se corta la tanda/);
  assert.equal(altas(c).length, 1, 'no siguió publicando');
  // La máquina conserva el archivo: la corrida siguiente lo sube.
  r = correr(c, {env: D1, max: 1});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, /1 altas recuperadas/);
  assert.deepEqual(isbns(c), LIBROS.slice(0, 2).map(l => l.ean));
  // Y si el archivo también se perdió, lo sabe el registro compartido.
  const d = caja(t, listaDe(1000, 5));
  cli(d, 'hermes-lista', 'subir', d.pub);
  correr(d, {env: {...D1, SIM_D1_FALLA: `INSERT INTO ${LISTA}\\(`}});
  fs.rmSync(d.pub);
  assert.equal(correr(d, {env: D1, max: 1}).status, 0);
  assert.deepEqual(isbns(d), LIBROS.slice(0, 2).map(l => l.ean));
  assert.equal((await enD1(d))['arnoia:' + LIBROS[0].ean].item_id, altas(d)[0].id);
});

test('corte o respuesta incierta después de pedir el alta: el libro queda retenido, ocupa su lugar en el tope y no se repite', async t => {
  const hoy = {ts: Date.now(), fecha: new Date().toISOString().slice(0, 10)};
  for (const env of [D1, DOBLE]) for (const falla of [{SIM_CORTE: 'despues_del_alta'}, {SIM_ALTA: 'error_500'}, {SIM_ALTA: 'sin_respuesta'}]) {
    const c = caja(t, listaDe(1000, 5)), que = JSON.stringify({...env, ...falla});
    cli(c, 'hermes-lista', 'subir', c.pub);
    correr(c, {env: {...env, ...falla}, max: 1});
    const primeras = altas(c).length;
    assert.ok(primeras >= 1, que);
    // Enseguida y con la reserva ya vencida: no se vuelve a pedir el alta de ninguno de los que quedaron en duda.
    const enDuda = new Set(isbns(c));
    for (const reloj of [0, MEDIA_HORA]) correr(c, {env: {...env, SIM_RELOJ_MS: String(reloj)}, max: 5});
    assert.equal(new Set(isbns(c)).size, altas(c).length, 'ningún libro quedó con dos publicaciones ' + que);
    for (const r of filas(c, `SELECT isbn,estado FROM ${PUBLICADOS}`)) if (enDuda.has(r.isbn)) assert.equal(r.estado, 'reservado', 'sigue retenido ' + que);
    // Con la reconciliación del PR 1247 prendida se encuentra la publicación y se anota en la lista y en D1.
    const r = correr(c, {env: {...env, HERMES_RECONCILIAR_D1: 'on', SIM_RELOJ_MS: String(MEDIA_HORA)}, max: 5});
    assert.equal(r.status, 0, r.salida);
    for (const a of altas(c)) assert.equal(archivo(c)['arnoia:' + a.sku.split('-').pop()].item_id, a.id, que);
    assert.deepEqual(await enD1(c), archivo(c));
  }
  // El tope: 399 de 400 en la lista y una en duda. No queda lugar.
  const c = caja(t, listaDe(1000, TOPE_ARNOIA - 1, hoy)), q = consulta(c);
  await esquemaRegistro(q);
  cli(c, 'hermes-lista', 'subir', c.pub);
  await reservar(q, {isbn: LIBROS[4].ean, origen: 'hermes', dueno: 'hermes-cortada'});
  assert.equal(await altasSinAnotar({query: q, lista: archivo(c), inicio: inicioDiaUy()}), 1);
  const r = correr(c, {env: D1});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, /arnoia: ya están las del día/);
  assert.deepEqual(altas(c), []);
});

test('tope del día compartido: el servidor ve lo que publicó GitHub, aunque su archivo esté vacío o viejo', async t => {
  const hoy = {ts: Date.now(), fecha: new Date().toISOString().slice(0, 10)};
  const c = caja(t, listaDe(1000, TOPE_ARNOIA, hoy)), q = consulta(c);
  cli(c, 'hermes-lista', 'subir', c.pub);
  await preparar(q); await pasar(q, 'servidor');
  fs.writeFileSync(c.pub, '{}');
  let r = correr(c, {env: {...D1, HERMES_EJECUTOR: 'servidor', HERMES_TURNO_DUENO: 'servidor-1'}});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, new RegExp(`arnoia: hoy ${TOPE_ARNOIA} de ${TOPE_ARNOIA}`));
  assert.deepEqual(altas(c), []);
  // El tope entre todos: SBS publicó hoy casi todo; a Hermes le queda un lugar y usa uno solo.
  const d = caja(t, listaDe(1000, 9, hoy)), db = new DatabaseSync(d.db), sbs = TOPE_DIARIO_COMPARTIDO - 10;
  db.exec('BEGIN'); for (let i = 0; i < sbs; i++) db.prepare("INSERT INTO ml_vintage_pub_receipts VALUES('2341378249',?,'published',?,?,?)").run(isbn13(20000 + i), 'MLU5' + i, Date.now(), Date.now()); db.exec('COMMIT'); db.close();
  cli(d, 'hermes-lista', 'subir', d.pub);
  r = correr(d, {env: D1});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, /cupo 1\n/);
  assert.equal(altas(d).length, 1);
});

test('turno: una sola máquina y una sola corrida; vence solo, y con una corrida en curso no se cambia de máquina', async t => {
  const c = caja(t), q = consulta(c), T = 1e12;
  assert.deepEqual(await tomar(q, {ejecutor: 'github', dueno: 'a'}), {puede: true, vence: Infinity}, 'sin preparar, GitHub sigue como siempre');
  assert.deepEqual(await tomar(q, {ejecutor: 'servidor', dueno: 's'}), {puede: false, motivo: 'turno_sin_preparar'}, 'y el servidor no publica');
  await assert.rejects(pasar(q, 'servidor'), {code: 'turno_sin_preparar'});
  await soltar(q, 'a');
  assert.equal((await preparar(q)).ejecutor, 'github');
  assert.equal((await tomar(q, {ejecutor: 'github', dueno: 'a', ahora: T})).puede, true);
  assert.equal((await tomar(q, {ejecutor: 'github', dueno: 'b', ahora: T + 1})).motivo, 'otra_corrida_en_curso');
  assert.equal((await tomar(q, {ejecutor: 'github', dueno: 'a', ahora: T + 60000})).puede, true, 'la misma corrida lo renueva');
  assert.equal((await tomar(q, {ejecutor: 'servidor', dueno: 's', ahora: T + 1})).motivo, 'publica_la_otra_maquina');
  await assert.rejects(pasar(q, 'servidor', T + 2), {code: 'otra_corrida_en_curso'});
  assert.equal((await ver(q)).ejecutor, 'github', 'no cambió nada');
  await soltar(q, 'b');
  assert.equal((await tomar(q, {ejecutor: 'github', dueno: 'b', ahora: T + 2})).puede, false, 'nadie suelta el turno de otro');
  assert.equal((await tomar(q, {ejecutor: 'github', dueno: 'b', ahora: T + 60000 + PLAZO_MS})).puede, true, 'la corrida muerta lo pierde a los 15 minutos');
  await soltar(q, 'b');
  assert.equal((await pasar(q, 'servidor', T + 60001 + PLAZO_MS)).ejecutor, 'servidor');
  assert.equal((await tomar(q, {ejecutor: 'github', dueno: 'a', ahora: T + 9e6})).motivo, 'publica_la_otra_maquina');
  assert.equal((await preparar(q)).ejecutor, 'servidor', 'preparar de nuevo no cambia quién publica');
});

test('dos corridas a la vez, de verdad: GitHub y el servidor juntos, y dos del servidor. Publica una sola', async t => {
  for (const [uno, otro, quien] of [[{}, {HERMES_EJECUTOR: 'servidor', HERMES_TURNO_DUENO: 'servidor-2'}, 'servidor'], [{}, {HERMES_EJECUTOR: 'servidor', HERMES_TURNO_DUENO: 'servidor-2'}, 'github'], [{HERMES_EJECUTOR: 'servidor', HERMES_TURNO_DUENO: 'servidor-1'}, {HERMES_EJECUTOR: 'servidor', HERMES_TURNO_DUENO: 'servidor-2'}, 'servidor']]) {
    const c = caja(t, listaDe(1000, 5)), q = consulta(c), suya = path.join(c.dir, 'otra-maquina.json');
    cli(c, 'hermes-lista', 'subir', c.pub);
    await preparar(q); await pasar(q, quien);
    fs.copyFileSync(c.pub, suya);
    const rs = await Promise.all([correrSuelto(c, {env: {...D1, ...uno, SIM_ESPERA_MS: '400'}}), correrSuelto(c, {env: {...D1, ...otro, SIM_ESPERA_MS: '400'}, pub: suya})]);
    sinFugas(c);
    assert.equal(rs.filter(r => /PUBLICADA/.test(r.salida)).length, 1, rs.map(r => r.salida).join('\n----\n'));
    assert.equal(rs.filter(r => /Sin el turno de Hermes/.test(r.salida)).length, 1);
    assert.equal(altas(c).length, 3);
    assert.equal(new Set(isbns(c)).size, 3);
  }
});

test('si a mitad de la tanda el turno pasa a otra corrida, no se crea nada más', async t => {
  const c = caja(t, listaDe(1000, 5)), q = consulta(c);
  cli(c, 'hermes-lista', 'subir', c.pub);
  await preparar(q);
  const corrida = correrSuelto(c, {env: {...D1, SIM_ESPERA_MS: '1500', SIM_SALTO_MS: String(PLAZO_MS + 1000)}});
  while (!altas(c).length) await new Promise(r => setTimeout(r, 50));
  await q(`UPDATE ${TURNO} SET dueno='otra',vence=?`, [Date.now() + 10 * PLAZO_MS]);
  const r = await corrida;
  assert.equal(r.status, 1, r.salida);
  assert.match(r.salida, /se perdió el turno de Hermes/);
  assert.equal(altas(c).length, 1);
});

test('GitHub caído: la lista no lo necesita, pero sin las listas del filtro no se publica', async t => {
  const c = caja(t, listaDe(1000, 5)), q = consulta(c), env = {...D1, HERMES_EJECUTOR: 'servidor', HERMES_TURNO_DUENO: 'servidor-1'};
  cli(c, 'hermes-lista', 'subir', c.pub);
  await preparar(q); await pasar(q, 'servidor');
  // Sin las listas del filtro en la máquina hay que bajarlas de GitHub, que no contesta: no se llega ni a mirar Mercado Libre.
  const r = correr(c, {env: {...env, IP_RISK_LISTS_FILE: '', IP_RISK_LISTS_TOKEN: 'ficticia'}, fugas: true});
  assert.notEqual(r.status, 0);
  assert.ok(bitacora(c).filter(x => x.destino === 'fuga').every(x => x.ruta.startsWith('api.github.com/')));
  assert.equal(bitacora(c).filter(x => x.destino === 'ml').length, 0);
  assert.deepEqual(altas(c), []);
  // Con ellas ya bajadas, toda la corrida se hace sin un solo pedido a GitHub.
  const pedidos = bitacora(c).filter(x => x.destino === 'fuga').length, bien = correr(c, {env, fugas: true});
  assert.equal(bien.status, 0, bien.salida);
  assert.equal(bitacora(c).filter(x => x.destino === 'fuga').length, pedidos);
  assert.equal(altas(c).length, 3);
});

test('una lista cortada a la mitad no se toma por vacía, y guardar nunca deja una a medias', async t => {
  const c = caja(t, listaDe(1000, 30));
  fs.writeFileSync(c.pub, fs.readFileSync(c.pub, 'utf8').slice(0, 900));
  const rota = fs.readFileSync(c.pub, 'utf8'), r = correr(c);
  assert.equal(r.status, 1, r.salida);
  assert.deepEqual(altas(c), []);
  assert.equal(fs.readFileSync(c.pub, 'utf8'), rota, 'no la pisa');
  const f = path.join(c.dir, 'x.json');
  await escribirEntero(f, 'bien');
  await assert.rejects(escribirEntero(f, {toString() { throw new Error('se cortó'); }}));
  assert.equal(fs.readFileSync(f, 'utf8'), 'bien');
  assert.deepEqual(fs.readdirSync(c.dir).filter(x => x.endsWith('.nuevo')), []);
});

test('el workflow nace apagado, compara antes de subir y devuelve el turno', () => {
  const yml = fs.readFileSync(path.join(RAIZ, '.github/workflows/hermes-publicar.yml'), 'utf8');
  assert.match(yml, /HERMES_LISTA_D1: \$\{\{ vars\.HERMES_LISTA_D1 \|\| 'off' \}\}/);
  const paso = yml.slice(yml.indexOf('- name: Comparar y poner al día'), yml.indexOf('- name: Leer el Excel'));
  assert.match(paso, /if: [^\n]*env\.HERMES_LISTA_D1 == 'doble'/);
  assert.ok(paso.indexOf('.mjs" comparar') < paso.indexOf('.mjs" subir'));
  assert.ok(yml.indexOf('- name: Devolver el turno') > yml.indexOf('- name: Guardar lo publicado'));
  // Los horarios no se tocaron.
  assert.deepEqual([...yml.matchAll(/- cron: '([^']+)'/g)].map(m => m[1]), ['47 * * * *', '17 * * * *', '7 12-18 * * *']);
});
