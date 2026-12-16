// Te lo conseguimos: páginas automáticas de libros pedidos y revisados.
import assert from 'node:assert/strict';
import test from 'node:test';

import { conseguimosBooks, renderConseguimosBook, renderConseguimosHub } from '../_shared/te-lo-conseguimos.js';
import { onRequestGet } from '../te-lo-conseguimos/[[path]].js';

const fila = (identified, options = [], sent = '2026-12-15T00:00:00.000Z') => ({
  identified_json: JSON.stringify(identified),
  options_json: JSON.stringify(options),
  sent_at: sent, created_at: '2026-12-14T00:00:00.000Z',
});

const ROWS = [
  fila({ title: 'Rayuela', author: 'Julio Cortázar', isbn: '978-84-376-0457-2', publisher: 'Cátedra', year: '2005' },
    [{ origin: 'España', source: 'IberLibro', source_price: '12', source_url: 'https://www.iberlibro.com/x' }]),
  fila({ title: 'Rayuela', author: 'Julio Cortázar', isbn: '9788437604572' }, [{ origin: 'Argentina' }]),
  fila({ title: 'Sin autor' }),
  fila({ title: 'Notre-Dame de París', author: 'Victor Hugo' }, [{ origin: 'Argentina' }]),
];

test('agrupa por libro y descarta lo que no está identificado', () => {
  const books = conseguimosBooks(ROWS);
  assert.deepEqual(books.map(b => [b.slug, b.requests]), [['rayuela-julio-cortazar', 2], ['notre-dame-de-paris-victor-hugo', 1]]);
  assert.deepEqual(books[0].origins, ['España', 'Argentina']);
});

test('la ficha muestra datos del libro y nunca la tienda ni el precio de origen', () => {
  const [rayuela] = conseguimosBooks(ROWS);
  const html = renderConseguimosBook(rayuela);
  assert.match(html, /<h1>Rayuela, de Julio Cortázar<\/h1>/);
  assert.match(html, /Lo traemos de España en 12 a 18 días/);
  assert.match(html, /Cátedra/);
  assert.match(html, /"@type":"Book"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.amadolibros\.com\/te-lo-conseguimos\/rayuela-julio-cortazar">/);
  assert.doesNotMatch(html, /IberLibro|iberlibro|12 EUR/);
});

test('el índice lista los libros con su enlace', () => {
  const html = renderConseguimosHub(conseguimosBooks(ROWS));
  assert.match(html, /href="\/te-lo-conseguimos\/rayuela-julio-cortazar"/);
  assert.match(html, /href="\/te-lo-conseguimos\/notre-dame-de-paris-victor-hugo"/);
  assert.match(renderConseguimosHub([]), /Muy pronto/);
});

function d1(rows, seen) {
  return { prepare: sql => { seen.push(sql); return { bind: () => ({ all: async () => ({ results: rows }) }) }; } };
}

test('la ruta solo publica lo que el equipo ya mandó y da 404 a lo demás', async () => {
  const seen = [];
  const env = { ORDERS_DB: d1(ROWS, seen) };
  const ok = await onRequestGet({ params: { path: ['rayuela-julio-cortazar'] }, env });
  assert.equal(ok.status, 200);
  assert.match(seen[0], /sent_at IS NOT NULL/);
  assert.match(seen[0], /status = 'found'/);
  assert.equal((await onRequestGet({ params: { path: ['otro-libro'] }, env })).status, 404);
  assert.equal((await onRequestGet({ params: { path: ['a', 'b'] }, env })).status, 404);
  assert.equal((await onRequestGet({ params: {}, env: {} })).status, 200);
});
