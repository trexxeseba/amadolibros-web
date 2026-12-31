// Precio visible en Mercado Libre para el precio de la web.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import {
  CRON_ML_VISIBLE_PRICES,
  ML_VISIBLE_PRICES_KEY,
  collectMlVisiblePrices,
  syncMlVisiblePrices,
  visibleEntry,
} from '../ml-visible-prices.js';

const env = { USER_ID: '123' };
const ok = body => ({ ok: true, status: 200, json: async () => body });
const fail = status => ({ ok: false, status, json: async () => ({}) });
const noSleep = async () => {};

// Arma un fetch falso a partir de una tabla de rutas → respuestas (en orden).
function fakeFetch(routes) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, auth: init?.headers?.Authorization });
    const path = url.replace('https://api.mercadolibre.com', '');
    const key = Object.keys(routes).find(prefix => path.startsWith(prefix));
    if (!key) return fail(404);
    const queue = routes[key];
    return Array.isArray(queue) ? (queue.length > 1 ? queue.shift() : queue[0]) : queue;
  };
  return { fetchFn, calls };
}

test('una entrada sirve sólo si baja el precio de verdad', () => {
  assert.deepEqual(visibleEntry({ id: 'MLU1', price: 2142, original_price: 2550 }), { id: 'MLU1', pair: [2142, 2550] });
  assert.equal(visibleEntry({ id: 'MLU1', price: 2550, original_price: 2550 }), null);
  assert.equal(visibleEntry({ id: 'MLU1', price: 0, original_price: 2550 }), null);
  assert.equal(visibleEntry({ id: 'MLU1', price: 100, original_price: 2550 }), null, 'más de 80 % es un dato roto');
  assert.equal(visibleEntry({ id: 'otro', price: 2142, original_price: 2550 }), null);
});

test('lee las promociones que corren, pagina y deja el precio más bajo', async () => {
  const { fetchFn, calls } = fakeFetch({
    '/seller-promotions/users/123': ok({ results: [
      { id: 'C-1', type: 'SELLER_CAMPAIGN', status: 'started' },
      { id: 'D-2', type: 'DEAL', status: 'started' },
      { id: 'C-3', type: 'SELLER_CAMPAIGN', status: 'finished' },
      { id: 'Q-4', type: 'SELLER_COUPON_CAMPAIGN', status: 'started' },
      { id: 'V-5', type: 'VOLUME', status: 'started' },
    ] }),
    '/seller-promotions/promotions/C-1/items': [
      ok({ results: [{ id: 'MLU1', price: 2142, original_price: 2550 }, { id: 'MLU2', price: 900, original_price: 1000 }], paging: { searchAfter: 'abc' } }),
      ok({ results: [{ id: 'MLU3', price: 3000, original_price: 3000 }], paging: {} }),
    ],
    '/seller-promotions/promotions/D-2/items': ok({ results: [{ id: 'MLU1', price: 2040, original_price: 2550 }], paging: {} }),
  });
  const out = await collectMlVisiblePrices(env, 'tok', { fetchFn, sleepFn: noSleep, now: () => new Date('2026-12-22T18:00:00Z') });
  assert.equal(out.updated_at, '2026-12-22T18:00:00.000Z');
  assert.equal(out.promotions, 2, 'cupones, descuentos por cantidad y promociones terminadas quedan afuera');
  assert.deepEqual(out.items, { MLU1: [2040, 2550], MLU2: [900, 1000] });
  assert.equal(out.count, 2);
  assert.ok(calls.every(call => call.auth === 'Bearer tok'));
  assert.ok(calls.some(call => call.url.includes('search_after=abc')), 'sigue la paginación');
  assert.ok(calls.filter(call => call.url.includes('/items')).every(call => call.url.includes('status=started')));
  assert.ok(!calls.some(call => /Q-4|V-5|C-3/.test(call.url)));
});

test('sin promociones corriendo publica un mapa vacío', async () => {
  const { fetchFn } = fakeFetch({ '/seller-promotions/users/123': ok({ results: [] }) });
  const out = await collectMlVisiblePrices(env, 'tok', { fetchFn, sleepFn: noSleep });
  assert.deepEqual(out.items, {});
  assert.equal(out.count, 0);
});

