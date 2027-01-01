// Prueba sin altas de Hermes con el registro compartido de publicados (vintage_publicados, en D1).
// Corre el publicador de verdad (hermes-monitor/publicar.mjs --real) en un proceso aparte con la red reemplazada por un
// simulador (helpers/hermes-sin-altas-sim.mjs): D1 es un archivo sqlite local, Mercado Libre es de mentira, los libros son
// ficticios. Nada sale a internet: un pedido fuera del simulador queda anotado como fuga y hace fallar la prueba.
//
// Los procesos hijos llevan --experimental-sqlite: en Node 22.12 (el del control de GitHub) node:sqlite no existe sin esa opción.
// Demuestra: 1) cero publicaciones reales, 2) paridad entre D1 y la lista, 3) idempotencia, 4) exclusión con SBS,
// 5) freno si D1 falla, 6) reconciliación después de un corte (con HERMES_RECONCILIAR_D1=on; apagada, todo sigue como antes).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {LISTAS_FICTICIAS} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import {CLOUD_STOCK_SCHEMA} from '../../scripts/vintage-cloud/d1.mjs';
import {esquema, reservar, registroSbs, RESERVA_MS, PUBLICADOS} from '../../scripts/vintage-cloud/publicados.mjs';
import {comparar} from '../../scripts/vintage-cloud/publicados-comparar.mjs';
import {reconciliarEncendido, reservarConReconciliacion, ponerAlDia, buscarPorSku} from '../../scripts/vintage-cloud/publicados-hermes.mjs';

// En este proceso tampoco hay red: cualquier pedido se cuenta y falla.
let pedidosDeRed = 0;
globalThis.fetch = async () => { pedidosDeRed++; throw new Error('prueba sin altas: la red está prohibida'); };

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const SIM = fileURLToPath(new URL('./helpers/hermes-sin-altas-sim.mjs', import.meta.url));
const isbn13 = n => { const s = '978840000' + String(n).padStart(3, '0'); return s + (10 - [...s].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10; };
const LIBROS = [1, 2, 3, 4, 5].map(n => ({ean: isbn13(n), titulo: `Libro de prueba ${n}`, autor: 'Autora Ficticia', editorial: 'Editorial de Prueba', precio: 1500 + n, peso_g: 400}));
const MEDIA_HORA = RESERVA_MS + 60000;
const ON = {HERMES_RECONCILIAR_D1: 'on'};

function caja(t, libros = LIBROS) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hermes-sin-altas-'));
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const c = {dir, db: path.join(dir, 'd1.sqlite'), fichas: path.join(dir, 'fichas.json'), pub: path.join(dir, 'publicadas-vintage.json'), listas: path.join(dir, 'listas.json')};
  fs.writeFileSync(c.fichas, JSON.stringify({libros}));
  fs.writeFileSync(c.pub, '{}');
  fs.writeFileSync(c.listas, JSON.stringify(LISTAS_FICTICIAS));
  const db = new DatabaseSync(c.db);
  db.exec('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,created_at INTEGER,updated_at INTEGER)');
  db.exec(CLOUD_STOCK_SCHEMA);
  db.close();
  return c;
}
// Consultas a la D1 simulada desde la prueba (mismo archivo que usa el publicador).
const consulta = c => async (sql, params = []) => { const db = new DatabaseSync(c.db); try { const p = db.prepare(sql); return /^\s*SELECT|RETURNING/i.test(sql) ? p.all(...params) : (p.run(...params), []); } finally { db.close(); } };
const filas = (c, sql, params = []) => { const db = new DatabaseSync(c.db); try { return db.prepare(sql).all(...params); } catch (e) { if (/no such table/.test(e.message)) return []; throw e; } finally { db.close(); } };
const registro = c => filas(c, `SELECT * FROM ${PUBLICADOS} ORDER BY isbn`);
const bitacora = c => filas(c, 'SELECT n,destino,metodo,ruta,tipo FROM _sim_log ORDER BY n');
const altas = c => filas(c, 'SELECT id,sku FROM _sim_items ORDER BY id');
const lista = c => JSON.parse(fs.readFileSync(c.pub, 'utf8'));
const conPublicacion = l => Object.fromEntries(Object.entries(l).filter(([, v]) => v?.item_id).map(([k, v]) => [k.split(':').pop(), v.item_id]));

