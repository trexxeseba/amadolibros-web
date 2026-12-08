import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decidir, listaDelDia, REGLAS } from '../src/subidas.mjs';

const HOY = '2026-12-08';
const pub = (o = {}) => ({ id: 'MLU1', titulo: 'Libro', precio: 1000, catalogo: false, gana: false, promo: false, automatizada: false, ...o });
const of = (precio, plazo = 'demanda') => ({ precio, plazo });

test('catálogo ganando a 900 con el segundo a 1400: sube al tope de 30 % (1170), no de un salto a 1386', () => {
  assert.deepEqual(decidir(pub({ precio: 900, catalogo: true, gana: true }), [of(1400)], undefined, HOY).precio, 1170);
});
test('catálogo ganando a 1000 con el segundo a 1100: queda 1 % por debajo (1089)', () => {
  const d = decidir(pub({ catalogo: true, gana: true }), [of(1100, 'inmediato')], undefined, HOY);
  assert.deepEqual([d.accion, d.precio], ['subir', 1089]);
});
test('catálogo perdiendo: no sube, lo resuelve Precio Ganador', () => {
  assert.equal(decidir(pub({ catalogo: true, gana: false }), [of(900)], undefined, HOY).accion, 'nada');
});
test('sin catálogo y sólo vendedores a demanda: escalón de 10 % sobre el base', () => {
  const d = decidir(pub(), [of(800), of(1500)], undefined, HOY);
  assert.deepEqual([d.accion, d.precio], ['subir', 1100]);
});
test('sin catálogo y sin nadie: también sube el escalón', () => {
  assert.equal(decidir(pub(), [], undefined, HOY).precio, 1100);
});
test('segundo escalón sólo si vendió desde la subida anterior', () => {
  const m = { base: 1000, anterior: 1000, ultimo_cambio: '2026-11-28', subida_por_motor: true, ventas_desde_cambio: 0 };
  assert.equal(decidir(pub({ precio: 1100 }), [], m, HOY).accion, 'nada');
  assert.equal(decidir(pub({ precio: 1100 }), [], { ...m, ventas_desde_cambio: 1 }, HOY).precio, 1200);
});
test('tope de 40 % sobre el base', () => {
  const m = { base: 1000, anterior: 1300, ultimo_cambio: '2026-11-20', subida_por_motor: true, ventas_desde_cambio: 2 };
  assert.equal(decidir(pub({ precio: 1350 }), [], m, HOY).precio, 1400);
  assert.equal(decidir(pub({ precio: 1400 }), [], m, HOY).accion, 'nada');
});
test('subió y pasaron 21 días sin vender: vuelve al precio anterior', () => {
  const m = { base: 1000, anterior: 1000, ultimo_cambio: '2026-11-17', subida_por_motor: true, ventas_desde_cambio: 0 };
  assert.deepEqual(decidir(pub({ precio: 1100 }), [], m, HOY), { accion: 'volver', precio: 1000, motivo: 'subió y pasó 21 días sin vender' });
});
test('competidor con entrega inmediata que subió: lo acompaña 1 % por debajo', () => {
  assert.equal(decidir(pub(), [of(1200, 'inmediato'), of(700)], undefined, HOY).precio, 1188);
});
test('competidor con entrega inmediata más barato: acá no se sube', () => {
  assert.equal(decidir(pub(), [of(950, 'inmediato')], undefined, HOY).accion, 'nada');
});
test('cuidados: promoción, promoción sin confirmar, automatización de ML, competencia sin leer, plazo sin dato', () => {
  for (const [p, o] of [[pub({ promo: true }), []], [pub({ promo: null }), []], [pub({ automatizada: true }), []], [pub({ automatizada: null }), []], [pub(), null], [pub(), [of(1200, 'sin_dato')]]])
    assert.equal(decidir(p, o, undefined, HOY).accion, 'nada');
});
test('un cambio por día como mucho; al día siguiente puede acompañar al competidor', () => {
  assert.equal(decidir(pub(), [of(1200, 'inmediato')], { base: 1000, ultimo_cambio: HOY }, HOY).accion, 'nada');
  assert.equal(decidir(pub(), [of(1200, 'inmediato')], { base: 1000, ultimo_cambio: '2026-12-07' }, HOY).precio, 1188);
});
test('un competidor 3 veces más caro (otra edición o usado) no cuenta como segundo', () => {
  assert.equal(decidir(pub({ catalogo: true, gana: true }), [of(3500)], undefined, HOY).accion, 'nada');
});
test('lista del día: tope de subidas, las de más ganancia primero', () => {
  const filas = Array.from({ length: 70 }, (_, i) => ({ pub: pub({ id: 'MLU' + i, precio: 1000 + i * 10 }), ofertas: [], memoria: undefined }));
  const l = listaDelDia(filas, HOY);
  assert.deepEqual([l.subir.length, l.en_espera, l.subir[0].id], [REGLAS.maxSubidasPorDia, 10, 'MLU69']);
});
