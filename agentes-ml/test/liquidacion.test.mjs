import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isbnAdministrado, elegirTanda, topesLiquidacion } from '../src/liquidacion.mjs';
import { precioConTopes } from '../src/promo-masiva.mjs';

test('isbnAdministrado: sólo el SKU con PrMPC e ISBN', () => {
  assert.equal(isbnAdministrado('{"PrId":"1","PrMPC":"ALML","SKU":"9789504979111"}'), '9789504979111');
  assert.equal(isbnAdministrado('{"PrId":"1","SKU":"9789504979111"}'), null);
  assert.equal(isbnAdministrado('AMADO-AR-9789504979111'), null);
  assert.equal(isbnAdministrado(null), null);
});

test('elegirTanda agrupa por ISBN y ordena por caja', () => {
  const s = isbn => JSON.stringify({ PrId: '1', PrMPC: 'ALML', SKU: isbn });
  const t = elegirTanda([
    { id: 'A1', sku: s('9780000000001'), stock: 2, precio_liquidacion: 1000 },
    { id: 'A2', sku: s('9780000000001'), stock: 2, precio_liquidacion: 1100 },
    { id: 'B1', sku: s('9780000000002'), stock: 5, precio_liquidacion: 1000 },
    { id: 'C1', sku: null, stock: 9, precio_liquidacion: 9000 },
  ], 5);
  assert.deepEqual(t.map(x => [x.isbn, x.pubs.length, x.caja]), [['9780000000002', 1, 5000], ['9780000000001', 2, 2000]]);
});

test('liquidación: el visible queda en 15 % máximo aunque se pida 30 (Seba, 10/12/2026), y con cupón el total nunca pasa el 40 %', () => {
  const topes = topesLiquidacion(30);
  assert.equal(topes.visibleMaxPct, 15);
  assert.equal(precioConTopes({ regular: 2000, techo: 2000, cupones: [], topes }).precio, 1700);
  // Cupón de $500 sin mínimo: 1700 - 500 = 1200 (40 % off) entra justo.
  assert.equal(precioConTopes({ regular: 2000, techo: 2000, cupones: [{ fijo: 500, pct: null, tope: null, minimo: null }], topes }).precio, 1700);
});
