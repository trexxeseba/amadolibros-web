import { fetchCheckoutCatalog } from '../_shared/catalog.js';
import { transferDisplayPrice } from '../_shared/descuentos.js';
import { WEB_PROMO } from '../_shared/web-promo.js';

// Precio vigente de unos pocos libros, el mismo que muestran la ficha y el
// carrito. Lo consulta la portada, que se arma en el build con el precio de
// lista y no puede conocer el descuento del momento.
//
//   GET /api/precios?ids=MLU1,MLU2  →  { items: { MLU1: { price, original_price, label, transfer } } }
//
// Solo devuelve los libros que hoy tienen un precio más bajo que el habitual.

const MAX_IDS = 30;

export function priceLabel(item, promo = WEB_PROMO) {
  if (item?.liquidation === true) return 'Precio de liquidación';
  const webPct = Number(item?.web_discount_pct);
  if (webPct > 0) return `Precio web: ${webPct}% menos`;
  return `${promo.name}: ${promo.percent}% menos hasta el ${promo.endLabel}`;
}

export function livePrices(catalogItems, ids, now = new Date()) {
  const wanted = new Set(ids);
  const items = {};
  for (const item of Array.isArray(catalogItems) ? catalogItems : []) {
    const id = String(item?.id ?? '');
    if (!wanted.has(id)) continue;
    const price = Number(item.price);
    const original = Number(item.original_price);
    if (!(price > 0) || !(original > price)) continue;
    const transfer = transferDisplayPrice(item, now);
    items[id] = { price, original_price: original, label: priceLabel(item), ...(transfer ? { transfer } : {}) };
  }
  return items;
}

export async function onRequestGet(context) {
  const raw = new URL(context.request.url).searchParams.get('ids') || '';
  const ids = [...new Set(raw.split(',').map(id => id.trim().toUpperCase()).filter(id => /^MLU\d{6,15}$/.test(id)))].slice(0, MAX_IDS);
  let items = {};
  if (ids.length > 0) {
    try {
      const catalog = await fetchCheckoutCatalog(context);
      items = livePrices(catalog?.items, ids);
    } catch {
      // Sin catálogo la portada queda con el precio de lista.
      items = {};
    }
  }
  return new Response(JSON.stringify({ items }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=60, s-maxage=60',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
