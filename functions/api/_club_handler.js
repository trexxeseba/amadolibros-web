/**
 * Club Amado — API de "Mi cuenta".
 *
 *   GET  /api/club/yo       saldo, nivel, vencimientos y movimientos
 *   POST /api/club/enlace   { email } → manda el enlace para entrar
 *   POST /api/club/entrar   { t } → abre la sesión con un enlace (mail o WhatsApp)
 *   POST /api/club/correo   { email } → manda un código; { email, codigo } → suma el correo a la cuenta
 *   POST /api/club/perfil   { nombre, cumple } (cumple como DD/MM)
 *   POST /api/club/salir
 *
 * Nada de esto toca pedidos, precios ni pagos.
 */
import {
  TOPE_USO, UMBRAL_COLECCIONISTA_UYU, emailTapado, fechaMontevideo, normalizarCumple,
  normalizarEmail, telefonoTapado,
} from '../_shared/club-logic.js';
import { acreditarPedidosWeb, asegurarMiembro, estadoMiembro, fusionarMiembros } from '../_shared/club-db.js';
import { abrirSesionClub, cerrarSesionClub, resolverMiembro } from '../_shared/club-sesion.js';
import { consumirCodigoCorreo, consumirEnlace, crearCodigoCorreo, crearEnlace, hashIp, limiteMail } from '../_shared/club-enlaces.js';
import { WHATSAPP_DISPLAY } from '../_shared/club-textos.js';

const MAX_BODY = 4096;
const RESEND_ENDPOINT = 'https://api.resend.com/emails';

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...extra },
  });
}

function mismoOrigen(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(request.url).host; } catch { return false; }
}

async function leerJson(request) {
  if (!String(request.headers.get('Content-Type') || '').toLowerCase().includes('application/json')) return { error: json({ error: 'Content-Type debe ser application/json.' }, 415) };
  if (!mismoOrigen(request)) return { error: json({ error: 'Origen no permitido.' }, 403) };
  try {
    const texto = await request.text();
    if (new TextEncoder().encode(texto).byteLength > MAX_BODY) return { error: json({ error: 'Solicitud demasiado grande.' }, 413) };
    return { body: texto ? JSON.parse(texto) : {} };
  } catch {
    return { error: json({ error: 'JSON inválido.' }, 400) };
  }
}

function sinBase() {
  return json({ error: 'Servicio no disponible.' }, 503);
}

function cumpleVisible(cumple) {
  if (!cumple) return null;
  const [m, d] = cumple.split('-');
  return `${d}/${m}`;
}

function movimientoPublico(m) {
  return {
    fecha: m.fecha,
    tipo: m.tipo,
    monto: Number(m.monto),
    detalle: m.detalle || '',
    vence_at: m.vence_at || null,
    cuenta: m.cuenta !== false,
  };
}

/** Lo que ve el cliente. Nunca el correo ni el celular completos. */
export async function cuentaPublica(db, miembroId, now) {
  const datos = await estadoMiembro(db, miembroId, now);
  if (!datos) return null;
  const { miembro, llaves, movimientos, estado } = datos;
  return {
    autenticado: true,
    nombre: miembro.nombre || '',
    cumple: cumpleVisible(miembro.cumple),
    contactos: llaves.map(l => ({ tipo: l.tipo, valor: l.tipo === 'tel' ? telefonoTapado(l.valor) : emailTapado(l.valor) })),
    ...estado,
    umbral_coleccionista_uyu: UMBRAL_COLECCIONISTA_UYU,
    tope_uso_pct: Math.round(TOPE_USO * 100),
    movimientos: movimientos.slice(0, 20).map(movimientoPublico),
  };
}

