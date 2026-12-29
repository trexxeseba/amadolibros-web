import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ventasPorItem } from '../src/prueba-ads-datos.mjs';

test('suma unidades por ventana y deja afuera lo futuro y lo viejo', () => {
  const D = 86400000, hoy = 1000 * D;
  const r = ventasPorItem([
    { item: 'A', ms: hoy - 5 * D, q: 2 }, { item: 'A', ms: hoy - 60 * D, q: 1 },
    { item: 'A', ms: hoy - 400 * D, q: 9 }, { item: 'B', ms: hoy + D, q: 1 },
  ], hoy);
  assert.deepEqual(r.A, { u30: 2, u90: 3, u365: 3 });
  assert.deepEqual(r.B, { u30: 0, u90: 0, u365: 0 });
});
