import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planManual, parsearCambios, planPromos, planCompetidor } from '../src/precio-manual.mjs';

const item = (price, o = {}) => ({ id: 'MLU1', price, currency_id: 'UYU', status: 'active', variaciones: false, precio_dinamico: false, original_price: null, ...o });

test('parsea la lista de cambios y rechaza lo mal escrito', () => {
  const c = parsearCambios('MLU643926671=1500, mlu683139340 = 1100');
  assert.deepEqual([...c], [['MLU643926671', 1500], ['MLU683139340', 1100]]);
  assert.throws(() => parsearCambios('MLU1=abc'), /cambio_invalido/);
  assert.throws(() => parsearCambios('MLU643926671=1500,MLU643926671=1600'), /id_repetido/);
  assert.throws(() => parsearCambios(''), /sin_cambios/);
});
test('cambia cuando la publicación está limpia: Mafalda 720 → 1500, Riso 1350 → 1100', () => {
  assert.deepEqual(planManual({ item: item(720), precio: 1500, promo: false, minimo: 500 }), { accion: 'cambiar', objetivo: 1500, motivo: '720 → 1500' });
  assert.equal(planManual({ item: item(1350), precio: 1100, promo: false, minimo: 500 }).objetivo, 1100);
});
test('no toca publicaciones pausadas, con promoción, con descuento, administradas o con variaciones', () => {
  assert.match(planManual({ item: item(720, { status: 'paused' }), precio: 1500, promo: false }).motivo, /no está activa/);
  assert.match(planManual({ item: item(720), precio: 1500, promo: true }).motivo, /promoción activa/);
  assert.match(planManual({ item: item(720), precio: 1500, promo: null }).motivo, /no se pudo confirmar/);
  assert.match(planManual({ item: item(720, { original_price: 900 }), precio: 1500, promo: false }).motivo, /descuento a la vista/);
  assert.match(planManual({ item: item(720, { precio_dinamico: true }), precio: 1500, promo: false }).motivo, /administrado/);
  assert.match(planManual({ item: item(720, { variaciones: true }), precio: 1500, promo: false }).motivo, /variaciones/);
  assert.match(planManual({ item: null, precio: 1500, promo: false }).motivo, /no se pudo leer/);
});
test('respeta el piso de la cuenta y no repite un precio que ya está', () => {
  assert.match(planManual({ item: item(720), precio: 450, promo: false, minimo: 500 }).motivo, /piso/);
  assert.match(planManual({ item: item(1500), precio: 1500, promo: false, minimo: 500 }).motivo, /ya tiene ese precio/);
});
test('salir de promo: saca DEAL, campaña propia y descuento directo; deja cupones; no toca tipos desconocidos', () => {
  assert.deepEqual(planPromos([{ id: 'P-MLU1', type: 'DEAL', status: 'started' }, { id: 'C-1', type: 'SELLER_COUPON_CAMPAIGN', status: 'started' }, { id: 'P-MLU2', type: 'DEAL', status: 'candidate' }]),
    { accion: 'seguir', sacar: [{ type: 'DEAL', id: 'P-MLU1' }] });
  assert.deepEqual(planPromos([{ type: 'PRICE_DISCOUNT', status: 'started' }]).sacar, [{ type: 'PRICE_DISCOUNT', id: null }]);
  assert.deepEqual(planPromos([]), { accion: 'seguir', sacar: [] });
  assert.match(planPromos([{ id: 'X', type: 'LIGHTNING', status: 'started' }]).motivo, /no se saca a mano/);
  assert.match(planPromos([{ type: 'DEAL', status: 'started' }]).motivo, /sin identificador/);
  assert.match(planPromos(null).motivo, /no se pudo confirmar/);
});
test('bajo competidor: Freud a 1270 contra 1277 pasa; sin competidor, por arriba o lejos no', () => {
  assert.deepEqual(planCompetidor({ objetivo: 1270, precios: [1277, 2550] }), { ok: true, min: 1277 });
  assert.match(planCompetidor({ objetivo: 1270, precios: [] }).motivo, /sin competidor/);
  assert.match(planCompetidor({ objetivo: 1270, precios: [1200] }).motivo, /no queda por arriba/);
  assert.match(planCompetidor({ objetivo: 1270, precios: [1270] }).motivo, /no queda por arriba/);
  assert.match(planCompetidor({ objetivo: 1270, precios: [1887] }).motivo, /más de 10 %/);
});
test('agotadas: con la opción cambia una pausada sin stock; nunca una pausada con stock', () => {
  assert.equal(planManual({ item: item(1264, { status: 'paused', available_quantity: 0 }), precio: 2100, promo: false, minimo: 500, incluirAgotadas: true }).objetivo, 2100);
  assert.match(planManual({ item: item(1264, { status: 'paused', available_quantity: 0 }), precio: 2100, promo: false, minimo: 500 }).motivo, /no está activa/);
  assert.match(planManual({ item: item(1264, { status: 'paused', available_quantity: 2 }), precio: 2100, promo: false, incluirAgotadas: true }).motivo, /no está activa/);
  assert.match(planManual({ item: item(1264, { status: 'closed', available_quantity: 0 }), precio: 2100, promo: false, incluirAgotadas: true }).motivo, /no está activa/);
});