// ─── GET /api/club/yo ────────────────────────────────────────────────────────
export function crearYoHandler({ getNow = () => new Date() } = {}) {
  return async function onRequest({ request, env }) {
    if (request.method !== 'GET') return json({ error: 'Método no permitido.' }, 405, { Allow: 'GET' });
    const db = env?.ORDERS_DB;
    if (!db) return sinBase();
    const now = getNow();
    let quien;
    try {
      quien = await resolverMiembro(request, db, now);
    } catch (error) {
      console.error('[club] yo', error?.name);
      return sinBase();
    }
    if (!quien) return json({ autenticado: false });
    // Las compras web pagadas aparecen apenas se confirma el pago, sin esperar la noche.
    try {
      const { results } = await db.prepare("SELECT valor FROM club_llaves WHERE miembro_id = ? AND tipo = 'email'").bind(quien.miembroId).all();
      for (const { valor } of results || []) await acreditarPedidosWeb(db, { now, email: valor, limite: 20 });
    } catch (error) {
      console.error('[club] acreditar al mirar', error?.name);
    }
    const cuenta = await cuentaPublica(db, quien.miembroId, now);
    return json(cuenta ? { ...cuenta, via: quien.via } : { autenticado: false });
  };
}

// ─── POST /api/club/enlace ───────────────────────────────────────────────────
export function textoMailEnlace(url) {
  const asunto = 'Tu enlace para entrar a Club Amado';
  const texto = [
    'Hola,',
    '',
    'Con este enlace entrás a tu cuenta de Club Amado y ves tus amaditos:',
    url,
    '',
    'El enlace sirve una vez y dura 30 minutos. Si no lo pediste vos, podés ignorar este correo.',
    '',
    'Amado Libros',
    `WhatsApp ${WHATSAPP_DISPLAY}`,
  ].join('\n');
  const html = `<!doctype html><html lang="es"><body style="font-family:Georgia,serif;color:#18120e;max-width:520px;margin:0 auto;padding:24px;line-height:1.5">
<p>Hola,</p>
<p>Con este enlace entrás a tu cuenta de <strong>Club Amado</strong> y ves tus amaditos:</p>
<p style="margin:28px 0"><a href="${url}" style="background:#18120e;color:#fff;padding:14px 22px;border-radius:8px;text-decoration:none;font-family:system-ui,sans-serif;font-weight:600">Entrar a Mi cuenta</a></p>
<p style="font-size:14px;color:#5b4f46">El enlace sirve una vez y dura 30 minutos. Si no lo pediste vos, podés ignorar este correo.</p>
<p style="font-size:14px;color:#5b4f46">Amado Libros · WhatsApp ${WHATSAPP_DISPLAY}</p>
</body></html>`;
  return { subject: asunto, text: texto, html };
}

async function mandarMail(fetchFn, { apiKey, from, to, mail }) {
  const res = await fetchFn(RESEND_ENDPOINT, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], ...mail }),
  });
  if (!res.ok) throw new Error(`RESEND_HTTP_${res.status}`);
}

export function crearEnlaceHandler({ getNow = () => new Date(), fetchFn = (...a) => fetch(...a) } = {}) {
  return async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    const { body, error } = await leerJson(request);
    if (error) return error;
    const email = normalizarEmail(body?.email);
    if (!email) return json({ error: 'Revisá el correo: parece que le falta algo.' }, 400);
    const db = env?.ORDERS_DB;
    const apiKey = String(env?.RESEND_API_KEY || '').trim();
    const from = String(env?.SALES_NOTIFICATION_FROM || '').trim();
    if (!db || !apiKey || !from) return sinBase();

    const now = getNow();
    const ipHash = await hashIp(request.headers.get('CF-Connecting-IP'), fechaMontevideo(now));
    const limite = await limiteMail(db, { email, ipHash, now });
    // La respuesta es la misma haya o no cuenta con ese correo.
    const listo = json({ ok: true, mensaje: 'Te mandamos un enlace a tu correo. Abrilo desde este mismo dispositivo para entrar.' });
    if (limite === 'dia') return json({ error: 'Hoy mandamos muchos enlaces. Escribinos por WhatsApp y te ayudamos a entrar.' }, 429);
    if (limite) return json({ error: 'Ya te mandamos un enlace hace un rato. Revisá tu correo, también en promociones o spam.' }, 429);

    const token = await crearEnlace(db, { tipo: 'mail', valor: email, ipHash, now });
    const url = `${new URL(request.url).origin}/mi-cuenta?t=${token}`;
    try {
      await mandarMail(fetchFn, { apiKey, from, to: email, mail: textoMailEnlace(url) });
    } catch (e) {
      console.error('[club] mail enlace', e?.message);
      return json({ error: 'No pudimos mandar el correo. Probá de nuevo en unos minutos o escribinos por WhatsApp.' }, 502);
    }
    return listo;
  };
}