test('si la lista de promociones no se puede leer, no devuelve nada', async () => {
  const { fetchFn } = fakeFetch({ '/seller-promotions/users/123': fail(401) });
  await assert.rejects(collectMlVisiblePrices(env, 'tok', { fetchFn, sleepFn: noSleep }), /lista de promociones/);
});

test('una promoción a medio leer no se publica; un tipo que la API no lista se saltea', async () => {
  const cortada = fakeFetch({
    '/seller-promotions/users/123': ok({ results: [{ id: 'C-1', type: 'SELLER_CAMPAIGN', status: 'started' }] }),
    '/seller-promotions/promotions/C-1/items': [
      ok({ results: [{ id: 'MLU1', price: 2142, original_price: 2550 }], paging: { searchAfter: 'abc' } }),
      fail(400),
    ],
  });
  await assert.rejects(collectMlVisiblePrices(env, 'tok', { fetchFn: cortada.fetchFn, sleepFn: noSleep }), /a medio leer/);

  const caida = fakeFetch({
    '/seller-promotions/users/123': ok({ results: [{ id: 'C-1', type: 'SELLER_CAMPAIGN', status: 'started' }] }),
    '/seller-promotions/promotions/C-1/items': fail(503),
  });
  await assert.rejects(collectMlVisiblePrices(env, 'tok', { fetchFn: caida.fetchFn, sleepFn: noSleep }), /a medio leer/);

  const salteada = fakeFetch({
    '/seller-promotions/users/123': ok({ results: [
      { id: 'P-1', type: 'PRICE_DISCOUNT', status: 'started' },
      { id: 'C-2', type: 'SELLER_CAMPAIGN', status: 'started' },
    ] }),
    '/seller-promotions/promotions/P-1/items': fail(400),
    '/seller-promotions/promotions/C-2/items': ok({ results: [{ id: 'MLU9', price: 1800, original_price: 2000 }], paging: {} }),
  });
  const out = await collectMlVisiblePrices(env, 'tok', { fetchFn: salteada.fetchFn, sleepFn: noSleep });
  assert.equal(out.skipped, 1);
  assert.deepEqual(out.items, { MLU9: [1800, 2000] });
});

test('un 429 se reintenta antes de darse por vencido', async () => {
  const { fetchFn, calls } = fakeFetch({
    '/seller-promotions/users/123': [fail(429), ok({ results: [] })],
  });
  const out = await collectMlVisiblePrices(env, 'tok', { fetchFn, sleepFn: noSleep });
  assert.equal(out.count, 0);
  assert.equal(calls.length, 2);
});

test('publica el archivo en R2 y, si algo falla, deja el anterior como está', async () => {
  const puts = [];
  const r2 = { put: async (key, body, options) => { puts.push({ key, body, options }); } };
  const payload = { updated_at: '2026-12-22T18:00:00.000Z', promotions: 1, skipped: 0, count: 1, items: { MLU1: [2142, 2550] } };
  const done = await syncMlVisiblePrices({ USER_ID: '123', CATALOG_R2: r2 }, { getAccessTokenFn: async () => 'tok', collectFn: async () => payload });
  assert.deepEqual(done, { state: 'done', promotions: 1, skipped: 0, count: 1 });
  assert.equal(puts.length, 1);
  assert.equal(puts[0].key, ML_VISIBLE_PRICES_KEY);
  assert.deepEqual(JSON.parse(puts[0].body), payload);

  const error = await syncMlVisiblePrices({ USER_ID: '123', CATALOG_R2: r2 }, { getAccessTokenFn: async () => 'tok', collectFn: async () => { throw new Error('a medio leer'); } });
  assert.equal(error.state, 'error');
  assert.equal(puts.length, 1, 'no se escribe nada cuando la lectura falla');
  assert.equal((await syncMlVisiblePrices({}, { getAccessTokenFn: async () => 'tok' })).state, 'error');
});

test('el horario está declarado en wrangler.toml y tiene su manejador', () => {
  const root = new URL('..', import.meta.url);
  const wrangler = readFileSync(new URL('wrangler.toml', root), 'utf8');
  assert.ok(wrangler.includes(`"${CRON_ML_VISIBLE_PRICES}"`));
  const index = readFileSync(new URL('index.js', root), 'utf8');
  assert.match(index, /event\?\.cron === CRON_ML_VISIBLE_PRICES/);
});
