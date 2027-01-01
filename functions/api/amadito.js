// POST /api/amadito { mensajes:[{de:'persona'|'amadito',texto}], pagina } -> { texto, memoria, libros, whatsapp?, busca? }
// Con pasos:true responde en líneas JSON: los pasos a medida que pasan y al final { fin: la respuesta }.
// Ver functions/_shared/amadito.js. La charla viaja en cada pedido y no se guarda.
import { MODO, TOPES, cerrar, enlaceWhatsapp, leerCharla, reservar, responder, tieneCookie } from '../_shared/amadito.js';
import { fetchCategoryData } from '../libros/[[path]].js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
});

function mismoOrigen(request) {
  try { return new URL(request.headers.get('Origin')).host === new URL(request.url).host; } catch { return false; }
}

/** Identificador del día para el tope por persona: no permite volver a la IP. */
async function quienEs(request, secreto, ahora) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(secreto), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const texto = `amadito|${new Date(ahora).toISOString().slice(0, 10)}|${request.headers.get('CF-Connecting-IP') || ''}`;
  const firma = await crypto.subtle.sign('HMAC', k, enc.encode(texto));
  return [...new Uint8Array(firma)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function createAmadito({ now = Date.now, fetchFn = (...a) => fetch(...a), temas = fetchCategoryData, modo = MODO } = {}) {
  return async function onRequest(ctx) {
    const { request, env } = ctx;
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    if (!mismoOrigen(request) || (modo === 'prueba' && !tieneCookie(request))) return json({ error: 'no_disponible' }, 403);
    let body;
    try {
      const t = await request.text();
      if (t.length > 40000) return json({ error: 'largo' }, 413);
      body = JSON.parse(t);
    } catch { return json({ error: 'formato' }, 400); }
    const mensajes = leerCharla(body);
    const pagina = /^\/[^\s]{0,300}$/.test(body?.pagina || '') ? body.pagina : '/';
    if (!mensajes) return json({ error: 'formato' }, 400);

    const aPersona = texto => json({ texto, memoria: texto, libros: [], whatsapp: enlaceWhatsapp(mensajes.at(-1).content, pagina) });
    const apiKey = String(env?.ANTHROPIC_API_KEY || '').trim();
    const db = env?.ORDERS_DB;
    if (!apiKey || !db || env?.AMADITO === '0') return aPersona('Ahora estoy durmiendo la siesta. Por WhatsApp te atiende una persona de la librería.');

    const ahora = now();
    const id = crypto.randomUUID();
    let hueco = false;
    try { hueco = await reservar(db, { id, quien: await quienEs(request, apiKey, ahora), ahora }); } catch { /* sin registro de gasto no se gasta */ }
    if (!hueco) return aPersona('Por hoy ya conversé un montón. Seguí por WhatsApp con una persona de la librería.');

    // Si el cierre falla queda la reserva entera: el gasto anotado nunca es menor que el real.
    const cierre = datos => cerrar(db, { id, ...datos }).catch(() => {});
    const contestar = async alPaso => { try {
      const r = await responder({ ctx, apiKey, mensajes, pagina, fetchFn, temas, alPaso, signal: AbortSignal.timeout(50000) });
      await cierre({ usd: r.usd, libros: r.respuesta.libros.length, aWhatsapp: r.respuesta.whatsapp ? 1 : 0, estado: r.ajustes ? `${r.estado}:precio_quitado` : r.estado });
      const salida = json(r.respuesta);
      if (modo === 'prueba') salida.headers.set('X-Amadito-Usd', r.usd.toFixed(5)); // para medir el costo durante la prueba
      return salida;
    } catch (error) {
      const motivo = String(error?.message || error).slice(0, 60);
      console.error(JSON.stringify({ event: 'amadito_falla', motivo }));
      await cierre({ usd: /^api \d/.test(motivo) ? error.usd || 0 : TOPES.reservaUsd, estado: `falla:${motivo}` });
      return aPersona('Se me enredó el ovillo y no pude responder. Probá de nuevo en un ratito o seguí por WhatsApp.');
    } };
    if (body.pasos !== true) return contestar();

    const { readable, writable } = new TransformStream();
    const salida = writable.getWriter(), enc = new TextEncoder();
    // Si la persona cierra la página, la escritura falla y el gasto se anota igual.
    const linea = x => salida.write(enc.encode(`${JSON.stringify(x)}\n`)).catch(() => {});
    ctx.waitUntil((async () => {
      const r = await contestar(linea);
      await linea({ fin: await r.json() });
      await salida.close().catch(() => {});
    })());
    return new Response(readable, { headers: { 'Content-Type': 'application/x-ndjson;charset=UTF-8', 'Cache-Control': 'no-store, no-transform', 'X-Robots-Tag': 'noindex' } });
  };
}

export const onRequest = createAmadito();
