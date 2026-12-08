import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidirTanteo, ordenar, listaTexto, TANTEO } from '../src/tantear.mjs';
import { fechaMontevideo } from '../src/config.mjs';

const AHORA = Date.parse('2026-12-08T18:00:00-03:00');
const hace = dias => new Date(AHORA - dias * 86400_000).toISOString();
const it = (o = {}) => ({ id: 'MLU1', title: 'Libro', price: 1000, currency_id: 'UYU', status: 'active', catalog_listing: true, variaciones: false, precio_dinamico: false, original_price: null, vendidos: 10, ...o });
const d = (o = {}) => decidirTanteo({ item: it(), piso: 500, ahora: AHORA, ...o });

test('gana la ficha y nunca se tocó: sube un escalón de 5 %', () => {
  assert.deepEqual([d().accion, d().precio], ['subir', 1050]);
});
test('precio bajo: el escalón mínimo es de 10 pesos', () => {
  assert.equal(d({ item: it({ price: 120 }), piso: null }).precio, 130);
});
test('precio con centavos: el nuevo precio queda en pesos enteros', () => {
  assert.equal(d({ item: it({ price: 3087.5 }) }).precio, 3241);
});
test('tope de 40 % sobre el precio base', () => {
  assert.equal(d({ item: it({ price: 1380 }), mem: { base: 1000 } }).precio, 1400);
  assert.equal(d({ item: it({ price: 1400 }), mem: { base: 1000 } }).accion, 'nada');
});
test('cuidados: descuento a la vista, variaciones, otra moneda, precio de ML, sin catálogo, excluida', () => {
  for (const o of [{ original_price: 1500 }, { variaciones: true }, { currency_id: 'USD' }, { precio_dinamico: true }, { catalog_listing: false }, { status: 'paused' }])
    assert.equal(d({ item: it(o) }).accion, 'nada');
  assert.equal(d({ excluida: 'excluida' }).accion, 'nada');
});
test('perdió hace menos de 7 días con un precio más alto: es el techo, no reintenta', () => {
  const previo = { precio_original: 1100, precio_aplicado: 1000, perdio_en: 1100, perdio_fecha: hace(3) };
  assert.equal(d({ previo }).accion, 'nada');
  assert.equal(d({ previo: { ...previo, perdio_fecha: hace(8) } }).precio, 1050);
});
test('la bajó Precio Ganador y hoy gana: también sube (desde el 403 no tenía cómo volver)', () => {
  assert.equal(d({ previo: { precio_original: 1500, precio_aplicado: 1000 } }).precio, 1050);
});
test('si el precio no es el que aplicó el sistema, o hay un cambio a medias, no se toca', () => {
  assert.equal(d({ previo: { precio_original: 1500, precio_aplicado: 990 } }).accion, 'nada');
  assert.equal(d({ previo: { precio_original: 1500, precio_aplicado: 1000, pendiente: { precio: 900 } } }).accion, 'nada');
});
test('dos escalones por publicación por día', () => {
  const dia = fechaMontevideo(new Date(AHORA));
  assert.equal(d({ item: it({ price: 1102 }), mem: { base: 1000, dia, pasos_dia: 2, ultimo_cambio: hace(0) } }).accion, 'nada');
  assert.equal(d({ item: it({ price: 1050 }), mem: { base: 1000, dia, pasos_dia: 1, ultimo_cambio: hace(0) } }).precio, 1102);
});
test('subió y pasaron 21 días sin vender una unidad: vuelve al base; si vendió, sigue', () => {
  const mem = { base: 1000, ultimo_cambio: hace(21), vendidos_al_cambio: 10 };
  assert.deepEqual(d({ item: it({ price: 1100 }), mem }), { accion: 'volver', precio: 1000, motivo: 'subió y pasó 21 días sin vender' });
  assert.equal(d({ item: it({ price: 1100, vendidos: 11 }), mem }).accion, 'subir');
  assert.equal(d({ item: it({ price: 1100 }), mem: { ...mem, ultimo_cambio: hace(20) } }).accion, 'subir');
});
test('después de volver al base no se tantea por 21 días', () => {
  assert.equal(d({ mem: { base: 1000, vuelta_fecha: hace(5) } }).accion, 'nada');
  assert.equal(d({ mem: { base: 1000, vuelta_fecha: hace(22) } }).accion, 'subir');
});
test('nunca por debajo del piso de la cuenta', () => {
  assert.equal(d({ item: it({ price: 300 }), piso: 500 }).accion, 'nada');
});
test('orden: primero las que más venden', () => {
  assert.deepEqual(ordenar([it({ id: 'a', vendidos: 1 }), it({ id: 'b', vendidos: 50 }), it({ id: 'c', vendidos: NaN })]).map(x => x.id), ['b', 'a', 'c']);
});
test('la lista dice simulacro cuando no se tocó nada, con link a cada publicación', () => {
  const t = listaTexto([{ id: 'MLU123', titulo: 'La montaña mágica', antes: 833, despues: 874, accion: 'subir', motivo: 'gana la ficha: escalón de 41' }], { real: false });
  assert.match(t, /SIMULACRO/); assert.match(t, /subiría de \$833 a \$874/); assert.match(t, /MLU-123/);
  assert.match(listaTexto([], { real: true }), /no hubo/);
});
test('los frenos son los que eligió Seba', () => {
  assert.deepEqual([TANTEO.escalon, TANTEO.topeSobreBase, TANTEO.diasSinVenta, TANTEO.maxPorDia], [0.05, 0.40, 21, 60]);
});
