import { verifyTurnstile } from './_turnstile.js';

const MAX_BODY_BYTES = 8 * 1024;
const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const EMAIL_TIMEOUT_MS = 7000;
const PAGES_PREVIEW_HOSTNAME_RE = /^[^.]+\.amadolibros-web\.pages\.dev$/;
const previewSchemaPromises = new WeakMap();

const PREVIEW_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS stock_waitlist (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting','notified','cancelled')),
  source_url TEXT,
  internal_notification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (internal_notification_status IN ('pending','sent','failed','skipped')),
  internal_notification_id TEXT,
  internal_notification_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  restocked_at TEXT,
  notified_at TEXT
)`;

const PREVIEW_UNIQUE_INDEX_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_waitlist_waiting_email_product
  ON stock_waitlist (product_id, lower(email))
  WHERE status = 'waiting'`;

function cleanString(value) {
  return typeof value === 'string' ? value.trim() : '';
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

function safeErrorName(error) {
  return error && typeof error === 'object' && typeof error.name === 'string'
    ? error.name
    : 'Error';
}

async function ensurePreviewSchema(db) {
  let pending = previewSchemaPromises.get(db);
  if (!pending) {
    pending = (async () => {
      await db.prepare(PREVIEW_TABLE_SQL).bind().run();
      await db.prepare(PREVIEW_UNIQUE_INDEX_SQL).bind().run();
      await db.prepare(WHATSAPP_TABLE_SQL).bind().run();
      await db.prepare(WHATSAPP_UNIQUE_INDEX_SQL).bind().run();
    })();
    previewSchemaPromises.set(db, pending);
  }
  try {
    await pending;
  } catch (error) {
    previewSchemaPromises.delete(db);
    throw error;
  }
}

// ── AVISO-AGOTADOS-BAJA ─────────────────────────────────────────────────────
// Todo lo de este bloque queda apagado salvo que AVISO_AGOTADOS_BAJA valga "1"
// (y la tabla tenga aplicado docs/aviso-agotados/0031_stock_waitlist_baja.sql).
// Con la bandera apagada el endpoint se comporta igual que antes.
export const BAJA_FLAG = 'AVISO_AGOTADOS_BAJA';
export const BAJA_PATH = '/api/stock-waitlist-baja';
export const BAJA_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
export const RATE_LIMIT_PER_DAY = 10;
const RATE_RETENTION_DAYS = 3;

export function bajaEnabled(env) {
  return cleanString(env?.[BAJA_FLAG]) === '1';
}

/** Token de baja: 32 bytes al azar en base64url (43 caracteres). */
export function newUnsubscribeToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function uruguayDay(now, offsetDays = 0) {
  return new Date(now.getTime() - 3 * 3600000 - offsetDays * 86400000).toISOString().slice(0, 10);
}

/** Firma del día y la IP: sirve para contar, no para volver a la IP. */
async function rateIdentity(secret, ip, day) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, enc.encode(`stock-waitlist|${day}|${ip}`));
  return [...new Uint8Array(signature)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Cuenta un pedido más para esta conexión y dice si pasó el tope del día.
 * Si la tabla no existe o D1 falla deja pasar: Turnstile sigue protegiendo y
 * el aviso no depende de este contador.
 */
export async function overDailyLimit(db, { secret, ip, now, limit = RATE_LIMIT_PER_DAY }) {
  try {
    const day = uruguayDay(now);
    const quien = await rateIdentity(secret, ip, day);
    const row = await db.prepare(
      'INSERT INTO stock_waitlist_rate (quien,dia,n) VALUES (?,?,1) ' +
      'ON CONFLICT(quien,dia) DO UPDATE SET n=n+1 RETURNING n'
    ).bind(quien, day).first();
    const count = Number(row?.n) || 0;
    if (count === 1) {
      await db.prepare('DELETE FROM stock_waitlist_rate WHERE dia<?')
        .bind(uruguayDay(now, RATE_RETENTION_DAYS)).run();
    }
    return count > limit;
  } catch (error) {
    console.error('[stock-waitlist] rate limit error', safeErrorName(error));
    return false;
  }
}

function normalizeEmail(value) {
  const email = cleanString(value).toLowerCase();
  if (email.length < 5 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

// Teléfono para WhatsApp: se guarda sólo con dígitos y código de país. Un
// número uruguayo escrito local (09x xxx xxx / 9x xxx xxx) se completa con 598.
export function normalizeWhatsapp(value) {
  let digits = cleanString(value).replace(/[^\d]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^0?9\d{7}$/.test(digits)) digits = `598${digits.replace(/^0/, '')}`;
  if (digits.length < 10 || digits.length > 15) return null;
  return digits;
}

const WHATSAPP_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS stock_waitlist_whatsapp (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL,
  product_title TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting'
    CHECK (status IN ('waiting','contacted','cancelled')),
  source_url TEXT,
  internal_notification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (internal_notification_status IN ('pending','sent','failed','skipped')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`;

const WHATSAPP_UNIQUE_INDEX_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_stock_waitlist_whatsapp_waiting
  ON stock_waitlist_whatsapp (product_id, whatsapp)
  WHERE status = 'waiting'`;

function resolveFormEnvironment(env) {
  const appEnv = cleanString(env?.APP_ENV);
  if (appEnv === 'preview') {
    return {
      ok: true,
      isAllowedHostname: hostname => PAGES_PREVIEW_HOSTNAME_RE.test(hostname),
    };
  }
  if (appEnv === 'production') {
    const allowed = cleanString(env?.ALLOWED_HOSTS)
      .split(',')
      .map(value => value.trim())
      .filter(Boolean);
    if (allowed.length === 0) return { ok: false };
    const allowedSet = new Set(allowed);
    return {
      ok: true,
      isAllowedHostname: hostname => allowedSet.has(hostname),
    };
  }
  return { ok: false };
}

function resolveEmailConfig(env) {
  const apiKey = cleanString(env?.RESEND_API_KEY);
  const from = cleanString(env?.SALES_NOTIFICATION_FROM);
  const to = cleanString(env?.SALES_NOTIFICATION_TO)
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);
  if (!apiKey || !from || to.length === 0) return null;
  return { apiKey, from, to };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildStockWaitlistEmail({ product, email, whatsapp, sourceUrl }) {
  if (whatsapp) {
    const link = `https://wa.me/${whatsapp}`;
    const subject = `Cliente dejó su WhatsApp — ${product.title}`;
    const text = [
      'Un cliente dejó su WhatsApp para un libro sin stock',
      '',
      `Libro: ${product.title}`,
      `Mercado Libre ID: ${product.id}`,
      `WhatsApp del cliente: +${whatsapp}`,
      `Escribirle: ${link}`,
      `Ficha: ${sourceUrl}`,
    ].join('\n');
    const html = `<!doctype html>
<html lang="es">
  <body style="font-family:Arial,sans-serif;color:#222;line-height:1.45">
    <h1 style="font-size:22px">Un cliente dejó su WhatsApp</h1>
    <p><strong>Libro:</strong> ${escapeHtml(product.title)}<br>
       <strong>Mercado Libre ID:</strong> ${escapeHtml(product.id)}<br>
       <strong>WhatsApp:</strong> +${escapeHtml(whatsapp)}</p>
    <p><a href="${escapeHtml(link)}">Escribirle por WhatsApp</a> ·
       <a href="${escapeHtml(sourceUrl)}">Abrir ficha del libro</a></p>
  </body>
</html>`;
    return { subject, text, html };
  }
  const subject = `Aviso de stock solicitado — ${product.title}`;
  const text = [
    'Nueva solicitud de aviso de stock',
    '',
    `Libro: ${product.title}`,
    `Mercado Libre ID: ${product.id}`,
    `Correo del cliente: ${email}`,
    `Ficha: ${sourceUrl}`,
  ].join('\n');
  const html = `<!doctype html>
<html lang="es">
  <body style="font-family:Arial,sans-serif;color:#222;line-height:1.45">
    <h1 style="font-size:22px">Nueva solicitud de aviso de stock</h1>
    <p><strong>Libro:</strong> ${escapeHtml(product.title)}<br>
       <strong>Mercado Libre ID:</strong> ${escapeHtml(product.id)}<br>
       <strong>Correo:</strong> ${escapeHtml(email)}</p>
    <p><a href="${escapeHtml(sourceUrl)}">Abrir ficha del libro</a></p>
  </body>
</html>`;
  return { subject, text, html };
}

async function sendInternalNotification({ env, product, email, whatsapp, sourceUrl, waitlistId, fetchFn }) {
  const config = resolveEmailConfig(env);
  if (!config) return { ok: false, skipped: true, code: 'EMAIL_CONFIG_MISSING' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);
  let response;
  try {
    response = await fetchFn(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': `stock-waitlist/${waitlistId}`,
      },
      body: JSON.stringify({
        from: config.from,
        to: config.to,
        ...buildStockWaitlistEmail({ product, email, whatsapp, sourceUrl }),
      }),
      signal: controller.signal,
    });
  } catch (error) {
    return {
      ok: false,
      code: error?.name === 'AbortError' ? 'RESEND_TIMEOUT' : 'RESEND_NETWORK_ERROR',
    };
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try { data = await response.json(); } catch { /* respuesta opcional */ }
  if (response.ok && typeof data?.id === 'string' && data.id) {
    return { ok: true, providerId: data.id };
  }
  return { ok: false, code: `RESEND_HTTP_${response.status}` };
}

async function recordNotificationResult(db, waitlistId, result, now, table = 'stock_waitlist') {
  const status = result.ok ? 'sent' : result.skipped ? 'skipped' : 'failed';
  const providerId = result.ok ? result.providerId : null;
  const errorCode = result.ok ? null : cleanString(result.code).slice(0, 80) || 'RESEND_ERROR';
  if (table === 'stock_waitlist_whatsapp') {
    await db.prepare(
      'UPDATE stock_waitlist_whatsapp SET internal_notification_status=?, updated_at=? WHERE id=?'
    ).bind(status, now.toISOString(), waitlistId).run();
    return;
  }
  await db.prepare(
    'UPDATE stock_waitlist SET internal_notification_status=?, internal_notification_id=?, ' +
    'internal_notification_error=?, updated_at=? WHERE id=?'
  ).bind(status, providerId, errorCode, now.toISOString(), waitlistId).run();
}

export function createStockWaitlistHandler({
  fetchCatalog,
  fetchPausedItem,
  verifyTurnstileToken = verifyTurnstile,
  fetchFn = globalThis.fetch,
  getNow = () => new Date(),
} = {}) {
  return async function onRequest(context) {
    const { request, env } = context;

    if (request.method !== 'POST') {
      return json({ error: 'Método no permitido.' }, 405, { Allow: 'POST' });
    }
    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return json({ error: 'Content-Type debe ser application/json.' }, 415);
    }

    const contentLength = Number.parseInt(request.headers.get('Content-Length') || '0', 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return json({ error: 'Solicitud demasiado grande.' }, 413);
    }

    let body;
    try {
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
        return json({ error: 'Solicitud demasiado grande.' }, 413);
      }
      body = JSON.parse(text);
    } catch {
      return json({ error: 'JSON inválido.' }, 400);
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Solicitud inválida.' }, 400);
    }

    // Honeypot: los navegadores reales nunca completan este campo.
    // Se responde como éxito para no enseñar al bot cómo evadirlo.
    if (cleanString(body.company)) {
      return json({ ok: true, registered: true }, 201);
    }

    const productId = cleanString(body.product_id).toUpperCase();
    const email = normalizeEmail(body.email);
    const whatsapp = email ? null : normalizeWhatsapp(body.whatsapp ?? body.email);
    if (!/^MLU\d+$/.test(productId)) {
      return json({ error: 'Libro inválido.' }, 400);
    }
    if (!email && !whatsapp) {
      return json({ error: 'Ingresá un correo o un número de WhatsApp válido.' }, 400);
    }

    const formEnv = resolveFormEnvironment(env);
    if (!formEnv.ok) return json({ error: 'Servicio no disponible.' }, 503);

    const db = env?.ORDERS_DB;
    if (!db) return json({ error: 'Servicio no disponible.' }, 503);
    const tsSecret = cleanString(env?.TURNSTILE_SECRET_KEY);
    if (!tsSecret) {
      return json({ error: 'Servicio de verificación no configurado.', code: 'TS_NOT_CONFIGURED' }, 503);
    }

    const tsToken = cleanString(body.cf_turnstile_response);
    if (!tsToken) return json({ error: 'Verificación requerida.', code: 'TOKEN_MISSING' }, 403);
    if (tsToken.length > 2048) return json({ error: 'Token inválido.', code: 'TOKEN_INVALID' }, 403);

    const tsResult = await verifyTurnstileToken(
      tsToken,
      tsSecret,
      request.headers.get('CF-Connecting-IP') || '',
      { action: 'stock_waitlist', isAllowedHostname: formEnv.isAllowedHostname }
    );
    if (!tsResult.ok) {
      const serviceError = tsResult.code === 'SITEVERIFY_ERROR' || tsResult.code === 'SITEVERIFY_TIMEOUT';
      return json(
        { error: serviceError ? 'Servicio de verificación no disponible.' : 'Verificación fallida.', code: tsResult.code },
        serviceError ? 503 : 403
      );
    }

    // AVISO-AGOTADOS-BAJA: tope diario por conexión, después de Turnstile para
    // que sólo cuenten pedidos de navegadores reales.
    const baja = bajaEnabled(env);
    if (baja) {
      const clock = getNow();
      const limited = clock instanceof Date && !Number.isNaN(clock.getTime()) && await overDailyLimit(db, {
        secret: tsSecret,
        ip: request.headers.get('CF-Connecting-IP') || '',
        now: clock,
      });
      if (limited) {
        return json({
          error: 'Hoy ya recibimos varios pedidos de aviso desde esta conexión. Escribinos por WhatsApp y te anotamos enseguida.',
          code: 'RATE_LIMITED',
        }, 429);
      }
    }

    const catalog = await fetchCatalog(context).catch(() => null);
    const activeCatalogAvailable = catalog && Array.isArray(catalog.items);
    let product = activeCatalogAvailable
      ? catalog.items.find(item => item?.id === productId)
      : null;
    // CF-STOCK-1-UX-FIX: fetchPausedItem ya resuelve el manifest correcto por
    // entorno (manifestUrlFor en _shared/catalog.js, desde CF-R2-2-BRIDGE) —
    // este handler se había quedado atado a 'preview' y nunca se actualizó,
    // por lo que un libro genuinamente pausado (no presente en catalog.json)
    // devolvía 404 "Libro no encontrado" en producción antes de llegar a D1.
    if (!product && ['preview', 'production'].includes(cleanString(env?.APP_ENV)) &&
      typeof fetchPausedItem === 'function') {
      product = await fetchPausedItem(context, productId).catch(() => null);
    }
    if (!product && !activeCatalogAvailable) {
      return json({ error: 'Catálogo no disponible. Intentá nuevamente.' }, 503);
    }
    if (!product) return json({ error: 'Libro no encontrado.' }, 404);
    const inStock = product.status === 'active' && Number(product.available_quantity) > 0;
    if (inStock) {
      return json({ error: 'Este libro ya está disponible.', code: 'ALREADY_IN_STOCK' }, 409);
    }

    // El token usado por el pipeline de Preview publica Pages pero no tiene
    // permisos de administración D1. El binding runtime sí puede escribir.
    // Por eso Preview inicializa idempotentemente solo su tabla propia.
    // Producción nunca usa este atajo: allí se exige aplicar 0003 antes del merge.
    if (cleanString(env?.APP_ENV) === 'preview') {
      try {
        await ensurePreviewSchema(db);
      } catch (error) {
        console.error('[stock-waitlist] Preview schema error', safeErrorName(error));
        return json({ error: 'Servicio no disponible.' }, 503);
      }
    }

    const now = getNow();
    if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
      return json({ error: 'Error interno. Intentá nuevamente.' }, 500);
    }
    const waitlistId = crypto.randomUUID();
    const requestedPath = cleanString(body.source_path);
    const sourcePath = /^\/libro\/MLU\d+(?:\/[a-z0-9-]+)?$/i.test(requestedPath)
      ? requestedPath
      : `/libro/${product.id}`;
    const sourceUrl = new URL(request.url).origin + sourcePath;

    const table = whatsapp ? 'stock_waitlist_whatsapp' : 'stock_waitlist';
    const contactColumn = whatsapp ? 'whatsapp' : 'email';
    const values = [
      waitlistId,
      product.id,
      cleanString(product.title).slice(0, 500) || product.id,
      whatsapp || email,
      sourceUrl,
      now.toISOString(),
      now.toISOString(),
    ];
    const insertRow = withToken => db.prepare(
      `INSERT OR IGNORE INTO ${table} ` +
      `(id,product_id,product_title,${contactColumn},status,source_url,internal_notification_status,created_at,updated_at` +
      `${withToken ? ',unsubscribe_token' : ''}) ` +
      `VALUES (?,?,?,?,'waiting',?,'pending',?,?${withToken ? ',?' : ''})`
    ).bind(...values, ...(withToken ? [newUnsubscribeToken()] : [])).run();

    let inserted;
    try {
      // El token de baja se guarda sólo para correos: a un WhatsApp le escribe
      // una persona. Si la columna todavía no existe, el pedido se guarda igual
      // y el notificador le pone el token al mandar el aviso.
      if (baja && !whatsapp) {
        try {
          inserted = await insertRow(true);
        } catch (error) {
          console.error('[stock-waitlist] D1 insert con token falló', safeErrorName(error));
          inserted = await insertRow(false);
        }
      } else {
        inserted = await insertRow(false);
      }
    } catch (error) {
      console.error('[stock-waitlist] D1 insert error', safeErrorName(error));
      return json({ error: 'No pudimos guardar el aviso. Intentá nuevamente.' }, 503);
    }

    if (Number(inserted?.meta?.changes) === 0) {
      // Con la bandera encendida un pedido repetido responde igual que uno
      // nuevo: el endpoint no sirve para averiguar si un correo ya estaba.
      if (baja) return json({ ok: true, registered: true }, 201);
      return json({ ok: true, registered: true, already_registered: true }, 200);
    }

    const notificationPromise = (async () => {
      const result = await sendInternalNotification({
        env,
        product,
        email,
        whatsapp,
        sourceUrl,
        waitlistId,
        fetchFn,
      });
      try {
        await recordNotificationResult(db, waitlistId, result, getNow(), table);
      } catch (error) {
        console.error('[stock-waitlist] notification state error', safeErrorName(error));
      }
    })();
    if (typeof context.waitUntil === 'function') context.waitUntil(notificationPromise);
    else await notificationPromise;

    if (baja) return json({ ok: true, registered: true }, 201);
    return json({ ok: true, registered: true, already_registered: false }, 201);
  };
}
