import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineas, totales, accion, porAccion, sumarDias, texto, registrosOperador } from '../src/parte-caja.mjs';
import { asunto } from '../src/parte-caja-mail.mjs';
import { evaluarTopeAds } from '../src/parte-caja.mjs';

test('tope de publicidad: alerta si se gasta más de la caja que dejan los anuncios', () => {
  const c = (name, cost, total) => ({ name, metrics: { cost, total_amount: total } });
  const ok = evaluarTopeAds([c('A', 1000, 5000)], [c('A', 2000, 9000), c('B', 1000, 1100)], 0.15);
  assert.deepEqual([ok.gasto, ok.caja, ok.alerta], [1000, 4250, false]);
  assert.deepEqual(ok.campanas_en_rojo.map(x => x.nombre), ['B']);
  const mal = evaluarTopeAds([c('A', 1000, 1100)], [], 0.15);
  assert.equal(mal.alerta, true);
  const cero = { compras: 0, unidades: 0, bruto: 0, comision: 0, cupones: 0, caja: 0 };
  const r = { fecha: '2026-12-02', dia: cero, semana_pasada: cero, promedio_7d: { caja: 0 }, por_accion: {}, ads: null, tope_ads: mal, cupones: { compras: 0, monto: 0 }, liquidacion: null, top: [] };
  assert.match(texto(r), /ALERTA: se gastó más de lo que entró/);
  assert.match(asunto(r), /^ALERTA publicidad\. /);
});

const pedido = (id, fecha, items, extra = {}) => ({ id, status: 'paid', date_closed: `${fecha}T15:00:00.000-03:00`, order_items: items, ...extra });
const it = (id, precio, lista, cant = 1, fee = 100) => ({ item: { id, title: `Libro ${id}` }, quantity: cant, unit_price: precio, full_unit_price: lista, sale_fee: fee });

test('sólo cuentan los pagados y la fecha es la de Montevideo', () => {
  const ls = lineas([
    pedido(1, '2026-11-30', [it('A', 1000, 1000)]),
    { ...pedido(2, '2026-11-30', [it('B', 500, 500)]), status: 'cancelled' },
    { ...pedido(3, '2026-11-30', [it('C', 500, 500)]), date_closed: '2026-12-01T02:30:00.000Z' },
  ]);
  assert.deepEqual(ls.map(l => [l.id, l.fecha]), [['A', '2026-11-30'], ['C', '2026-11-30']]);
});

test('caja = cobrado - comisión - cupón, y el cupón se reparte entre los libros del pedido', () => {
  const ls = lineas([pedido(1, '2026-11-30', [it('A', 1500, 1500, 1, 200), it('B', 500, 500, 1, 80)], { coupon: { amount: 400 } })]);
  assert.equal(ls[0].cupon, 300); assert.equal(ls[1].cupon, 100);
  const t = totales(ls);
  assert.deepEqual(t, { compras: 1, unidades: 2, bruto: 2000, comision: 280, cupones: 400, caja: 1320 });
});

test('las compras se cuentan por carrito (pack) y la comisión por unidad', () => {
  const ls = lineas([pedido(1, '2026-11-30', [it('A', 1000, 1000, 2, 100)], { pack_id: 9 }), pedido(2, '2026-11-30', [it('B', 1000, 1000)], { pack_id: 9 })]);
  const t = totales(ls);
  assert.equal(t.compras, 1); assert.equal(t.unidades, 3); assert.equal(t.comision, 300);
});

test('acción: liquidación primero, después otra promoción, si no precio normal', () => {
  const liq = new Set(['A']);
  assert.equal(accion({ id: 'A', precio: 700, lista: 1000 }, liq), 'Liquidación');
  assert.equal(accion({ id: 'B', precio: 900, lista: 1000 }, liq), 'Otra promoción');
  assert.equal(accion({ id: 'C', precio: 1000, lista: 1000 }, liq), 'Precio normal');
  const g = porAccion(lineas([pedido(1, '2026-11-30', [it('A', 700, 1000), it('C', 1000, 1000)])]), liq);
  assert.equal(g['Liquidación'].unidades, 1); assert.equal(g['Otra promoción'].unidades, 0); assert.equal(g['Precio normal'].caja, 900);
});

test('acción del operador: difusión hasta 3 días después, bajada si se vendió a ese precio', () => {
  const op = registrosOperador(
    '{"id":"B","precio_nuevo":900,"fecha":"2026-11-20T15:00:00Z"}\n{"id":"V","precio_nuevo":900,"fecha":"2026-10-01T15:00:00Z"}\n',
    '{"tipo":"promocion","item":"D","programada_para":"2026-11-28 11:00","estado":"programada"}\n{"tipo":"cupon","programada_para":"2026-11-29 11:00","estado":"programada"}\n{"tipo":"promocion","item":"X","programada_para":"2026-11-30 11:00","estado":"bloqueada"}\n');
  const liq = new Set(['L']);
  const l = (id, precio, lista = 1000) => ({ id, precio, lista, fecha: '2026-11-30' });
  assert.equal(accion(l('D', 1000), liq, op), 'Difusión');
  assert.equal(accion({ ...l('D', 1000), fecha: '2026-12-02' }, liq, op), 'Precio normal');
  assert.equal(accion(l('B', 900), liq, op), 'Bajada de precio');
  assert.equal(accion(l('B', 950), liq, op), 'Otra promoción');
  assert.equal(accion(l('V', 900), liq, op), 'Otra promoción');
  assert.equal(accion(l('X', 1000), liq, op), 'Precio normal');
  assert.deepEqual(op.cupones, ['2026-11-29']);
  assert.deepEqual(Object.keys(porAccion([], liq, op)), ['Liquidación', 'Difusión', 'Bajada de precio', 'Otra promoción', 'Precio normal']);
});

test('fechas y texto del mail', () => {
  assert.equal(sumarDias('2026-12-01', -7), '2026-11-24');
  const cero = { compras: 0, unidades: 0, bruto: 0, comision: 0, cupones: 0, caja: 0 };
  const r = { fecha: '2026-11-30', dia: { ...cero, compras: 3, unidades: 4, bruto: 6000, comision: 700, caja: 5300 }, semana_pasada: { ...cero, caja: 4000 }, promedio_7d: { caja: 5000 },
    por_accion: { 'Liquidación': { ...cero, unidades: 2, caja: 2000 }, 'Otra promoción': cero, 'Precio normal': { ...cero, unidades: 2, caja: 3300 } },
    ads: { unidades: 1, monto: 1500, gasto: 300 }, cupones: { compras: 0, monto: 0 }, liquidacion: { desde: '2026-11-30', publicaciones: 1226, unidades: 2, caja: 2000 }, top: [],
    operador: { datos: true, bajadas: { publicaciones: 4, unidades: 2, caja: 1800 }, difusion: { comunicaciones: 1, unidades: 0, caja: 0 } } };
  const t = texto(r);
  assert.match(t, /Caja estimada: \$5\.300/);
  assert.match(t, /\+33 %/);
  assert.match(t, /Liquidación: 2 libros/);
  assert.match(t, /4 publicaciones bajadas; después vendieron 2 libros, \$1\.800/);
  assert.doesNotMatch(t, /únicamente|sólo/i);
  assert.match(asunto(r), /2026-11-30: \$5\.300 de caja, 4 libros/);
});
