import test from 'node:test';
import assert from 'node:assert/strict';
import {itemPostRisk,closeAndVerify} from '../post-control.js';

test('el control posterior usa la misma regla que la ficha: "misterio" solo en el género no cierra (22/12/2026)', async () => {
  const {cargarListasFicticias} = await import('./fixtures/listas-ficticias.js');
  cargarListasFicticias();
  const item = {title: 'La Tension Del Umbral', attributes: [{id: 'BOOK_GENRE', value_name: 'Misterio'}, {id: 'BOOK_PUBLISHER', value_name: 'Editorial Neutra'}]};
  assert.equal(itemPostRisk(item, {publisher: 'Editorial Neutra'}), null);
  const enTitulo = {title: 'El Misterio Del Umbral', attributes: [{id: 'BOOK_PUBLISHER', value_name: 'Editorial Neutra'}]};
  assert.equal(itemPostRisk(enTitulo, {publisher: 'Editorial Neutra'}), 'misterio');
});

test('closeAndVerify espera y reintenta cuando el cierre choca con la pausa del reloj de pedidos (22/12/2026)', async () => {
  let puts = 0; const esperas = [];
  const put = async () => { puts++; if (puts < 4) { const e = new Error('vintage_rate_cooldown'); e.code = 'vintage_rate_cooldown'; throw e; } };
  const get = async () => ({status: puts >= 4 ? 'closed' : 'active'});
  const r = await closeAndVerify({itemId: 'MLU1', put, get, wait: async ms => { esperas.push(ms); }});
  assert.equal(r.closed, true);
  assert.ok(esperas.some(ms => ms >= 30000), 'espera larga ante cooldown');
});
