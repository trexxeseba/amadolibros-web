// Acceso limitado al catálogo de librerías, para el servidor que las lee.
//
// El servidor NO recibe la clave de la base. Recibe una llave que sólo sirve acá, y acá sólo se puede hacer lo que
// hace el lector de librerías: anotar direcciones de fichas, pedir cuáles leer, guardar lo leído y avisar que sigue
// vivo. No hay forma de mandar una consulta propia ni de tocar otra tabla. Si esa llave se pierde, lo peor que puede
// pasar es que alguien ensucie fichas de librerías; pedidos, clientes y Mercado Libre quedan fuera de su alcance.
//
// Sólo da turno de lectura, y sólo deja guardar, para las librerías de scripts/librerias/corre-en.mjs y mientras
// quien escribe tenga el turno. No crea ni cambia tablas: eso lo hace el lector de GitHub, con la clave de la base.
// Sin llave cargada, no atiende.
import * as cat from '../scripts/librerias/catalogo.mjs';
import {FUENTES} from '../scripts/librerias/fuentes.mjs';
import {EN_SERVIDOR} from '../scripts/librerias/corre-en.mjs';
import {ritmoDe} from '../scripts/librerias/ritmo.mjs';
import {notifyHealthcheck} from '../worker-sync/healthcheck.js';

