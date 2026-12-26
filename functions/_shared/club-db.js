/**
 * Club Amado — acceso a la base (D1). Toda la aritmética vive en club-logic.js.
 *
 * `db` es un binding de D1 (o algo con la misma forma: prepare/bind/first/all/
 * run/batch). Lo usan las Functions del sitio, el panel y la corrida nocturna
 * de GitHub Actions (por la API de D1).
 */
import {
  BIENVENIDA, CLUB_INICIO, REGALO_CUMPLE, amaditosPorCompra, estadoCuenta,
  esCumpleHoy, fechaMontevideo, usoMaximo, venceDe,
} from './club-logic.js';

const MAX_SALTOS_FUSION = 5;
const PREFIJO_ANULA = 'anula:';

function nuevoId() {
  return crypto.randomUUID();
}

/** Sigue fusionado_en hasta la ficha que quedó. */
export async function miembroVigente(db, id) {
  let actual = id;
  for (let i = 0; i < MAX_SALTOS_FUSION && actual; i++) {
    const fila = await db.prepare('SELECT id, fusionado_en FROM club_miembros WHERE id = ?').bind(actual).first();
    if (!fila) return null;
    if (!fila.fusionado_en) return fila.id;
    actual = fila.fusionado_en;
  }
  return actual;
}

export async function miembroPorLlave(db, tipo, valor) {
  if (!valor) return null;
  const fila = await db.prepare('SELECT miembro_id FROM club_llaves WHERE tipo = ? AND valor = ?').bind(tipo, valor).first();
  return fila ? miembroVigente(db, fila.miembro_id) : null;
}

/**
 * Devuelve la ficha de esa llave; si no existe, la crea con la bienvenida.
 * verificada: la persona demostró que el correo o el celular es suyo.
 */
export async function asegurarMiembro(db, { tipo, valor, origen, verificada = false, nombre = null, now = new Date() }) {
  const existente = await miembroPorLlave(db, tipo, valor);
  const at = now.toISOString();
  if (existente) {
    if (verificada) {
      await db.prepare('UPDATE club_llaves SET verificada_at = ? WHERE tipo = ? AND valor = ? AND verificada_at IS NULL')
        .bind(at, tipo, valor).run();
    }
    return { id: existente, nuevo: false };
  }
  const id = nuevoId();
  try {
    await db.batch([
      db.prepare('INSERT INTO club_miembros (id, nombre, creado_at, origen) VALUES (?, ?, ?, ?)')
        .bind(id, nombre ? String(nombre).slice(0, 120) : null, at, origen),
      db.prepare('INSERT INTO club_llaves (tipo, valor, miembro_id, verificada_at, creado_at) VALUES (?, ?, ?, ?, ?)')
        .bind(tipo, valor, id, verificada ? at : null, at),
      bienvenidaStmt(db, id, at),
    ]);
  } catch (error) {
    // Otra corrida creó la misma llave en el mismo instante: se usa esa.
    const otra = await miembroPorLlave(db, tipo, valor);
    if (otra) return { id: otra, nuevo: false };
    throw error;
  }
  return { id, nuevo: true };
}

function bienvenidaStmt(db, miembroId, at) {
  return db.prepare(
    'INSERT OR IGNORE INTO club_movimientos (id, miembro_id, tipo, monto, canal, detalle, fecha, vence_at, creado_por, creado_at) ' +
    "VALUES (?, ?, 'bienvenida', ?, 'club', 'Bienvenida al Club Amado', ?, ?, 'sistema', ?)",
  ).bind(`bienvenida:${miembroId}`, miembroId, BIENVENIDA, at, venceDe(at), at);
}

/** Movimientos con la marca `cuenta` resuelta según el estado del pedido. */
export async function movimientosDe(db, miembroId, now = new Date()) {
  const { results } = await db.prepare(
    'SELECT m.id, m.tipo, m.monto, m.base_uyu, m.canal, m.order_id, m.detalle, m.fecha, m.vence_at, ' +
    'o.status AS order_status, o.payment_status AS order_payment_status, o.expires_at AS order_expires_at, o.public_code AS order_code ' +
    'FROM club_movimientos m LEFT JOIN orders o ON o.id = m.order_id ' +
    'WHERE m.miembro_id = ? ORDER BY m.fecha DESC',
  ).bind(miembroId).all();
  const ahora = now.toISOString();
  let historial = [];
  try {
    const h = await db.prepare(
      "SELECT id, 'historial' AS tipo, 0 AS monto, monto_uyu AS base_uyu, canal, fecha FROM club_historial WHERE miembro_id = ?",
    ).bind(miembroId).all();
    historial = (h.results || []).map(x => ({ ...x, cuenta: true, historial: true }));
  } catch { /* sin tabla de historial todavía: el nivel cuenta lo del club */ }
  const filas = results || [];
  const anulados = new Set(filas.filter(m => m.id.startsWith(PREFIJO_ANULA)).map(m => m.id.slice(PREFIJO_ANULA.length)));
  return [...historial, ...filas.filter(m => !m.id.startsWith(PREFIJO_ANULA)).map(m => {
    const anulado = anulados.has(m.id);
    const devuelto = Boolean(m.order_id) && m.order_payment_status === 'refunded';
    return { ...m, anulado, devuelto, cuenta: !anulado && !devuelto && pedidoCorre(m, ahora) };
  })];
}

