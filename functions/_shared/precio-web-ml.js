/**
 * Precio de la web atado al descuento visible de Mercado Libre (Seba, 22/12/2026).
 *
 * La web publicaba el precio de lista de cada libro mientras la misma
 * publicación se vendía en Mercado Libre con el descuento de su campaña: el
 * mismo libro salía más caro en la tienda propia. Regla nueva, sobre el precio
 * habitual (el de lista):
 *
 *   - Libro con descuento visible en Mercado Libre: ese descuento + 3 puntos.
 *   - Libro sin descuento en Mercado Libre: 6 %.
 *   - El precio público nunca baja más de 35 % ni queda bajo el piso de $1.200.
 *
 * El descuento de Mercado Libre lo publica el Worker de sincronización en
 * R2 (worker-sync/ml-visible-prices.js). Si ese archivo falta o tiene más de
 * 36 horas, la regla no se aplica y la web muestra el precio de lista, como
 * antes: sin dato fresco no se inventa un descuento.
 *
 * Se aplica al leer el catálogo, igual que la promo web y la liquidación, así
 * que ficha, listados, feed, carrito y cobro ven el mismo precio.
 *
 * Corte inmediato sin deploy: PRECIO_WEB_ML_OFF=1 en Cloudflare Pages.
 */

import { PRICE_FLOOR_UYU } from './descuentos.js';

/** Puntos que la web suma al descuento visible de Mercado Libre. */
export const ML_WEB_EXTRA = 0.03;

/** Descuento de la web cuando el libro no tiene descuento en Mercado Libre. */
export const WEB_BASE_DISCOUNT = 0.06;

/** Tope del precio público sobre el habitual. */
export const ML_WEB_MAX_DISCOUNT = 0.35;

/** Antigüedad máxima del archivo de precios de Mercado Libre. */
export const ML_PRICES_MAX_AGE_MS = 36 * 3600 * 1000;

function ms(now) {
    return now instanceof Date ? now.getTime() : Number(now);
}

export function mlWebPricingEnabled(env = {}) {
    return String(env?.PRECIO_WEB_ML_OFF || '') !== '1';
}

/**
 * Mapa id → [precio visible, precio regular] si el archivo sirve, o null.
 * Un archivo con el mapa vacío es válido: no hay campañas corriendo.
 */
export function freshMlPrices(payload, now = new Date()) {
    if (!payload || typeof payload !== 'object') return null;
    const items = payload.items;
    if (!items || typeof items !== 'object' || Array.isArray(items)) return null;
    const updated = Date.parse(payload.updated_at);
    const t = ms(now);
    if (!Number.isFinite(updated) || !Number.isFinite(t)) return null;
    if (t - updated > ML_PRICES_MAX_AGE_MS || updated - t > 3600 * 1000) return null;
    return items;
}

/** Descuento visible en Mercado Libre, de 0 a 1. 0 si no hay o el dato no cierra. */
export function mlDiscountPct(entry) {
    if (!Array.isArray(entry)) return 0;
    const visible = Number(entry[0]);
    const regular = Number(entry[1]);
    if (!(visible > 0) || !(regular > visible)) return 0;
    const pct = 1 - visible / regular;
    // Un descuento de más de 80 % es un dato roto, no una promoción.
    return pct > 0.8 ? 0 : pct;
}

/** Descuento de la web para un descuento de Mercado Libre dado. */
export function webDiscountPct(mlPct) {
    const ml = Number(mlPct);
    if (!(ml > 0)) return WEB_BASE_DISCOUNT;
    return Math.min(ml + ML_WEB_EXTRA, ML_WEB_MAX_DISCOUNT);
}

/**
 * Precio web de un libro a partir de su precio habitual.
 * Devuelve { price, applied }: no se aplica a libros de $1.200 o menos, y el
 * descuento se recorta para que el precio no baje de ese piso.
 */
export function mlWebPrice(habitual, mlPct = 0) {
    const h = Number(habitual);
    if (!Number.isFinite(h) || h <= PRICE_FLOOR_UYU) return { price: habitual, applied: false };
    const discounted = Math.round(h * (1 - webDiscountPct(mlPct)));
    const price = Math.max(discounted, Math.ceil(h * (1 - ML_WEB_MAX_DISCOUNT)), PRICE_FLOOR_UYU);
    return price < h ? { price, applied: true } : { price: h, applied: false };
}

/**
 * Copia de los items con el precio web ya aplicado, el habitual en
 * `original_price` y el porcentaje en `web_discount_pct`. Idempotente.
 * Si otra promo ya dejó un precio mejor (promo web), ese precio queda.
 */
export function applyMlWebPrices(items, { prices = null, now = new Date(), env = {} } = {}) {
    if (!Array.isArray(items) || !mlWebPricingEnabled(env)) return items;
    const map = freshMlPrices(prices, now);
    if (!map) return items;
    return items.map(item => {
        if (!item || typeof item !== 'object') return item;
        if (item.status && item.status !== 'active') return item;
        if (item.web_discount_pct !== undefined) return item;
        const current = Number(item.price);
        if (!Number.isFinite(current) || current <= 0) return item;
        const original = Number(item.original_price);
        const habitual = original > current ? original : current;
        const result = mlWebPrice(habitual, mlDiscountPct(map[String(item.id)]));
        if (!result.applied || result.price >= current) return item;
        return {
            ...item,
            price: result.price,
            original_price: habitual,
            web_discount_pct: Math.round((1 - result.price / habitual) * 100),
        };
    });
}

export function applyMlWebPricesToCatalog(catalog, options = {}) {
    if (!catalog || !Array.isArray(catalog.items)) return catalog;
    const items = applyMlWebPrices(catalog.items, options);
    return items === catalog.items ? catalog : { ...catalog, items };
}
