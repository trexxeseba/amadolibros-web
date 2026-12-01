import { test } from 'node:test';
import assert from 'node:assert/strict';
import { automatizadaMl, decisionPorAutomatizacion, filasARevisar } from '../src/automatizada-ml.mjs';
import { CAMBIA } from '../src/decision.mjs';

const err = status => Object.assign(new Error('http_' + status), { status });
const cliente = r => ({ get: async () => { if (r instanceof Error) throw r; return r; } });

test('automatizadaMl: 200 es sí, 404 es no, otro error es no se sabe', async () => {
  assert.equal(await automatizadaMl(cliente({ status: 'ACTIVE' }), 'X1'), true);
  assert.equal(await automatizadaMl(cliente(err(404)), 'X1'), false);
  assert.equal(await automatizadaMl(cliente(err(403)), 'X1'), null);
  assert.equal(await automatizadaMl(cliente(err(500)), 'X1'), null);
});

test('automatizada por ML: no se baja y, si estaba en el estado, se suelta sin restaurar', () => {
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'bajar' } }, true, CAMBIA).accion, 'saltear_automatizada');
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'restaurar' }, previo: {} }, true, CAMBIA).accion, 'liberar_automatizada');
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'mantener' }, previo: {} }, true, CAMBIA).accion, 'liberar_automatizada');
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'sin_marcar' } }, true, CAMBIA), null);
});

test('sin automatización no cambia nada; si no se pudo saber, no se escribe', () => {
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'bajar' } }, false, CAMBIA), null);
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'bajar' } }, null, CAMBIA).accion, 'saltear_automatizacion_desconocida');
  assert.equal(decisionPorAutomatizacion({ d: { accion: 'mantener' }, previo: {} }, null, CAMBIA), null);
});

test('se consultan sólo las activas que se iban a cambiar o están en el estado', () => {
  const filas = [
    { item: { id: 'a', status: 'active' }, d: { accion: 'bajar' } },
    { item: { id: 'b', status: 'active' }, d: { accion: 'mantener' }, previo: {} },
    { item: { id: 'c', status: 'active' }, d: { accion: 'sin_marcar' } },
    { item: { id: 'd' }, d: { accion: 'inactiva' }, previo: {} },
  ];
  assert.deepEqual(filasARevisar(filas, CAMBIA).map(f => f.item.id), ['a', 'b']);
});

test('la auditoría espera saltear en una automatizada por ML', async () => {
  process.env.PRECIO_GANADOR_SOLO_IMPORTAR = '1';
  const argv = process.argv; process.argv = [...argv, '--cuenta', 'libros'];
  try {
    const { reglaEsperada } = await import('../src/auditoria.mjs');
    const f = { ganador: 1000, precio: 1100, moneda: 'UYU', promo: false, automatizada_ml: true };
    assert.equal(reglaEsperada(f).esperado, 'saltear');
    assert.notEqual(reglaEsperada({ ...f, automatizada_ml: false }).esperado, 'saltear');
  } finally { process.argv = argv; }
});
