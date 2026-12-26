import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
  validateBody, buyerEmailError, shippingLocality, generateFingerprint,
} from '../api/_orders_logic.js';
import {
  loadHeldByOthers, loadOwnOpen, NO_EMAIL_KEY, stockWindows,
} from '../_shared/stock-reservations.js';

function body(over = {}) {
  return {
    idempotency_key: 'idem-1',
    items: [{ product_id: 'p1', quantity: 1 }],
    delivery_type: 'shipping',
    buyer: { name: 'Ana', phone: '099 123 456', email: '' },
    shipping: { address: 'Av. Italia 2000, Apto 3, Pocitos', department: 'Montevideo' },
    ...over,
  };
}

test('el correo vacío, ausente o nulo es válido; uno mal escrito sigue rechazado', () => {
  assert.equal(buyerEmailError(''), null);
  assert.equal(buyerEmailError('   '), null);
  assert.equal(buyerEmailError(undefined), null);
  assert.equal(buyerEmailError(null), null);
  assert.equal(buyerEmailError('ana@example.test'), null);
  assert.equal(buyerEmailError('ana@'), 'Correo del comprador inválido.');
  assert.equal(buyerEmailError(42), 'Correo del comprador inválido.');
});

test('un pedido con envío sin correo y sin barrio aparte pasa la validación', () => {
  assert.equal(validateBody(body()), null);
  const sinCampo = body();
  delete sinCampo.buyer.email;
  assert.equal(validateBody(sinCampo), null);
});

test('un correo escrito a medias se rechaza aunque el resto esté bien', () => {
  const malo = body();
  malo.buyer.email = 'ana@';
  assert.equal(validateBody(malo), 'Correo del comprador inválido.');
});

test('la dirección sigue siendo obligatoria, y la localidad demasiado larga sigue rechazada', () => {
  const sinDireccion = body();
  sinDireccion.shipping.address = '  ';
  assert.equal(validateBody(sinDireccion), 'Dirección requerida.');
  const larga = body();
  larga.shipping.locality = 'x'.repeat(121);
  assert.equal(validateBody(larga), 'Localidad demasiado larga.');
});

test('sin barrio la localidad se completa con el departamento (la base la exige no vacía)', () => {
  assert.equal(shippingLocality({ department: ' Canelones ' }), 'Canelones');
  assert.equal(shippingLocality({ locality: '', department: 'Montevideo' }), 'Montevideo');
  assert.equal(shippingLocality({ locality: ' Pocitos ', department: 'Montevideo' }), 'Pocitos');
});

test('la huella del pedido no se rompe sin correo ni barrio', () => {
  const fp = JSON.parse(generateFingerprint(body(), [{ product_id: 'p1', quantity: 1 }]));
  assert.equal(fp.buyer.email, null);
  assert.equal(fp.shipping.locality, 'Montevideo');
});

// Base mínima con las columnas que leen las reservas, adaptada a la forma de D1.
function d1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(`
    CREATE TABLE orders (id TEXT, status TEXT, cancelled_at TEXT, payment_status TEXT,
      expires_at TEXT, updated_at TEXT, paid_at TEXT, buyer_email TEXT, buyer_phone TEXT,
      payment_preference_id TEXT);
    CREATE TABLE order_items (order_id TEXT, product_id TEXT, quantity INTEGER);
  `);
  const db = {
    sqlite,
    prepare: sql => ({ bind: (...args) => ({ all: async () => ({ results: sqlite.prepare(sql).all(...args) }) }) }),
  };
  const open = (id, email, phone) => {
    sqlite.prepare("INSERT INTO orders VALUES (?, 'open', NULL, 'not_started', '2099-01-01T00:00:00.000Z', '2026-12-10T00:00:00.000Z', NULL, ?, ?, NULL)").run(id, email, phone);
    sqlite.prepare('INSERT INTO order_items VALUES (?, ?, 1)').run(id, 'p1');
  };
  return { db, open };
}
const windows = stockWindows({ now: new Date('2026-12-10T12:00:00.000Z'), catalogUpdatedAt: '2026-12-10T06:00:00.000Z' });

test('sin correo, dos personas distintas sin correo no se confunden: cada una reserva para la otra', async () => {
  const { db, open } = d1();
  open('o-otra', null, '099111111');
  open('o-otra-vacio', '', '099222222');
  const yo = { email: null, phone: '099333333' };
  const held = await loadHeldByOthers(db, ['p1'], windows, yo);
  assert.equal(held.get('p1'), 2, 'los dos pedidos ajenos cuentan como de otros');
  const own = await loadOwnOpen(db, ['p1'], windows, yo);
  assert.deepEqual(own, [], 'ningún pedido ajeno se toma como propio, así que nunca se cancela por error');
});

test('sin correo, el pedido propio se reconoce por teléfono', async () => {
  const { db, open } = d1();
  open('o-mio', null, '099333333');
  open('o-otra', null, '099111111');
  const yo = { email: null, phone: '099333333' };
  const own = await loadOwnOpen(db, ['p1'], windows, yo);
  assert.deepEqual(own.map(r => r.order_id), ['o-mio']);
  const held = await loadHeldByOthers(db, ['p1'], windows, yo);
  assert.equal(held.get('p1'), 1);
});

test('con correo, sigue reconociendo por correo o por teléfono como antes', async () => {
  const { db, open } = d1();
  open('o-mio-correo', 'ana@example.test', '099000000');
  open('o-mio-tel', 'otro@example.test', '099333333');
  open('o-otra', 'x@example.test', '099111111');
  const yo = { email: 'ana@example.test', phone: '099333333' };
  const own = await loadOwnOpen(db, ['p1'], windows, yo);
  assert.deepEqual(own.map(r => r.order_id).sort(), ['o-mio-correo', 'o-mio-tel']);
  assert.equal(NO_EMAIL_KEY.includes('@'), false);
});
