// Acceso limitado al catálogo de librerías, para el servidor que las lee.
//
// El servidor NO recibe la clave de la base. Recibe una llave que sólo sirve acá, y acá sólo se puede hacer lo que
// hace el lector de librerías: anotar direcciones de fichas, pedir cuáles leer, guardar lo leído y avisar que sigue
// vivo. No hay forma de mandar una consulta propia ni de tocar otra tabla. Si esa llave se pierde, lo peor que puede
// pasar es que alguien ensucie fichas de librerías; pedidos, clientes y Mercado Libre quedan fuera de su alcance.
//
// Sólo da turno de lectura para las librerías de scripts/librerias/corre-en.mjs. Sin llave cargada, no atiende.
import * as cat from '../scripts/librerias/catalogo.mjs';
import {FUENTES} from '../scripts/librerias/fuentes.mjs';
import {EN_SERVIDOR} from '../scripts/librerias/corre-en.mjs';

const ESTADOS = ['sin_ficha', 'sin_isbn', 'vedada'];
// Lo que puede traer una ficha leída (las columnas de catalogo.mjs) y cuánto texto se acepta en cada una.
const CAMPOS = {isbn: 40, titulo: 600, autor: 600, editorial: 300, anio: 20, paginas: 20, enc: 100, idioma: 100, materia: 600, pvp: 20, cantidad: 20, peso_fuente: 20, tapa: 600, sinopsis: 6000};
const MAX_TURNO_MS = 7 * 3600000;

export class Rechazo extends Error { constructor(motivo, status = 400) { super(motivo); this.status = status; } }
const exigir = (ok, motivo, status) => { if (!ok) throw new Rechazo(motivo, status); };
const fuenteDe = id => { exigir(typeof id === 'string' && Object.hasOwn(FUENTES, id), 'fuente_desconocida'); return id; };
const duenoDe = d => { exigir(typeof d === 'string' && /^[a-z0-9-]{1,60}$/.test(d), 'dueno_invalido'); return d; };
// Una dirección sólo vale si es https y de la librería que dice ser.
function urlDe(url, fuente = null) {
  exigir(typeof url === 'string' && url.length <= 600, 'url_invalida');
  let u; try { u = new URL(url); } catch { throw new Rechazo('url_invalida'); }
  const id = Object.keys(FUENTES).find(k => FUENTES[k].host === u.host);
  exigir(u.protocol === 'https:' && id && (!fuente || id === fuente), 'url_de_otra_web');
  return url;
}
function fichaDe(f) {
  if (f === null || f === undefined) return null;
  exigir(typeof f === 'object' && !Array.isArray(f), 'ficha_invalida');
  if (f.estado !== undefined) { exigir(ESTADOS.includes(f.estado), 'estado_invalido'); return {estado: f.estado}; }
  const out = {disponible: Boolean(f.disponible)};
  for (const [k, max] of Object.entries(CAMPOS)) {
    const v = f[k];
    if (v === undefined || v === null) continue;
    exigir(typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)), 'ficha_invalida');
    out[k] = typeof v === 'string' ? v.slice(0, max) : v;
  }
  exigir(out.isbn && out.titulo, 'ficha_invalida');
  return out;
}

