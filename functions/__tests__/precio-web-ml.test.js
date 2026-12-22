// Precio de la web atado al descuento visible de Mercado Libre (Seba, 22/12/2026).
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ML_PRICES_MAX_AGE_MS,
  applyMlWebPrices,
  freshMlPrices,
  mlDiscountPct,
  mlWebPrice,
  webDiscountPct,
} from '../_shared/precio-web-ml.js';
import { applyLiquidationPrices } from '../_shared/liquidacion.js';
import { promoWasHtml } from '../_shared/web-promo.js';
import { transferDisplayPrice, transferUnitDiscount } from '../_shared/descuentos.js';

const NOW = new Date('2026-12-22T15:00:00-03:00');
const fresh = items => ({ updated_at: new Date(NOW.getTime() - 20 * 60 * 1000).toISOString(), items });
const book = (id, price, patch = {}) => ({ id, title: `Libro ${id}`, price, status: 'active', available_quantity: 1, ...patch });

test('con descuento en Mercado Libre la web suma 3 puntos; sin descuento, 6 %', () => {
  assert.equal(webDiscountPct(0.10).toFixed(2), '0.13');
  assert.equal(webDiscountPct(0.16).toFixed(2), '0.19');
  assert.equal(webDiscountPct(0), 0.06);
  assert.equal(webDiscountPct(undefined), 0.06);
});

test('el descuento de Mercado Libre sale del precio visible contra el regular', () => {
  assert.equal(mlDiscountPct([2142, 2550]).toFixed(2), '0.16');
  assert.equal(mlDiscountPct([2550, 2550]), 0);
  assert.equal(mlDiscountPct([2600, 2550]), 0, 'un visible más caro que el regular no es descuento');
  assert.equal(mlDiscountPct([100, 2550]), 0, 'más de 80 % es un dato roto');
  assert.equal(mlDiscountPct(undefined), 0);
});

test('el precio público nunca baja más de 35 % ni queda bajo el piso de $1.200', () => {
  assert.deepEqual(mlWebPrice(2550, 0.16), { price: 2066, applied: true });
  assert.deepEqual(mlWebPrice(2550, 0), { price: 2397, applied: true });
  // Mercado Libre al 40 %: la web queda en el tope de 35 %.
  assert.deepEqual(mlWebPrice(3000, 0.40), { price: 1950, applied: true });
  // El descuento se recorta en el piso.
  assert.deepEqual(mlWebPrice(1250, 0.16), { price: 1200, applied: true });
  // Un libro de $1.200 o menos queda con su precio.
  assert.deepEqual(mlWebPrice(1200, 0.16), { price: 1200, applied: false });
  assert.deepEqual(mlWebPrice(900, 0), { price: 900, applied: false });
});

test('el archivo de precios sirve sólo si es reciente', () => {
  assert.deepEqual(freshMlPrices(fresh({}), NOW), {}, 'un mapa vacío es válido: no hay campañas');
  assert.equal(freshMlPrices(null, NOW), null);
  assert.equal(freshMlPrices({ items: {} }, NOW), null, 'sin fecha no se usa');
  assert.equal(freshMlPrices({ updated_at: new Date(NOW.getTime() - ML_PRICES_MAX_AGE_MS - 1000).toISOString(), items: {} }, NOW), null);
  assert.equal(freshMlPrices({ updated_at: NOW.toISOString(), items: [] }, NOW), null);
});

test('aplica la regla a cada libro activo y guarda el precio habitual', () => {
  const items = [book('MLU1', 2550), book('MLU2', 2550), book('MLU3', 2550, { status: 'paused' }), book('MLU4', 1000)];
  const out = applyMlWebPrices(items, { prices: fresh({ MLU1: [2142, 2550] }), now: NOW });
  assert.deepEqual([out[0].price, out[0].original_price, out[0].web_discount_pct], [2066, 2550, 19]);
  assert.deepEqual([out[1].price, out[1].original_price, out[1].web_discount_pct], [2397, 2550, 6]);
  assert.equal(out[2], items[2], 'las pausadas no cambian');
  assert.equal(out[3], items[3], 'bajo el piso no cambia');
  // Idempotente: pasarlo otra vez no vuelve a descontar.
  assert.deepEqual(applyMlWebPrices(out, { prices: fresh({ MLU1: [2142, 2550] }), now: NOW }), out);
});

test('sin archivo fresco, o con el corte prendido, la web queda con el precio de lista', () => {
  const items = [book('MLU1', 2550)];
  assert.equal(applyMlWebPrices(items, { prices: null, now: NOW }), items);
  const viejo = { updated_at: '2026-12-20T00:00:00-03:00', items: { MLU1: [2142, 2550] } };
  assert.equal(applyMlWebPrices(items, { prices: viejo, now: NOW }), items);
  assert.equal(applyMlWebPrices(items, { prices: fresh({ MLU1: [2142, 2550] }), now: NOW, env: { PRECIO_WEB_ML_OFF: '1' } }), items);
});

test('si otra promo ya dejó un precio mejor, ese precio queda', () => {
  // Promo web previa: 2550 → 2000 (más de lo que daría el 6 %).
  const items = [book('MLU1', 2000, { original_price: 2550 })];
  assert.equal(applyMlWebPrices(items, { prices: fresh({}), now: NOW })[0], items[0]);
  // Con Mercado Libre al 30 % la regla gana y el habitual sigue siendo 2550.
  const out = applyMlWebPrices(items, { prices: fresh({ MLU1: [1785, 2550] }), now: NOW });
  assert.deepEqual([out[0].price, out[0].original_price], [1708, 2550]);
});

