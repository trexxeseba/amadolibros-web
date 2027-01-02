// Simulador para la prueba sin altas de Hermes (functions/__tests__/hermes-sin-altas.test.js).
// Se carga con `node --import` ANTES del publicador y reemplaza la red del proceso: desde ahí no existe forma de
// llegar a Mercado Libre ni a Cloudflare de verdad. D1 es un archivo sqlite local y Mercado Libre es de mentira.
// Cualquier pedido a otro lugar queda anotado como fuga y falla.
//
// Variables (todas de la prueba):
//   SIM_DB            archivo sqlite (D1 simulada + estado y bitácora de la Mercado Libre simulada)
//   SIM_D1_FALLA      expresión regular: las consultas a D1 que coincidan fallan
//   SIM_D1_MODO       '500' (D1 contesta con error) | 'sin_respuesta' (la conexión no contesta)
//   SIM_CORTE         'despues_del_alta': el proceso muere apenas Mercado Libre crea la publicación, antes de contestar
//   SIM_ALTA          'error_500' | 'sin_respuesta': la publicación se crea, pero la respuesta no dice si se creó
//   SIM_ESPERA_MS     pausa real, en milisegundos, antes de contestar cada alta (para cruzar dos corridas)
//   SIM_SALTO_MS      cuánto adelanta el reloj del proceso después de cada alta
//   SIM_BUSQUEDA_SKU  'ilegible': la búsqueda por SKU de Mercado Libre contesta con error
//   SIM_RELOJ_MS      adelanta el reloj del proceso (para que una reserva de 30 minutos esté vencida)
import {DatabaseSync} from 'node:sqlite';

const VINTAGE = 2341378249;
const adelanto = Number(process.env.SIM_RELOJ_MS ?? 0), salto = Number(process.env.SIM_SALTO_MS ?? 0);
let saltado = 0;
if (adelanto || salto) { const real = Date.now.bind(Date); Date.now = () => real() + adelanto + saltado; }
// Las pausas del publicador (medio segundo entre pedidos, reintentos) no aportan nada a la prueba.
const esperar = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...a) => esperar(fn, Math.min(Number(ms) || 0, 2), ...a);

const db = new DatabaseSync(process.env.SIM_DB);
db.exec('PRAGMA busy_timeout=5000');
db.exec('CREATE TABLE IF NOT EXISTS _sim_log (n INTEGER PRIMARY KEY AUTOINCREMENT,destino TEXT,metodo TEXT,ruta TEXT,tipo TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS _sim_items (id TEXT PRIMARY KEY,sku TEXT,estado TEXT,cuerpo TEXT)');
const anotar = (destino, metodo, ruta, tipo) => db.prepare('INSERT INTO _sim_log(destino,metodo,ruta,tipo) VALUES(?,?,?,?)').run(destino, metodo, ruta, tipo);
const json = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), {status, headers: {'content-type': 'application/json'}});

const fallaD1 = process.env.SIM_D1_FALLA ? new RegExp(process.env.SIM_D1_FALLA, 'i') : null;
function d1({sql, params = []}) {
  if (fallaD1?.test(sql)) {
    anotar('d1', 'POST', sql.slice(0, 60), 'falla_simulada');
    if (process.env.SIM_D1_MODO === 'sin_respuesta') throw new TypeError('fetch failed');
    return json({success: false, errors: [{message: 'simulado'}]}, 500);
  }
  // El token de Mercado Libre es ficticio: nunca sale de este proceso.
  if (/FROM ml_oauth_sellers/i.test(sql)) return json({success: true, result: [{results: [{access_token: 'TOKEN-FICTICIO', access_expires_at: Date.now() + 86400e3}]}]});
  const p = db.prepare(sql);
  const results = /^\s*(SELECT|PRAGMA)\b|\bRETURNING\b/i.test(sql) ? p.all(...params) : (p.run(...params), []);
  return json({success: true, result: [{results}]});
}

