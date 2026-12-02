import { test } from 'node:test';
import assert from 'node:assert/strict';
import { conMargen, resumenMargen, aPerdida } from '../src/margen.mjs';
import { actualizarReferencia, bajas, clasificar } from '../src/vigia-precios.mjs';
import { texto } from '../src/parte-caja.mjs';
import { asunto } from '../src/parte-caja-mail.mjs';

const linea = (o = {}) => ({ id: 'MLU1', titulo: 'Libro', fecha: '2026-12-02', unidades: 1, precio: 1000, bruto: 1000, comision: 150, cupon: 0, pack: 'p1', ...o });

test('margen: caja menos costo, sólo con costo conocido', () => {
  const ls = conMargen([linea(), linea({ id: 'MLU2', pack: 'p2' })], new Map([['MLU1', '978']]), new Map([['978', { cost: 500 }]]));
  assert.equal(ls[0].margen, 350);
  assert.equal(ls[1].margen, null);
  const r = resumenMargen(ls);
  assert.deepEqual([r.unidades, r.unidades_con_costo, r.margen, r.pct], [2, 1, 350, 35]);
});

test('margen: lista los vendidos a pérdida', () => {
  const ls = conMargen([linea({ unidades: 2, bruto: 1200, precio: 600, comision: 180 })], new Map([['MLU1', '978']]), new Map([['978', { cost: 700 }]]));
  const p = aPerdida(ls);
  assert.equal(p.length, 1);
  assert.equal(p[0].margen, 1200 - 180 - 1400);
  assert.equal(p[0].costo_unitario, 700);
});

test('referencia: guarda el máximo de 60 días y usa el precio de lista, no el de promo', () => {
  const items = new Map([['A', { price: 621, original_price: null }], ['B', { price: 740, original_price: 1000 }], ['C', { price: 900, original_price: null }]]);
  const ref = actualizarReferencia({ A: { max: 1035, fecha: '2026-11-20' }, C: { max: 1200, fecha: '2026-09-01' } }, items, '2026-12-02');
  assert.deepEqual(ref.A, { max: 1035, fecha: '2026-11-20' });
  assert.deepEqual(ref.B, { max: 1000, fecha: '2026-12-02' });
  assert.deepEqual(ref.C, { max: 900, fecha: '2026-12-02' }, 'el máximo viejo vence');
});

test('bajas: sólo 20 % o más contra la referencia de ayer; la promo no es baja', () => {
  const items = new Map([['A', { price: 621, title: 'Libro A' }], ['B', { price: 740, original_price: 1000 }], ['C', { price: 850 }]]);
  const b = bajas({ A: { max: 1035, fecha: '2026-11-20' }, B: { max: 1000, fecha: '2026-11-20' }, C: { max: 1000, fecha: '2026-11-20' } }, items);
  assert.deepEqual(b.map(x => [x.id, x.baja_pct]), [['A', 40]]);
});

test('clasificar: con competencia en orden, sin competencia alerta', () => {
  assert.equal(clasificar('competing', false), 'compite');
  assert.equal(clasificar('sharing_first_place', true), 'compite');
  assert.equal(clasificar('winning', false), 'alerta');
  assert.equal(clasificar(null, false), 'alerta');
  assert.equal(clasificar('not_listed', true), 'a_proposito');
});

const base = { fecha: '2026-12-02', dia: { compras: 1, unidades: 1, bruto: 1000, comision: 150, cupones: 0, caja: 850 }, semana_pasada: { caja: 800 }, promedio_7d: { caja: 800 },
  por_accion: {}, ads: null, tope_ads: null, cupones: { compras: 0, monto: 0 }, operador: null, liquidacion: null, top: [] };

test('texto y asunto: alerta de precios y margen', () => {
  const r = { ...base,
    vigia: { revisadas: 10, alertas: [{ id: 'MLU1', titulo: 'Libro A', precio: 621, referencia: 1035, baja_pct: 40, competencia: 'winning', precio_automatico: true }], compiten: 2, a_proposito: 0, sin_consultar: 0, consultadas: 3, corridas_con_error: [] },
    margen: { dia: { unidades: 1, unidades_con_costo: 1, margen: 350, pct: 35 }, ult30: { unidades: 5, unidades_con_costo: 3, margen: 900, pct: 30 }, por_accion: {}, perdida: [], cobertura: { top: 200, con_costo: 120 } } };
  const t = texto(r);
  assert.match(t, /ALERTA Libro A \(MLU1\): \$621, 40 % debajo/);
  assert.match(t, /precio automático/);
  assert.match(t, /Costos cargados: 120 de los 200/);
  assert.match(asunto(r), /^ALERTA precios\. /);
  assert.doesNotMatch(asunto({ ...r, vigia: { ...r.vigia, alertas: [] } }), /ALERTA/);
});