function correr(c, {env = {}, max = 3} = {}) {
  const r = spawnSync(process.execPath, ['--experimental-sqlite', '--import', SIM, 'hermes-monitor/publicar.mjs', c.fichas, c.pub, '--fuente=arnoia', '--real', `--max=${max}`], {
    cwd: RAIZ, encoding: 'utf8', timeout: 120000,
    // Entorno armado a mano: ninguna clave real del equipo llega al proceso.
    env: {PATH: process.env.PATH, SIM_DB: c.db, IP_RISK_LISTS_FILE: c.listas, EN_RIESGO_MAILS: 'off', CLOUDFLARE_ACCOUNT_ID: 'cuenta-ficticia', CLOUDFLARE_API_TOKEN: 'clave-ficticia', GITHUB_RUN_ID: 'prueba', ...env},
  });
  // En toda corrida: ni un pedido fuera del simulador, y ninguna escritura que el simulador no conozca.
  const b = bitacora(c);
  assert.deepEqual(b.filter(x => x.destino === 'fuga'), [], 'hubo un pedido de red fuera del simulador');
  assert.deepEqual(b.filter(x => x.tipo === 'escritura_no_simulada'), []);
  return {...r, salida: r.stdout + r.stderr};
}

test('1. cero publicaciones reales: la red no existe y un intento de salir falla', t => {
  const c = caja(t);
  const r = correr(c, {env: ON});
  assert.equal(r.status, 0, r.salida);
  const b = bitacora(c);
  assert.equal(b.filter(x => x.tipo === 'alta_simulada').length, 3, 'las 3 altas del lote fueron a la Mercado Libre simulada');
  assert.ok(b.every(x => ['d1', 'ml'].includes(x.destino)), 'todo pedido fue al simulador');
  assert.deepEqual([...new Set(b.filter(x => x.destino === 'ml' && x.metodo !== 'GET').map(x => x.tipo))].sort(), ['alta_simulada', 'validar']);
  // La trampa funciona: un proceso con el simulador que intenta escribir afuera no puede, y queda anotado.
  const fuga = spawnSync(process.execPath, ['--experimental-sqlite', '--import', SIM, '--input-type=module', '-e', "await fetch('https://example.invalid/items',{method:'POST',body:'{}'})"], {encoding: 'utf8', env: {PATH: process.env.PATH, SIM_DB: c.db}});
  assert.notEqual(fuga.status, 0);
  assert.match(fuga.stderr, /fuera del simulador/);
  assert.equal(bitacora(c).filter(x => x.destino === 'fuga').length, 1);
});

test('2. paridad: lo anotado en D1 coincide con la lista de Hermes, y la lista es la misma con la variable apagada', async t => {
  const on = caja(t), off = caja(t);
  assert.equal(correr(on, {env: ON}).status, 0);
  assert.equal(correr(off).status, 0);
  for (const c of [on, off]) {
    assert.deepEqual(await comparar({query: consulta(c), publicadas: lista(c)}), {en_lista: 3, sin_isbn_en_lista: 0, en_registro: 3, faltan_en_registro: 0, reservados_sin_confirmar: 0, con_otra_publicacion: 0, a_nombre_de_sbs: 0, completo: true});
    // En los dos sentidos: lista -> D1 (el comparador) y D1 -> lista, y las dos contra lo que la Mercado Libre simulada creó.
    const enD1 = Object.fromEntries(registro(c).map(r => [r.isbn, r.item_id]));
    assert.deepEqual(enD1, conPublicacion(lista(c)));
    assert.deepEqual(enD1, Object.fromEntries(altas(c).map(a => [a.sku.split('-').pop(), a.id])));
    assert.ok(registro(c).every(r => r.estado === 'publicado' && r.origen === 'hermes' && r.vence === 0));
  }
  // La lista que Hermes escribe es la misma con la variable prendida o apagada (salvo la hora de cada alta).
  const sinHora = l => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, {...v, ts: 0}]));
  assert.deepEqual(sinHora(lista(on)), sinHora(lista(off)));
});