const producto = ean => 'MLU9' + ean.slice(-8);
async function ml(metodo, url, cuerpo) {
  const ruta = url.pathname, q = url.searchParams;
  const tipo = t => anotar('ml', metodo, ruta + url.search, t);
  if (metodo === 'GET') {
    tipo('lectura');
    if (ruta === '/users/me') return json({id: VINTAGE});
    if (ruta === `/users/${VINTAGE}/shipping_preferences`) return json({logistics: []});
    if (ruta === `/users/${VINTAGE}`) return json({id: VINTAGE, tags: []});
    if (ruta === `/users/${VINTAGE}/items/search`) {
      if (process.env.SIM_BUSQUEDA_SKU === 'ilegible') return json({message: 'simulado'}, 500);
      const sku = q.get('sku') ?? q.get('seller_sku');
      const ids = db.prepare('SELECT id FROM _sim_items WHERE sku=?').all(sku).map(r => r.id);
      return json({results: ids, paging: {total: ids.length}});
    }
    if (ruta === '/products/search') { const ean = q.get('product_identifier'); return json({results: [{id: producto(ean), attributes: [{id: 'GTIN', value_name: ean}]}], paging: {total: 1}}); }
    let m = ruta.match(/^\/products\/MLU9(\d{8})$/);
    if (m) return json({id: 'MLU9' + m[1], status: 'active', domain_id: 'MLU-BOOKS', name: `Libro de prueba ${m[1]}`, family_name: `Libro de prueba ${m[1]}`, children_ids: [],
      attributes: [{id: 'BOOK_FORMAT', value_name: 'Físico'}, {id: 'BOOK_COVER', value_name: 'Blanda'}, {id: 'BOOK_PUBLISHER', value_name: 'Editorial de Prueba'}]});
    m = ruta.match(/^\/items\/(MLU\d+)$/);
    if (m) { const it = db.prepare('SELECT id,estado,cuerpo FROM _sim_items WHERE id=?').get(m[1]); return it ? json({...JSON.parse(it.cuerpo), id: it.id, seller_id: VINTAGE, status: it.estado}) : json({message: 'not_found'}, 404); }
    return json({message: 'ruta_no_simulada'}, 404);
  }
  // Validar no crea nada: es la consulta con la que Mercado Libre dice si la publicación sería válida.
  if (metodo === 'POST' && ruta === '/items/validate') { tipo('validar'); return new Response(null, {status: 204}); }
  if (metodo === 'POST' && ruta === '/items') {
    const n = db.prepare('SELECT COUNT(*) n FROM _sim_items').get().n + 1, id = 'MLU7' + String(n).padStart(8, '0');
    db.prepare('INSERT INTO _sim_items(id,sku,estado,cuerpo) VALUES(?,?,?,?)').run(id, cuerpo.seller_custom_field ?? null, 'active', JSON.stringify({...cuerpo, title: cuerpo.title ?? cuerpo.family_name}));
    tipo('alta_simulada');
    saltado += salto;
    if (process.env.SIM_ESPERA_MS) await new Promise(r => esperar(r, Number(process.env.SIM_ESPERA_MS)));
    if (process.env.SIM_CORTE === 'despues_del_alta') { db.close(); process.exit(137); }
    if (process.env.SIM_ALTA === 'error_500') return json({message: 'simulado'}, 500);
    if (process.env.SIM_ALTA === 'sin_respuesta') throw new TypeError('fetch failed');
    return json({id}, 201);
  }
  const m = ruta.match(/^\/items\/(MLU\d+)$/);
  if (metodo === 'PUT' && m) { tipo('cambio_simulado'); if (cuerpo?.status) db.prepare('UPDATE _sim_items SET estado=? WHERE id=?').run(cuerpo.status, m[1]); return json({id: m[1], status: cuerpo?.status}); }
  tipo('escritura_no_simulada');
  return json({message: 'ruta_no_simulada'}, 404);
}

globalThis.fetch = async (entrada, opciones = {}) => {
  const url = new URL(typeof entrada === 'string' ? entrada : entrada.url), metodo = String(opciones.method ?? 'GET').toUpperCase();
  const cuerpo = typeof opciones.body === 'string' ? JSON.parse(opciones.body) : null;
  if (url.hostname === 'api.cloudflare.com' && /\/d1\/database\/[^/]+\/query$/.test(url.pathname)) return d1(cuerpo);
  if (url.hostname === 'api.mercadolibre.com') return ml(metodo, url, cuerpo);
  anotar('fuga', metodo, url.hostname + url.pathname, 'fuga');
  throw new TypeError(`prueba sin altas: pedido de red fuera del simulador (${url.hostname})`);
};
