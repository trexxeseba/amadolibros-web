// Reservas de stock entre compradores de la web.
//
// El catálogo trae el stock de la última sincronización con Mercado Libre.
// Entre una sincronización y la siguiente, la web no sabía qué había vendido
// ella misma: dos personas podían pagar el mismo ejemplar. Acá se descuenta,
// leyendo los pedidos que ya existen (no hay tabla nueva):
//
//   Venta firme   pedidos web pagados después de la foto del catálogo, y
//                 pagos pendientes (Abitab, RedPagos) de los últimos días.
//                 El ejemplar ya no está: se descuenta en el carrito y en el
//                 alta del pedido.
//   Reserva       pedidos abiertos de OTRA persona que todavía no vencieron
//                 (una hora). El ejemplar puede volver: no se muestra como
//                 agotado, se pide reintentar en unos minutos.
//
// La misma persona (mismo correo o mismo teléfono) no queda bloqueada por su
// propio pedido anterior: quien cambia la entrega o el medio de pago genera un
// pedido nuevo. Pero sus pedidos SÍ cuentan para el stock. Si el ejemplar no
// alcanza para los dos, el pedido nuevo reemplaza al anterior SÓLO cuando el
// anterior no tiene nada en marcha: sin link de pago, sin link en generación
// y sin pago pendiente. Si ya se está generando un link, existe uno o hay un
// pago pendiente, el pedido anterior no se cancela para liberar stock: el
// pedido nuevo no se crea y se le pide seguir con el anterior. La
// cancelación y el candado van en el mismo lote atómico, así que un pedido
// no puede quedar cancelado y con link a la vez.
//
// Ventas de Mercado Libre: el Worker las guarda en ml_sales_* cada hora
// (worker-sync/ml-sales.js). Las posteriores a la foto del catálogo se
// descuentan igual que una venta firme de la web.
//
// Publicaciones gemelas: un libro suele tener dos publicaciones, la común y la
// de catálogo, que en Mercado Libre comparten el mismo stock. Acá también
// (stockPools): lo vendido o reservado en una cuenta para la otra.
//
// No cambia precios, totales ni reglas de envío, y no escribe en Mercado Libre.

export const PENDING_HOLD_HOURS = 72;
// La sincronización tarda varios minutos en leer Mercado Libre: una venta web
// pagada justo antes de que termine puede no estar reflejada en la foto.
export const SYNC_MARGIN_MINUTES = 15;
// Sin fecha de catálogo se asume el peor caso: un día y un poco.
export const UNKNOWN_CATALOG_AGE_HOURS = 26;

const NOT_CANCELLED = "o.status <> 'cancelled' AND o.cancelled_at IS NULL";
// Los pagos anteriores pueden conservar el offset de Mercado Pago (-04:00).
// Comparar instantes también cubre esos registros sin reescribir la base.
const FIRM = "((o.payment_status = 'pending' AND o.updated_at > ?) OR (o.payment_status = 'approved' AND julianday(o.paid_at) > julianday(?)))";
const HOLD = "(o.status = 'open' AND o.cancelled_at IS NULL AND o.payment_status NOT IN ('approved','pending') AND o.expires_at > ?)";
// CHECKOUT-SIMPLE: sin correo, la comparación por correo no puede dar que dos
// personas distintas son la misma. Se compara con un valor que ningún pedido
// tiene y la identidad queda sólo por teléfono.
export const NO_EMAIL_KEY = '\u0000sin-correo';
const emailKey = buyer => (buyer && buyer.email) || NO_EMAIL_KEY;
const OTHER_BUYER = "(COALESCE(o.buyer_email,'') <> ? AND COALESCE(o.buyer_phone,'') <> ?)";
const SAME_BUYER = "(COALESCE(o.buyer_email,'') = ? OR COALESCE(o.buyer_phone,'') = ?)";
// Todo lo comprometido de un producto: ventas firmes y pedidos abiertos de
// cualquiera, incluida la misma persona. Parámetros: grupo (JSON), pendingSince,
// soldSince, nowIso.
const COMMITTED_SQL =
  '(SELECT COALESCE(SUM(ci.quantity),0) FROM order_items ci JOIN orders o ON o.id = ci.order_id ' +
  `WHERE ci.product_id IN (SELECT value FROM json_each(?)) AND (${FIRM} OR ${HOLD}))`;