test('3. idempotencia: repetir el mismo lote no duplica registros ni cambia estados', t => {
  const libros = LIBROS.slice(0, 3);
  for (const env of [ON, {}]) {
    const c = caja(t, libros);
    assert.equal(correr(c, {env}).status, 0);
    const antes = {registro: registro(c), lista: fs.readFileSync(c.pub, 'utf8'), altas: altas(c)};
    assert.equal(antes.altas.length, 3);
    const r = correr(c, {env});
    assert.equal(r.status, 0, r.salida);
    assert.deepEqual(registro(c), antes.registro, 'el registro quedó igual, columna por columna');
    assert.equal(fs.readFileSync(c.pub, 'utf8'), antes.lista, 'la lista quedó igual, byte a byte');
    assert.deepEqual(altas(c), antes.altas, 'no se creó ninguna publicación más');
  }
});

test('4. exclusión: SBS y Hermes no pueden reservar a la vez el mismo libro', async t => {
  // a) Los dos llegan juntos, con la función de reserva que usa cada uno: pasa uno solo, en cualquier orden.
  const c = caja(t), q = consulta(c);
  await esquema(q);
  const mlProhibido = {get: async () => { throw new Error('no se consulta a Mercado Libre para reservar'); }};
  const sbs = registroSbs(q, 'sbs-1'), hermes = isbn => reservarConReconciliacion({query: q, ml: mlProhibido, isbn, dueno: 'hermes-1', skus: []});
  for (const [i, l] of LIBROS.entries()) {
    const [a, b] = await Promise.all(i % 2 ? [sbs.reservar(l.ean), hermes(l.ean)] : [hermes(l.ean), sbs.reservar(l.ean)]);
    assert.equal([a, b].filter(x => x.reservado).length, 1, 'gana uno solo');
    const perdedor = [a, b].find(x => !x.reservado), ganador = (await q(`SELECT origen,dueno FROM ${PUBLICADOS} WHERE isbn=?`, [l.ean]))[0];
    assert.deepEqual({origen: perdedor.por.origen, dueno: perdedor.por.dueno}, {...ganador}, 'el que pierde ve quién lo tiene');
  }
  assert.equal(registro(c).length, LIBROS.length, 'una sola fila por libro');

  // b) Publicador entero: SBS reservó dos libros; Hermes no los crea y publica los demás.
  const d = caja(t), qd = consulta(d);
  await esquema(qd);
  const sbsD = registroSbs(qd, 'sbs-9');
  assert.equal((await sbsD.reservar(LIBROS[0].ean)).reservado, true);
  assert.equal((await sbsD.reservar(LIBROS[1].ean)).reservado, true);
  assert.equal(await sbsD.publicado(LIBROS[1].ean, 'MLU5550001'), true);
  for (const env of [ON, {}]) {
    const r = correr(d, {env, max: 5});
    assert.equal(r.status, 0, r.salida);
    assert.deepEqual(altas(d).map(a => a.sku.split('-').pop()), LIBROS.slice(2).map(l => l.ean), 'Hermes creó sólo los que SBS no tenía');
    const deSbs = registro(d).filter(r => r.origen === 'sbs');
    assert.deepEqual(deSbs.map(r => [r.isbn, r.estado, r.dueno, r.item_id]), [[LIBROS[0].ean, 'reservado', 'sbs-9', null], [LIBROS[1].ean, 'publicado', 'sbs-9', 'MLU5550001']], 'lo de SBS no se pisó');
  }
  // Aunque la reserva de SBS venza, Hermes no la toma (con la reconciliación prendida tampoco): pudo haberse creado.
  const r = correr(d, {env: {...ON, SIM_RELOJ_MS: String(MEDIA_HORA)}, max: 5});
  assert.equal(r.status, 0, r.salida);
  assert.equal(altas(d).length, 3);

  // c) Al revés: una reserva de Hermes vencida y en duda no la puede tomar SBS.
  const e = caja(t), qe = consulta(e);
  await esquema(qe);
  await reservar(qe, {isbn: LIBROS[0].ean, origen: 'hermes', dueno: 'hermes-muerta', ahora: Date.now() - MEDIA_HORA});
  assert.equal((await registroSbs(qe, 'sbs-2').reservar(LIBROS[0].ean)).reservado, false);
});

