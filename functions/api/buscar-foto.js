// GET  /api/buscar-foto -> { activa }
// POST /api/buscar-foto (cuerpo: la imagen JPEG, PNG o WebP) -> { resultado, texto, leido, libros, whatsapp, buscar }
// Ver functions/_shared/buscar-foto.js. La foto no se guarda: se lee, se manda al modelo y se descarta.
// Apagada por defecto: hace falta BUSCAR_FOTO=1. También la apaga AMADITO=0, porque comparte el presupuesto de Tulio.
import { TOPES, cerrar, reservar } from '../_shared/amadito.js';
import { MAX_BYTES, buscarPorFoto, respuestaDe, revisarImagen } from '../_shared/buscar-foto.js';
import { mismoOrigen, quienEs } from './amadito.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
});

export const fotoActiva = env => env?.BUSCAR_FOTO === '1' && env?.AMADITO !== '0' && Boolean(String(env?.ANTHROPIC_API_KEY || '').trim()) && Boolean(env?.ORDERS_DB);

export function createBuscarFoto({ now = Date.now, fetchFn = (...a) => fetch(...a), buscar, ver } = {}) {
  return async function onRequest(ctx) {
    const { request, env } = ctx;
    if (request.method === 'GET') return json({ activa: fotoActiva(env) });
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
    if (!mismoOrigen(request)) return json({ error: 'no_disponible' }, 403);
    // Apagada, sin clave o sin registro de gasto: no se lee la foto ni se gasta. La página sigue con texto y WhatsApp.
    const noDisponible = () => json(respuestaDe('no_disponible'));
    if (!fotoActiva(env)) return noDisponible();

    if (Number(request.headers.get('Content-Length') || 0) > MAX_BYTES) return json({ error: 'grande' }, 413);
    let imagen;
    try { imagen = revisarImagen(request.headers.get('Content-Type'), new Uint8Array(await request.arrayBuffer())); } catch { return json({ error: 'formato' }, 400); }
    if (imagen.error) return json({ error: imagen.error }, imagen.status);

    const apiKey = String(env.ANTHROPIC_API_KEY).trim();
    const db = env.ORDERS_DB;
    const ahora = now();
    const id = crypto.randomUUID();
    let hueco = false;
    try { hueco = await reservar(db, { id, quien: await quienEs(request, apiKey, ahora), ahora }); } catch { /* sin registro de gasto no se gasta */ }
    if (!hueco) return noDisponible();

    // Si el cierre falla queda la reserva entera: el gasto anotado nunca es menor que el real.
    const cierre = datos => cerrar(db, { id, ...datos }).catch(() => {});
    try {
      const r = await buscarPorFoto({ ctx, apiKey, tipo: imagen.tipo, bytes: imagen.bytes, fetchFn, buscar, ver, signal: AbortSignal.timeout(40000) });
      await cierre({ usd: r.usd, libros: r.respuesta.libros.length, aWhatsapp: 0, estado: r.estado });
      return json(r.respuesta);
    } catch (error) {
      const motivo = String(error?.message || error).slice(0, 60);
      console.error(JSON.stringify({ event: 'buscar_foto_falla', motivo }));
      await cierre({ usd: /^api \d/.test(motivo) ? error.usd || 0 : TOPES.reservaUsd, estado: `foto:falla:${motivo}` });
      return noDisponible();
    }
  };
}

export const onRequest = createBuscarFoto();
