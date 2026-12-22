// Búsqueda en vivo: el cliente deja su contacto y en la misma página ve los
// ejemplares que encontró Claude, con foto, sin tienda, precio ni país.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createBuscarAhora } from '../api/buscar-ahora.js';
import { buscarEnVivo, HERRAMIENTAS_VIVO, opcionesParaCliente } from '../_shared/buscador-ia.js';

const AHORA = new Date('2026-12-22T15:00:00.000Z');

function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0016_book_requests', '0023_book_request_contacts', '0027_book_request_contact_name',
    '0028_busquedas_aviso_y_opciones', '0030_busqueda_en_vivo']) db.exec(readFileSync(`migrations/${f}.sql`, 'utf8'));
  const prepare = sql => {
    const stmt = db.prepare(sql);
    const bound = (...args) => ({
      first: async () => stmt.get(...args) ?? null,
      all: async () => ({ results: stmt.all(...args) }),
      run: async () => ({ meta: { changes: Number(stmt.run(...args).changes) } }),
    });
    return { bind: bound, ...bound() };
  };
  return { raw: db, prepare };
}

function alta(db, { id = 'r1', code = 'PL-261222-ABCD', query = 'Rayuela', contacto = '099123456', minutos = 1, tipo = 'sin-resultados' } = {}) {
  const creado = new Date(AHORA.getTime() - minutos * 60000).toISOString();
  db.raw.prepare('INSERT INTO book_requests (id, public_code, request_type, query, created_at) VALUES (?,?,?,?,?)')
    .run(id, code, tipo, query, creado);
  db.raw.prepare('INSERT INTO book_request_contacts (request_id, contact_type, contact_value, created_at) VALUES (?,?,?,?)')
    .run(id, 'whatsapp', contacto, creado);
}

const RESULTADO = {
  identified: { title: 'Rayuela', author: 'Julio Cortázar', cover_url: 'https://img.example/tapa.jpg' },
  options: [
    { title: 'Rayuela', edition: 'Cátedra, 2005', condition: 'Usado, muy buen estado', origin: 'España', source: 'IberLibro',
      source_url: 'https://www.iberlibro.com/x', source_price: '12,50', currency: 'EUR', image_url: 'https://img.example/foto.jpg' },
    { title: 'Rayuela', edition: 'Alfaguara', condition: 'Nuevo', origin: 'Argentina', source: 'Cúspide',
      source_url: 'https://cuspide.example/y', source_price: '30000', currency: 'ARS', image_url: '' },
  ],
};

function post(body, origin = 'https://www.amadolibros.com') {
  return new Request('https://www.amadolibros.com/api/buscar-ahora', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify(body),
  });
}

async function correr(handler, request, env) {
  const esperas = [];
  const res = await handler({ request, env, waitUntil: p => esperas.push(p) });
  const texto = await res.text();
  await Promise.all(esperas);
  return { status: res.status, body: JSON.parse(texto.trim()) };
}

const env = db => ({ ORDERS_DB: db, ANTHROPIC_API_KEY: 'k', RESEND_API_KEY: 'r', SALES_NOTIFICATION_FROM: 'a@b.c', SALES_NOTIFICATION_TO: 'x@y.z' });

test('busca en vivo y le muestra al cliente foto y estado, nunca tienda, precio ni país', async () => {
  const db = d1();
  alta(db);
  let llamadas = 0;
  const correos = [];
  const handler = createBuscarAhora({
    getNow: () => AHORA,
    buscar: async ({ row }) => { llamadas += 1; assert.equal(row.query, 'Rayuela'); return { resultado: RESULTADO, modelo: 'claude-opus-5-5' }; },
    fetchFn: async (url, init) => { correos.push({ url, body: JSON.parse(init.body) }); return new Response('{"id":"1"}'); },
  });
  const { status, body } = await correr(handler, post({ code: 'PL-261222-ABCD' }), env(db));
  assert.equal(status, 200);
  assert.equal(body.status, 'found');
  assert.equal(body.options.length, 2);
  assert.equal(body.options[0].image, 'https://img.example/foto.jpg');
  assert.equal(body.options[1].image, 'https://img.example/tapa.jpg', 'sin foto del aviso usa la tapa');
  assert.match(body.options[0].whatsapp, /^https:\/\/wa\.me\/59899841325\?text=/);
  assert.match(body.page, /^\/opciones\/[\w-]+$/);
  const visible = JSON.stringify(body);
  for (const oculto of ['IberLibro', 'iberlibro', '12,50', 'EUR', 'España', 'Argentina', 'Cúspide', '099123456']) {
    assert.ok(!visible.includes(oculto), `no muestra ${oculto}`);
  }
  assert.equal(llamadas, 1);
  // Al equipo le llega en el momento, con la tienda y cómo contestarle.
  assert.equal(correos.length, 1);
  assert.match(correos[0].body.text, /IberLibro/);
  assert.match(correos[0].body.text, /Cómo contestarle/);
  // Guardado: otra llamada no vuelve a gastar.
  const otra = await correr(handler, post({ code: 'PL-261222-ABCD' }), env(db));
  assert.equal(otra.body.status, 'found');
  assert.equal(llamadas, 1);
});

test('una sola búsqueda por pedido: la segunda espera la primera', async () => {
  const db = d1();
  alta(db);
  db.raw.prepare('INSERT INTO book_request_live (request_id, started_at) VALUES (?, ?)').run('r1', AHORA.toISOString());
  const handler = createBuscarAhora({ getNow: () => AHORA, buscar: async () => assert.fail('no debe buscar') });
  const { body } = await correr(handler, post({ code: 'PL-261222-ABCD' }), env(db));
  assert.equal(body.status, 'searching');
  const get = await handler({ request: new Request('https://www.amadolibros.com/api/buscar-ahora?code=PL-261222-ABCD'), env: env(db) });
  assert.equal((await get.json()).status, 'searching');
});