// Pedidos abiertos de la misma persona, distintos del nuevo, que llevan el
// producto y no tienen nada en marcha (ni link de pago ni link en generación).
// Parámetros: nowIso, pedido nuevo, correo, teléfono, grupo (JSON).
const OWN_OPEN_WITH_PRODUCT =
  `FROM orders o WHERE ${NOT_CANCELLED} AND ${HOLD} AND o.id <> ? AND ${SAME_BUYER} AND o.payment_preference_id IS NULL ` +
  'AND EXISTS (SELECT 1 FROM order_items x WHERE x.order_id = o.id AND x.product_id IN (SELECT value FROM json_each(?)))';

export function stockWindows({ now, catalogUpdatedAt }) {
  const nowMs = now.getTime();
  const catalogMs = Date.parse(catalogUpdatedAt || '');
  const soldSinceMs = Number.isFinite(catalogMs) && catalogMs <= nowMs
    ? catalogMs - SYNC_MARGIN_MINUTES * 60_000
    : nowMs - UNKNOWN_CATALOG_AGE_HOURS * 3_600_000;
  return {
    nowIso: now.toISOString(),
    pendingSince: new Date(nowMs - PENDING_HOLD_HOURS * 3_600_000).toISOString(),
    soldSince: new Date(soldSinceMs).toISOString(),
  };
}

/**
 * Grupos de publicaciones que son el mismo ejemplar: Map id → ids del grupo.
 * Se unen las activas con el mismo producto de catálogo de Mercado Libre, la
 * misma condición y el mismo stock. El ISBN no alcanza: hay libros distintos
 * cargados con el mismo. Con stock distinto no están sincronizadas entre sí y
 * cada una conserva el suyo.
 */
export function stockPools(catalogItems, productIds) {
  const keyOf = item => (item && typeof item.id === 'string' && item.catalog_product_id &&
    (!item.status || item.status === 'active')
    ? JSON.stringify([item.catalog_product_id, item.condition || '', Number(item.available_quantity)]) : null);
  const wanted = new Set(productIds);
  const keys = new Map();
  for (const item of catalogItems) if (wanted.has(item?.id)) keys.set(item.id, keyOf(item));
  const wantedKeys = new Set([...keys.values()].filter(Boolean));
  const members = new Map();
  if (wantedKeys.size > 0) {
    for (const item of catalogItems) {
      const key = keyOf(item);
      if (key && wantedKeys.has(key)) members.set(key, [...(members.get(key) || []), item.id]);
    }
  }
  return new Map([...wanted].map(id => [id, members.get(keys.get(id)) || [id]]));
}

const poolOf = (pools, id) => pools?.get(id) || [id];
const poolIds = (pools, productIds) => [...new Set(productIds.flatMap(id => poolOf(pools, id)))];
// Total del grupo para cada producto pedido.
function byPool(totals, pools, productIds) {
  const out = new Map();
  for (const id of new Set(productIds)) {
    const quantity = poolOf(pools, id).reduce((sum, member) => sum + (totals.get(member) || 0), 0);
    if (quantity > 0) out.set(id, quantity);
  }
  return out;
}

/** Suma de varios mapas producto → unidades. */
export function addUnits(...maps) {
  const out = new Map();
  for (const map of maps) for (const [id, quantity] of map) out.set(id, (out.get(id) || 0) + quantity);
  return out;
}

/**
 * Unidades que ya toman las líneas anteriores del mismo carrito cuando son otra
 * publicación del mismo ejemplar: con stock 1 no entran las dos.
 */
export function earlierLineUnits(lines, pools) {
  const out = new Map();
  lines.forEach((line, index) => {
    const pool = poolOf(pools, line.product_id);
    const quantity = lines.slice(0, index)
      .filter(other => other.product_id !== line.product_id && pool.includes(other.product_id))
      .reduce((sum, other) => sum + other.quantity, 0);
    if (quantity > 0) out.set(line.product_id, quantity);
  });
  return out;
}

async function sumByProduct(db, sql, productIds, binds) {
  const totals = new Map();
  for (let i = 0; i < productIds.length; i += 40) {
    const chunk = productIds.slice(i, i + 40);
    const result = await db.prepare(sql.replace('__IDS__', chunk.map(() => '?').join(',')))
      .bind(...chunk, ...binds).all();
    for (const row of Array.isArray(result?.results) ? result.results : []) {
      const quantity = Number(row.quantity);
      if (typeof row.product_id === 'string' && Number.isFinite(quantity) && quantity > 0) {
        totals.set(row.product_id, quantity);
      }
    }
  }
  return totals;
}

const SUM_SQL = where =>
  'SELECT oi.product_id AS product_id, SUM(oi.quantity) AS quantity ' +
  'FROM order_items oi JOIN orders o ON o.id = oi.order_id ' +
  `WHERE oi.product_id IN (__IDS__) AND ${where} GROUP BY oi.product_id`;

