import test from 'node:test';
import assert from 'node:assert/strict';
import {decidir, comprobar, correr} from '../../scripts/control-fotos/sacar.mjs';

const vistas = {tapa: null, contratapa: '', cartel: 'cartel_con_direccion', logo: 'logo_propio'};
const it = (fotos, x = {}) => ({id: 'MLU1', seller_id: 7, status: 'active', price: 100, pictures: fotos.map(id => ({id})), ...x});

test('saca sólo el cartel con la dirección y conserva el orden, los logos y el resto', () => {
  assert.deepEqual(decidir(it(['tapa', 'cartel', 'logo', 'contratapa']), vistas, '7'), {antes: ['tapa', 'cartel', 'logo', 'contratapa'], sacar: ['cartel'], quedan: ['tapa', 'logo', 'contratapa']});
});
test('no toca lo que cambió desde la lista', () => {
  assert.equal(decidir(it(['tapa', 'cartel'], {status: 'paused'}), vistas, 7).saltar, 'ya_no_esta_activa');
  assert.equal(decidir(it(['tapa', 'logo']), vistas, 7).saltar, 'el_cartel_ya_no_esta');
  assert.equal(decidir(it(['cartel', 'logo']), vistas, 7).saltar, 'sin_foto_del_libro');
  assert.equal(decidir(it(['cartel', 'nunca_mirada']), vistas, 7).saltar, 'sin_foto_del_libro');
  assert.equal(decidir(it(['tapa', 'cartel'], {catalog_listing: true}), vistas, 7).saltar, 'ficha_de_catalogo');
  assert.equal(decidir(it(['tapa', 'cartel'], {variations: [{id: 1}]}), vistas, 7).saltar, 'tiene_variantes');
  assert.equal(decidir(it(['tapa', 'cartel']), vistas, 8).saltar, 'otra_cuenta');
});
test('comprobar detecta cartel presente, fotos de menos, pausa y precio cambiado', () => {
  const p = it(['tapa', 'cartel', 'logo']), plan = decidir(p, vistas, 7);
  assert.equal(comprobar(p, it(['tapa', 'logo']), plan), null);
  assert.equal(comprobar(p, p, plan), 'el_cartel_sigue');
  assert.equal(comprobar(p, it(['tapa']), plan), 'fotos_distintas_de_lo_esperado');
  assert.equal(comprobar(p, it(['tapa', 'logo'], {status: 'paused'}), plan), 'dejo_de_estar_activa');
  assert.equal(comprobar(p, it(['tapa', 'logo'], {price: 90}), plan), 'cambio_el_precio');
});
const simulado = (estado, {pausa = false, rechaza = false} = {}) => { const puts = []; return {puts, get: async p => structuredClone(estado[p.match(/items\/(\w+)/)[1]]), put: async (p, b) => { if (rechaza) throw Object.assign(new Error('x'), {code: 'http_400'}); const id = p.split('/').pop(); puts.push([id, b]); estado[id].pictures = b.pictures; if (pausa) estado[id].status = 'paused'; }}; };
const base = (ml, casos, x) => ({ml, casos: casos.map(id => ({id})), vistas, registro: {}, seller: 7, cuantas: 99, aplicar: true, sleep: async () => {}, log: () => {}, ...x});

test('sin aplicar no escribe; con tope hace una; al repetir no rehace', async () => {
  const estado = {MLU1: it(['tapa', 'cartel']), MLU2: it(['tapa', 'cartel'], {id: 'MLU2'})}, ml = simulado(estado);
  await correr(base(ml, ['MLU1', 'MLU2'], {aplicar: false})); assert.equal(ml.puts.length, 0);
  const registro = {};
  await correr(base(ml, ['MLU1', 'MLU2'], {registro, cuantas: 1}));
  assert.deepEqual(ml.puts, [['MLU1', {pictures: [{id: 'tapa'}]}]]);
  assert.deepEqual([registro.MLU1.estado, registro.MLU1.antes, registro.MLU1.sacadas, registro.MLU1.despues], ['hecha', ['tapa', 'cartel'], ['cartel'], ['tapa']]);
  await correr(base(ml, ['MLU1', 'MLU2'], {registro})); assert.deepEqual(ml.puts.map(p => p[0]), ['MLU1', 'MLU2']);
});
test('si una publicación se pausa, frena todo; con tres rechazos también', async () => {
  const cuatro = () => Object.fromEntries([1, 2, 3, 4].map(n => ['MLU' + n, it(['tapa', 'cartel'])])), ids = ['MLU1', 'MLU2', 'MLU3', 'MLU4'];
  const a = simulado(cuatro(), {pausa: true}); assert.equal((await correr(base(a, ids))).corte, 'dejo_de_estar_activa'); assert.equal(a.puts.length, 1);
  const r = await correr(base(simulado(cuatro(), {rechaza: true}), ids)); assert.deepEqual([r.fallas, r.corte], [3, 'mercado_libre_no_lo_acepto']);
});
