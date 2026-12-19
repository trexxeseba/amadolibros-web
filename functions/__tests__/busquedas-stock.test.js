// Panel de búsquedas: aviso de «ya lo tenemos», lista de compra y opciones de afuera.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequest } from '../panel/busquedas.js';
import { buyList, buyListCsv, stockMatches } from '../_shared/busquedas-stock.js';
import { createSessionToken, deriveSessionSecret } from '../_shared/panel-auth.js';

const NOW = new Date('2026-12-16T12:00:00.000Z');
const ROW = {
  id: 'r1', public_code: 'PL-1', request_type: 'sin-resultados', query: 'Rayuela Cortázar', status: 'answered',
  created_at: '2026-12-10T12:00:00.000Z', contact_type: 'whatsapp', contact_value: '099 123 456', contact_name: 'Ana',
};
const RAYUELA = { id: 'MLU1', title: 'Rayuela', author: 'Julio Cortázar', status: 'active', available_quantity: 1 };

test('avisa cuando entra en stock lo que alguien pidió', () => {
  const matches = stockMatches([ROW], [RAYUELA], { now: NOW });
  assert.deepEqual(matches.get('r1').map(b => b.id), ['MLU1']);
});

test('no avisa sin stock, sin contacto, ya avisado, viejo, de exterior o si es un tema', () => {
  assert.equal(stockMatches([ROW], [{ ...RAYUELA, available_quantity: 0 }], { now: NOW }).size, 0);
  assert.equal(stockMatches([{ ...ROW, contact_value: null }], [RAYUELA], { now: NOW }).size, 0);
  assert.equal(stockMatches([{ ...ROW, stock_notified_at: '2026-12-12' }], [RAYUELA], { now: NOW }).size, 0);
  assert.equal(stockMatches([{ ...ROW, created_at: '2026-01-01T00:00:00.000Z' }], [RAYUELA], { now: NOW }).size, 0);
  assert.equal(stockMatches([{ ...ROW, request_type: 'exterior-joyas' }], [RAYUELA], { now: NOW }).size, 0);
  const many = Array.from({ length: 5 }, (_, i) => ({ ...RAYUELA, id: `M${i}` }));
  assert.equal(stockMatches([ROW], many, { now: NOW }).size, 0);
});

test('un parecido por error de tipeo no dispara el aviso', () => {
  assert.equal(stockMatches([{ ...ROW, query: 'Rayuelo' }], [RAYUELA], { now: NOW }).size, 0);
});

test('lista de compra: primero lo que tiene clientes esperando, une búsquedas y pedidos', () => {
  const list = buyList({
    misses: [{ query: 'notre dame de paris', total: 8, days: 6, last_seen: '2026-12-09' },
      { query: 'rayuela cortazar', total: 2, days: 2, last_seen: '2026-12-01' }],
    requests: [{ id: 'r1', request_type: 'sin-resultados', query: 'Rayuela Cortázar', created_at: '2026-12-10T12:00:00.000Z' },
      { id: 'r2', request_type: 'exterior-moda', query: 'Campera', created_at: '2026-12-10T12:00:00.000Z' }],
    identified: new Map([['r1', { title: 'Rayuela', author: 'Julio Cortázar', isbn: '9788437604572' }]]),
  });
  assert.deepEqual(list.map(item => [item.query, item.searches, item.requests]),
    [['rayuela cortazar', 2, 1], ['notre dame de paris', 8, 0]]);
  const csv = buyListCsv(list);
  assert.match(csv, /^busqueda,veces_buscado,dias,pedidos_con_contacto,ultima_vez,titulo,autor,isbn\n/);
  assert.match(csv, /rayuela cortazar,2,2,1,2026-12-10,Rayuela,Julio Cortázar,9788437604572/);
});

function database() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0011_search_misses', '0016_book_requests', '0023_book_request_contacts',
    '0027_book_request_contact_name', '0028_busquedas_aviso_y_opciones']) {
    db.exec(readFileSync(`migrations/${file}.sql`, 'utf8'));
  }
  db.prepare("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES ('r1', 'PL-1', 'sin-resultados', 'Rayuela Cortázar', 'received', ?)").run(new Date(Date.now() - 86400000).toISOString());
  db.prepare("INSERT INTO book_request_contacts (request_id, contact_type, contact_value, contact_name, created_at) VALUES ('r1', 'whatsapp', '099 123 456', 'Ana', '2026-12-14T15:00:00.000Z')").run();
  db.prepare("INSERT INTO search_misses (date, query, count, first_seen, last_seen) VALUES (?, 'notre dame de paris', 8, 'x', 'x')").run(new Date().toISOString().slice(0, 10));
  const d1 = {
    prepare: sql => ({ bind: (...args) => ({
      run: async () => db.prepare(sql).run(...args),
      all: async () => ({ results: db.prepare(sql).all(...args) }),
    }) }),
  };
  return { raw: db, d1 };
}

const PASSWORD = 'clave-de-prueba';
async function call(db, { method = 'GET', path = '/panel/busquedas', form, catalogItems = [] } = {}) {
  const headers = new Headers({ cookie: `amado_panel_session=${await createSessionToken(await deriveSessionSecret(PASSWORD))}` });
  return onRequest({
    request: new Request(`https://www.amadolibros.com${path}`, { method, headers, body: form ? new URLSearchParams(form) : undefined }),
    env: { ORDERS_DB: db.d1, PANEL_PASSWORD: PASSWORD },
    catalogItems,
  });
}