/**
 * Un uso en la web cuenta mientras el pedido esté pagado, entregado o abierto
 * sin vencer. Lo demás (compras, regalos, usos por WhatsApp) cuenta siempre.
 */
function pedidoCorre(m, ahora) {
  if (m.tipo !== 'uso' || !m.order_id) return true;
  return ['paid', 'fulfilled'].includes(m.order_status) || (m.order_status === 'open' && String(m.order_expires_at) > ahora);
}

/**
 * Anula un movimiento sin borrarlo (venta por WhatsApp devuelta, descuento
 * cargado por error). Queda una marca `anula:<id>`; repetirlo no hace nada y
 * la corrida nocturna no lo vuelve a sumar. `restablecer` quita la marca.
 */
export async function anularMovimiento(db, { id, miembroId = null, creadoPor = 'panel', motivo = null, now = new Date() }) {
  const m = await db.prepare('SELECT id, miembro_id, monto, canal, order_id FROM club_movimientos WHERE id = ?').bind(id).first();
  if (!m || m.id.startsWith(PREFIJO_ANULA) || m.order_id || (miembroId && m.miembro_id !== miembroId)) return false;
  const at = now.toISOString();
  const res = await db.prepare(
    'INSERT OR IGNORE INTO club_movimientos (id, miembro_id, tipo, monto, canal, detalle, fecha, creado_por, creado_at) ' +
    "VALUES (?, ?, 'ajuste', ?, ?, ?, ?, ?, ?)",
  ).bind(`${PREFIJO_ANULA}${m.id}`, m.miembro_id, -m.monto, m.canal, String(motivo || 'Anulado').slice(0, 200), at, creadoPor, at).run();
  return Number(res?.meta?.changes) > 0;
}

export async function restablecerMovimiento(db, { id, miembroId }) {
  const res = await db.prepare('DELETE FROM club_movimientos WHERE id = ? AND miembro_id = ?').bind(`${PREFIJO_ANULA}${id}`, miembroId).run();
  return Number(res?.meta?.changes) > 0;
}

export async function estadoMiembro(db, miembroId, now = new Date()) {
  const miembro = await db.prepare('SELECT id, nombre, cumple, creado_at FROM club_miembros WHERE id = ?').bind(miembroId).first();
  if (!miembro) return null;
  const { results: llaves } = await db.prepare('SELECT tipo, valor, verificada_at FROM club_llaves WHERE miembro_id = ?').bind(miembroId).all();
  const movs = await movimientosDe(db, miembroId, now);
  // Al cliente se le muestran los movimientos de amaditos; el historial sólo pesa en el nivel.
  return { miembro, llaves: llaves || [], movimientos: movs.filter(m => !m.historial), estado: estadoCuenta(movs, now) };
}

async function comprasPrevias(db, miembroId) {
  const fila = await db.prepare(
    "SELECT COUNT(*) AS n FROM club_movimientos m LEFT JOIN orders o ON o.id = m.order_id WHERE m.miembro_id = ? AND m.tipo = 'compra' " +
    "AND COALESCE(o.payment_status, '') <> 'refunded' AND NOT EXISTS (SELECT 1 FROM club_movimientos a WHERE a.id = 'anula:' || m.id)",
  ).bind(miembroId).first();
  return Number(fila?.n) || 0;
}

/**
 * Acredita una compra. `id` es la clave de idempotencia (web:<pedido> o
 * wsp:<hoja>:<fila>): repetirla no suma de nuevo. Devuelve los amaditos sumados.
 */
export async function acreditarCompra(db, { miembroId, id, baseUyu, canal, fecha, detalle = null, orderId = null, creadoPor = 'sistema', now = new Date() }) {
  const ya = await db.prepare('SELECT monto FROM club_movimientos WHERE id = ?').bind(id).first();
  if (ya) return 0;
  const monto = amaditosPorCompra(baseUyu, await comprasPrevias(db, miembroId));
  if (monto <= 0) return 0;
  const res = await db.prepare(
    'INSERT OR IGNORE INTO club_movimientos (id, miembro_id, tipo, monto, base_uyu, canal, order_id, detalle, fecha, vence_at, creado_por, creado_at) ' +
    "VALUES (?, ?, 'compra', ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(id, miembroId, monto, Math.floor(baseUyu), canal, orderId, detalle ? String(detalle).slice(0, 200) : null,
    fecha, venceDe(fecha), creadoPor, now.toISOString()).run();
  return Number(res?.meta?.changes) > 0 ? monto : 0;
}