test('sin clave, pedido viejo o tope lleno: no gasta y queda para el buscador de siempre', async () => {
  const nunca = async () => assert.fail('no debe buscar');
  const sinClave = d1();
  alta(sinClave);
  const h = createBuscarAhora({ getNow: () => AHORA, buscar: nunca });
  assert.equal((await correr(h, post({ code: 'PL-261222-ABCD' }), { ...env(sinClave), ANTHROPIC_API_KEY: '' })).body.status, 'later');

  const viejo = d1();
  alta(viejo, { minutos: 30 });
  assert.equal((await correr(h, post({ code: 'PL-261222-ABCD' }), env(viejo))).body.status, 'later');

  const lleno = d1();
  alta(lleno);
  for (let i = 0; i < 30; i += 1) {
    alta(lleno, { id: `p${i}`, code: `PL-261222-P${String(i).padStart(3, '0')}`, query: `libro ${i}`, contacto: `09800${i}`, minutos: 60 });
    lleno.raw.prepare('INSERT INTO book_request_scouts (request_id, token, status, model, created_at) VALUES (?,?,?,?,?)')
      .run(`p${i}`, `t${i}`, 'not_found', 'claude-opus-5-5', new Date(AHORA.getTime() - 3600000).toISOString());
  }
  assert.equal((await correr(h, post({ code: 'PL-261222-ABCD' }), env(lleno))).body.status, 'later');
});

test('el mismo libro buscado hace poco se copia sin llamar a Claude', async () => {
  const db = d1();
  alta(db, { id: 'viejo', code: 'PL-261220-VIEJ', contacto: '097000000', minutos: 600 });
  db.raw.prepare('INSERT INTO book_request_scouts (request_id, token, status, identified_json, options_json, model, created_at) VALUES (?,?,?,?,?,?,?)')
    .run('viejo', 'tok', 'found', JSON.stringify(RESULTADO.identified), JSON.stringify(RESULTADO.options), 'claude-opus-5-5',
      new Date(AHORA.getTime() - 3600000).toISOString());
  alta(db);
  const handler = createBuscarAhora({ getNow: () => AHORA, buscar: async () => assert.fail('no debe buscar'), fetchFn: async () => new Response('{"id":"1"}') });
  const { body } = await correr(handler, post({ code: 'PL-261222-ABCD' }), env(db));
  assert.equal(body.status, 'found');
  assert.equal(body.options.length, 2);
  assert.equal(db.raw.prepare("SELECT model FROM book_request_scouts WHERE request_id = 'r1'").get().model, 'copia:claude-opus-5-5');
});

test('si la búsqueda falla, el cliente no ve un error y el pedido queda para después', async () => {
  const db = d1();
  alta(db);
  const handler = createBuscarAhora({ getNow: () => AHORA, buscar: async () => { throw new Error('api 529'); } });
  const { body } = await correr(handler, post({ code: 'PL-261222-ABCD' }), env(db));
  assert.equal(body.status, 'later');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM book_request_scouts').get().n, 0);
});

test('rechaza otro origen y códigos mal formados', async () => {
  const db = d1();
  alta(db);
  const handler = createBuscarAhora({ getNow: () => AHORA });
  assert.equal((await correr(handler, post({ code: 'PL-261222-ABCD' }, 'https://evil.example'), env(db))).status, 403);
  assert.equal((await correr(handler, post({ code: "x' OR 1=1" }), env(db))).status, 400);
});

test('la llamada a la API: modelo, herramientas web, respaldo y reanudación de turnos en pausa', async () => {
  const pedidos = [];
  const respuestas = [
    { model: 'claude-opus-5-5', stop_reason: 'pause_turn', container: { id: 'c1' }, content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: {} }] },
    { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(RESULTADO) }] },
  ];
  const fetchFn = async (url, init) => {
    pedidos.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify(respuestas.shift()));
  };
  const { resultado } = await buscarEnVivo({ apiKey: 'k', row: { query: 'Rayuela', contact_value: '099123456' }, fetchFn });
  assert.equal(resultado.options.length, 2);
  assert.equal(pedidos.length, 2);
  assert.equal(pedidos[0].url, 'https://api.anthropic.com/v1/messages');
  assert.equal(pedidos[0].headers['anthropic-beta'], 'server-side-fallback-2026-07-01');
  assert.equal(pedidos[0].body.fallbacks, 'default');
  assert.deepEqual(pedidos[0].body.tools, HERRAMIENTAS_VIVO);
  assert.ok(!JSON.stringify(pedidos[0].body).includes('099123456'), 'a Claude no le llega el contacto');
  assert.equal(pedidos[1].body.container, 'c1');
  assert.equal(pedidos[1].body.messages.at(-1).role, 'assistant');
});

test('opcionesParaCliente arma el mensaje de WhatsApp con el código del pedido', () => {
  const [op] = opcionesParaCliente({ identified_json: '{}', options_json: JSON.stringify(RESULTADO.options) }, { query: 'Rayuela', code: 'PL-1' });
  const texto = decodeURIComponent(op.whatsapp.split('text=')[1]);
  assert.match(texto, /opción 1/);
  assert.match(texto, /PL-1/);
  assert.doesNotMatch(texto, /IberLibro|12,50/);
});