// ─── POST /api/club/entrar ───────────────────────────────────────────────────
export function crearEntrarHandler({ getNow = () => new Date() } = {}) {
  return async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    const { body, error } = await leerJson(request);
    if (error) return error;
    const db = env?.ORDERS_DB;
    if (!db) return sinBase();
    const now = getNow();
    const enlace = await consumirEnlace(db, String(body?.t || ''), now);
    if (!enlace) return json({ error: 'Este enlace ya se usó o venció. Pedí uno nuevo y entrás enseguida.' }, 410);

    const tipo = enlace.tipo === 'mail' ? 'email' : 'tel';
    const { id } = await asegurarMiembro(db, {
      tipo, valor: enlace.valor, origen: tipo === 'email' ? 'registro' : 'whatsapp', verificada: true, now,
    });
    // Si ya estaba adentro con otra ficha (su correo o su Google), es la misma persona.
    const antes = await resolverMiembro(request, db, now).catch(() => null);
    let miembroId = id;
    if (antes && antes.miembroId !== id) miembroId = await fusionarMiembros(db, { deId: id, aId: antes.miembroId });
    const cookie = await abrirSesionClub(db, { miembroId, via: enlace.tipo, now });
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  };
}

// ─── POST /api/club/correo ───────────────────────────────────────────────────
export function textoMailCodigo(codigo) {
  const visible = `${codigo.slice(0, 4)}-${codigo.slice(4)}`;
  const subject = 'Tu código para sumar este correo a Club Amado';
  const text = [
    'Hola,',
    '',
    'Con este código sumás tu correo a tu cuenta de Club Amado:',
    visible,
    '',
    'Escribilo en la pantalla de Mi cuenta donde lo pediste. Dura 30 minutos.',
    'Es personal: no lo compartas con nadie. Si no lo pediste vos, podés ignorar este correo.',
    '',
    'Amado Libros',
    `WhatsApp ${WHATSAPP_DISPLAY}`,
  ].join('\n');
  const html = `<!doctype html><html lang="es"><body style="font-family:Georgia,serif;color:#18120e;max-width:520px;margin:0 auto;padding:24px;line-height:1.5">
<p>Hola,</p>
<p>Con este código sumás tu correo a tu cuenta de <strong>Club Amado</strong>:</p>
<p style="margin:28px 0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:28px;font-weight:700;letter-spacing:3px">${visible}</p>
<p>Escribilo en la pantalla de Mi cuenta donde lo pediste. Dura 30 minutos.</p>
<p style="font-size:14px;color:#5b4f46">Es personal: no lo compartas con nadie. Si no lo pediste vos, podés ignorar este correo.</p>
<p style="font-size:14px;color:#5b4f46">Amado Libros · WhatsApp ${WHATSAPP_DISPLAY}</p>
</body></html>`;
  return { subject, text, html };
}

/**
 * Suma un correo a la cuenta abierta, para volver a entrar sin pedir otro enlace
 * de WhatsApp. Si ese correo ya tenía ficha propia, las dos quedan en una.
 */
