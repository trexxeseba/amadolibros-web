import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registrar, precioNormal } from '../src/a-mano.mjs';
import { decidir } from '../src/decision.mjs';

const item = (id, price, x = {}) => [id, { id, price, currency_id: 'UYU', status: 'active', original_price: null, user_product_id: null, ...x }];
const estado = (publicaciones = {}, vistos = {}) => ({ publicaciones, vistos });
const LIBROS = { umbral: 1e9, topePct: null, piso: 500 };
const compite = ganador => ({ marcada: true, ganador, estado: 'competing' });

test('caso real del 21/12: $1.150 puesto a mano no se baja en la primera corrida ni en las siguientes', () => {
  const e = estado({ A: { precio_original: 1300, precio_aplicado: 577 } });
  const items = new Map([item('A', 1150)]);
  assert.equal(decidir({ item: items.get('A'), comp: compite(910), ...LIBROS }).accion, 'bajar'); // lo que pasaba antes
  for (let i = 0; i < 3; i++) {
    registrar({ estado: e, items });
    assert.equal(e.publicaciones.A, undefined);
    assert.equal(decidir({ item: items.get('A'), comp: compite(910), aMano: e.a_mano.A, ...LIBROS }).accion, 'saltear_a_mano');
  }
});
test('sin cambio a mano sigue compitiendo', () => {
  const e = estado({ A: { precio_original: 1300, precio_aplicado: 577 } }, { B: 900 });
  registrar({ estado: e, items: new Map([item('A', 577), item('B', 900), item('C', 800)]) });
  assert.deepEqual(e.a_mano, {}); assert.ok(e.publicaciones.A);
});
test('una que el motor nunca tocó: se reconoce contra la corrida anterior', () => {
  const e = estado({}, { B: 900 });
  registrar({ estado: e, items: new Map([item('B', 1200)]) });
  assert.equal(e.a_mano.B.precio, 1200);
});
test('entrar o salir de una promoción no es un cambio a mano', () => {
  const e = estado({ A: { precio_original: 900, precio_aplicado: 900 } }, { B: 1000 });
  registrar({ estado: e, items: new Map([item('A', 800, { original_price: 900 }), item('B', 850, { original_price: 1000 })]) });
  assert.deepEqual(e.a_mano, {});
  assert.equal(precioNormal({ price: 850, original_price: 1000 }), 1000);
});
test('la sincronizada que copia un cambio del motor no cuenta; si Seba cambia el par, cuentan las dos', () => {
  const par = { user_product_id: 'U1' };
  const e = estado({ A: { precio_original: 1300, precio_aplicado: 618 } }, { A: 618, B: 1300 });
  registrar({ estado: e, items: new Map([item('A', 618, par), item('B', 618, par)]) });
  assert.deepEqual(e.a_mano, {});
  e.vistos.B = 618;
  registrar({ estado: e, items: new Map([item('A', 1350, par), item('B', 1350, par)]) });
  assert.deepEqual(Object.keys(e.a_mano).sort(), ['A', 'B']);
});
test('seguir la devuelve al sistema', () => {
  const e = { ...estado(), a_mano: { A: { precio: 1350 } } };
  registrar({ estado: e, items: new Map([item('A', 1350)]), seguir: { A: 'x' } });
  assert.deepEqual(e.a_mano, {});
});
test('un cambio masivo de una herramienta no congela el catálogo', () => {
  const ids = Array.from({ length: 101 }, (_, i) => 'M' + i);
  const e = estado({}, Object.fromEntries(ids.map(i => [i, 100])));
  const r = registrar({ estado: e, items: new Map(ids.map(i => item(i, 120))) });
  assert.deepEqual(e.a_mano, {}); assert.equal(r.sin_congelar, 101);
});
test('El camino de las lágrimas está excluida, las dos publicaciones', () => {
  const x = JSON.parse(readFileSync(new URL('../excluir/libros.json', import.meta.url)));
  for (const id of ['MLU693750973', 'MLU1398854624']) assert.ok(Date.parse(x[id].hasta) > Date.parse('2027-01-01'));
});
