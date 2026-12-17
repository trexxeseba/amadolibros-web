// /panel/utu — control de adjudicaciones estatales (UTU 313 y las que vengan).
//
// Una página para Gaby, Lola y Seba, con la misma sesión del panel. El estado
// vive en D1 (utu_adjudicaciones) y cada guardado deja el documento anterior en
// utu_historial, que es a la vez la copia de seguridad y el "deshacer".
// Nada de acá compra ni cancela en ningún proveedor: solo registra y recomienda.
import { deriveSessionSecret, hasValidSession, resolvePanelConfig } from '../../_shared/panel-auth.js';
import { LOGICA } from '../../_shared/utu-logica.js';
import { UTU_313_ID, adjudicacionVacia, semillaUtu313 } from '../../_shared/utu-semilla.js';
import { paginaUtu, scriptUtu } from '../../_shared/utu-app.js';

const ORIGIN = 'https://www.amadolibros.com';
const USUARIOS = new Set(LOGICA.USUARIOS.map(u => u.id));
const MAX_DOC_BYTES = 900 * 1024;
const MAX_ADJUNTO_BYTES = 1.5 * 1024 * 1024;
const TIPOS_ADJUNTO = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf']);
const ID_RE = /^[a-z0-9-]{3,60}$/;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' },
});
const error = (codigo, status) => json({ ok: false, error: codigo }, status);

async function leer(db, id) {
  return db.prepare('SELECT id, nombre, doc, version, updated_at, updated_by FROM utu_adjudicaciones WHERE id=?').bind(id).first();
}

async function asegurarSemilla(db, now) {
  const doc = semillaUtu313();
  // Si nadie cambió nada desde la carga inicial, se actualiza a la carga más nueva.
  await db.prepare("UPDATE utu_adjudicaciones SET doc=?, updated_at=? WHERE id=? AND version=1 AND updated_by='Carga inicial' AND doc<>?")
    .bind(JSON.stringify(doc), now, UTU_313_ID, JSON.stringify(doc)).run();
  await db.prepare('INSERT OR IGNORE INTO utu_adjudicaciones (id, nombre, doc, version, updated_at, updated_by) VALUES (?, ?, ?, 1, ?, ?)')
    .bind(UTU_313_ID, doc.meta.nombre, JSON.stringify(doc), now, 'Carga inicial').run();
}

const salida = row => ({ ok: true, id: row.id, version: Number(row.version), doc: JSON.parse(row.doc), actualizado: { quien: row.updated_by, cuando: row.updated_at } });

