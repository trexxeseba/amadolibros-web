import {
  validateBody,
  validateShippingDate,
  consolidateItems,
  buildSnapshot,
  calculateTotals,
  transferProductsTotalForSnapshot,
  generateFingerprint,
  generatePublicCode,
  normalizeBuyerEmail,
  shippingLocality,
  normalizeAnalyticsAttribution,
  EXPIRY_MINUTES,
  MAX_BODY_BYTES,
} from './_orders_logic.js';
import { verifyTurnstile } from './_turnstile.js';
import {
  PREMIO_MENSAJES,
  PREMIO_SELECT,
  calcularPremioPedido,
  codigoPremioDelBody,
  estadoPremio,
  premioPublico,
} from '../_shared/premio-web.js';
import { amaditosParaPedido, sentenciasClubPedido } from '../_shared/club-pedido.js';
import { transferTotalWithAmaditos } from '../_shared/descuentos.js';
import { resolveConfig, checkoutDisabledResponse } from './_env_config.js';
import {
  addUnits,
  earlierLineUnits,
  heldMessage,
  loadFirmSold,
  loadHeldByOthers,
  loadMlSold,
  reduceAvailability,
  stockGuardStatements,
  stockPools,
  stockWindows,
  supersedeStatements,
  loadOwnOpen,
  ownOrdersToSupersede,
  ownPaymentMessage,
} from '../_shared/stock-reservations.js';

const EXISTING_ORDER_SELECT =
  'SELECT id, public_code, status, payment_status, delivery_type, ' +
  'products_total_uyu, pickup_discount_uyu, shipping_cost_uyu, ' +
  'payable_total_uyu, currency, expires_at, request_fingerprint, ' +
  'premio_code, premio_discount_uyu, premio_transfer_discount_uyu ' +
  'FROM orders WHERE idempotency_key = ?';

// Reserva el premio para este pedido hasta que el pedido vence. Se puede tomar
// un premio libre, uno cuya reserva venció, o uno reservado por un pedido que
// nunca llegó a pagarse (el cliente volvió atrás y armó otro pedido).
const PREMIO_RESERVA_SQL =
  'UPDATE juego_codigos SET order_id = ?, reservado_hasta = ? ' +
  'WHERE code = ? AND used_at IS NULL AND expires_at > ? AND (' +
    'order_id IS NULL OR reservado_hasta IS NULL OR reservado_hasta <= ? OR ' +
    "EXISTS (SELECT 1 FROM orders o WHERE o.id = juego_codigos.order_id AND o.payment_status = 'not_started' AND o.status <> 'paid')" +
  ')';
const PREMIO_LIBERAR_SQL =
  'UPDATE juego_codigos SET order_id = NULL, reservado_hasta = NULL WHERE code = ? AND order_id = ? AND used_at IS NULL';

