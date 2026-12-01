import test from 'node:test';
import assert from 'node:assert/strict';
import { skusDisponibles, skusDeExportacion, calcularBajas, archivoBajas, MIN_ITEMS_CATALOGO } from '../limpieza-canales/calcular-bajas.mjs';

const grande = (n) => Array.from({ length: n }, (_, i) => ({ id: `MLU${i}`, status: 'active', available_quantity: 1 }));

test('con stock = activo y cantidad mayor a cero', () => {
  const { total, vivos } = skusDisponibles([{ id: 'A', status: 'active', available_quantity: 1 }, { id: 'B', status: 'active', available_quantity: 0 }, { id: 'C', status: 'paused', available_quantity: 3 }]);
  assert.equal(total, 3);
  assert.deepEqual([...vivos], ['A']);
});

test('lee Book ID de la exportación de Biblio', () => {
  const tsv = 'Book ID\tTitle\nMLU1\tx\nMLU2\ty\n';
  assert.deepEqual([...skusDeExportacion(tsv)], ['MLU1', 'MLU2']);
  assert.throws(() => skusDeExportacion('Otro\nx\n'));
});

test('baja lo que se mandó antes y ya no tiene stock; no toca lo demás', () => {
  const r = calcularBajas({ vivos: new Set(['MLU1']), totalCatalogo: 5000, deberiaTener: new Set(['MLU1']), estadoPrevio: { skus: ['MLU1', 'MLU2'] }, skip: new Set() });
  assert.deepEqual(r.bajas, ['MLU2']);
  assert.deepEqual(r.estadoNuevo.skus, ['MLU1']);
  assert.equal(r.frenado, false);
});

test('lo que sigue con stock no se saca aunque el exportador no lo mande, y se sigue vigilando', () => {
  const r = calcularBajas({ vivos: new Set(['MLU1', 'DUP']), totalCatalogo: 5000, deberiaTener: new Set(['MLU1']), estadoPrevio: { skus: ['MLU1', 'DUP'] }, skip: new Set() });
  assert.deepEqual(r.bajas, []);
  assert.deepEqual(r.estadoNuevo.skus, ['DUP', 'MLU1']);
  const r2 = calcularBajas({ vivos: new Set(['MLU1']), totalCatalogo: 5000, deberiaTener: new Set(['MLU1']), estadoPrevio: r.estadoNuevo, skip: new Set() });
  assert.deepEqual(r2.bajas, ['DUP']);
});

test('los cargados a mano se bajan solo si ya no hay stock', () => {
  const r = calcularBajas({ vivos: new Set(['MANO1']), totalCatalogo: 5000, deberiaTener: new Set(), estadoPrevio: { skus: [] }, skip: new Set(['MANO1', 'MANO2']) });
  assert.deepEqual(r.bajas, ['MANO2']);
});

test('primera vez sin historial: no baja nada y deja la base', () => {
  const r = calcularBajas({ vivos: new Set(['MLU1']), totalCatalogo: 5000, deberiaTener: new Set(['MLU1']), estadoPrevio: null, skip: new Set() });
  assert.equal(r.primeraVez, true);
  assert.deepEqual(r.bajas, []);
});

test('catálogo chico o roto: se frena sin sacar nada', () => {
  assert.throws(() => calcularBajas({ vivos: new Set(), totalCatalogo: MIN_ITEMS_CATALOGO - 1, deberiaTener: new Set(), estadoPrevio: { skus: ['MLU1'] }, skip: new Set() }), /sospechosamente chico/);
});

test('freno de seguridad si las bajas son demasiadas', () => {
  const previos = Array.from({ length: 1000 }, (_, i) => `MLU${i}`);
  const r = calcularBajas({ vivos: new Set(), totalCatalogo: grande(4000).length, deberiaTener: new Set(previos.slice(0, 500)), estadoPrevio: { skus: previos }, skip: new Set() });
  assert.equal(r.bajas.length, 500);
  assert.equal(r.frenado, true);
  assert.equal(calcularBajas({ vivos: new Set(), totalCatalogo: 4000, deberiaTener: new Set(previos.slice(0, 500)), estadoPrevio: { skus: previos }, skip: new Set(), forzar: true }).frenado, false);
});

test('archivo de bajas: precio 0, mismas 23 columnas, sin la palabra purge', () => {
  const txt = archivoBajas(['MLU9']);
  const [cab, fila] = txt.split('\n');
  assert.equal(cab.split('\t').length, 23);
  const f = fila.split('\t');
  assert.equal(f.length, 23);
  assert.equal(f[0], 'MLU9');
  assert.equal(f[2], '0');
});

import { archivoBajasTC, refsDeTexto } from '../limpieza-canales/calcular-bajas-tc.mjs';

test('Todocolección: fichero de bajas con REFERENCIA#OPERACIÓN y BAJA', () => {
  assert.equal(archivoBajasTC(['MLU1', 'MLU2']), 'REFERENCIA#OPERACIÓN\nMLU1#BAJA\nMLU2#BAJA\n');
});

test('Todocolección: lee referencias con o sin prefijo y descarta basura', () => {
  assert.deepEqual(refsDeTexto('123456 MLU7654321\nhola 12'), ['MLU123456', 'MLU7654321']);
});

test('Todocolección: solo baja lo agotado y sigue vigilando el resto', () => {
  const r = calcularBajas({ vivos: new Set(['MLU1']), totalCatalogo: 5000, deberiaTener: new Set(), estadoPrevio: { skus: ['MLU1', 'MLU2'] }, skip: new Set() });
  assert.deepEqual(r.bajas, ['MLU2']);
  assert.deepEqual(r.estadoNuevo.skus, ['MLU1']);
});