test('5. freno: si D1 falla o no contesta, Hermes no publica nada', t => {
  const casos = [
    ['la reserva', 'INSERT INTO vintage_publicados'],
    ['abrir el registro', 'CREATE TABLE IF NOT EXISTS vintage_publicados'],
    ['toda la base', '.'],
  ];
  for (const env of [ON, {}]) for (const modo of ['500', 'sin_respuesta']) for (const [que, falla] of casos) {
    const c = caja(t);
    const r = correr(c, {env: {...env, SIM_D1_FALLA: falla, SIM_D1_MODO: modo}});
    const donde = `${que}, ${modo}, reconciliación ${env.HERMES_RECONCILIAR_D1 ?? 'apagada'}`;
    assert.notEqual(r.status, 0, `termina con error (${donde})`);
    assert.deepEqual(altas(c), [], `cero altas (${donde})`);
    assert.deepEqual(conPublicacion(lista(c)), {}, `nada anotado como publicado (${donde})`);
    assert.deepEqual(bitacora(c).filter(x => x.destino === 'ml' && x.metodo !== 'GET' && x.tipo !== 'validar'), [], `ninguna escritura en Mercado Libre (${donde})`);
  }
  // Lo propio de la reconciliación también frena: si no puede leer las reservas en duda, no publica.
  const c = caja(t);
  const r = correr(c, {env: {...ON, SIM_D1_FALLA: 'SELECT isbn,origen,dueno,vence FROM vintage_publicados', SIM_D1_MODO: '500'}});
  assert.notEqual(r.status, 0);
  assert.match(r.salida, /No se pudo poner al día el registro compartido: no se publica nada/);
  assert.deepEqual(altas(c), []);
});

test('6. reconciliación: un corte después de publicar y antes de anotar no termina en otra publicación', async t => {
  const c = caja(t), cortado = LIBROS[0].ean, sku = `NOYHA-${cortado}`;
  // Corrida 1: Mercado Libre crea la publicación y el proceso muere antes de enterarse.
  assert.equal(correr(c, {env: {...ON, SIM_CORTE: 'despues_del_alta'}}).status, 137);
  assert.deepEqual(altas(c).map(a => a.sku), [sku], 'la publicación existe en Mercado Libre');
  assert.deepEqual(registro(c).map(r => [r.isbn, r.estado, r.item_id]), [[cortado, 'reservado', null]], 'en D1 quedó sólo la reserva');
  assert.deepEqual(conPublicacion(lista(c)), {}, 'la lista no se enteró');
  const itemId = altas(c)[0].id;

  // Corrida 2, enseguida: la reserva sigue viva (otra corrida podría estar creándolo). Se salta ese libro y no se consulta nada.
  let desde = bitacora(c).length;
  assert.equal(correr(c, {env: ON, max: 1}).status, 0);
  assert.equal(altas(c).filter(a => a.sku === sku).length, 1);
  assert.equal(bitacora(c).slice(desde).filter(x => /items\/search/.test(x.ruta)).length, 0);
  assert.equal(registro(c).find(r => r.isbn === cortado).estado, 'reservado');

  // Corrida 3, con Mercado Libre sin poder leerse: el libro queda en duda, no se crea.
  let r = correr(c, {env: {...ON, SIM_RELOJ_MS: String(MEDIA_HORA), SIM_BUSQUEDA_SKU: 'ilegible'}, max: 1});
  assert.equal(r.status, 0, r.salida);
  assert.equal(altas(c).filter(a => a.sku === sku).length, 1);
  assert.equal(registro(c).find(r => r.isbn === cortado).estado, 'reservado');

  // Corrida 4, con la reserva vencida: primero consulta a Mercado Libre, encuentra la publicación, la anota y no crea otra.
  desde = bitacora(c).length;
  r = correr(c, {env: {...ON, SIM_RELOJ_MS: String(MEDIA_HORA)}, max: 1});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, new RegExp(`${cortado}\\tRECONCILIADA ${itemId}`));
  const tramo = bitacora(c).slice(desde), consultaSku = tramo.findIndex(x => x.ruta.includes(`items/search?sku=${sku}`)), primerAlta = tramo.findIndex(x => x.tipo === 'alta_simulada');
  assert.ok(consultaSku >= 0 && (primerAlta === -1 || consultaSku < primerAlta), 'la consulta va antes de cualquier alta');
  assert.equal(altas(c).filter(a => a.sku === sku).length, 1, 'el libro del corte tiene una sola publicación');
  const fila = registro(c).find(x => x.isbn === cortado);
  assert.deepEqual([fila.estado, fila.item_id, fila.origen, fila.vence], ['publicado', itemId, 'hermes', 0]);
  const entrada = lista(c)['arnoia:' + cortado];
  assert.deepEqual([entrada.item_id, entrada.reconciliada, entrada.ean, entrada.fuente, entrada.cuenta], [itemId, true, cortado, 'arnoia', 'vintage']);
  const p = await comparar({query: consulta(c), publicadas: lista(c)});
  assert.deepEqual([p.faltan_en_registro, p.reservados_sin_confirmar, p.con_otra_publicacion, p.completo], [0, 0, 0, true]);
  assert.deepEqual(Object.fromEntries(registro(c).map(x => [x.isbn, x.item_id])), conPublicacion(lista(c)), 'D1 y la lista coinciden');

  // Corrida 5: repetirla no cambia nada del libro reconciliado.
  r = correr(c, {env: {...ON, SIM_RELOJ_MS: String(MEDIA_HORA)}, max: 5});
  assert.equal(r.status, 0, r.salida);
  assert.equal(altas(c).filter(a => a.sku === sku).length, 1);
  assert.equal(new Set(altas(c).map(a => a.sku)).size, altas(c).length, 'ningún libro quedó con dos publicaciones');
  assert.equal(altas(c).length, LIBROS.length);
});

