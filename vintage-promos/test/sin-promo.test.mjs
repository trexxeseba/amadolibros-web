import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOPES, tienePromo, cuponesDeDetalle, cuponesASacar, cuponMaximo, precioPromo, cuerpoCampana, buscarCampana } from '../src/sin-promo-logica.mjs';

const C200 = { id: 'C-1', fijo: 200, pct: null, tope: null, minimo: null };

test('topes de Seba: 15 % visible, 16 % total con cupón', () => {
  assert.equal(TOPES.visibleMaxPct, 15);
  assert.equal(TOPES.totalConCuponMaxPct, 16);
});

test('caso de la captura: $2.100 con 15 % y cupón de $200 daba 24,5 %; sin cupón queda en 15 %', () => {
  const sin = precioPromo({ precio: 2100, piso: 1200, cupones: [] });
  assert.equal(sin.precio, 1785);
  assert.equal(sin.pct, 15);
  // Si el cupón no se pudo sacar, la promo baja para que el total no pase el 16 %.
  const con = precioPromo({ precio: 2100, piso: 1200, cupones: [C200] });
  assert.ok(con.total_pct <= 16);
  assert.equal(con.precio, 1964);
});

test('nunca debajo del piso ni con menos de 5 %', () => {
  assert.equal(precioPromo({ precio: 1000, piso: 900 }).precio, 900);
  assert.equal(precioPromo({ precio: 1000, piso: 980 }).error, 'no_aguanta_el_minimo');
  assert.equal(precioPromo({ precio: 1000, piso: null }).error, 'sin_costo_conocido');
  // Un cupón grande deja sin lugar: no se arma.
  assert.equal(precioPromo({ precio: 1000, piso: 500, cupones: [{ fijo: 150, pct: null, tope: null, minimo: null }] }).error, 'pasa_el_16_con_cupon');
});

test('el cupón respeta la compra mínima y el tope', () => {
  assert.equal(cuponMaximo(500, [{ fijo: 200, pct: null, tope: null, minimo: 1000 }]), 0);
  assert.equal(cuponMaximo(2000, [{ fijo: null, pct: 10, tope: 150, minimo: null }]), 150);
});

test('el cupón de $200 es el fijo de $200 o el porcentaje con tope $200', () => {
  const c = cuponesDeDetalle([{ id: 'A', status: 'started', fixed_amount: 200 }, { id: 'B', status: 'started', fixed_amount: 300 }, { id: 'D', status: 'finished', fixed_amount: 200 }]);
  assert.deepEqual(cuponesASacar(c).map(x => x.id), ['A']);
  const p = cuponesDeDetalle([{ id: 'P', status: 'started', fixed_percentage: 10, max_purchase_amount: 200 }, { id: 'Q', status: 'started', fixed_percentage: 14 }]);
  assert.deepEqual(cuponesASacar(p).map(x => x.id), ['P']);
  assert.deepEqual(cuponesASacar(p, 'todos').map(x => x.id), ['P', 'Q']);
  assert.deepEqual(cuponesASacar(p, 'q').map(x => x.id), ['Q']);
  assert.deepEqual(cuponesASacar(p, 'ninguno'), []);
});

test('qué cuenta como tener promo', () => {
  assert.equal(tienePromo({ original_price: 900 }, []), true);
  assert.equal(tienePromo({}, [{ type: 'DEAL', status: 'started' }]), true);
  assert.equal(tienePromo({}, [{ type: 'SELLER_CAMPAIGN', status: 'pending' }]), true);
  assert.equal(tienePromo({}, [{ type: 'DEAL', status: 'candidate' }]), false);
  assert.equal(tienePromo({}, [{ type: 'VOLUME', status: 'started' }, { type: 'SELLER_COUPON_CAMPAIGN', status: 'started' }]), false);
});

test('campaña de 14 días en hora de Uruguay y reutilizable', () => {
  const b = cuerpoCampana(Date.parse('2026-12-11T15:00:00Z'));
  assert.equal(b.start_date, '2026-12-11T12:15:00');
  assert.equal(b.finish_date, '2026-12-25T12:14:59');
  assert.equal(buscarCampana([{ type: 'SELLER_CAMPAIGN', name: 'vintage diciembre', status: 'started', id: 'X' }]).id, 'X');
  assert.equal(buscarCampana([{ type: 'SELLER_CAMPAIGN', name: 'Vintage diciembre', status: 'finished' }]), null);
});
