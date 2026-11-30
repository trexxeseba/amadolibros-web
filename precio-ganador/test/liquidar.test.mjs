import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descuentoPara, propuesta } from '../src/liquidar.mjs';

const D = 86400_000, ahora = Date.parse('2026-11-30T12:00:00Z');
const base = { id: 'MLU1', title: 'x', status: 'active', currency_id: 'UYU', demanda: false, variaciones: false, available_quantity: 2, price: 2000, original_price: null };

test('descuento según la última venta', () => {
  assert.equal(descuentoPara(ahora - 30 * D, ahora), null);
  assert.equal(descuentoPara(ahora - 120 * D, ahora), 0.30);
  assert.equal(descuentoPara(ahora - 200 * D, ahora), 0.40);
  assert.equal(descuentoPara(null, ahora), 0.40);
});

test('propuesta: stock propio, publicada hace más de 90 días, piso de $500', () => {
  const p = propuesta(base, { creadaMs: ahora - 200 * D, ultimaVentaMs: null, ahora });
  assert.equal(p.precio_liquidacion, 1200); assert.equal(p.descuento, 40); assert.equal(p.caja_si_vende_todo, 2400);
  assert.equal(propuesta({ ...base, demanda: true }, { creadaMs: ahora - 200 * D, ahora }), null);
  assert.equal(propuesta(base, { creadaMs: ahora - 30 * D, ahora }), null);
  assert.equal(propuesta(base, { creadaMs: ahora - 200 * D, ultimaVentaMs: ahora - 10 * D, ahora }), null);
  assert.equal(propuesta({ ...base, price: 700 }, { creadaMs: ahora - 200 * D, ahora }).precio_liquidacion, 500);
});
