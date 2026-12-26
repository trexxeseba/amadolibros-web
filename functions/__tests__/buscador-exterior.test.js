// Buscador de ejemplares en el exterior y página /opciones/<token>.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import {
  buscar, esListado, HERRAMIENTAS, nuevoToken, parseScout, pedidoTexto, planificar, sqlCopiar, sqlGuardar, sqlPendientes,
  sqlRecientes, sqlTexto,
} from '../../scripts/ops/buscador-exterior.mjs';
import { onRequest as opciones, deliveryText } from '../opciones/[[path]].js';

function database() {
  const db = new DatabaseSync(':memory:');
  for (const file of ['0016_book_requests', '0023_book_request_contacts', '0027_book_request_contact_name', '0028_busquedas_aviso_y_opciones', '0030_busqueda_en_vivo']) {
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
  assert.deepEqual(Object.keys(fila).sort(), ['author_isbn', 'contact_value', 'format', 'id', 'language', 'query']);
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

test('a Claude no va el contacto aunque la fila lo traiga', () => {
  const texto = pedidoTexto({ query: 'Rayuela', contact_value: '099123456' });
  assert.doesNotMatch(texto, /099123456/);
});

const AHORA = new Date('2026-12-16T12:00:00.000Z');
const hace = horas => new Date(AHORA.getTime() - horas * 3600000).toISOString();
const pedido = (id, query, contact = '099111111') => ({ id, query, contact_value: contact });
const pagada = (horas, query = 'x', contact = '098000000', extra = {}) =>
  ({ created_at: hace(horas), status: 'not_found', model: 'claude-opus-5-5', query, contact_value: contact, ...extra });

test('tope diario: no busca más de lo permitido en 24 horas', () => {
  const recientes = Array.from({ length: 29 }, (_, i) => pagada(1, `libro ${i}`));
  const plan = planificar({ pendientes: [pedido('a', 'uno'), pedido('b', 'dos', '097'), pedido('c', 'tres', '096')], recientes, ahora: AHORA, tope: 5, diario: 30 });
  assert.deepEqual(plan.buscar.map(r => r.id), ['a']);
  assert.equal(plan.esperan, 2);
  const lleno = planificar({ pendientes: [pedido('a', 'uno')], recientes: [...recientes, pagada(2)], ahora: AHORA, tope: 5, diario: 30 });
  assert.equal(lleno.buscar.length, 0);
  assert.equal(lleno.topeDiario, true);
  const ayer = planificar({ pendientes: [pedido('a', 'uno')], recientes: recientes.map(r => ({ ...r, created_at: hace(30) })), ahora: AHORA, tope: 5, diario: 30 });
  assert.equal(ayer.buscar.length, 1);
});

test('tope por corrida', () => {
  const pendientes = Array.from({ length: 8 }, (_, i) => pedido(`p${i}`, `libro ${i}`, `09${i}000000`));
  assert.equal(planificar({ pendientes, recientes: [], ahora: AHORA, tope: 5, diario: 30 }).buscar.length, 5);
});

test('un mismo cliente dispara como mucho 3 búsquedas por semana', () => {
  const recientes = [pagada(10, 'a', '+598 99 111 111'), pagada(50, 'b', '099111111')];
  const pendientes = [pedido('x', 'c'), pedido('y', 'd'), pedido('z', 'e', '094222222')];
  const plan = planificar({ pendientes, recientes, ahora: AHORA, tope: 5, diario: 30 });
  assert.deepEqual(plan.buscar.map(r => r.id), ['x', 'z']);
  assert.equal(plan.esperan, 1);
});

test('el mismo libro no se busca dos veces: se copia gratis', () => {
  const previo = pagada(100, 'Rayuela', '090', { status: 'found', options_json: '[{"title":"Rayuela"}]', identified_json: '{}' });
  const pendientes = [pedido('a', 'rayuela'), pedido('b', 'Ficciones'), pedido('c', 'ficciones', '093')];
  const plan = planificar({ pendientes, recientes: [previo], ahora: AHORA, tope: 5, diario: 30 });
  assert.deepEqual(plan.copiar.map(c => c.row.id), ['a']);
  assert.deepEqual(plan.buscar.map(r => r.id), ['b']);
  assert.equal(plan.esperan, 1); // «ficciones» espera y en la próxima corrida se copia

  const db = database();
  db.prepare("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES ('a', 'PL-a', 'sin-resultados', 'rayuela', 'received', ?)").run(hace(1));
  db.exec(sqlCopiar({ requestId: 'a', token: nuevoToken(), previo, ahora: AHORA }));
  const copia = db.prepare('SELECT status, options_json, model FROM book_request_scouts').get();
  assert.equal(copia.status, 'found');
  assert.equal(copia.model, 'copia:claude-opus-5-5');
  // Las copias no gastan: no cuentan para el tope diario.
  const copias = Array.from({ length: 40 }, () => ({ ...pagada(1), model: 'copia:claude-opus-5-5' }));
  assert.equal(planificar({ pendientes: [pedido('n', 'nuevo')], recientes: copias, ahora: AHORA, tope: 5, diario: 30 }).buscar.length, 1);
});

test('recientes: trae query, contacto y modelo de lo buscado en 30 días', () => {
  const db = database();
  db.prepare("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES ('a', 'PL-a', 'sin-resultados', 'Rayuela', 'received', ?)").run(hace(1));
  db.prepare("INSERT INTO book_request_contacts (request_id, contact_type, contact_value, created_at) VALUES ('a', 'whatsapp', '099123456', 'x')").run();
  db.exec(sqlGuardar({ requestId: 'a', token: 't1', status: 'found', resultado: {}, modelo: 'm', ahora: AHORA }));
  const [fila] = db.prepare(sqlRecientes(AHORA)).all();
  assert.equal(fila.query, 'Rayuela');
  assert.equal(fila.contact_value, '099123456');
  assert.equal(db.prepare(sqlRecientes(new Date('2027-02-01T00:00:00Z'))).all().length, 0);
});

test('correo por pedido: quién vino, qué le ofrecemos y cómo contestarle', async () => {
  const { informe, sqlResultados } = await import('../../scripts/ops/buscador-resultados.mjs');
  const db = database();
  const alta = (id, query, nombre, contacto) => {
    db.prepare("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES (?, ?, 'sin-resultados', ?, 'received', ?)").run(id, `PL-${id}`, query, hace(1));
    db.prepare("INSERT INTO book_request_contacts (request_id, contact_type, contact_value, contact_name, created_at) VALUES (?, 'whatsapp', ?, ?, 'x')").run(id, contacto, nombre);
  };
  alta('a', 'Rayuela', 'Pepe', '099123456');
  alta('b', 'Libro raro', 'Ana', '098765432');
  db.exec(sqlGuardar({ requestId: 'a', token: 'tok123', status: 'found', resultado: parseScout(RESPUESTA), modelo: 'm', ahora: AHORA }));
  db.exec(sqlGuardar({ requestId: 'b', token: 'tok456', status: 'not_found', resultado: {}, modelo: 'm', ahora: AHORA }));
  const md = informe(db.prepare(sqlResultados(AHORA)).all(), AHORA);
  assert.match(md, /Vino Pepe y pidió «Rayuela»/);
  assert.match(md, /IberLibro/);
  assert.match(md, /12,50 EUR/);
  assert.match(md, /Hola Pepe, te escribimos de Amado Libros por tu búsqueda de "Rayuela".*opciones\/tok123/);
  assert.match(md, /https:\/\/wa\.me\/59899123456\?text=/);
  assert.match(md, /Vino Ana y pidió «Libro raro»/);
  assert.match(md, /Hola Ana, .*te avisamos/);
  assert.doesNotMatch(md, /opciones\/tok456/);
  assert.ok(md.indexOf('Pepe') < md.indexOf('Ana'), 'primero los que tienen opciones');
  // Solo lo nuevo de esta corrida.
  assert.equal(db.prepare(sqlResultados(AHORA, new Date(AHORA.getTime() + 60000).toISOString())).all().length, 0);
});

test('el correo para contestar sale en el momento; los informes, a las 20:00', async () => {
  const { sendReportEmail } = await import('../../scripts/ops/send-report-email.mjs');
  const cuerpos = [];
  const fetchFn = async (_url, init) => { cuerpos.push(JSON.parse(init.body)); return { ok: true }; };
  const config = { apiKey: 'k', from: 'a@b.c', to: ['x@y.z'] };
  await sendReportEmail({ subject: 's', markdown: 'm', config, fetchFn });
  await sendReportEmail({ subject: 's', markdown: 'm', config, inmediato: true, fetchFn });
  assert.match(cuerpos[0].scheduled_at, /T23:00:00\.000Z$/);
  assert.equal('scheduled_at' in cuerpos[1], false);
});

test('un listado de búsqueda no cuenta como ejemplar', () => {
  assert.equal(esListado('https://listado.mercadolibre.com.ar/harlan-ellison'), true);
  assert.equal(esListado('https://www.iberlibro.com/servlet/SearchResults?kn=borges'), true);
  assert.equal(esListado('https://www.todocoleccion.net/buscador?bu=x&q=y'), true);
  assert.equal(esListado('https://www.iberlibro.com/Reino-Carrere/31901987736/bd'), false);
  assert.equal(esListado('https://articulo.mercadolibre.com.ar/MLA-123-no-tengo-boca-_JM'), false);
});

test('la página del cliente dice «del exterior», nunca el país de origen', async () => {
  const { renderOptions } = await import('../opciones/[[path]].js');
  const html = renderOptions({ request: { query: 'Rayuela', public_code: 'PL-a' }, scout: { identified_json: '{}', options_json: JSON.stringify(parseScout(RESPUESTA).options) } });
  assert.match(html, /Viene del exterior/);
  assert.doesNotMatch(html, /Viene de España|>España</);
});
