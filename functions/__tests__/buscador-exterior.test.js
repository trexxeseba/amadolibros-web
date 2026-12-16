// Buscador de ejemplares en el exterior y página /opciones/<token>.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  buscar, HERRAMIENTAS, nuevoToken, parseScout, pedidoTexto, sqlGuardar, sqlPendientes, sqlTexto,
} from '../../scripts/ops/buscador-exterior.mjs';
import { onRequest as opciones, deliveryText } from '../opciones/[[path]].js';

function database() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0016_book_requests', '0023_book_request_contacts', '0027_book_request_contact_name', '0028_busquedas_aviso_y_opciones']) {
    db.exec(readFileSync(`migrations/${file}.sql`, 'utf8'));
  }
  return db;
}

const RESPUESTA = [{ type: 'text', text: `Encontré esto:
{"identified":{"title":"Rayuela","author":"Julio Cortázar","publisher":"Cátedra","year":"2005","isbn":"978-84-376-0457-2","cover_url":"https://img.example/tapa.jpg"},
 "options":[
  {"title":"Rayuela","edition":"Cátedra, 2005","binding":"Tapa blanda","language":"Español","condition":"Usado, muy buen estado","origin":"España","source":"IberLibro","source_url":"https://www.iberlibro.com/x","source_price":"12,50","currency":"EUR","image_url":"https://img.example/foto.jpg"},
  {"title":"Sin enlace","source_url":"javascript:alert(1)"},
  {"title":"Otra","source_url":"http://inseguro.example/y","image_url":"http://inseguro.example/y.jpg"}
 ]}` }];

test('a Claude va el libro, nunca el contacto del cliente', () => {
  const texto = pedidoTexto({ query: 'Rayuela', author_isbn: 'Cortázar', format: 'Libro físico', language: 'Español',
    contact_value: '099 123 456', contact_name: 'Ana', details: 'mi teléfono es 099 123 456' });
  assert.match(texto, /Rayuela/);
  assert.match(texto, /Cortázar/);
  assert.doesNotMatch(texto, /099|Ana|teléfono/);
});

test('usa búsqueda y lectura web con tope de usos', () => {
  assert.deepEqual(HERRAMIENTAS.map(t => t.type), ['web_search_20260318', 'web_fetch_20260318']);
  assert.ok(HERRAMIENTAS.every(t => t.max_uses > 0));
});

test('limpia la respuesta: solo avisos con enlace https', () => {
  const result = parseScout(RESPUESTA);
  assert.equal(result.identified.title, 'Rayuela');
  assert.equal(result.identified.isbn, '978-84-376-0457-2');
  assert.equal(result.options.length, 1);
  assert.equal(result.options[0].source, 'IberLibro');
  assert.equal(result.options[0].image_url, 'https://img.example/foto.jpg');
  assert.equal(parseScout([{ type: 'text', text: 'no encontré nada' }]), null);
  assert.equal(parseScout([{ type: 'text', text: '{roto' }]), null);
});

test('el SQL no se puede romper con comillas ni texto externo', () => {
  const db = database();
  db.exec("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES ('r1','PL-1','sin-resultados','x','received','2026-12-15T00:00:00.000Z')");
  const malicioso = { identified: { title: "O'Brien'); DROP TABLE book_requests; --" }, options: [] };
  db.exec(sqlGuardar({ requestId: 'r1', token: 'tok', status: 'not_found', resultado: malicioso, modelo: 'm' }));
  const row = db.prepare('SELECT * FROM book_request_scouts').get();
  assert.equal(JSON.parse(row.identified_json).title, "O'Brien'); DROP TABLE book_requests; --");
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM book_requests').get().n, 1);
  assert.equal(sqlTexto(null), 'NULL');
});

