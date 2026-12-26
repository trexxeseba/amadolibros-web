/**
 * worker-sync/ml-visible-prices.js
 *
 * Precio visible de cada publicación en Mercado Libre, para que la web pueda
 * atar su precio a ese descuento (functions/_shared/precio-web-ml.js).
 *
 * El catálogo que publica el sync trae el precio de lista; el descuento de las
 * campañas vive aparte, en la API de promociones. Acá se leen las promociones
 * que están corriendo y, de cada una, sus publicaciones adheridas con el
 * precio promocional y el precio regular. Sale un archivo chico en R2:
 *
 *   precios-ml/visibles.json
 *   { updated_at, promotions, count, skipped, items: { "MLU123": [visible, regular] } }
 *
 * Sólo lectura en Mercado Libre. No se registra ningún dato en el log: sólo
 * conteos (el repo es público).
 *
 * Reglas de seguridad:
 *   - Si la lista de promociones no se puede leer, o una promoción queda a
 *     medio leer, no se escribe nada: la web sigue con el archivo anterior y,
 *     si pasa de 36 horas, vuelve sola al precio de lista.
 *   - Cupones y descuentos por cantidad no cambian el precio que ve quien
 *     compra una unidad: quedan afuera.
 *   - Una publicación en dos promociones queda con el precio más bajo.
 */

export const ML_VISIBLE_PRICES_KEY = 'precios-ml/visibles.json';

// Cada media hora (minutos 10 y 40), declarado en wrangler.toml.
export const CRON_ML_VISIBLE_PRICES = '10,40 * * * *';

// Promociones que bajan el precio visible de una unidad. Lista cerrada: un
// tipo nuevo de Mercado Libre no entra hasta que alguien lo revise.
export const VISIBLE_PROMOTION_TYPES = new Set([
  'SELLER_CAMPAIGN',
  'DEAL',
  'MARKETPLACE_CAMPAIGN',
  'PRICE_DISCOUNT',
  'DOD',
  'LIGHTNING',
  'SMART',
  'SMART_LIGHTNING',
  'PRICE_MATCHING',
  'UNHEALTHY_STOCK',
  'PRE_NEGOTIATED',
]);

const API = 'https://api.mercadolibre.com';
const V2 = 'app_version=v2';
const PAGE_LIMIT = 50;
// Un Worker pago admite 1.000 subpedidos por invocación; se deja margen.
export const MAX_CALLS = 900;
const TRANSIENT = new Set([429, 500, 502, 503, 504]);

function lista(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.results)) return value.results;
  return [];
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** GET con hasta tres intentos para 429 y 5xx. Devuelve { ok, status, json }. */
async function getJson(path, accessToken, { fetchFn, sleepFn, budget }) {
  let status = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (budget.calls >= MAX_CALLS) throw new Error('[ml precios] Demasiadas llamadas: no se publica un mapa incompleto.');
    budget.calls++;
    let response;
    try {
      response = await fetchFn(`${API}${path}`, { headers: { Authorization: `Bearer ${accessToken}` } });
    } catch {
      status = 0;
      await sleepFn(1000 * (attempt + 1));
      continue;
    }
    status = response.status;
    if (response.ok) return { ok: true, status, json: await response.json() };
    if (!TRANSIENT.has(status)) return { ok: false, status, json: null };
    await sleepFn(1000 * (attempt + 1));
  }
  return { ok: false, status, json: null, transient: true };
}

/** [visible, regular] de una entrada de promoción, o null si no baja el precio. */
export function visibleEntry(entry) {
  const id = String(entry?.id ?? '');
  if (!/^MLU\d+$/.test(id)) return null;
  const visible = Number(entry?.price);
  const regular = Number(entry?.original_price);
  if (!(visible > 0) || !(regular > visible)) return null;
  // Más de 80 % de descuento es un dato roto, no una promoción.
  if (visible < regular * 0.2) return null;
  return { id, pair: [Math.round(visible), Math.round(regular)] };
}

/**
 * Lee las promociones que están corriendo y arma el mapa id → [visible, regular].
 * Lanza si la lectura queda incompleta.
 */
export async function collectMlVisiblePrices(env, accessToken, {
  fetchFn = globalThis.fetch,
  sleepFn = sleep,
  now = () => new Date(),
} = {}) {
  const userId = env?.USER_ID;
  if (!userId) throw new Error('[ml precios] Falta USER_ID.');
  const deps = { fetchFn, sleepFn, budget: { calls: 0 } };

  const listing = await getJson(`/seller-promotions/users/${encodeURIComponent(userId)}?${V2}`, accessToken, deps);
  if (!listing.ok) throw new Error(`[ml precios] No se pudo leer la lista de promociones (HTTP ${listing.status}).`);

  const running = lista(listing.json).filter(promo =>
    promo?.id && VISIBLE_PROMOTION_TYPES.has(String(promo.type)) && String(promo.status).toLowerCase() === 'started');

  const items = {};
  let skipped = 0;
  for (const promo of running) {
    let token = null;
    for (let page = 0; ; page++) {
      const path = `/seller-promotions/promotions/${encodeURIComponent(promo.id)}/items`
        + `?promotion_type=${encodeURIComponent(promo.type)}&status=started&limit=${PAGE_LIMIT}`
        + (token ? `&search_after=${encodeURIComponent(token)}` : '') + `&${V2}`;
      const result = await getJson(path, accessToken, deps);
      if (!result.ok) {
        // Un tipo que la API no deja listar (4xx en la primera página) se
        // saltea entero. Cualquier otra falla deja la lectura incompleta.
        if (page === 0 && !result.transient) { skipped++; break; }
        throw new Error(`[ml precios] Promoción a medio leer (HTTP ${result.status}).`);
      }
      const entries = lista(result.json);
      for (const entry of entries) {
        const parsed = visibleEntry(entry);
        if (!parsed) continue;
        const previous = items[parsed.id];
        if (!previous || parsed.pair[0] < previous[0]) items[parsed.id] = parsed.pair;
      }
      token = result.json?.paging?.searchAfter ?? result.json?.paging?.search_after ?? null;
      if (!entries.length || !token) break;
    }
  }

  return {
    updated_at: now().toISOString(),
    promotions: running.length,
    skipped,
    count: Object.keys(items).length,
    items,
  };
}

/** Lee Mercado Libre y publica el archivo. Nunca lanza: devuelve el estado. */
export async function syncMlVisiblePrices(env, {
  getAccessTokenFn,
  collectFn = collectMlVisiblePrices,
  deps = {},
} = {}) {
  if (!env?.CATALOG_R2 || typeof env.CATALOG_R2.put !== 'function') {
    return { state: 'error', reason: 'sin_r2' };
  }
  try {
    const accessToken = await getAccessTokenFn(env);
    const payload = await collectFn(env, accessToken, deps);
    await env.CATALOG_R2.put(ML_VISIBLE_PRICES_KEY, JSON.stringify(payload), {
      httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'public, max-age=300' },
    });
    return { state: 'done', promotions: payload.promotions, skipped: payload.skipped, count: payload.count };
  } catch (error) {
    // Sin datos en el registro: sólo el motivo.
    return { state: 'error', reason: String(error?.message || 'Error').slice(0, 160) };
  }
}