test('con la liquidación de la web queda el precio más bajo de los dos', () => {
  const data = { lista: { ids: ['MLU1', 'MLU2'] } };
  const base = applyMlWebPrices([book('MLU1', 3000), book('MLU2', 3000)], { prices: fresh({ MLU1: [2100, 3000] }), now: NOW });
  const out = applyLiquidationPrices(base, { now: NOW, data });
  // MLU1: Mercado Libre al 30 % → 33 % en la web, mejor que el 10 % de liquidación.
  assert.equal(out[0].price, 2010);
  assert.equal(out[0].original_price, 3000);
  // MLU2: 6 % de la regla contra 10 % de liquidación → queda el de liquidación.
  assert.equal(out[1].price, 2700);
  assert.equal(out[1].liquidation, true);
});

test('la línea bajo el precio nombra el precio web y el habitual, sin fecha de fin', () => {
  const [item] = applyMlWebPrices([book('MLU1', 2550)], { prices: fresh({ MLU1: [2142, 2550] }), now: NOW });
  const html = promoWasHtml(item);
  assert.match(html, /Precio web: 19% menos\. Precio habitual: <s>\$2\.550 UYU<\/s>/);
  assert.doesNotMatch(html, /hasta el|Amado Week|únicamente|sólo/i);
});

test('la transferencia suma su 12 % mientras el total no pase el 35 %', () => {
  // 19 % público + 12 % sobre ese precio = 28,7 %: entra entero.
  assert.equal(Math.round(transferUnitDiscount(2066, 2550, NOW)), 248);
  assert.equal(transferDisplayPrice({ price: 2066, original_price: 2550 }, NOW), 1818);
  // 33 % público: quedan 2 puntos hasta el tope.
  assert.equal(transferUnitDiscount(2010, 3000, NOW), 60);
  // En el tope de 35 % la transferencia no baja nada.
  assert.equal(transferUnitDiscount(1950, 3000, NOW), 0);
  assert.equal(transferDisplayPrice({ price: 1950, original_price: 3000 }, NOW), null);
  // Sin descuento previo, el 12 % de siempre.
  assert.equal(transferUnitDiscount(2000, 2000, NOW), 240);
});

test('la portada consulta el precio vigente de sus libros', async () => {
  const { livePrices, priceLabel } = await import('../api/precios.js');
  const catalog = applyMlWebPrices([book('MLU111111', 2550), book('MLU222222', 1000), book('MLU333333', 2550)], { prices: fresh({ MLU111111: [2142, 2550] }), now: NOW });
  const items = livePrices(catalog, ['MLU111111', 'MLU222222'], NOW);
  assert.deepEqual(items, { MLU111111: { price: 2066, original_price: 2550, label: 'Precio web: 19% menos', transfer: 1818 } });
  assert.equal(priceLabel({ liquidation: true, web_discount_pct: 33 }), 'Precio de liquidación');
  const shelf = (await import('node:fs')).readFileSync(new URL('../../astro-front/src/components/HomeV2Shelf.astro', import.meta.url), 'utf8');
  assert.match(shelf, /\/api\/precios\?ids=/);
  assert.match(shelf, /data-book-id=\{book\.id\}/);
});

test('de punta a punta: el catálogo y la API de la portada salen con el precio web', async () => {
  const { CATALOG_URL, ML_VISIBLE_PRICES_URL, fetchCatalog } = await import('../_shared/catalog.js');
  const { onRequestGet } = await import('../api/precios.js');
  const previousFetch = globalThis.fetch;
  const previousCaches = globalThis.caches;
  const requests = [];
  globalThis.caches = { default: { async match() { return null; }, async put() {} } };
  globalThis.fetch = async url => {
    requests.push(String(url));
    if (String(url) === CATALOG_URL) return Response.json({ items: [book('MLU900000001', 2550), book('MLU900000002', 2550)] });
    if (String(url) === ML_VISIBLE_PRICES_URL) return Response.json({ updated_at: new Date().toISOString(), items: { MLU900000001: [2142, 2550] } });
    return new Response('not found', { status: 404 });
  };
  const ctx = () => ({ env: { APP_ENV: 'production', WEB_PROMO_OFF: '1' }, data: {}, waitUntil() {},
    request: new Request('https://www.amadolibros.com/api/precios?ids=MLU900000001,MLU900000002,otro') });
  try {
    const catalog = await fetchCatalog(ctx());
    assert.deepEqual(catalog.items.map(item => [item.price, item.original_price]), [[2066, 2550], [2397, 2550]]);
    assert.ok(requests.includes(ML_VISIBLE_PRICES_URL));
    const response = await onRequestGet(ctx());
    assert.equal(response.status, 200);
    const { items } = await response.json();
    assert.deepEqual(Object.keys(items), ['MLU900000001', 'MLU900000002']);
    assert.equal(items.MLU900000001.price, 2066);
    assert.equal(items.MLU900000001.label, 'Precio web: 19% menos');
    assert.equal(items.MLU900000002.price, 2397);
    // Con el corte prendido no se lee el archivo y queda el precio de lista.
    requests.length = 0;
    const off = await fetchCatalog({ env: { APP_ENV: 'production', WEB_PROMO_OFF: '1', PRECIO_WEB_ML_OFF: '1' }, data: {}, waitUntil() {} });
    assert.deepEqual(off.items.map(item => item.price), [2550, 2550]);
    assert.deepEqual(requests, [CATALOG_URL]);
  } finally { globalThis.fetch = previousFetch; globalThis.caches = previousCaches; }
});
