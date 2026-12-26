import test from 'node:test';
import assert from 'node:assert/strict';
import {plan} from '../../scripts/control-fotos/poner-tapa.mjs';

const isbn = '9789506496548';
const it = (fotos, x = {}) => ({seller_id: 7, status: 'paused', pictures: fotos.map(id => ({id})), attributes: [{id: 'GTIN', value_name: isbn}], ...x});

test('saca el cartel con la dirección y deja el resto', () => {
  assert.deepEqual(plan(it(['cartel', 'embalaje', 'logo']), 'cartel', '7', isbn), {antes: ['cartel', 'embalaje', 'logo'], sacadas: ['cartel'], quedan: ['embalaje', 'logo']});
});
test('se frena con otra cuenta, otro ISBN, catálogo, cerrada o si la foto a sacar ya no está', () => {
  assert.equal(plan(it(['cartel']), 'cartel', 8, isbn).frenar, 'otra_cuenta');
  assert.equal(plan(it(['cartel']), 'cartel', 7, '9780000000000').frenar, 'el_isbn_no_coincide');
  assert.equal(plan(it(['cartel'], {catalog_listing: true}), 'cartel', 7, isbn).frenar, 'ficha_de_catalogo');
  assert.equal(plan(it(['cartel'], {status: 'closed'}), 'cartel', 7, isbn).frenar, 'estado_closed');
  assert.equal(plan(it(['tapa', 'logo']), 'cartel', 7, isbn).frenar, 'la_foto_a_sacar_no_esta');
});