test('6b. corte antes de publicar: Mercado Libre confirma que no existe, Hermes retoma su reserva y publica una sola vez', async t => {
  const c = caja(t), q = consulta(c);
  await esquema(q);
  await reservar(q, {isbn: LIBROS[0].ean, origen: 'hermes', dueno: 'hermes-muerta', ahora: Date.now() - MEDIA_HORA});
  const r = correr(c, {env: ON, max: 1});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, /reserva vencida retomada/);
  const b = bitacora(c), busquedas = b.filter(x => /items\/search/.test(x.ruta)), alta = b.find(x => x.tipo === 'alta_simulada');
  assert.equal(busquedas.length, 6, 'tres SKU posibles (el nuevo de cada fuente y el viejo), en los dos campos');
  assert.ok(busquedas.every(x => x.n < alta.n), 'todas las consultas van antes del alta');
  assert.deepEqual(altas(c).map(a => a.sku), [`NOYHA-${LIBROS[0].ean}`]);
  assert.equal(registro(c)[0].estado, 'publicado');
});

test('6c. se creó y quedó en la lista, pero falló la anotación en D1: la corrida siguiente la anota sin consultar ni crear', async t => {
  const c = caja(t, LIBROS.slice(0, 1));
  let r = correr(c, {env: {...ON, SIM_D1_FALLA: "UPDATE vintage_publicados SET estado='publicado'"}});
  assert.match(r.salida, /se creó pero no quedó anotada en el registro compartido/);
  assert.equal((await comparar({query: consulta(c), publicadas: lista(c)})).reservados_sin_confirmar, 1);
  const desde = bitacora(c).length;
  r = correr(c, {env: {...ON, SIM_RELOJ_MS: String(MEDIA_HORA)}});
  assert.equal(r.status, 0, r.salida);
  assert.match(r.salida, /registro compartido al día \{"en_duda":1,"anotadas":1\}/);
  assert.deepEqual(bitacora(c).slice(desde).filter(x => x.destino === 'ml' && (x.metodo !== 'GET' || /items\/search/.test(x.ruta))), []);
  assert.equal(altas(c).length, 1);
  const p = await comparar({query: consulta(c), publicadas: lista(c)});
  assert.deepEqual([p.en_lista, p.faltan_en_registro, p.reservados_sin_confirmar, p.con_otra_publicacion], [1, 0, 0, 0]);
});