/** Unidades ya vendidas por la web que la foto del catálogo todavía no refleja. */
export async function loadFirmSold(db, productIds, windows, pools) {
  const totals = await sumByProduct(db, SUM_SQL(FIRM), poolIds(pools, productIds), [windows.pendingSince, windows.soldSince]);
  return byPool(totals, pools, productIds);
}

/**
 * Unidades vendidas en Mercado Libre que la foto del catálogo todavía no
 * refleja. Las canceladas no cuentan. Si la lectura falla (en Preview las
 * tablas no existen) devuelve vacío: se sigue validando contra el catálogo.
 */
export async function loadMlSold(db, productIds, windows, pools) {
  try {
    const totals = await sumByProduct(db,
      'SELECT i.item_id AS product_id, SUM(i.quantity) AS quantity ' +
      'FROM ml_sales_items i JOIN ml_sales_orders o ON o.order_id = i.order_id ' +
      "WHERE i.item_id IN (__IDS__) AND o.status NOT IN ('cancelled','invalid') AND o.date_created_ms > ? GROUP BY i.item_id",
      poolIds(pools, productIds), [Date.parse(windows.soldSince)]);
    return byPool(totals, pools, productIds);
  } catch (error) {
    console.error('[stock] No se pudieron leer las ventas de Mercado Libre', error?.name || 'Error');
    return new Map();
  }
}

/** Unidades reservadas por pedidos abiertos de otras personas. */
export async function loadHeldByOthers(db, productIds, windows, buyer, pools) {
  const totals = await sumByProduct(db, SUM_SQL(`${HOLD} AND ${OTHER_BUYER}`), poolIds(pools, productIds),
    [windows.nowIso, emailKey(buyer), buyer.phone || '']);
  return byPool(totals, pools, productIds);
}

/**
 * Pedidos abiertos de la misma persona que llevan alguno de los productos:
 * una fila por pedido y producto, con el link de pago del pedido si lo tiene.
 * Un pedido por la publicación gemela cuenta como del producto consultado.
 */
export async function loadOwnOpen(db, productIds, windows, buyer, pools) {
  const rows = [];
  const ids = poolIds(pools, productIds);
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const result = await db.prepare(
      'SELECT o.id AS order_id, o.payment_preference_id AS preference_id, oi.product_id AS product_id, SUM(oi.quantity) AS quantity ' +
      'FROM order_items oi JOIN orders o ON o.id = oi.order_id ' +
      `WHERE oi.product_id IN (${chunk.map(() => '?').join(',')}) AND ${NOT_CANCELLED} AND ${HOLD} AND ${SAME_BUYER} ` +
      'GROUP BY o.id, oi.product_id'
    ).bind(...chunk, windows.nowIso, emailKey(buyer), buyer.phone || '').all();
    for (const row of Array.isArray(result?.results) ? result.results : []) rows.push(row);
  }
  return [...new Set(productIds)].flatMap(id => rows
    .filter(row => poolOf(pools, id).includes(row.product_id))
    .map(row => ({ ...row, product_id: id })));
}

/**
 * Qué hacer con los pedidos propios cuando el ejemplar no alcanza.
 *   toSupersede  los que se pueden reemplazar: abiertos, sin link de pago ni
 *                link en generación. Es la misma cuenta que hace
 *                `supersedeStatements` en la base.
 *   blocked      hay un libro que sigue sin alcanzar aunque se reemplacen
 *                esos, porque otro pedido propio ya tiene link, lo está
 *                generando o tiene el pago pendiente. No se cancela.
 */
export function ownOrdersToSupersede({ lines, firm, heldByOthers, ownOpen }) {
  const ownByProduct = new Map();
  const lockedByProduct = new Map();
  for (const row of ownOpen) {
    const quantity = Number(row.quantity || 0);
    ownByProduct.set(row.product_id, (ownByProduct.get(row.product_id) || 0) + quantity);
    if (row.preference_id) lockedByProduct.set(row.product_id, (lockedByProduct.get(row.product_id) || 0) + quantity);
  }
  const others = line => line.quantity + (firm.get(line.product_id) || 0) + (heldByOthers.get(line.product_id) || 0);
  const tooTight = (line, ownUnits) => Number.isInteger(line.catalog_available) && others(line) + ownUnits > line.catalog_available;
  const tight = new Set(lines.filter(line => tooTight(line, ownByProduct.get(line.product_id) || 0)).map(line => line.product_id));
  const blocked = lines.some(line => (lockedByProduct.get(line.product_id) || 0) > 0 &&
    tooTight(line, lockedByProduct.get(line.product_id) || 0));
  const orders = new Map();
  for (const row of ownOpen) {
    if (tight.has(row.product_id) && !row.preference_id) orders.set(row.order_id, { id: row.order_id });
  }
  return { toSupersede: [...orders.values()], blocked };
}

