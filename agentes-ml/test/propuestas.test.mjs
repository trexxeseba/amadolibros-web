import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidatasSubir, campanasAds, aReponer, texto } from '../src/propuestas.mjs';
import { asunto } from '../src/propuestas-mail.mjs';

test('subir: sin competencia, 2 o más ventas, activa, con stock y sin promoción corriendo', () => {
  const cola = [
    { id: 'A', titulo: 'A', estado: 'sin_competencia' }, { id: 'B', titulo: 'B', estado: 'sin_competencia' },
    { id: 'C', titulo: 'C', estado: 'revisada' }, { id: 'D', titulo: 'D', estado: 'sin_competencia' }, { id: 'E', titulo: 'E', estado: 'sin_competencia' },
  ];
  const ventas = new Map([['A', 3], ['B', 1], ['C', 5], ['D', 4], ['E', 2]]);
  const items = new Map([['A', { price: 1000, available_quantity: 2, status: 'active' }], ['D', { price: 1000, available_quantity: 2, status: 'active' }], ['E', { price: 1234, available_quantity: 0, status: 'active' }]]);
  const r = candidatasSubir(cola, ventas, items, new Set(['D']));
  assert.deepEqual(r.map(x => [x.id, x.propuesto]), [['A', 1050]]);
});

test('ads: rinden poco y rinden mucho, sin la campaña fantasma ni las pausadas', () => {
  const c = (id, cost, amount, status = 'active') => ({ id, name: `C${id}`, status, budget: 100, metrics: { cost, direct_amount: amount } });
  const r = campanasAds([c(1, 1000, 1000), c(2, 1000, 9000), c(3, 100, 0), c('301999953', 5000, 0), c(4, 2000, 0, 'paused')]);
  assert.deepEqual(r.bajo.map(x => x.nombre), ['C1']);
  assert.deepEqual(r.alto.map(x => x.nombre), ['C2']);
});

test('reponer: 3 o más ventas y 1 o ninguno en stock', () => {
  const r = aReponer(new Map([['A', 3], ['B', 6], ['C', 2]]), new Map([['A', { available_quantity: 1 }], ['B', { available_quantity: 4 }], ['C', { available_quantity: 0 }]]), new Map([['A', 'Libro A']]));
  assert.deepEqual(r.map(x => [x.titulo, x.dias_por_unidad]), [['Libro A', 10]]);
});

test('texto y asunto', () => {
  const r = { fecha: '2026-12-07', semana: { actual: { unidades: 40, caja: 50000 }, anterior: { caja: 40000 } }, cola: true,
    subir: [{ titulo: 'Libro', precio: 1000, propuesto: 1050, ventas30: 3, stock: 2 }], ads: { bajo: [{ nombre: 'Tramo 1', gasto: 900, ventas: 900, roas: 1, presupuesto: 100 }], alto: [] }, reponer: [] };
  const t = texto(r);
  assert.match(t, /\+25 %/);
  assert.match(t, /Libro: \$1\.000 a \$1\.050/);
  assert.match(t, /A1 subir todas/);
  assert.doesNotMatch(t, /únicamente|sólo/i);
  assert.equal(asunto(r), 'Propuesta semanal Mercado Libre 2026-12-07: 1 para subir precio, 1 campañas que rinden poco');
});