test('pendientes: con contacto, sin buscar, de libros y recientes', () => {
  const db = database();
  const ahora = new Date('2026-12-16T12:00:00.000Z');
  const insert = (id, type, created, contacto = true) => {
    db.prepare("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES (?, ?, ?, 'Libro', 'received', ?)").run(id, `PL-${id}`, type, created);
    if (contacto) db.prepare("INSERT INTO book_request_contacts (request_id, contact_type, contact_value, created_at) VALUES (?, 'whatsapp', '099123456', 'x')").run(id);
  };
  insert('ok', 'sin-resultados', '2026-12-15T00:00:00.000Z');
  insert('sincontacto', 'sin-resultados', '2026-12-15T00:00:00.000Z', false);
  insert('exterior', 'exterior-joyas', '2026-12-15T00:00:00.000Z');
  insert('viejo', 'agotado', '2026-11-01T00:00:00.000Z');
  insert('buscado', 'agotado', '2026-12-15T00:00:00.000Z');
  db.exec(sqlGuardar({ requestId: 'buscado', token: 't', status: 'found', resultado: {}, modelo: 'm' }));
  assert.deepEqual(db.prepare(sqlPendientes(ahora, 5)).all().map(r => r.id), ['ok']);
  const fila = db.prepare(sqlPendientes(ahora, 5)).get();
  assert.deepEqual(Object.keys(fila).sort(), ['author_isbn', 'format', 'id', 'language', 'query']);
});

test('reanuda un turno en pausa y usa la última respuesta', async () => {
  const calls = [];
  const client = { beta: { messages: { create: async params => {
    calls.push(params);
    return calls.length === 1
      ? { stop_reason: 'pause_turn', content: [{ type: 'text', text: '{"viejo":1}' }], model: 'm' }
      : { stop_reason: 'end_turn', content: RESPUESTA, model: 'claude-opus-5-5' };
  } } } };
  const { resultado, modelo } = await buscar(client, { query: 'Rayuela' });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].messages.at(-1).role, 'assistant');
  assert.equal(calls[0].fallbacks, 'default');
  assert.equal(resultado.options.length, 1);
  assert.equal(modelo, 'claude-opus-5-5');
});

test('los tokens son largos y aptos para una URL', () => {
  const token = nuevoToken();
  assert.match(token, /^[A-Za-z0-9_-]{24}$/);
  assert.notEqual(token, nuevoToken());
});

function d1(db) {
  return { prepare: sql => ({ bind: (...args) => ({ first: async () => db.prepare(sql).get(...args) ?? null }) }) };
}

test('la página de opciones no muestra la tienda, el enlace ni el precio de origen', async () => {
  const db = database();
  db.exec("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES ('r1','PL-1','sin-resultados','rayuela cortazar','received','2026-12-15T00:00:00.000Z')");
  db.exec(sqlGuardar({ requestId: 'r1', token: 'abcdefghijklmnopqrstuvwx', status: 'found', resultado: parseScout(RESPUESTA), modelo: 'm' }));
  const response = await opciones({ request: new Request('https://www.amadolibros.com/opciones/abcdefghijklmnopqrstuvwx'), env: { ORDERS_DB: d1(db) } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('X-Robots-Tag'), 'noindex, nofollow');
  const html = await response.text();
  assert.match(html, /Encontramos estos ejemplares para vos/);
  assert.match(html, /Usado, muy buen estado/);
  assert.match(html, /Llega en 12 a 18 días/);
  assert.match(html, /https:\/\/img\.example\/foto\.jpg/);
  assert.match(html, /wa\.me\/59899841325\?text=Hola%2C%20quiero%20la%20opci%C3%B3n%201/);
  assert.match(html, /Guardar en PDF/);
  assert.doesNotMatch(html, /IberLibro|iberlibro|12,50|EUR/);
});

test('un token desconocido, inválido o sin opciones da 404', async () => {
  const db = database();
  for (const path of ['/opciones/corto', '/opciones/zzzzzzzzzzzzzzzzzzzzzzzz', '/opciones/']) {
    const response = await opciones({ request: new Request(`https://www.amadolibros.com${path}`), env: { ORDERS_DB: d1(db) } });
    assert.equal(response.status, 404, path);
  }
});

test('plazo de entrega según el origen', () => {
  assert.equal(deliveryText('España'), 'Llega en 12 a 18 días');
  assert.equal(deliveryText('Argentina'), 'Te confirmamos el plazo de entrega');
});
