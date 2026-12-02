import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descuento, tramo, resumir, texto } from '../src/descuentos-ventas.mjs';

const l = (precio, lista, unidades = 1, cupon = 0, promos = []) => ({ fecha: '2026-12-01', titulo: 'Libro', id: 'X', precio, lista, unidades, cupon, promos });

test('descuento = lista - cobrado + cupón', () => {
  assert.deepEqual(descuento(l(700, 1000, 2, 100)), { lista: 2000, cobrado: 1400, promo: 600, cupon: 100, total: 700 });
});

test('tramos', () => {
  assert.equal(tramo(0), 'sin descuento');
  assert.equal(tramo(10), 'hasta 10 %');
  assert.equal(tramo(30), '21 a 30 %');
  assert.equal(tramo(30.1), 'más de 30 %');
});

test('resumen ponderado por plata y separado por promoción', () => {
  const r = resumir([l(700, 1000, 1, 0, ['campaña "Liquidación diciembre"']), l(1000, 1000), l(900, 1000, 1, 0, [])]);
  assert.equal(r.unidades, 3);
  assert.equal(r.pct_total, 13.3);
  assert.equal(r.tramos['21 a 30 %'], 1);
  assert.equal(r.tramos['sin descuento'], 1);
  assert.equal(r.por_promo['debajo del precio normal, sin promoción identificada'].unidades, 1);
  const t = texto({ horas: 96, desde: 'a', hasta: 'b', resumen: r, ventas: [] });
  assert.match(t, /13,3 %/);
  assert.doesNotMatch(t, /únicamente|sólo/i);
});