export function createOrdersHandler({
  fetchCatalog,
  getNow = () => new Date(),
  verifyTurnstileToken = verifyTurnstile,
}) {
  return async function onRequest(context) {
    const { request, env } = context;

    if (request.method !== 'POST') {
      return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return json({ error: 'Content-Type debe ser application/json.' }, 415);
    }

    const config = resolveConfig(env);
    if (!config.ok) return json({ error: 'Servicio no disponible.' }, 503);
    if (!config.checkoutEnabled) return checkoutDisabledResponse();

    const contentLength = Number.parseInt(request.headers.get('Content-Length') || '0', 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return json({ error: 'Body demasiado grande (máx. 32 KB).' }, 413);
    }

    let body;
    try {
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
        return json({ error: 'Body demasiado grande (máx. 32 KB).' }, 413);
      }
      body = JSON.parse(text);
    } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }

    const validationError = validateBody(body);
    if (validationError) return json({ error: validationError }, 400);

    const premioPedido = codigoPremioDelBody(body);
    if (premioPedido.error) {
      return json({ error: PREMIO_MENSAJES.formato, code: 'PREMIO_NO_DISPONIBLE', premio_estado: 'formato' }, 409);
    }

    // Fail-closed: ORDERS_DB y TURNSTILE_SECRET_KEY deben estar presentes juntos.
    const db = env?.ORDERS_DB;
    if (!db) return json({ error: 'Servicio de órdenes no disponible.' }, 503);

    const tsSecret = env?.TURNSTILE_SECRET_KEY;
    if (!tsSecret) {
      return json({ error: 'Servicio de verificación no configurado.', code: 'TS_NOT_CONFIGURED' }, 503);
    }

    const tsRaw = typeof body.cf_turnstile_response === 'string' ? body.cf_turnstile_response.trim() : '';
    if (!tsRaw) {
      return json({ error: 'Verificación requerida.', code: 'TOKEN_MISSING' }, 403);
    }
    if (tsRaw.length > 2048) {
      return json({ error: 'Token inválido.', code: 'TOKEN_INVALID' }, 403);
    }
    const tsResult = await verifyTurnstileToken(tsRaw, tsSecret, request.headers.get('CF-Connecting-IP') ?? '', {
      isAllowedHostname: config.isExpectedTurnstileHostname,
    });
    if (!tsResult.ok) {
      const svcErr = tsResult.code === 'SITEVERIFY_ERROR' || tsResult.code === 'SITEVERIFY_TIMEOUT';
      return json(
        { error: svcErr ? 'Servicio de verificación no disponible.' : 'Verificación fallida.', code: tsResult.code },
        svcErr ? 503 : 403
      );
    }

    const now = getNow();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      console.error('[orders] invalid clock');
      return json({ error: 'Error interno. Intentá de nuevo.' }, 500);
    }

    if (body.delivery_type === 'shipping') {
      const dateError = validateShippingDate(
        body.shipping.requested_date,
        body.shipping.requested_from,
        body.shipping.requested_to,
        now
      );
      if (dateError) return json({ error: dateError }, 400);
    }

    const consolidatedItems = consolidateItems(body.items);
    const fingerprint = generateFingerprint(body, consolidatedItems);
    const idempotencyKey = body.idempotency_key.trim();

    let existingOrder;
    try {
      existingOrder = await findOrderByIdempotencyKey(db, idempotencyKey);
    } catch (error) {
      console.error('[orders] idempotency lookup error', safeErrorName(error));
      return json({ error: 'Servicio de órdenes no disponible.' }, 503);
    }

    if (existingOrder) {
      return handleExistingOrder({ db, order: existingOrder, fingerprint, now });
    }

    const catalog = await fetchCatalog(context).catch(() => null);
    if (!catalog || !Array.isArray(catalog.items)) {
      return json({ error: 'Catálogo no disponible. Intentá de nuevo en unos segundos.' }, 503);
    }

    // Stock comprometido por la propia web desde la última foto del catálogo
    // (stock-reservations.js). Las ventas firmes se descuentan y el libro
    // figura agotado; un pedido abierto de otra persona sólo frena el alta.
    const buyerKey = { email: normalizeBuyerEmail(body.buyer.email), phone: body.buyer.phone.trim() };
    const productIds = consolidatedItems.map(item => item.product_id);
    // Las publicaciones gemelas del mismo libro comparten el ejemplar.
    const pools = stockPools(catalog.items, productIds);
    const stockCheck = async () => {
      const windows = stockWindows({ now, catalogUpdatedAt: catalog.updated_at });
      // Vendido en Mercado Libre después de la foto del catálogo.
      const mlSold = await loadMlSold(db, productIds, windows, pools);
      let firm = new Map();
      let held = new Map();
      let ownOpen = [];
      try {
        firm = await loadFirmSold(db, productIds, windows, pools);
        held = await loadHeldByOthers(db, productIds, windows, buyerKey, pools);
        ownOpen = await loadOwnOpen(db, productIds, windows, buyerKey, pools);
      } catch (error) {
        // Sin esta lectura se sigue como antes: el candado del lote de alta
        // igual impide que dos pedidos se lleven el mismo ejemplar.
        console.error('[orders] stock reservation lookup error', safeErrorName(error));
      }
      firm = addUnits(firm, mlSold, earlierLineUnits(consolidatedItems, pools));
      const built = buildSnapshot(consolidatedItems, reduceAvailability(catalog.items, firm));
      const heldTitles = built.errors.length > 0 ? [] : built.snapshot
        .filter(item => item.quantity > item.observed_available_quantity - (held.get(item.product_id) || 0))
        .map(item => item.title);
      // Pedidos propios que este pedido puede reemplazar (sin link ni pago en
      // marcha) y si alguno que sí tiene algo en marcha deja el libro sin
      // ejemplar: ése no se cancela.
      const rawAvailable = new Map(catalog.items
        .filter(item => item && typeof item.id === 'string')
        .map(item => [item.id, Number(item.available_quantity)]));
      const own = built.errors.length > 0 ? { blocked: false } : ownOrdersToSupersede({
        lines: built.snapshot.map(item => ({
          product_id: item.product_id, quantity: item.quantity, catalog_available: rawAvailable.get(item.product_id),
        })),
        firm, heldByOthers: held, ownOpen,
      });
      return { ...built, windows, mlSold, heldTitles, ownBlocked: own.blocked };
    };
    const stockResponse = check => {
      if (check.errors.length > 0) {
        return json({
          error: 'Actualizamos la disponibilidad de tu carrito.',
          code: 'CART_CHANGED',
          issues: check.issues,
        }, 422);
      }
      if (check.heldTitles.length > 0) {
        return json({ error: heldMessage(check.heldTitles), code: 'STOCK_HELD' }, 409);
      }
      if (check.ownBlocked) {
        return json({ error: ownPaymentMessage(), code: 'OWN_PAYMENT_IN_PROGRESS' }, 409);
      }
      return null;
    };

    const firstCheck = await stockCheck();
    const stockBlocked = stockResponse(firstCheck);
    if (stockBlocked) return stockBlocked;
    const { snapshot, windows: stockWindow, mlSold } = firstCheck;

    const catalogAvailable = new Map(catalog.items
      .filter(item => item && typeof item.id === 'string')
      .map(item => [item.id, Number(item.available_quantity)]));

    let premio = null;
    if (premioPedido.code) {
      let row;
      try {
        row = await db.prepare(PREMIO_SELECT).bind(premioPedido.code).first();
      } catch (error) {
        console.error('[orders] premio lookup error', safeErrorName(error));
        return json({ error: 'No pudimos revisar tu premio. Intentá de nuevo en unos segundos.' }, 503);
      }
      const estado = estadoPremio(row, now.toISOString());
      if (estado !== 'vigente') {
        return json({ error: PREMIO_MENSAJES[estado], code: 'PREMIO_NO_DISPONIBLE', premio_estado: estado }, 409);
      }
      premio = { code: premioPedido.code, calc: calcularPremioPedido(snapshot, row, now) };
    }
    const premioAplicado = Boolean(premio?.calc?.aplicado);
    const premioDiscount = premioAplicado ? premio.calc.descuento_uyu : 0;
    const premioTransferDiscount = premioAplicado ? premio.calc.descuento_transfer_uyu : 0;

    // CLUB-AMADO: amaditos del cliente (opcional). No se juntan con el premio.
    const totalLibros = snapshot.reduce((sum, item) => sum + item.line_total_uyu, 0);
    let club = { miembroId: null, monto: 0 };
    if (body.usar_amaditos === true) {
      try {
        club = await amaditosParaPedido({ request, db, now, totalLibrosUyu: totalLibros, premioAplicado });
      } catch (error) {
        console.error('[orders] club lookup error', safeErrorName(error));
        return json({ error: 'No pudimos revisar tus amaditos. Intentá de nuevo en unos segundos.' }, 503);
      }
    }
    const clubDiscount = club.monto > 0 ? club.monto : 0;

    const { productsTotal, pickupDiscount, shippingCost, payableTotal } =
      calculateTotals(snapshot, body.delivery_type, { premioDiscount: premioDiscount + clubDiscount });
    // Con amaditos, transferencia + amaditos llegan hasta el 25 % de los libros.
    const transferProductsTotal = Math.max(0, transferTotalWithAmaditos(
      totalLibros, transferProductsTotalForSnapshot(snapshot, now) - premioTransferDiscount, clubDiscount,
    ));

    let publicCode = null;
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generatePublicCode(now);
        const codeExists = await db
          .prepare('SELECT id FROM orders WHERE public_code = ?')
          .bind(candidate)
          .first();
        if (!codeExists) {
          publicCode = candidate;
          break;
        }
      }
    } catch (error) {
      console.error('[orders] public code lookup error', safeErrorName(error));
      return json({ error: 'Servicio de órdenes no disponible.' }, 503);
    }

    if (!publicCode) return json({ error: 'Error interno. Intentá de nuevo.' }, 500);

    const orderId = crypto.randomUUID();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + EXPIRY_MINUTES * 60 * 1000).toISOString();

    if (premioAplicado) {
      let reservado = false;
      try {
        const res = await db.prepare(PREMIO_RESERVA_SQL)
          .bind(orderId, expiresAt, premio.code, createdAt, createdAt)
          .run();
        reservado = Number(res?.meta?.changes) > 0;
      } catch (error) {
        console.error('[orders] premio reserve error', safeErrorName(error));
        return json({ error: 'No pudimos revisar tu premio. Intentá de nuevo en unos segundos.' }, 503);
      }
      if (!reservado) {
        return json({ error: PREMIO_MENSAJES.reservado, code: 'PREMIO_NO_DISPONIBLE', premio_estado: 'reservado' }, 409);
      }
    }
    const shipping = body.shipping || {};
    const analytics = normalizeAnalyticsAttribution(body.analytics);

    const orderStmt = db.prepare(
      'INSERT INTO orders (' +
        'id, public_code, idempotency_key, request_fingerprint, ' +
        'status, payment_status, ' +
        'buyer_name, buyer_phone, buyer_email, ga_client_id, ga_session_id, ' +
        'delivery_type, ' +
        'address, locality, department, ' +
        'requested_delivery_date, requested_delivery_from, requested_delivery_to, delivery_notes, ' +
        'products_total_uyu, pickup_discount_uyu, shipping_cost_uyu, payable_total_uyu, ' +
        'transfer_products_total_uyu, ' +
        'currency, created_at, expires_at, updated_at, ' +
        'premio_code, premio_product_id, premio_discount_uyu, premio_transfer_discount_uyu' +
      ') VALUES (' +
        '?, ?, ?, ?, ' +
        "'open', 'not_started', " +
        '?, ?, ?, ?, ?, ' +
        '?, ' +
        '?, ?, ?, ' +
        '?, ?, ?, ?, ' +
        '?, ?, ?, ?, ' +
        '?, ' +
        "'UYU', ?, ?, ?, " +
        '?, ?, ?, ?' +
      ')'
    ).bind(
      orderId,
      publicCode,
      idempotencyKey,
      fingerprint,
      body.buyer.name.trim(),
      body.buyer.phone.trim(),
      normalizeBuyerEmail(body.buyer.email),
      analytics.clientId,
      analytics.sessionId,
      body.delivery_type,
      typeof shipping.address === 'string' ? shipping.address.trim() : null,
      body.delivery_type === 'shipping' ? shippingLocality(shipping) : null,
      typeof shipping.department === 'string' ? shipping.department.trim() : null,
      shipping.requested_date || null,
      shipping.requested_from || null,
      shipping.requested_to || null,
      typeof shipping.notes === 'string' && shipping.notes.trim() ? shipping.notes.trim() : null,
      productsTotal,
      pickupDiscount,
      shippingCost,
      payableTotal,
      transferProductsTotal,
      createdAt,
      expiresAt,
      createdAt,
      premioAplicado ? premio.code : null,
      premioAplicado ? premio.calc.product_id : null,
      premioDiscount,
      premioTransferDiscount
    );

    const itemStmts = snapshot.map(item =>
      db.prepare(
        'INSERT INTO order_items ' +
        '(id, order_id, product_id, title, quantity, unit_price_uyu, line_total_uyu, ' +
        'image_url, observed_available_quantity, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(
        crypto.randomUUID(),
        orderId,
        item.product_id,
        item.title,
        item.quantity,
        item.unit_price_uyu,
        item.line_total_uyu,
        item.image_url,
        item.observed_available_quantity,
        createdAt
      )
    );

    const createdEventId = crypto.randomUUID();
    const eventStmt = db.prepare(
      'INSERT INTO order_events (id, order_id, event_type, payload_json, created_at) ' +
      'VALUES (?, ?, ?, ?, ?)'
    ).bind(
      createdEventId,
      orderId,
      'created',
      JSON.stringify({
        delivery_type: body.delivery_type,
        products_total: productsTotal,
        payable_total: payableTotal,
        ...(premioAplicado ? { premio_code: premio.code, premio_discount: premioDiscount } : {}),
        ...(clubDiscount > 0 ? { club_amaditos: clubDiscount } : {}),
      }),
      createdAt
    );

    try {
      // El candado va último: cuenta también los libros de este pedido.
      const guardLines = snapshot.map(item => ({
        product_id: item.product_id,
        pool: pools.get(item.product_id),
        catalog_available: catalogAvailable.get(item.product_id) - (mlSold.get(item.product_id) || 0),
      }));
      // Primero se reemplazan los pedidos propios sin nada en marcha que
      // compiten por un ejemplar que no alcanza; después el candado cuenta
      // todo lo que queda, incluidos los pedidos propios con link o pago.
      const supersedeStmts = supersedeStatements(db, {
        orderId, at: createdAt, windows: stockWindow, buyer: buyerKey, lines: guardLines,
      });
      const guardStmts = stockGuardStatements(db, {
        orderId, createdEventId, createdAt, windows: stockWindow, lines: guardLines,
      });
      const clubStmts = sentenciasClubPedido(db, {
        orderId, publicCode, miembroId: club.miembroId, monto: clubDiscount, totalLibrosUyu: totalLibros, at: createdAt,
      });
      await db.batch([orderStmt, ...itemStmts, eventStmt, ...clubStmts, ...supersedeStmts, ...guardStmts]);
    } catch (batchError) {
      // El pedido nuevo no se creó: los pedidos propios siguen como estaban.
      if (premioAplicado) {
        await db.prepare(PREMIO_LIBERAR_SQL).bind(premio.code, orderId).run().catch(() => {});
      }
      // Ante una carrera, otra request pudo crear la orden entre el SELECT y el batch.
      try {
        const raceOrder = await findOrderByIdempotencyKey(db, idempotencyKey);
        if (raceOrder) {
          return handleExistingOrder({ db, order: raceOrder, fingerprint, now });
        }
      } catch {
        // Se conserva el error genérico de escritura; no se expone detalle interno.
      }

      // El lote también se deshace cuando el candado de stock detecta que otro
      // pedido se llevó el ejemplar en el mismo instante: se vuelve a mirar el
      // stock y, si es eso, se responde como cualquier falta de stock.
      try {
        const recheck = stockResponse(await stockCheck());
        if (recheck) return recheck;
      } catch {
        // Se conserva el error genérico de escritura.
      }

      // code=ORDERS_DB_WRITE_FAILED identifica esta etapa exacta (el batch de
      // INSERT en orders/order_items/order_events) en los logs — sin exponer
      // el detalle del error (nombre de columna, constraint, etc.) al cliente.
      console.error(
        '[orders] batch error code=ORDERS_DB_WRITE_FAILED',
        safeErrorName(batchError),
        safeErrorMessage(batchError)
      );
      return json({
        error: 'No pudimos registrar tu pedido. No se realizó ningún cobro. Intentá nuevamente; si continúa, escribinos por WhatsApp.',
        code: 'ORDERS_DB_WRITE_FAILED',
      }, 500);
    }

    return json({
      order: {
        public_code: publicCode,
        status: 'open',
        payment_status: 'not_started',
        delivery_type: body.delivery_type,
        products_total_uyu: productsTotal,
        pickup_discount_uyu: pickupDiscount,
        shipping_cost_uyu: shippingCost,
        payable_total_uyu: payableTotal,
        premio_discount_uyu: premioDiscount,
        premio_transfer_discount_uyu: premioTransferDiscount,
        club_amaditos_uyu: clubDiscount,
        currency: 'UYU',
        expires_at: expiresAt,
      },
      ...(premio ? { premio: premioPublico(premio.code, premio.calc) } : {}),
    }, 201);
  };
}