/** Guarda si nadie guardó antes. Devuelve la fila nueva o null si hubo conflicto. */
async function guardar(db, row, doc, { quien, descripcion, now }) {
  const texto = JSON.stringify(doc);
  const version = Number(row.version) + 1;
  const res = await db.prepare('UPDATE utu_adjudicaciones SET doc=?, nombre=?, version=?, updated_at=?, updated_by=? WHERE id=? AND version=?')
    .bind(texto, String(doc.meta.nombre || row.nombre).slice(0, 200), version, now, quien, row.id, Number(row.version)).run();
  if (Number(res?.meta?.changes) !== 1) return null;
  await db.prepare('INSERT INTO utu_historial (adj_id, version, quien, cuando, descripcion, doc_antes) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(row.id, version, quien, now, descripcion, row.doc).run();
  return { ...row, doc: texto, version, updated_at: now, updated_by: quien };
}

function quienValido(valor) {
  const q = String(valor || '').toLowerCase();
  return USUARIOS.has(q) ? q : '';
}

async function leerJson(request) {
  if (Number(request.headers.get('content-length')) > MAX_DOC_BYTES + 4096) return { error: 'demasiado_grande' };
  try { return { body: await request.json() }; } catch { return { error: 'json_invalido' }; }
}

export function createUtuHandler({ origin = ORIGIN, getNow = () => new Date(), exigirProduccion = true } = {}) {
  return async ({ request, env, params }) => {
    const url = new URL(request.url);
    if (url.origin !== origin || (exigirProduccion && env.APP_ENV !== 'production')) return new Response('No disponible.', { status: 403 });
    const config = resolvePanelConfig(env);
    const sesion = config.ok && await hasValidSession(request, await deriveSessionSecret(config.password));
    const partes = [].concat(params?.path || []).filter(Boolean);
    if (!sesion) return partes[0] === 'api' ? error('sin_sesion', 401) : Response.redirect(`${origin}/panel`, 303);

    const db = env.ORDERS_DB;
    if (!db) return error('sin_base', 503);
    const now = getNow().toISOString();

    if (!partes.length && request.method === 'GET') return paginaUtu();
    if (partes[0] === 'app.js' && request.method === 'GET') return scriptUtu();

    if (partes[0] === 'adjunto' && partes[1] && request.method === 'GET') {
      const a = await db.prepare('SELECT nombre, tipo, datos FROM utu_adjuntos WHERE id=?').bind(partes[1]).first();
      if (!a) return new Response('No encontrado.', { status: 404 });
      const bytes = a.datos instanceof ArrayBuffer ? new Uint8Array(a.datos) : new Uint8Array(a.datos);
      return new Response(bytes, { headers: {
        'Content-Type': TIPOS_ADJUNTO.has(a.tipo) ? a.tipo : 'application/octet-stream',
        'Content-Disposition': `inline; filename="${encodeURIComponent(a.nombre)}"`,
        'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      } });
    }

    if (partes[0] !== 'api') return new Response('No encontrado.', { status: 404 });
    const ruta = partes[1] || '';
    const id = url.searchParams.get('id') || UTU_313_ID;
    if (!ID_RE.test(id)) return error('id_invalido', 400);

    if (request.method === 'GET') {
      if (ruta === 'estado') {
        if (id === UTU_313_ID) await asegurarSemilla(db, now);
        const row = await leer(db, id);
        return row ? json(salida(row)) : error('no_existe', 404);
      }
      if (ruta === 'version') {
        const row = await db.prepare('SELECT version, updated_at, updated_by FROM utu_adjudicaciones WHERE id=?').bind(id).first();
        return row ? json({ ok: true, version: Number(row.version), actualizado: { quien: row.updated_by, cuando: row.updated_at } }) : error('no_existe', 404);
      }
      if (ruta === 'historial') {
        const res = await db.prepare('SELECT id, version, quien, cuando, descripcion FROM utu_historial WHERE adj_id=? ORDER BY id DESC LIMIT 300').bind(id).all();
        return json({ ok: true, cambios: res?.results || [] });
      }
      if (ruta === 'lista') {
        await asegurarSemilla(db, now);
        const res = await db.prepare('SELECT id, nombre, updated_at FROM utu_adjudicaciones ORDER BY updated_at DESC').bind().all();
        return json({ ok: true, adjudicaciones: res?.results || [] });
      }
      return error('no_encontrado', 404);
    }

    if (request.method !== 'POST') return error('metodo', 405);
    if (request.headers.get('origin') !== origin) return error('origen', 403);

    if (ruta === 'adjunto') {
      if (Number(request.headers.get('content-length')) > MAX_ADJUNTO_BYTES + 8192) return error('adjunto_grande', 413);
      let form;
      try { form = await request.formData(); } catch { return error('form_invalido', 400); }
      const quien = quienValido(form.get('quien'));
      const archivo = form.get('archivo');
      if (!quien) return error('quien', 400);
      if (!archivo || typeof archivo.arrayBuffer !== 'function') return error('sin_archivo', 400);
      if (!TIPOS_ADJUNTO.has(archivo.type)) return error('tipo_no_permitido', 415);
      const datos = new Uint8Array(await archivo.arrayBuffer());
      if (datos.byteLength > MAX_ADJUNTO_BYTES) return error('adjunto_grande', 413);
      const adjId = `a${Date.now().toString(36)}${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
      const nombre = String(archivo.name || 'comprobante').slice(0, 120);
      await db.prepare('INSERT INTO utu_adjuntos (id, adj_id, titulo_id, nombre, tipo, tamano, datos, quien, cuando) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(adjId, id, String(form.get('tituloId') || '').slice(0, 40), nombre, archivo.type, datos.byteLength, datos, quien, now).run();
      return json({ ok: true, adjunto: { id: adjId, nombre, tipo: archivo.type, tamano: datos.byteLength, quien, cuando: now } });
    }

    const { body, error: e } = await leerJson(request);
    if (e) return error(e, 400);
    const quien = quienValido(body?.quien);
    if (!quien) return error('quien', 400);
    const nombreQuien = LOGICA.USUARIOS.find(u => u.id === quien).nombre;

    if (ruta === 'cambio') {
      const row = await leer(db, id);
      if (!row) return error('no_existe', 404);
      if (Number(body.version) !== Number(row.version)) return json({ ...salida(row), ok: false, error: 'conflicto' }, 409);
      const invalido = LOGICA.validarDoc(body.doc);
      if (invalido) return error(invalido, 400);
      if (JSON.stringify(body.doc).length > MAX_DOC_BYTES) return error('demasiado_grande', 413);
      const descripcion = String(body.descripcion || 'Cambio').slice(0, 300);
      const nueva = await guardar(db, row, body.doc, { quien: nombreQuien, descripcion, now });
      if (!nueva) return json({ ...salida(await leer(db, id)), ok: false, error: 'conflicto' }, 409);
      return json(salida(nueva));
    }

    if (ruta === 'deshacer') {
      const row = await leer(db, id);
      if (!row) return error('no_existe', 404);
      const h = await db.prepare('SELECT id, descripcion, doc_antes FROM utu_historial WHERE id=? AND adj_id=?').bind(Number(body.historialId), id).first();
      if (!h || !h.doc_antes) return error('sin_historial', 404);
      const posteriores = await db.prepare('SELECT COUNT(*) AS n FROM utu_historial WHERE adj_id=? AND id>?').bind(id, h.id).first();
      const doc = JSON.parse(h.doc_antes);
      const extra = Number(posteriores?.n) ? ` (y ${posteriores.n} posteriores)` : '';
      const nueva = await guardar(db, row, doc, { quien: nombreQuien, descripcion: `Deshizo: ${h.descripcion}${extra}`.slice(0, 300), now });
      if (!nueva) return error('conflicto', 409);
      return json(salida(nueva));
    }

    if (ruta === 'nueva') {
      const nombre = String(body.nombre || '').trim().slice(0, 120);
      const nuevoId = String(body.nuevoId || body.ordenCompra || nombre).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      if (!nombre || !ID_RE.test(nuevoId)) return error('datos_invalidos', 400);
      const doc = adjudicacionVacia({ nombre, organismo: String(body.organismo || '').slice(0, 120), ordenCompra: String(body.ordenCompra || '').slice(0, 60), fechaLimite: /^\d{4}-\d{2}-\d{2}$/.test(body.fechaLimite || '') ? body.fechaLimite : '' });
      const res = await db.prepare('INSERT OR IGNORE INTO utu_adjudicaciones (id, nombre, doc, version, updated_at, updated_by) VALUES (?, ?, ?, 1, ?, ?)')
        .bind(nuevoId, nombre, JSON.stringify(doc), now, nombreQuien).run();
      if (Number(res?.meta?.changes) !== 1) return error('ya_existe', 409);
      return json({ ok: true, id: nuevoId });
    }

    return error('no_encontrado', 404);
  };
}

export const onRequest = createUtuHandler();
