import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agrupar, elegible, sortear } from '../src/prueba-ads-sorteo.mjs';

const d = { comision: 0.15, libros: [
  { id: 'A1', titulo: 'A', isbn: '1', stock: 2 }, { id: 'A2', titulo: 'A largo', isbn: '1', stock: 2 },
  { id: 'B1', titulo: 'B', isbn: null, stock: 1 }, { id: 'B2', titulo: 'B', isbn: '2', stock: 1 }],
costos: { 1: { costo: 500 }, 2: { costo: 900 } }, ventas: { A1: { u30: 1, u90: 2, u365: 3 }, A2: { u30: 0, u90: 1, u365: 1 } },
anuncios: [{ id: '9', campana: '7', estado: 'ACTIVE', items: ['B1', 'B2'] }] };
const precios = new Map([['A1', 2000], ['A2', 1800], ['B1', 1000], ['B2', 1000]]);

test('junta publicaciones por ISBN y por anuncio compartido, con el precio más bajo', () => {
  const r = agrupar(d, precios);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0].publicaciones, ['A1', 'A2']);
  assert.equal(r[0].u365, 4); assert.equal(r[0].margen, 1030);
  assert.deepEqual(r[1].publicaciones, ['B1', 'B2']);
  assert.equal(elegible(r[0]), false); // sin anuncio
  assert.equal(elegible(r[1]), false); // sin margen
});

test('sorteo: repetible, sin libros repetidos y mitad y mitad', () => {
  const l = Array.from({ length: 41 }, (_, i) => ({ clave: 'K' + i, u30: i % 3, u90: i % 5, u365: i, margen: 500 + i * 10, precio: 2000, stock: 1 }));
  const a = sortear(l), b = sortear(l);
  assert.deepEqual(a, b);
  assert.equal(a.con.length, 20); assert.equal(a.sin.length, 20);
  assert.equal(new Set([...a.con, ...a.sin].map(x => x.clave)).size, 40);
  assert.ok(a.d < 0.1);
});
