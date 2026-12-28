// Ventas de Mercado Libre y publicaciones gemelas en el stock de la web.
// Alta de pedidos y carrito reales contra el esquema real (SQLite en memoria).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createOrdersHandler } from '../_orders_handler.js';
import { createCartValidationHandler } from '../_cart_validation_handler.js';
import { stockPools } from '../../_shared/stock-reservations.js';
import { stockLiveHtml, stockLiveStatus } from '../../_shared/stock-live.js';
import { SALES_SCHEMA } from '../../../worker-sync/ml-sales.js';

const HOST = 'https://www.amadolibros.com';
const MIGRATIONS = new URL('../../../migrations/', import.meta.url);
const ANA = { name: 'Ana', phone: '099111111', email: 'ana@example.test' };
const BRUNO = { name: 'Bruno', phone: '099222222', email: 'bruno@example.test' };
const book = (id, extra = {}) => ({ id, title: 'Libro ' + id, price: 1593, available_quantity: 1, status: 'active', currency: 'UYU', condition: 'new', ...extra });

function world({ stock = 1, mlTables = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()) sqlite.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
  if (mlTables) for (const sql of SALES_SCHEMA) sqlite.exec(sql);
  const clean = list => list.map(v => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
  const stmt = (sql, params = []) => ({
    sql, params, bind: (...p) => stmt(sql, clean(p)),
    first: async () => sqlite.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: sqlite.prepare(sql).all(...params) }),
    run: async () => ({ meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }),
  });
  const db = { prepare: sql => stmt(sql), batch: async list => {
    sqlite.exec('BEGIN');
    try { const out = list.map(s => ({ meta: { changes: Number(sqlite.prepare(s.sql).run(...s.params).changes) } })); sqlite.exec('COMMIT'); return out; }
    catch (error) { sqlite.exec('ROLLBACK'); throw error; }
  } };
  const state = { now: new Date('2026-12-28T15:00:00Z'), catalog: { updated_at: '2026-12-28T07:18:16Z', items: [
    book('MLU1', { catalog_product_id: 'MLU900', available_quantity: stock }),
    book('MLU2', { catalog_product_id: 'MLU900', available_quantity: stock, catalog_listing: true }),
    book('MLU3'),
  ] } };
  const env = { APP_ENV: 'production', MP_COLLECTOR_ID: '1', CANONICAL_ORIGIN: HOST, ALLOWED_HOSTS: 'amadolibros.com,www.amadolibros.com', CHECKOUT_ENABLED: 'true', TURNSTILE_SECRET_KEY: 'x', ORDERS_DB: db };
  const deps = { fetchCatalog: async () => state.catalog, getNow: () => state.now };
  const orders = createOrdersHandler({ ...deps, verifyTurnstileToken: async () => ({ ok: true }) });
  const validate = createCartValidationHandler(deps);
  const post = async (handler, path, body) => {
    const r = await handler({ request: new Request(HOST + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env });
    return { status: r.status, body: await r.json() };
  };
  const lines = ids => ids.map(product_id => ({ product_id, quantity: 1, unit_price_uyu: 1593 }));
  let n = 0;
  return {
    sqlite, state, db,
    order: (buyer, ...ids) => post(orders, '/api/orders', { idempotency_key: randomUUID(), items: lines(ids), delivery_type: 'pickup', pickup_ack: true, buyer, cf_turnstile_response: 't' }),
    cart: async (...ids) => (await post(validate, '/api/cart/validate', { items: lines(ids) })).body.items.map(i => i.status),
    pay: code => sqlite.prepare("UPDATE orders SET status='paid',payment_status='approved',paid_at=? WHERE public_code=?").run(state.now.toISOString(), code),
    count: () => sqlite.prepare("SELECT COUNT(*) n FROM orders WHERE status<>'cancelled'").get().n,
    mlSale(item, at, status = 'paid', quantity = 1) {
      const id = 'o' + (++n), ms = Date.parse(at);
      sqlite.prepare('INSERT INTO ml_sales_orders(order_id,seller_id,status,date_created,date_created_ms,last_updated_ms,fetched_at) VALUES(?,?,?,?,?,?,?)').run(id, 'x', status, at, ms, ms, ms);
      sqlite.prepare('INSERT INTO ml_sales_items(order_id,line_key,item_id,quantity,updated_at) VALUES(?,?,?,?,?)').run(id, item, item, quantity, ms);
    },
  };
}

test('vendido en Mercado Libre después de la sincronización: ni el carrito ni el alta lo venden', async () => {
  const w = world();
  assert.deepEqual(await w.cart('MLU1'), ['ok']);
  w.mlSale('MLU1', '2026-12-28T12:00:00Z');
  assert.deepEqual(await w.cart('MLU1'), ['sin_stock']);
  const order = await w.order(ANA, 'MLU1');
  assert.equal(order.status, 422);
  assert.equal(order.body.code, 'CART_CHANGED');
  assert.deepEqual(await w.cart('MLU3'), ['ok'], 'los demás libros no se tocan');
});

test('la venta por la publicación de catálogo agota también la común', async () => {
  const w = world();
  w.mlSale('MLU2', '2026-12-28T12:00:00Z');
  assert.deepEqual(await w.cart('MLU1'), ['sin_stock']);
});