async function findOrderByIdempotencyKey(db, idempotencyKey) {
  return db.prepare(EXISTING_ORDER_SELECT).bind(idempotencyKey).first();
}

async function handleExistingOrder({ db, order, fingerprint, now }) {
  if (order.request_fingerprint !== fingerprint) {
    // code interno para que el cliente pueda recuperarse (rotar identidad y
    // reintentar) sin depender de parsear el texto — y sin que el texto
    // técnico ("idempotency_key"/"request_fingerprint") le llegue nunca al
    // comprador; carrito.astro nunca muestra `error` para este code.
    return json(
      { error: 'Conflicto: el mismo idempotency_key fue usado con un pedido diferente.', code: 'IDEMPOTENCY_CONFLICT' },
      409
    );
  }

  const expired = order.status === 'expired' || (
    order.status === 'open' &&
    typeof order.expires_at === 'string' &&
    Number.isFinite(Date.parse(order.expires_at)) &&
    Date.parse(order.expires_at) <= now.getTime()
  );

  if (expired) {
    if (order.status === 'open' && order.id) {
      try {
        await db
          .prepare("UPDATE orders SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'open'")
          .bind(now.toISOString(), order.id)
          .run();
      } catch (error) {
        console.error('[orders] expire update error', safeErrorName(error));
      }
    }

    return json({
      error: 'La orden anterior venció. Volvé a preparar el pedido.',
      code: 'ORDER_EXPIRED',
    }, 410);
  }

  return json({ order: formatOrder(order) }, 200);
}

