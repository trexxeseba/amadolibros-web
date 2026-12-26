// Caída de R2 del 1/12/2026: r2.dev devolvió 500 para cualquier archivo y, al
// vencer la copia de 60 segundos, búsquedas, Liquidación, Regalos y fichas
// respondieron 503. La vitrina ahora sigue con la última copia buena; carrito
// y cobro no la usan.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fetchCatalog, fetchCatalogRaw, fetchCheckoutCatalog,
  CATALOG_URL, LAST_GOOD_MAX_AGE, lastGoodKey,
} from '../_shared/catalog.js';

const GOOD = { updated_at: '2026-12-01T12:00:00.000Z', items: [{ id: 'MLU1', price: 1500, available_quantity: 1 }] };

function setup() {
  const previous = { fetch: globalThis.fetch, caches: globalThis.caches };
  const cache = new Map();
  const writes = [];
  globalThis.caches = { default: {
    async match(key) { return cache.get(key.url)?.clone() || null; },
    async put(key, response) { writes.push([key.url, response.headers.get('cache-control')]); cache.set(key.url, response.clone()); },
  } };
  const pending = [];
  const ctx = { env: { APP_ENV: 'production', WEB_PROMO_OFF: '1', PRECIO_WEB_ML_OFF: '1' }, waitUntil(p) { pending.push(p); } };
  return {
    cache, writes, ctx,
    settle: () => Promise.all(pending),
    // Simula el vencimiento de la copia de 60 segundos.
    expireShortCopy: () => cache.delete(CATALOG_URL),
    restore() { globalThis.fetch = previous.fetch; globalThis.caches = previous.caches; },
  };
}

test('una lectura buena guarda la copia de 60 segundos y la última copia buena de un día', async () => {
  const t = setup();
  globalThis.fetch = async () => Response.json(GOOD);
  try {
    assert.deepEqual(await fetchCatalog(t.ctx), GOOD);
    await t.settle();
    assert.deepEqual(t.writes, [
      [CATALOG_URL, 'public, max-age=60'],
      [lastGoodKey(CATALOG_URL).url, `public, max-age=${LAST_GOOD_MAX_AGE}`],
    ]);
    assert.notEqual(lastGoodKey(CATALOG_URL).url, CATALOG_URL);
  } finally { t.restore(); }
});

test('si R2 responde 500 con la copia corta vencida, la vitrina sigue con la última copia buena', async () => {
  const t = setup();
  globalThis.fetch = async () => Response.json(GOOD);
  try {
    await fetchCatalog(t.ctx);
    await t.settle();
    t.expireShortCopy();
    globalThis.fetch = async () => new Response('Error 500', { status: 500 });
    assert.deepEqual(await fetchCatalog(t.ctx), GOOD);
  } finally { t.restore(); }
});

test('si la red falla (fetch lanza), la vitrina también sigue con la última copia buena', async () => {
  const t = setup();
  globalThis.fetch = async () => Response.json(GOOD);
  try {
    await fetchCatalog(t.ctx);
    await t.settle();
    t.expireShortCopy();
    globalThis.fetch = async () => { throw new TypeError('network'); };
    assert.deepEqual(await fetchCatalog(t.ctx), GOOD);
  } finally { t.restore(); }
});

test('carrito y cobro no usan la última copia buena: sin fuente vigente no validan stock', async () => {
  const t = setup();
  globalThis.fetch = async () => Response.json(GOOD);
  try {
    await fetchCatalog(t.ctx);
    await t.settle();
    t.expireShortCopy();
    globalThis.fetch = async () => new Response('Error 500', { status: 500 });
    assert.equal(await fetchCheckoutCatalog(t.ctx), null);
    assert.equal(await fetchCatalogRaw(t.ctx), null, 'la lectura cruda tampoco, salvo que lo pida');
  } finally { t.restore(); }
});

test('sin copia previa y con R2 caído, la respuesta sigue siendo null (503 en la vista)', async () => {
  const t = setup();
  globalThis.fetch = async () => new Response('Error 500', { status: 500 });
  try {
    assert.equal(await fetchCatalog(t.ctx), null);
    await t.settle();
    assert.equal(t.writes.length, 0, 'un error de R2 nunca se guarda como copia');
  } finally { t.restore(); }
});

test('un 200 con cuerpo ilegible (página de error, JSON cortado) no pisa la copia buena y la vitrina la usa', async () => {
  for (const broken of ['<html><h1>Error 500</h1></html>', '{"updated_at":"2026-12-01","items":[{"id":"MLU1"']) {
    const t = setup();
    globalThis.fetch = async () => Response.json(GOOD);
    try {
      await fetchCatalog(t.ctx);
      await t.settle();
      t.expireShortCopy();
      const writesBefore = t.writes.length;
      globalThis.fetch = async () => new Response(broken, { status: 200 });
      assert.deepEqual(await fetchCatalog(t.ctx), GOOD);
      await t.settle();
      assert.equal(t.writes.length, writesBefore, 'un cuerpo ilegible no se guarda en ninguna copia');
      assert.equal(await fetchCheckoutCatalog(t.ctx), null, 'el cobro no valida con un cuerpo ilegible');
    } finally { t.restore(); }
  }
});

test('un catálogo sin libros no pisa la última copia buena', async () => {
  const t = setup();
  globalThis.fetch = async () => Response.json(GOOD);
  try {
    await fetchCatalog(t.ctx);
    await t.settle();
    t.expireShortCopy();
    globalThis.fetch = async () => Response.json({ updated_at: '2026-12-01T13:00:00.000Z', items: [] });
    assert.deepEqual(await fetchCatalog(t.ctx), GOOD);
    await t.settle();
    assert.deepEqual(await t.cache.get(lastGoodKey(CATALOG_URL).url).json(), GOOD);
  } finally { t.restore(); }
});

test('la lectura de R2 lleva límite de tiempo y la vitrina marca que usó la copia', async () => {
  const t = setup();
  t.ctx.data = {};
  let signal;
  globalThis.fetch = async (url, init) => { signal = init?.signal; return Response.json(GOOD); };
  try {
    await fetchCatalog(t.ctx);
    await t.settle();
    assert.ok(signal instanceof AbortSignal, 'fetch recibe una señal de corte');
    assert.equal(t.ctx.data.catalogLastGood, undefined);
    t.expireShortCopy();
    globalThis.fetch = async () => { throw new DOMException('timeout', 'TimeoutError'); };
    assert.deepEqual(await fetchCatalog(t.ctx), GOOD);
    assert.equal(t.ctx.data.catalogLastGood, true);
  } finally { t.restore(); }
});

test('cuando R2 vuelve, la vitrina toma el catálogo nuevo y renueva la última copia buena', async () => {
  const t = setup();
  const newer = { ...GOOD, updated_at: '2026-12-01T16:00:00.000Z', items: [{ id: 'MLU1', price: 1400, available_quantity: 1 }] };
  globalThis.fetch = async () => Response.json(GOOD);
  try {
    await fetchCatalog(t.ctx);
    await t.settle();
    t.expireShortCopy();
    globalThis.fetch = async () => Response.json(newer);
    assert.deepEqual(await fetchCatalog(t.ctx), newer);
    await t.settle();
    assert.deepEqual(await t.cache.get(lastGoodKey(CATALOG_URL).url).json(), newer);
  } finally { t.restore(); }
});