test('las ventas canceladas y las anteriores a la sincronización no descuentan', async () => {
  const w = world();
  w.mlSale('MLU1', '2026-12-28T12:00:00Z', 'cancelled');
  w.mlSale('MLU1', '2026-12-28T03:00:00Z');
  assert.deepEqual(await w.cart('MLU1'), ['ok']);
  assert.equal((await w.order(ANA, 'MLU1')).status, 201);
});

test('pagado en la web por una publicación: la gemela queda agotada', async () => {
  const w = world();
  w.pay((await w.order(ANA, 'MLU1')).body.order.public_code);
  assert.deepEqual(await w.cart('MLU2'), ['sin_stock']);
  assert.equal((await w.order(BRUNO, 'MLU2')).status, 422);
});

test('pedido abierto por una publicación: frena a otra persona en la gemela', async () => {
  const w = world();
  await w.order(ANA, 'MLU1');
  const other = await w.order(BRUNO, 'MLU2');
  assert.equal(other.status, 409);
  assert.equal(other.body.code, 'STOCK_HELD');
});

test('la misma persona que pasa a la gemela reemplaza su pedido, no suma otro', async () => {
  const w = world();
  await w.order(ANA, 'MLU1');
  assert.equal((await w.order(ANA, 'MLU2')).status, 201);
  assert.equal(w.count(), 1);
});

test('las dos publicaciones en un carrito: entran según el stock', async () => {
  const one = world();
  assert.deepEqual(await one.cart('MLU1', 'MLU2'), ['ok', 'sin_stock']);
  assert.equal((await one.order(ANA, 'MLU1', 'MLU2')).status, 422);
  const two = world({ stock: 2 });
  assert.deepEqual(await two.cart('MLU1', 'MLU2'), ['ok', 'ok']);
  assert.equal((await two.order(ANA, 'MLU1', 'MLU2')).status, 201);
  assert.equal((await two.order(BRUNO, 'MLU1')).status, 409);
});

test('dos altas simultáneas, una por cada publicación gemela: pasa una sola', async () => {
  const w = world();
  const results = await Promise.all([w.order(ANA, 'MLU1'), w.order(BRUNO, 'MLU2')]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  assert.equal(w.count(), 1);
});

test('el candado del alta también descuenta lo vendido en Mercado Libre', async () => {
  const w = world({ stock: 2 });
  w.mlSale('MLU1', '2026-12-28T12:00:00Z');
  const results = await Promise.all([w.order(ANA, 'MLU1'), w.order(BRUNO, 'MLU2')]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
});

test('sin las tablas de ventas se valida contra el catálogo, como antes', async () => {
  const w = world({ mlTables: false });
  assert.deepEqual(await w.cart('MLU1'), ['ok']);
  assert.equal((await w.order(ANA, 'MLU1')).status, 201);
});

test('grupos: por producto de catálogo, condición y stock; nunca por ISBN', () => {
  const items = [
    book('A', { catalog_product_id: 'P', isbn: '9' }), book('B', { catalog_product_id: 'P', isbn: '9' }),
    book('C', { isbn: '9' }), book('D', { isbn: '9' }),
    book('E', { catalog_product_id: 'P', available_quantity: 3 }), book('F', { catalog_product_id: 'P', condition: 'used' }),
  ];
  const pools = stockPools(items, ['A', 'C', 'E', 'F', 'Z']);
  assert.deepEqual(Object.fromEntries(pools), { A: ['A', 'B'], C: ['C'], E: ['E'], F: ['F'], Z: ['Z'] });
});

test('consulta de la ficha: agotado según ventas web y de Mercado Libre, y parámetros validados', async () => {
  const w = world();
  const ask = (extra = {}) => stockLiveStatus(w.db, new URLSearchParams({ ids: 'MLU1,MLU2', desde: w.state.catalog.updated_at, stock: '1', ...extra }), w.state.now);
  assert.deepEqual(await ask(), { agotado: false });
  w.mlSale('MLU2', '2026-12-28T12:00:00Z');
  assert.deepEqual(await ask(), { agotado: true });
  assert.deepEqual(await ask({ stock: '2' }), { agotado: false });
  for (const bad of [{ ids: '' }, { ids: "MLU1' OR 1" }, { stock: '0' }, { stock: 'x' }, { desde: 'ayer' }]) assert.equal(await ask(bad), null);
  // Un "desde" remoto no llega a ventas de hace más de tres días.
  const old = world();
  old.mlSale('MLU1', '2026-12-01T12:00:00Z');
  assert.deepEqual(await stockLiveStatus(old.db, new URLSearchParams({ ids: 'MLU1', desde: '2020-01-01T00:00:00Z', stock: '1' }), old.state.now), { agotado: false });
});

test('script de la ficha: vacío sin stock y sin forma de cerrar la etiqueta', () => {
  assert.equal(stockLiveHtml(null), '');
  assert.equal(stockLiveHtml({ ids: ['MLU1'], desde: 'x', stock: 0 }), '');
  const html = stockLiveHtml({ ids: ['MLU1', 'MLU2'], desde: '</script>', stock: 1 });
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.match(html, /\/api\/stock-ficha\?ids=MLU1%2CMLU2/);
});