/**
 * Reemplazo de los pedidos propios, dentro del lote que crea el pedido nuevo
 * y antes del candado. Por cada libro: si lo comprometido (contando el pedido
 * nuevo) supera el stock, los pedidos abiertos de la misma persona que llevan
 * ese libro y no tienen link de pago ni link en generación quedan anotados
 * como reemplazados y cancelados. Los que ya tienen algo en marcha no se
 * tocan: el candado los cuenta y rechaza el pedido nuevo. Un pedido cancelado
 * no puede pedir link de pago ni confirmarse por transferencia.
 */
export function supersedeStatements(db, { orderId, at, lines, windows, buyer }) {
  const email = emailKey(buyer);
  const phone = buyer.phone || '';
  const payload = JSON.stringify({ replaced_by: orderId });
  const statements = [];
  for (const line of lines) {
    const pool = JSON.stringify(line.pool || [line.product_id]);
    const own = [windows.nowIso, orderId, email, phone, pool];
    const committed = [pool, windows.pendingSince, windows.soldSince, windows.nowIso, line.catalog_available];
    statements.push(db.prepare(
      'INSERT OR IGNORE INTO order_events (id,order_id,event_type,payload_json,created_at) ' +
      `SELECT 'superseded:' || o.id, o.id, 'superseded', ?, ? ${OWN_OPEN_WITH_PRODUCT} AND ${COMMITTED_SQL} > ?`
    ).bind(payload, at, ...own, ...committed));
    statements.push(db.prepare(
      "UPDATE orders SET status = 'cancelled', cancelled_at = ?, updated_at = ? " +
      `WHERE id IN (SELECT o.id ${OWN_OPEN_WITH_PRODUCT}) AND ${COMMITTED_SQL} > ?`
    ).bind(at, at, ...own, ...committed));
  }
  return statements;
}

/** Copia del catálogo con el stock descontado en los productos indicados. */
export function reduceAvailability(catalogItems, soldByProduct) {
  if (!soldByProduct || soldByProduct.size === 0) return catalogItems;
  return catalogItems.map(item => {
    const sold = item && typeof item.id === 'string' ? soldByProduct.get(item.id) : 0;
    if (!sold) return item;
    const available = Number(item.available_quantity);
    if (!Number.isInteger(available)) return item;
    return { ...item, available_quantity: Math.max(0, available - sold) };
  });
}

/**
 * Candado atómico para el alta del pedido. Va al final del mismo lote que
 * inserta el pedido y sus libros: si, contando este pedido, lo comprometido
 * supera el stock del catálogo, la sentencia intenta insertar un evento con el
 * id del evento «created» que ya está en el lote, falla por clave repetida y
 * la base deshace el lote entero. Así dos altas simultáneas del último
 * ejemplar no pueden pasar las dos.
 *
 * Cuenta los pedidos abiertos de cualquiera, también los de la misma persona:
 * los que había que reemplazar ya los canceló `supersedeStatements`.
 */
export function stockGuardStatements(db, { orderId, createdEventId, createdAt, lines, windows }) {
  const sql =
    'INSERT INTO order_events (id,order_id,event_type,payload_json,created_at) ' +
    "SELECT ?,?,'stock_guard',NULL,? WHERE (" +
      'SELECT COALESCE(SUM(oi.quantity),0) FROM order_items oi JOIN orders o ON o.id = oi.order_id ' +
      `WHERE oi.product_id IN (SELECT value FROM json_each(?)) AND (${FIRM} OR ${HOLD})` +
    ') > ?';
  return lines.map(line => db.prepare(sql).bind(
    createdEventId, orderId, createdAt,
    JSON.stringify(line.pool || [line.product_id]), windows.pendingSince, windows.soldSince, windows.nowIso,
    line.catalog_available,
  ));
}

export function ownPaymentMessage() {
  return 'Ya tenés un pedido en curso por este libro. Podés seguir con ese pedido o intentar de nuevo ' +
    'en unos minutos, cuando se libere. Si preferís, escribinos por WhatsApp y te ayudamos.';
}

export function heldMessage(titles) {
  const names = titles.filter(Boolean).map(title => `«${title}»`);
  const subject = names.length === 0 ? 'uno de los libros de tu carrito'
    : names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;
  return `En este momento otra persona está completando la compra de ${subject}. ` +
    'Si no la concreta, vuelve a estar disponible en unos minutos. ' +
    'Podés intentar de nuevo en un rato o escribirnos por WhatsApp y te avisamos.';
}