test('con la variable apagada el corte se trata como hasta ahora: no se consulta, no se retoma, no se crea otra', t => {
  assert.equal(reconciliarEncendido({}), false);
  assert.equal(reconciliarEncendido({HERMES_RECONCILIAR_D1: 'true'}), false, 'sólo "on" la prende');
  assert.equal(reconciliarEncendido({HERMES_RECONCILIAR_D1: 'on'}), true);
  // El workflow la pasa apagada salvo que la variable del repositorio valga "on".
  assert.ok(fs.readFileSync(path.join(RAIZ, '.github/workflows/hermes-publicar.yml'), 'utf8').includes("HERMES_RECONCILIAR_D1: ${{ vars.HERMES_RECONCILIAR_D1 || 'off' }}"));
  const c = caja(t), sku = `NOYHA-${LIBROS[0].ean}`;
  assert.equal(correr(c, {env: {SIM_CORTE: 'despues_del_alta'}}).status, 137);
  const r = correr(c, {env: {SIM_RELOJ_MS: String(MEDIA_HORA)}, max: 1});
  assert.equal(r.status, 0, r.salida);
  assert.doesNotMatch(r.salida, /RECONCILIADA|registro compartido al día|retomada/);
  assert.match(r.salida, new RegExp(`${LIBROS[0].ean}\\tsalteada: ya la tiene hermes \\(reservado\\)`));
  assert.equal(bitacora(c).filter(x => /items\/search/.test(x.ruta)).length, 0);
  assert.equal(altas(c).filter(a => a.sku === sku).length, 1);
  assert.equal(registro(c).find(x => x.isbn === LIBROS[0].ean).estado, 'reservado', 'sigue en duda, para revisar');
  assert.equal(lista(c)['arnoia:' + LIBROS[0].ean], undefined);
});

test('piezas de la reconciliación: búsqueda ilegible, publicación de otra cuenta y reservas ajenas', async t => {
  const c = caja(t), q = consulta(c), viejo = Date.now() - MEDIA_HORA, A = LIBROS[0].ean, B = LIBROS[1].ean;
  await esquema(q);
  assert.equal(await buscarPorSku({get: async () => ({results: ['MLU1', 'cualquier cosa']})}, ['X-1']), null, 'una respuesta rara no se toma como "no existe"');
  assert.equal(await buscarPorSku({get: async () => { throw new Error('caída'); }}, ['X-1']), null);
  assert.deepEqual(await buscarPorSku({get: async () => ({results: []})}, ['X-1', 'X-1', null]), []);
  // La publicación encontrada tiene que ser de Vintage; si no, el libro queda en duda y no se anota.
  await reservar(q, {isbn: A, origen: 'hermes', dueno: 'hermes-muerta', ahora: viejo});
  const ajena = {get: async ruta => ruta.includes('/items/search') ? {results: ['MLU123']} : {id: 'MLU123', seller_id: 1}};
  const r = await reservarConReconciliacion({query: q, ml: ajena, isbn: A, dueno: 'hermes-2', skus: ['NOYHA-' + A]});
  assert.deepEqual([r.reservado, r.enDuda, r.publicada], [false, 'publicacion_no_legible', undefined]);
  assert.equal(registro(c)[0].estado, 'reservado');
  // Una reserva vencida de SBS no se consulta ni se toca.
  await reservar(q, {isbn: B, origen: 'sbs', dueno: 'sbs-muerta', ahora: viejo});
  const s = await reservarConReconciliacion({query: q, ml: {get: async () => { throw new Error('no se consulta'); }}, isbn: B, dueno: 'hermes-2', skus: ['NOYHA-' + B]});
  assert.deepEqual([s.reservado, s.por.origen, s.por.dueno], [false, 'sbs', 'sbs-muerta']);
  // ponerAlDia sólo anota lo que la lista ya tiene con publicación, y sólo reservas de Hermes.
  assert.deepEqual(await ponerAlDia({query: q, publicadas: {['arnoia:' + B]: {item_id: 'MLU9', ean: B}, otra: {omitido: 'x'}}, dueno: 'hermes-2'}), {en_duda: 1, anotadas: 0});
  assert.deepEqual(await ponerAlDia({query: q, publicadas: {['arnoia:' + A]: {item_id: 'MLU77', ean: A}}, dueno: 'hermes-2'}), {en_duda: 1, anotadas: 1});
  assert.deepEqual(registro(c).map(x => [x.isbn, x.estado, x.item_id, x.origen]), [[A, 'publicado', 'MLU77', 'hermes'], [B, 'reservado', null, 'sbs']]);
});

test('en toda la prueba este proceso no hizo ni un pedido de red', () => assert.equal(pedidosDeRed, 0));