/**
 * Acredita los pedidos web pagados desde que arrancó el club que todavía no
 * sumaron. Con `email`, sólo los de ese cliente (lo usa "Mi cuenta" para que
 * la compra aparezca apenas se confirma el pago, sin esperar la noche).
 */
export async function acreditarPedidosWeb(db, { now = new Date(), email = null, limite = 200 } = {}) {
  const filtroEmail = email ? 'AND o.buyer_email = ? ' : '';
  const stmt = db.prepare(
    'SELECT o.id, o.public_code, o.buyer_email, o.buyer_name, o.paid_at, o.paid_amount_uyu, o.payable_total_uyu, o.shipping_cost_uyu ' +
    "FROM orders o WHERE o.status IN ('paid','fulfilled') AND o.payment_status = 'approved' " +
    'AND o.buyer_email IS NOT NULL AND o.paid_at >= ? ' + filtroEmail +
    "AND NOT EXISTS (SELECT 1 FROM club_movimientos m WHERE m.id = 'web:' || o.id) " +
    'ORDER BY o.paid_at ASC LIMIT ?',
  );
  const { results } = await (email ? stmt.bind(CLUB_INICIO, email, limite) : stmt.bind(CLUB_INICIO, limite)).all();
  let acreditados = 0;
  let amaditos = 0;
  for (const o of results || []) {
    const cobrado = o.paid_amount_uyu == null ? Number(o.payable_total_uyu) : Number(o.paid_amount_uyu);
    const base = Math.max(0, cobrado - (Number(o.shipping_cost_uyu) || 0));
    const { id: miembroId } = await asegurarMiembro(db, { tipo: 'email', valor: o.buyer_email, origen: 'web', nombre: o.buyer_name, now });
    const sumados = await acreditarCompra(db, {
      miembroId, id: `web:${o.id}`, baseUyu: base, canal: 'web', fecha: o.paid_at,
      detalle: `Compra web ${o.public_code}`, orderId: o.id, now,
    });
    if (sumados > 0) { acreditados++; amaditos += sumados; }
  }
  return { acreditados, amaditos };
}

/**
 * Regalo puntual del club (por ejemplo, a clientes frecuentes). `clave` identifica
 * la campaña: la misma persona no lo recibe dos veces. Se guarda como «ajuste»
 * (monto positivo) y vence a los 12 meses como todo lo demás.
 * Devuelve los amaditos sumados (0 si ya lo había recibido).
 */
export async function acreditarRegalo(db, { miembroId, monto, clave, detalle, creadoPor = 'sistema', now = new Date() }) {
  const m = Math.floor(Number(monto) || 0);
  if (m <= 0 || !clave || !miembroId) return 0;
  const at = now.toISOString();
  const res = await db.prepare(
    'INSERT OR IGNORE INTO club_movimientos (id, miembro_id, tipo, monto, canal, detalle, fecha, vence_at, creado_por, creado_at) ' +
    "VALUES (?, ?, 'ajuste', ?, 'club', ?, ?, ?, ?, ?)",
  ).bind(`regalo:${clave}:${miembroId}`, miembroId, m, String(detalle || 'Regalo del Club Amado').slice(0, 200), at, venceDe(at), creadoPor, at).run();
  return Number(res?.meta?.changes) > 0 ? m : 0;
}

/** Regalo de cumpleaños de hoy (hora de Montevideo), una vez por año. */
export async function acreditarCumples(db, { now = new Date() } = {}) {
  const hoy = fechaMontevideo(now);
  const { results } = await db.prepare('SELECT id, cumple FROM club_miembros WHERE cumple IS NOT NULL AND fusionado_en IS NULL').all();
  const at = now.toISOString();
  let regalados = 0;
  for (const m of results || []) {
    if (!esCumpleHoy(m.cumple, hoy)) continue;
    const res = await db.prepare(
      'INSERT OR IGNORE INTO club_movimientos (id, miembro_id, tipo, monto, canal, detalle, fecha, vence_at, creado_por, creado_at) ' +
      "VALUES (?, ?, 'cumple', ?, 'club', 'Regalo de cumpleaños', ?, ?, 'sistema', ?)",
    ).bind(`cumple:${m.id}:${hoy.slice(0, 4)}`, m.id, REGALO_CUMPLE, at, venceDe(at), at).run();
    if (Number(res?.meta?.changes) > 0) regalados++;
  }
  return { regalados };
}