function formatOrder(order) {
  return {
    public_code: order.public_code,
    status: order.status,
    payment_status: order.payment_status,
    delivery_type: order.delivery_type,
    products_total_uyu: order.products_total_uyu,
    pickup_discount_uyu: order.pickup_discount_uyu,
    shipping_cost_uyu: order.shipping_cost_uyu,
    payable_total_uyu: order.payable_total_uyu,
    premio_discount_uyu: Number(order.premio_discount_uyu) || 0,
    premio_transfer_discount_uyu: Number(order.premio_transfer_discount_uyu) || 0,
    currency: order.currency,
    expires_at: order.expires_at,
  };
}

function safeErrorName(error) {
  return error && typeof error === 'object' && typeof error.name === 'string'
    ? error.name
    : 'Error';
}

// El mensaje de un error de D1 (p.ej. "no such column: ga_client_id") es
// información estructural del esquema, no PII ni datos del comprador — es
// justo lo que hace falta para diagnosticar sin adivinar, y sólo va al log
// del servidor (nunca a la respuesta del cliente). Mismo patrón ya usado en
// functions/_shared/r2-access.js.
function safeErrorMessage(error) {
  return error && typeof error === 'object' && typeof error.message === 'string'
    ? error.message.slice(0, 200)
    : 'error';
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json;charset=UTF-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}