export function crearCorreoHandler({ getNow = () => new Date(), fetchFn = (...a) => fetch(...a) } = {}) {
  return async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    const { body, error } = await leerJson(request);
    if (error) return error;
    const db = env?.ORDERS_DB;
    if (!db) return sinBase();
    const now = getNow();
    const quien = await resolverMiembro(request, db, now);
    if (!quien) return json({ error: 'Tu sesión terminó. Entrá de nuevo para sumar tu correo.' }, 401);
    const { miembroId } = quien;
    const email = normalizarEmail(body?.email);
    if (!email) return json({ error: 'Revisá el correo: parece que le falta algo.' }, 400);
    const yaTiene = await db.prepare("SELECT 1 AS si FROM club_llaves WHERE miembro_id = ? AND tipo = 'email' LIMIT 1").bind(miembroId).first();
    if (yaTiene) return json({ error: 'Tu cuenta ya tiene un correo. Si querés cambiarlo, escribinos por WhatsApp.' }, 409);

    if (body?.codigo !== undefined) {
      if (!await consumirCodigoCorreo(db, { miembroId, email, codigo: body.codigo, now })) {
        return json({ error: 'Ese código no coincide o ya venció. Revisalo o pedí uno nuevo.' }, 400);
      }
      const { id } = await asegurarMiembro(db, { tipo: 'email', valor: email, origen: 'registro', verificada: true, now });
      await fusionarMiembros(db, { deId: id, aId: miembroId });
      try {
        await acreditarPedidosWeb(db, { now, email, limite: 20 });
      } catch (e) {
        console.error('[club] acreditar al sumar correo', e?.name);
      }
      return json({ ok: true, cuenta: await cuentaPublica(db, miembroId, now) });
    }

    const apiKey = String(env?.RESEND_API_KEY || '').trim();
    const from = String(env?.SALES_NOTIFICATION_FROM || '').trim();
    if (!apiKey || !from) return sinBase();
    const ipHash = await hashIp(request.headers.get('CF-Connecting-IP'), fechaMontevideo(now));
    const limite = await limiteMail(db, { email, ipHash, now });
    if (limite === 'dia') return json({ error: 'Hoy mandamos muchos correos. Probá mañana o escribinos por WhatsApp.' }, 429);
    if (limite) return json({ error: 'Ya te mandamos un correo hace un rato. Revisá también promociones o spam.' }, 429);
    const codigo = await crearCodigoCorreo(db, { miembroId, email, ipHash, now });
    try {
      await mandarMail(fetchFn, { apiKey, from, to: email, mail: textoMailCodigo(codigo) });
    } catch (e) {
      console.error('[club] mail codigo', e?.message);
      return json({ error: 'No pudimos mandar el correo. Probá de nuevo en unos minutos o escribinos por WhatsApp.' }, 502);
    }
    return json({ ok: true, mensaje: 'Te mandamos un código a tu correo. Escribilo acá para terminar.' });
  };
}

// ─── POST /api/club/perfil ───────────────────────────────────────────────────
export function crearPerfilHandler({ getNow = () => new Date() } = {}) {
  return async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    const { body, error } = await leerJson(request);
    if (error) return error;
    const db = env?.ORDERS_DB;
    if (!db) return sinBase();
    const now = getNow();
    const quien = await resolverMiembro(request, db, now);
    if (!quien) return json({ error: 'Entrá a tu cuenta para guardar tus datos.' }, 401);
    const nombre = String(body?.nombre ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
    let cumple = null;
    if (body?.cumple) {
      cumple = normalizarCumple(body.cumple);
      if (!cumple) return json({ error: 'Revisá la fecha de cumpleaños: día y mes, por ejemplo 07/03.' }, 400);
    }
    // El cumpleaños se guarda una vez: cambiarlo después lo hace el equipo.
    await db.prepare('UPDATE club_miembros SET nombre = COALESCE(?, nombre), cumple = COALESCE(cumple, ?) WHERE id = ?')
      .bind(nombre, cumple, quien.miembroId).run();
    return json({ ok: true, cuenta: await cuentaPublica(db, quien.miembroId, now) });
  };
}

// ─── POST /api/club/salir ────────────────────────────────────────────────────
export function crearSalirHandler({ getNow = () => new Date() } = {}) {
  return async function onRequest({ request, env }) {
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    if (!mismoOrigen(request)) return json({ error: 'Origen no permitido.' }, 403);
    const db = env?.ORDERS_DB;
    if (!db) return sinBase();
    const cookie = await cerrarSesionClub(request, db, getNow());
    return json({ ok: true }, 200, { 'Set-Cookie': cookie });
  };
}