const ESTADOS = ['sin_ficha', 'sin_isbn', 'vedada'];
// Lo que puede traer una ficha leída (las columnas de catalogo.mjs) y cuánto texto se acepta en cada una.
const CAMPOS = {isbn: 40, titulo: 600, autor: 600, editorial: 300, anio: 20, paginas: 20, enc: 100, idioma: 100, materia: 600, pvp: 20, cantidad: 20, peso_fuente: 20, tapa: 600, sinopsis: 6000};
// El turno del servidor dura poco y se renueva con cada señal de vida: si el lector muere, la librería queda libre en 90 minutos.
const MAX_TURNO_MS = 90 * 60000;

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
  return {url, fuente: id};
}
// "Disponible" es sí o no. Un texto como "false" no se adivina: se rechaza.
const SI_NO = new Map([[true, true], [1, true], [false, false], [0, false], [null, false], [undefined, false]]);
function fichaDe(f) {
  if (f === null || f === undefined) return null;
  exigir(typeof f === 'object' && !Array.isArray(f), 'ficha_invalida');
  if (f.estado !== undefined) { exigir(ESTADOS.includes(f.estado), 'estado_invalido'); return {estado: f.estado}; }
  exigir(SI_NO.has(f.disponible), 'disponible_invalido');
  const out = {disponible: SI_NO.get(f.disponible)};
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
// `mudadas`: las librerías que lee el servidor. Sólo para ellas hay turno y sólo en ellas se puede guardar.
export function operaciones(mudadas = EN_SERVIDOR) {
  const mudada = fuente => { exigir(mudadas.includes(fuente), 'tienda_no_mudada', 409); return fuente; };
  return {
    hayQueDescubrir: (q, a, t) => cat.hayQueDescubrir(q, fuenteDe(a.fuente), t, a.dias === 1 ? 1 : 7),
    guardarUrls: async (q, a, t) => {
      const fuente = mudada(fuenteDe(a.fuente)), dueno = duenoDe(a.dueno);
      exigir(Array.isArray(a.urls) && a.urls.length <= 500, 'demasiadas_urls');
      const urls = a.urls.map(u => ({url: urlDe(u?.url, fuente).url, lastmod: u?.lastmod == null ? null : String(u.lastmod).slice(0, 40)}));
      exigir(await cat.turnoVigente(q, fuente, dueno, t), 'sin_turno', 409);
      return cat.guardarUrls(q, fuente, urls, t, {dueno});
    },
    proximas: (q, a, t) => cat.proximas(q, fuenteDe(a.fuente), Math.min(100, Math.max(1, Number(a.n) || 40)), t),
    // Guarda una lectura una sola vez. `seq` es el número de esa lectura: el mismo en todos sus reintentos.
    guardarFicha: async (q, a, t) => {
      const {url, fuente} = urlDe(a.url), ficha = fichaDe(a.ficha), dueno = duenoDe(a.dueno);
      mudada(fuente);
      exigir(Number.isSafeInteger(a.seq) && a.seq > 0, 'seq_invalido');
      const filas = await cat.guardarFicha(q, url, ficha, t, {fuente, dueno, seq: a.seq});
      if (filas.length) return {guardada: true};
      // No se tocó nada: o el turno ya no es de este lector (se rechaza), o esta lectura ya estaba guardada (o es más vieja).
      exigir(await cat.turnoVigente(q, fuente, dueno, t), 'sin_turno', 409);
      return {guardada: false};
    },
    resumen: (q, a) => cat.resumen(q, fuenteDe(a.fuente)),
    // El detalle de la señal de vida, sólo con llave: estado de cada librería mudada.
    estado: (q, _a, t) => estado(q, t, mudadas),
    tomarTurno: (q, a, t) => {
      const fuente = fuenteDe(a.fuente);
      // Sólo las librerías mudadas: las demás las sigue leyendo GitHub.
      if (!mudadas.includes(fuente)) return false;
      return cat.tomarTurno(q, fuente, duenoDe(a.dueno), Math.min(MAX_TURNO_MS, Math.max(60000, Number(a.ms) || 0)), t);
    },
    latido: (q, a, t) => cat.latido(q, fuenteDe(a.fuente), duenoDe(a.dueno), t, MAX_TURNO_MS),
    soltarTurno: (q, a, t) => cat.soltarTurno(q, fuenteDe(a.fuente), duenoDe(a.dueno), a.ultimo && typeof a.ultimo === 'object' ? {corte: String(a.ultimo.corte ?? '').slice(0, 60), leidas: Number(a.ultimo.leidas) || 0, ilegibles: Number(a.ultimo.ilegibles) || 0} : null, t).then(() => true),
  };
}
export const OPERACIONES = operaciones();

const consultaDe = db => async (sql, params = []) => (await db.prepare(sql).bind(...params).all()).results ?? [];
async function mismaLlave(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let d = 0; for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}
// "¿Están leyendo bien las librerías mudadas?" Una librería está bien si la está leyendo el servidor ahora, o si su
// última lectura fue del servidor, terminó sin problema y no pasó más de una vuelta y una hora. Un latido solo no
// alcanza: una lectura cortada por la web, hecha por otro lector o que murió sin cerrar es un problema.
const CORTES_BUENOS = ['al_dia', 'tiempo'], MARGEN_MIN = 60;
export async function estado(query, ahora = Date.now(), mudadas = EN_SERVIDOR) {
  const filas = await cat.turnos(query);
  return mudadas.map(fuente => {
    const f = filas.find(r => r.fuente === fuente), minutos = f?.latido_at ? Math.round((ahora - f.latido_at) / 60000) : null;
    const base = {fuente, minutos_sin_senal: minutos, corte: f?.ultimo?.corte ?? null, leidas: f?.ultimo?.leidas ?? null};
    const es = e => ({...base, estado: e, bien: e === 'leyendo' || e === 'bien'});
    if (!f) return es('sin_senal');
    if (!f.dueno.startsWith('servidor-')) return es('lee_otro');
    if (f.vence > ahora) return es('leyendo');
    if (!f.ultimo) return es('sin_cerrar');
    if (!CORTES_BUENOS.includes(f.ultimo.corte)) return es('corte_malo');
    if (minutos > ritmoDe(FUENTES[fuente]?.pais).cada_min + MARGEN_MIN) return es('atrasada');
    return es('bien');
  });
}
// La señal pública, sin llave: sólo si está todo bien y cuántas librerías tienen problema. El detalle se pide con llave
// (operación "estado"). `esperadas`: las librerías que el monitor de afuera espera ver mudadas; si falta alguna, avisa.
// Así, "cero mudadas" no pasa por bueno cuando debería haber alguna.
export async function salud(query, ahora = Date.now(), mudadas = EN_SERVIDOR, esperadas = null) {
  let tiendas;
  try { tiendas = await estado(query, ahora, mudadas); } catch { return {status: 503, json: {ok: false, motivo: 'sin_base'}}; }
  const faltan = (esperadas ?? []).filter(f => !mudadas.includes(f)).length;
  const con_problema = tiendas.filter(t => !t.bien).length + faltan;
  return {status: con_problema ? 503 : 200, json: {ok: !con_problema, mudadas: mudadas.length, con_problema}};
}

export async function atender(request, env, {ahora = Date.now(), mudadas = EN_SERVIDOR} = {}) {
  const ops = operaciones(mudadas);
  const url = new URL(request.url), query = consultaDe(env.DB);
  if (request.method === 'GET' && url.pathname === '/salud') {
    const pedidas = url.searchParams.get('esperadas');
    return salud(query, ahora, mudadas, pedidas === null ? null : pedidas.split(',').filter(Boolean).slice(0, 30));
  }
  exigir(request.method === 'POST' && url.pathname === '/op', 'no_existe', 404);
  // Sin llave configurada (o corta) el acceso está apagado: no se atiende a nadie.
  exigir(typeof env.LIBRERIAS_TOKEN === 'string' && env.LIBRERIAS_TOKEN.length >= 32, 'apagado', 503);
  const llave = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
  exigir(await mismaLlave(llave, env.LIBRERIAS_TOKEN), 'sin_permiso', 401);
  const texto = await request.text();
  exigir(texto.length <= 400000, 'pedido_muy_grande', 413);
  let cuerpo; try { cuerpo = JSON.parse(texto); } catch { throw new Rechazo('pedido_invalido'); }
  exigir(cuerpo && typeof cuerpo.op === 'string' && Object.hasOwn(ops, cuerpo.op), 'operacion_desconocida');
  return {status: 200, json: {ok: true, resultado: await ops[cuerpo.op](query, cuerpo.args && typeof cuerpo.args === 'object' ? cuerpo.args : {}, ahora)}};
}

export async function responder(request, env, opciones) {
  let r;
  try { r = await atender(request, env, opciones); }
  catch (e) { r = e instanceof Rechazo ? {status: e.status, json: {ok: false, error: e.message}} : {status: 500, json: {ok: false, error: 'error_interno'}}; }
  return new Response(JSON.stringify(r.json), {status: r.status, headers: {'content-type': 'application/json', 'cache-control': 'no-store'}});
}
// Cada 15 minutos le cuenta al monitor de afuera (Healthchecks.io) si las lecturas andan bien. Si hay un problema manda
// "falla"; si esto mismo deja de correr (Cloudflare caído, acceso borrado), el monitor avisa por el silencio.
// LIBRERIAS_AVISO_URL se carga como secreto. Sin ella no se manda nada y el acceso sigue igual.
export async function avisar(env, {ahora = Date.now(), mudadas = EN_SERVIDOR, avisador = notifyHealthcheck} = {}) {
  if (!env.LIBRERIAS_AVISO_URL) return {sent: false, reason: 'not-configured'};
  const {status} = await salud(consultaDe(env.DB), ahora, mudadas);
  return avisador({SYNC_HEALTHCHECK_URL: env.LIBRERIAS_AVISO_URL}, status === 200 ? 'success' : 'fail');
}
export default {
  fetch: (request, env) => responder(request, env),
  scheduled: (_evento, env, ctx) => ctx.waitUntil(avisar(env)),
};