/**
 * Une dos fichas que resultaron ser la misma persona (abrió el enlace de
 * WhatsApp estando ya adentro con su correo, o al revés). Queda `aId`.
 * La bienvenida no se duplica.
 */
export async function fusionarMiembros(db, { deId, aId }) {
  if (!deId || !aId || deId === aId) return aId;
  await db.batch([
    db.prepare("DELETE FROM club_movimientos WHERE id = ? AND EXISTS (SELECT 1 FROM club_movimientos WHERE id = ?)")
      .bind(`bienvenida:${deId}`, `bienvenida:${aId}`),
    db.prepare('UPDATE club_movimientos SET miembro_id = ? WHERE miembro_id = ?').bind(aId, deId),
    db.prepare('UPDATE club_llaves SET miembro_id = ? WHERE miembro_id = ?').bind(aId, deId),
    db.prepare('UPDATE club_sesiones SET miembro_id = ? WHERE miembro_id = ?').bind(aId, deId),
    db.prepare('UPDATE club_historial SET miembro_id = ? WHERE miembro_id = ?').bind(aId, deId),
    db.prepare('UPDATE club_miembros SET nombre = COALESCE(nombre, (SELECT nombre FROM club_miembros WHERE id = ?)), ' +
      'cumple = COALESCE(cumple, (SELECT cumple FROM club_miembros WHERE id = ?)) WHERE id = ?').bind(deId, deId, aId),
    db.prepare('UPDATE club_miembros SET fusionado_en = ? WHERE id = ?').bind(aId, deId),
    db.prepare("UPDATE orders SET club_miembro_id = ? WHERE club_miembro_id = ?").bind(aId, deId),
  ]);
  return aId;
}

/**
 * Descuento por WhatsApp desde el panel. El tope es el 25 % del precio del
 * libro y nunca más que el saldo. `clave` identifica el formulario: un doble
 * clic o recargar la página no descuenta dos veces. Devuelve { ok, monto, mensaje }.
 */
export async function usarEnWhatsapp(db, { miembroId, montoPedido, precioUyu, libro, creadoPor, clave = null, now = new Date() }) {
  const id = `uso-wsp:${clave || nuevoId()}`;
  if (clave && await db.prepare('SELECT id FROM club_movimientos WHERE id = ?').bind(id).first()) {
    return { ok: false, repetido: true, mensaje: 'Ese descuento ya estaba hecho: se contó una sola vez.' };
  }
  const { estado } = await estadoMiembro(db, miembroId, now) || {};
  if (!estado) return { ok: false, mensaje: 'No encontramos a esa persona en el club.' };
  const maximo = usoMaximo(estado.saldo, precioUyu);
  const pedido = Math.floor(Number(montoPedido) || 0);
  if (maximo <= 0) return { ok: false, mensaje: `No se pueden usar amaditos: saldo $${estado.saldo}, precio $${precioUyu}.` };
  if (pedido <= 0) return { ok: false, mensaje: 'Indicá cuántos amaditos usar.' };
  const monto = Math.min(pedido, maximo);
  const at = now.toISOString();
  const res = await db.prepare(
    'INSERT OR IGNORE INTO club_movimientos (id, miembro_id, tipo, monto, base_uyu, canal, detalle, fecha, creado_por, creado_at) ' +
    "VALUES (?, ?, 'uso', ?, ?, 'whatsapp', ?, ?, ?, ?)",
  ).bind(id, miembroId, -monto, Math.floor(precioUyu), String(libro || 'Compra por WhatsApp').slice(0, 200), at, creadoPor || 'panel', at).run();
  if (!(Number(res?.meta?.changes) > 0)) return { ok: false, repetido: true, mensaje: 'Ese descuento ya estaba hecho: se contó una sola vez.' };
  return { ok: true, id, monto, recortado: monto < pedido, maximo };
}

/** Sentencia del uso de amaditos en un pedido web (va en el mismo lote que el pedido). */
export function usoEnPedidoStmt(db, { miembroId, orderId, publicCode, monto, baseUyu, at }) {
  return db.prepare(
    'INSERT INTO club_movimientos (id, miembro_id, tipo, monto, base_uyu, canal, order_id, detalle, fecha, creado_por, creado_at) ' +
    "VALUES (?, ?, 'uso', ?, ?, 'web', ?, ?, ?, 'web', ?)",
  ).bind(`uso-web:${orderId}`, miembroId, -monto, baseUyu, orderId, `Compra web ${publicCode}`, at, at);
}