test('el panel muestra «Ya lo tenemos» con el mensaje listo y lo marca como avisado', async () => {
  const db = database();
  const html = await (await call(db, { path: '/panel/busquedas?ver=en-stock', catalogItems: [RAYUELA] })).text();
  assert.match(html, /Ya lo tenemos \(1\)/);
  assert.match(html, /Ya lo tenemos en stock/);
  assert.match(html, /wa\.me\/59899123456\?text=Hola%20Ana%2C%20te%20escribimos%20de%20Amado%20Libros%3A%20ya%20tenemos/);
  assert.equal((await call(db, { method: 'POST', form: { id: 'r1', accion: 'avisado' } })).status, 303);
  assert.ok(db.raw.prepare("SELECT stock_notified_at FROM book_requests WHERE id='r1'").get().stock_notified_at);
  const after = await (await call(db, { path: '/panel/busquedas?ver=en-stock', catalogItems: [RAYUELA] })).text();
  assert.doesNotMatch(after, /Ya lo tenemos \(1\)/);
});

test('el panel muestra las opciones de afuera y el enlace para el cliente', async () => {
  const db = database();
  db.raw.prepare(`INSERT INTO book_request_scouts (request_id, token, status, identified_json, options_json, model, created_at)
    VALUES ('r1', 'tok123', 'found', ?, ?, 'm', '2026-12-15T00:00:00.000Z')`).run(
    JSON.stringify({ title: 'Rayuela', author: 'Julio Cortázar' }),
    JSON.stringify([{ source: 'IberLibro', source_url: 'https://www.iberlibro.com/x', source_price: '12', currency: 'EUR', condition: 'Usado, muy bueno', origin: 'España' }]));
  const html = await (await call(db)).text();
  assert.match(html, /Opciones encontradas afuera \(1\)/);
  assert.match(html, /IberLibro<\/a> · 12 EUR/);
  assert.match(html, /https:\/\/www\.amadolibros\.com\/opciones\/tok123/);
  assert.match(html, /Mandarle las opciones por WhatsApp/);
  await call(db, { method: 'POST', form: { id: 'r1', accion: 'opciones-enviadas' } });
  assert.ok(db.raw.prepare("SELECT sent_at FROM book_request_scouts WHERE request_id='r1'").get().sent_at);
  assert.equal(db.raw.prepare("SELECT status FROM book_requests WHERE id='r1'").get().status, 'in_progress');
});

test('pestaña Para comprar y su CSV', async () => {
  const db = database();
  const html = await (await call(db, { path: '/panel/busquedas?ver=comprar' })).text();
  assert.match(html, /notre dame de paris/);
  assert.match(html, /Descargar la lista \(CSV\)/);
  const csv = await call(db, { path: '/panel/busquedas?ver=comprar&formato=csv' });
  assert.match(csv.headers.get('Content-Type'), /text\/csv/);
  assert.match(await csv.text(), /notre dame de paris,8,1,0/);
});

test('con correo: Gaby revisa y el panel le manda las opciones por mail, una sola vez', async () => {
  const db = database();
  db.raw.prepare("UPDATE book_request_contacts SET contact_type='email', contact_value='ana@example.com' WHERE request_id='r1'").run();
  db.raw.prepare(`INSERT INTO book_request_scouts (request_id, token, status, identified_json, options_json, model, created_at)
    VALUES ('r1', 'tok123', 'found', '{}', ?, 'm', '2026-12-15T00:00:00.000Z')`).run(
    JSON.stringify([{ source: 'IberLibro', source_price: '12' }, { source: 'Todocolección', source_price: '9' }]));
  const html = await (await call(db)).text();
  assert.match(html, /Revisé las opciones: mandárselas por correo/);

  const original = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url, body: JSON.parse(init.body) }); return Response.json({ id: 'em1' }); };
  try {
    const headers = new Headers({ cookie: `amado_panel_session=${await createSessionToken(await deriveSessionSecret(PASSWORD))}` });
    const post = () => onRequest({
      request: new Request('https://www.amadolibros.com/panel/busquedas', { method: 'POST', headers, body: new URLSearchParams({ id: 'r1', accion: 'mandar-correo' }) }),
      env: { ORDERS_DB: db.d1, PANEL_PASSWORD: PASSWORD, RESEND_API_KEY: 'k', SALES_NOTIFICATION_FROM: 'Amado <hola@amadolibros.com>' },
    });
    const res = await post();
    assert.match(res.headers.get('Location'), /correo=enviado/);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].body.to, ['ana@example.com']);
    assert.match(sent[0].body.text, /encontramos 2 opciones/);
    assert.match(sent[0].body.text, /https:\/\/www\.amadolibros\.com\/opciones\/tok123/);
    assert.doesNotMatch(sent[0].body.html + sent[0].body.text, /IberLibro|Todocolección|EUR/);
    assert.ok(db.raw.prepare("SELECT sent_at FROM book_request_scouts WHERE request_id='r1'").get().sent_at);
    assert.equal(db.raw.prepare("SELECT status FROM book_requests WHERE id='r1'").get().status, 'in_progress');
    await post();
    assert.equal(sent.length, 1);
  } finally { globalThis.fetch = original; }
});