// Cada operación es una función del lector, con sus datos revisados. La hora la pone siempre este lado.
export const OPERACIONES = {
  preparar: q => cat.preparar(q).then(() => true),
  hayQueDescubrir: (q, a, t) => cat.hayQueDescubrir(q, fuenteDe(a.fuente), t, a.dias === 1 ? 1 : 7),
  guardarUrls: (q, a, t) => {
    const fuente = fuenteDe(a.fuente);
    exigir(Array.isArray(a.urls) && a.urls.length <= 500, 'demasiadas_urls');
    return cat.guardarUrls(q, fuente, a.urls.map(u => ({url: urlDe(u?.url, fuente), lastmod: u?.lastmod == null ? null : String(u.lastmod).slice(0, 40)})), t);
  },
  proximas: (q, a, t) => cat.proximas(q, fuenteDe(a.fuente), Math.min(100, Math.max(1, Number(a.n) || 40)), t),
  guardarFicha: (q, a, t) => cat.guardarFicha(q, urlDe(a.url), fichaDe(a.ficha), t).then(() => true),
  resumen: (q, a) => cat.resumen(q, fuenteDe(a.fuente)),
  tomarTurno: (q, a, t) => {
    const fuente = fuenteDe(a.fuente);
    // Sólo las librerías mudadas: las demás las sigue leyendo GitHub.
    if (!EN_SERVIDOR.includes(fuente)) return false;
    return cat.tomarTurno(q, fuente, duenoDe(a.dueno), Math.min(MAX_TURNO_MS, Math.max(60000, Number(a.ms) || 0)), t);
  },
  latido: (q, a, t) => cat.latido(q, fuenteDe(a.fuente), duenoDe(a.dueno), t),
  soltarTurno: (q, a, t) => cat.soltarTurno(q, fuenteDe(a.fuente), duenoDe(a.dueno), a.ultimo && typeof a.ultimo === 'object' ? {corte: String(a.ultimo.corte ?? '').slice(0, 60), leidas: Number(a.ultimo.leidas) || 0, ilegibles: Number(a.ultimo.ilegibles) || 0} : null, t).then(() => true),
};

const consultaDe = db => async (sql, params = []) => (await db.prepare(sql).bind(...params).all()).results ?? [];
async function mismaLlave(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
// "¿Siguen vivas las lecturas del servidor?" Sin llave y sin datos de libros: librería y minutos desde la última señal.
// Responde 503 si alguna librería mudada lleva más de 9 horas callada (el ciclo más largo es de 8), para que un monitor de afuera avise.
export async function salud(query, ahora = Date.now(), mudadas = EN_SERVIDOR) {
  if (!mudadas.length) return {status: 200, json: {mudadas: 0}};
  const filas = await query(`SELECT fuente,latido_at FROM ${cat.TABLA_TURNOS}`).catch(() => []);
  const tiendas = mudadas.map(f => { const l = filas.find(r => r.fuente === f)?.latido_at; return {fuente: f, minutos_sin_senal: l ? Math.round((ahora - l) / 60000) : null}; });
  const calladas = tiendas.filter(t => t.minutos_sin_senal === null || t.minutos_sin_senal > 540).map(t => t.fuente);
  return {status: calladas.length ? 503 : 200, json: {mudadas: mudadas.length, calladas, tiendas}};
}

export async function atender(request, env, {ahora = Date.now()} = {}) {
  const url = new URL(request.url), query = consultaDe(env.DB);
  if (request.method === 'GET' && url.pathname === '/salud') return salud(query, ahora);
  exigir(request.method === 'POST' && url.pathname === '/op', 'no_existe', 404);
  // Sin llave configurada (o corta) el acceso está apagado: no se atiende a nadie.
  exigir(typeof env.LIBRERIAS_TOKEN === 'string' && env.LIBRERIAS_TOKEN.length >= 32, 'apagado', 503);
  const llave = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  exigir(await mismaLlave(llave, env.LIBRERIAS_TOKEN), 'sin_permiso', 401);
  const texto = await request.text();
  exigir(texto.length <= 400000, 'pedido_muy_grande', 413);
  let cuerpo; try { cuerpo = JSON.parse(texto); } catch { throw new Rechazo('pedido_invalido'); }
  exigir(cuerpo && typeof cuerpo.op === 'string' && Object.hasOwn(OPERACIONES, cuerpo.op), 'operacion_desconocida');
  return {status: 200, json: {ok: true, resultado: await OPERACIONES[cuerpo.op](query, cuerpo.args && typeof cuerpo.args === 'object' ? cuerpo.args : {}, ahora)}};
}

export default {
  async fetch(request, env) {
    let r;
    try { r = await atender(request, env); }
    catch (e) { r = e instanceof Rechazo ? {status: e.status, json: {ok: false, error: e.message}} : {status: 500, json: {ok: false, error: 'error_interno'}}; }
    return new Response(JSON.stringify(r.json), {status: r.status, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}});
  },
};
