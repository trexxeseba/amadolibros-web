import assert from 'node:assert/strict';
import test from 'node:test';

import { createOrdersHandler } from '../api/_orders_handler.js';
import { asegurarMiembro, estadoMiembro } from '../_shared/club-db.js';
import { abrirSesionClub } from '../_shared/club-sesion.js';
import { clubD1 } from './helpers/club-d1.js';

const NOW = new Date('2026-12-15T15:00:00.000Z');

const CATALOG = { items: [
  { id: 'CARO', title: 'Libro caro', price: 1800, original_price: 2000, available_quantity: 3, status: 'active' },
  { id: 'BARATO', title: 'Libro barato', price: 950, original_price: 950, available_quantity: 3, status: 'active' },
] };

const ENV = db => ({
  APP_ENV: 'preview', MP_COLLECTOR_ID: '3559407834', CHECKOUT_ENABLED: 'true',
  CANONICAL_ORIGIN: 'https://preview.amadolibros-web.pages.dev', ORDERS_DB: db, TURNSTILE_SECRET_KEY: 'x',
});

function pedido(key, { items = [{ product_id: 'CARO', quantity: 1 }], usar = true, premio = null } = {}) {
  const body = {
    idempotency_key: key, cf_turnstile_response: 'ok', items, delivery_type: 'pickup', pickup_ack: true,
    buyer: { name: 'Ana', phone: '099123456', email: 'ana@example.com' },
  };
  if (usar) body.usar_amaditos = true;
  if (premio) body.premio_code = premio;
  return body;
}

async function crear(db, body, cookie = '') {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  const req = new Request('https://x/api/orders', { method: 'POST', headers, body: JSON.stringify(body) });
  const handler = createOrdersHandler({ fetchCatalog: async () => CATALOG, getNow: () => NOW, verifyTurnstileToken: async () => ({ ok: true }) });
  const res = await handler({ request: req, env: ENV(db), waitUntil() {} });
  return { status: res.status, data: await res.json() };
}

async function socio(db, extra = 0) {
  const { id } = await asegurarMiembro(db, { tipo: 'email', valor: 'ana@example.com', origen: 'registro', verificada: true, now: NOW });
  if (extra) {
    db.raw.prepare("INSERT INTO club_movimientos (id, miembro_id, tipo, monto, canal, fecha, vence_at, creado_at) VALUES ('aj', ?, 'ajuste', ?, 'club', ?, '2027-12-01T00:00:00.000Z', ?)")
      .run(id, extra, NOW.toISOString(), NOW.toISOString());
  }
  const setCookie = await abrirSesionClub(db, { miembroId: id, via: 'mail', now: NOW });
  return { id, cookie: setCookie.split(';')[0] };
}

test('con sesión del club, el pedido usa los amaditos y quedan apartados', async () => {
  const db = clubD1();
  const { id, cookie } = await socio(db);
  const { status, data } = await crear(db, pedido('k1'), cookie);
  assert.equal(status, 201);
  assert.equal(data.order.club_amaditos_uyu, 100);
  assert.equal(data.order.products_total_uyu, 1700);
  assert.equal(data.order.payable_total_uyu, 1550, 'el ahorro por retiro se sigue mirando sobre los libros sin descuento');
  const fila = db.raw.prepare('SELECT club_amaditos_uyu, club_miembro_id, transfer_products_total_uyu FROM orders').get();
  assert.equal(fila.club_amaditos_uyu, 100);
  assert.equal(fila.club_miembro_id, id);
  assert.equal(fila.transfer_products_total_uyu, 1584 - 100);
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 0);
});

test('sin sesión del club el pedido se crea igual, sin descuento', async () => {
  const db = clubD1();
  const { status, data } = await crear(db, pedido('k2'));
  assert.equal(status, 201);
  assert.equal(data.order.club_amaditos_uyu, 0);
  assert.equal(data.order.products_total_uyu, 1800);
});

test('un pedido sin el tilde no toca los amaditos aunque haya sesión', async () => {
  const db = clubD1();
  const { id, cookie } = await socio(db);
  const { data } = await crear(db, pedido('k3', { usar: false }), cookie);
  assert.equal(data.order.club_amaditos_uyu, 0);
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 100);
});

test('tope del 25 % de los libros', async () => {
  const db = clubD1();
  const { cookie } = await socio(db, 900);
  const { data } = await crear(db, pedido('k4', { items: [{ product_id: 'BARATO', quantity: 1 }] }), cookie);
  assert.equal(data.order.club_amaditos_uyu, 237);
});

test('un reintento de la misma compra vuelve a ofrecer el saldo apartado por el intento anterior', async () => {
  const db = clubD1();
  const { cookie } = await socio(db);
  await crear(db, pedido('k5'), cookie);
  const { data } = await crear(db, pedido('k6'), cookie);
  assert.equal(data.order.club_amaditos_uyu, 100);
});

test('repetir el mismo pedido (misma clave) no aparta dos veces', async () => {
  const db = clubD1();
  const { id, cookie } = await socio(db);
  await crear(db, pedido('k7'), cookie);
  const otra = await crear(db, pedido('k7'), cookie);
  assert.ok([200, 201].includes(otra.status));
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM club_movimientos WHERE tipo = 'uso'").get().n, 1);
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 0);
});
