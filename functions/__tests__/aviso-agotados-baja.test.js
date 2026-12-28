// AVISO-AGOTADOS-BAJA: aviso voluntario de libros agotados con consentimiento,
// sin repetidos, con tope por conexión y con baja por token.
//
// Las pruebas corren contra SQLite real (node:sqlite) con las migraciones del
// repo más docs/aviso-agotados/0031_stock_waitlist_baja.sql, así que el SQL del
// handler, del notificador y de la baja se ejecuta de verdad. El envío de
// correo es siempre una función de mentira: no sale ningún mail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  BAJA_TOKEN_RE,
  RATE_LIMIT_PER_DAY,
  createStockWaitlistHandler,
} from '../api/_stock_waitlist_handler.js';
import { createStockWaitlistBajaHandler } from '../api/_stock_waitlist_baja_handler.js';
import {
  createStockWaitlistProcessor,
  selectDueNotifications,
} from '../../worker-sync/stock-waitlist-notifier.js';
import { renderPage } from '../libro/[[path]].js';
import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PARKED_SQL = 'docs/aviso-agotados/0031_stock_waitlist_baja.sql';
const read = file => readFileSync(path.join(ROOT, file), 'utf8');
const NOW = new Date('2026-12-28T15:00:00.000Z');
const ORIGIN = 'https://www.amadolibros.com';
const PAUSED = { id: 'MLU200', title: 'Libro agotado', status: 'paused', available_quantity: 0 };
const BACK = { id: 'MLU200', title: 'Libro agotado', status: 'active', available_quantity: 2, price: 2000 };

/** D1 de mentira sobre SQLite real. `conBaja: false` = producción sin el SQL nuevo aplicado. */
function d1({ conBaja = true } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(read('migrations/0003_stock_waitlist.sql'));
  sqlite.exec(read('migrations/0007_stock_waitlist_customer_notification.sql'));
  sqlite.exec(read('migrations/0013_stock_waitlist_whatsapp.sql'));
  if (conBaja) sqlite.exec(read(PARKED_SQL));
  const statements = [];
  const db = {
    prepare(sql) {
      const bound = args => ({
        async run() { statements.push(sql); return { meta: { changes: Number(sqlite.prepare(sql).run(...args).changes) } }; },
        async first() { statements.push(sql); return sqlite.prepare(sql).get(...args) ?? null; },
        async all() { statements.push(sql); return { results: sqlite.prepare(sql).all(...args) }; },
      });
      return { bind: (...args) => bound(args), ...bound([]) };
    },
  };
  const rows = () => sqlite.prepare('SELECT * FROM stock_waitlist ORDER BY created_at, id').all();
  return { db, sqlite, rows, statements };
}

function pagesEnv(db, patch = {}) {
  return {
    APP_ENV: 'production',
    ALLOWED_HOSTS: 'amadolibros.com,www.amadolibros.com',
    ORDERS_DB: db,
    TURNSTILE_SECRET_KEY: 'ts-secret',
    RESEND_API_KEY: 're_test',
    SALES_NOTIFICATION_FROM: 'Amado Libros <web@notificaciones.amadolibros.com>',
    SALES_NOTIFICATION_TO: 'libreria@example.com',
    AVISO_AGOTADOS_BAJA: '1',
    ...patch,
  };
}

function workerEnv(db, patch = {}) {
  return {
    ORDERS_DB: db,
    RESEND_API_KEY: 're_test',
    SALES_NOTIFICATION_FROM: 'Amado Libros <web@notificaciones.amadolibros.com>',
    CANONICAL_ORIGIN: ORIGIN,
    AVISO_AGOTADOS_BAJA: '1',
    ...patch,
  };
}

/** Handler del formulario: Turnstile aprobado de mentira y ningún correo interno real. */
function alta({ catalog = { items: [PAUSED] } } = {}) {
  const internalMails = [];
  const handler = createStockWaitlistHandler({
    fetchCatalog: async () => catalog,
    fetchPausedItem: async () => null,
    verifyTurnstileToken: async () => ({ ok: true }),
    fetchFn: async (url, init) => { internalMails.push({ url, init }); return Response.json({ id: 'interno-1' }); },
    getNow: () => NOW,
  });
  return { handler, internalMails };
}

function pedido(env, body = {}, { ip = '203.0.113.7' } = {}) {
  return {
    env,
    request: new Request(`${ORIGIN}/api/stock-waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({
        product_id: 'MLU200',
        email: 'lectora@example.com',
        cf_turnstile_response: 'token-ok',
        ...body,
      }),
    }),
  };
}

/** Resend de mentira para el aviso al cliente. */
function resend({ fail = false } = {}) {
  const sent = [];
  const fetchFn = async (url, init) => {
    sent.push({ url, idempotencia: init.headers['Idempotency-Key'], body: JSON.parse(init.body) });
    return fail ? Response.json({ message: 'caído' }, { status: 500 }) : Response.json({ id: `mail-${sent.length}` });
  };
  return { sent, fetchFn };
}

const procesador = fetchFn => createStockWaitlistProcessor({ fetchFn, sleep: async () => {}, getNow: () => NOW });
const baja = createStockWaitlistBajaHandler();
const bajaRequest = (env, token, method = 'POST') => baja({
  env,
  request: new Request(`${ORIGIN}/api/stock-waitlist-baja?t=${token}`, { method }),
});

test('alta: guarda lo mínimo, con token de baja al azar, y no pide nombre ni teléfono', async () => {
  const { db, rows } = d1();
  const { handler } = alta();
  const response = await handler(pedido(pagesEnv(db), { email: '  Lectora@Example.com ' }));

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, registered: true });
  const [row] = rows();
  assert.equal(rows().length, 1);
  assert.equal(row.product_id, 'MLU200');
  assert.equal(row.email, 'lectora@example.com');
  assert.equal(row.status, 'waiting');
  assert.equal(row.created_at, NOW.toISOString());
  assert.match(row.unsubscribe_token, BAJA_TOKEN_RE);
  assert.deepEqual(
    Object.keys(row).filter(column => /name|nombre|phone|tel|whatsapp|ip/i.test(column)),
    [],
    'la fila no tiene columnas de nombre, teléfono ni IP'
  );
});

test('duplicado: mismo libro y mismo correo no crea otra fila ni revela que ya estaba', async () => {
  const { db, rows } = d1();
  const { handler, internalMails } = alta();
  const first = await handler(pedido(pagesEnv(db)));
  const token = rows()[0].unsubscribe_token;
  const second = await handler(pedido(pagesEnv(db), { email: 'LECTORA@example.com' }));

  assert.equal(second.status, first.status);
  assert.deepEqual(await second.json(), await first.json());
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].unsubscribe_token, token, 'el repetido no cambia el token');
  assert.equal(internalMails.length, 1, 'el repetido no vuelve a avisar a la librería');
});

test('correo inválido: responde 400 y no guarda nada', async () => {
  const { db, rows, statements } = d1();
  const { handler } = alta();
  for (const email of ['no-es-un-correo', 'a@b', '']) {
    const response = await handler(pedido(pagesEnv(db), { email }));
    assert.equal(response.status, 400, email);
  }
  assert.equal(rows().length, 0);
  assert.deepEqual(statements, [], 'ni siquiera consulta la base');
});

test('baja: el enlace muestra un botón sin borrar; el botón borra el correo guardado', async () => {
  const { db, rows } = d1();
  const env = pagesEnv(db);
  await alta().handler(pedido(env));
  await alta().handler(pedido(env, { email: 'otra@example.com' }));
  const token = rows().find(row => row.email === 'lectora@example.com').unsubscribe_token;

  const page = await bajaRequest(env, token, 'GET');
  const html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /<form method="post"/);
  assert.match(page.headers.get('X-Robots-Tag'), /noindex/);
  assert.equal(page.headers.get('Cache-Control'), 'no-store');
  assert.equal(rows().length, 2, 'abrir el enlace no da de baja (filtros de correo que lo abren solos)');

  const done = await bajaRequest(env, token, 'POST');
  assert.equal(done.status, 200);
  assert.match(await done.text(), /Listo, ya te dimos de baja/);
  assert.deepEqual(rows().map(row => row.email), ['otra@example.com'], 'borra esa fila y ninguna otra');

  const again = await bajaRequest(env, token, 'POST');
  assert.equal(again.status, 200, 'repetir la baja responde igual');
});

test('baja: un token mal formado se rechaza y uno desconocido responde igual que uno válido', async () => {
  const { db, rows, statements } = d1();
  const env = pagesEnv(db);
  await alta().handler(pedido(env));
  const token = rows()[0].unsubscribe_token;

  statements.length = 0;
  for (const bad of ['', 'corto', `${token}x`, "x' OR '1'='1", `${token.slice(0, 42)}!`]) {
    const response = await bajaRequest(env, encodeURIComponent(bad), 'POST');
    assert.equal(response.status, 400, bad);
    assert.match(await response.text(), new RegExp(`wa\\.me/${WHATSAPP_NUMBER}`));
  }
  assert.deepEqual(statements, [], 'un token mal formado no llega a la base');

  const unknown = `${token.slice(0, 42)}${token.endsWith('A') ? 'B' : 'A'}`;
  const miss = await bajaRequest(env, unknown, 'POST');
  assert.equal(rows().length, 1, 'el token desconocido no borra nada');
  const hit = await bajaRequest(env, token, 'POST');
  assert.equal(miss.status, hit.status);
  assert.equal(await miss.text(), await hit.text(), 'no sirve para averiguar si un token existe');
  assert.equal(rows().length, 0);
});

test('baja: si la base falla responde con calma y ofrece WhatsApp', async () => {
  const { db, rows } = d1();
  await alta().handler(pedido(pagesEnv(db)));
  const token = rows()[0].unsubscribe_token;
  const broken = { prepare() { throw new Error('D1 caído'); } };
  const response = await bajaRequest(pagesEnv(broken), token, 'POST');
  assert.equal(response.status, 503);
  assert.match(await response.text(), new RegExp(`wa\\.me/${WHATSAPP_NUMBER}`));
  assert.equal(rows().length, 1);
});

test('abuso: tope diario por conexión, sin guardar la IP y sin frenar a otras conexiones', async () => {
  const { db, sqlite, rows } = d1();
  const { handler } = alta();
  const env = pagesEnv(db);
  for (let i = 0; i < RATE_LIMIT_PER_DAY; i++) {
    const ok = await handler(pedido(env, { email: `persona${i}@example.com` }));
    assert.equal(ok.status, 201, `pedido ${i + 1}`);
  }
  const blocked = await handler(pedido(env, { email: 'una-mas@example.com' }));
  assert.equal(blocked.status, 429);
  assert.equal((await blocked.json()).code, 'RATE_LIMITED');
  assert.equal(rows().length, RATE_LIMIT_PER_DAY, 'el pedido frenado no se guarda');

  const other = await handler(pedido(env, { email: 'vecina@example.com' }, { ip: '198.51.100.9' }));
  assert.equal(other.status, 201);

  const counters = sqlite.prepare('SELECT * FROM stock_waitlist_rate').all();
  assert.equal(counters.length, 2);
  assert.ok(counters.every(row => /^[0-9a-f]{16}$/.test(row.quien)), 'se guarda una firma, no la IP');
  assert.doesNotMatch(JSON.stringify(counters), /203\.0\.113\.7|198\.51\.100\.9/);
});

test('abuso: el señuelo para bots responde como un alta y no guarda nada', async () => {
  const { db, rows, statements } = d1();
  const response = await alta().handler(pedido(pagesEnv(db), { company: 'Bot SA' }));
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { ok: true, registered: true });
  assert.equal(rows().length, 0);
  assert.deepEqual(statements, []);
});

test('bandera apagada: el formulario responde como antes, sin token, sin contador y sin baja', async () => {
  const { db, sqlite, rows, statements } = d1();
  const env = pagesEnv(db, { AVISO_AGOTADOS_BAJA: undefined });
  const { handler } = alta();
  const first = await handler(pedido(env));
  const second = await handler(pedido(env));

  assert.equal(first.status, 201);
  assert.deepEqual(await first.json(), { ok: true, registered: true, already_registered: false });
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { ok: true, registered: true, already_registered: true });
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].unsubscribe_token, null);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM stock_waitlist_rate').get().n, 0);
  assert.ok(statements.every(sql => !/unsubscribe_token|stock_waitlist_rate/.test(sql)), 'no nombra el esquema nuevo');

  for (const value of [undefined, '', '0', 'true']) {
    for (const method of ['GET', 'POST']) {
      const response = await bajaRequest(pagesEnv(db, { AVISO_AGOTADOS_BAJA: value }), 'A'.repeat(43), method);
      assert.equal(response.status, 404, `${value} ${method}`);
    }
  }
});

test('bandera apagada: la ficha no cambia; encendida suma el texto de consentimiento', () => {
  const item = { ...PAUSED, price: 1000, permalink: 'https://articulo.mercadolibre.com.uy/MLU-200', pictures: [] };
  const off = renderPage(item, 'libro-agotado', false, 'site-key');
  const on = renderPage(item, 'libro-agotado', false, 'site-key', '', [], null, null, { avisoBaja: true });

  assert.match(off, /id="aviso-stock"/);
  assert.doesNotMatch(off, /class="waitlist-consent"/);
  assert.match(on, /<p class="waitlist-consent"[^>]*>Guardamos tu contacto para avisarte cuando vuelva este libro\./);
  assert.match(on, /darte de baja y borrar tu dato/);
  const consent = on.match(/<p class="waitlist-consent"[^>]*>([^<]+)<\/p>/)[1];
  assert.doesNotMatch(consent, /únicamente|s[oó]lo\b/i);
  assert.equal(on.replace(/<p class="waitlist-consent"[^>]*>[^<]+<\/p>/, ''), off, 'es la única diferencia en la ficha');
});

test('bandera encendida sin el SQL aplicado: el pedido se guarda igual y no sale ningún aviso sin baja', async () => {
  const { db, rows } = d1({ conBaja: false });
  const response = await alta().handler(pedido(pagesEnv(db)));
  assert.equal(response.status, 201);
  assert.equal(rows().length, 1, 'el alta no depende de la columna ni del contador');

  const mail = resend();
  const result = await procesador(mail.fetchFn)(workerEnv(db), { items: [BACK] });
  assert.equal(mail.sent.length, 0);
  assert.equal(result.sent, 0);
  assert.equal(result.failed, 1);
  assert.equal(rows()[0].status, 'waiting', 'queda pendiente para cuando se aplique el SQL');
});

test('qué avisos corresponden: libros activos con stock y precio, los más antiguos primero, con tope', () => {
  const rows = [
    { id: 'a', product_id: 'MLU1' },
    { id: 'b', product_id: 'MLU2' },
    { id: 'c', product_id: 'MLU3' },
    { id: 'd', product_id: 'MLU4' },
    { id: 'e', product_id: 'MLU1' },
    { id: 'f', product_id: 'MLU9' },
  ];
  const items = [
    { id: 'MLU1', status: 'active', available_quantity: 1, price: 900 },
    { id: 'MLU2', status: 'active', available_quantity: 0, price: 900 },
    { id: 'MLU3', status: 'paused', available_quantity: 3, price: 900 },
    { id: 'MLU4', status: 'active', available_quantity: 2, price: 0 },
  ];
  const frozen = JSON.stringify([rows, items]);

  const all = selectDueNotifications(rows, items);
  assert.deepEqual(all.due.map(row => row.id), ['a', 'e']);
  assert.equal(all.matched, 2);
  assert.equal(all.deferred, 0);

  const capped = selectDueNotifications(rows, items, { cap: 1 });
  assert.deepEqual(capped.due.map(row => row.id), ['a']);
  assert.equal(capped.deferred, 1);

  assert.deepEqual(selectDueNotifications(rows, []).due, []);
  assert.deepEqual(selectDueNotifications(null, null).due, []);
  assert.equal(JSON.stringify([rows, items]), frozen, 'no modifica lo que recibe');
});

test('vuelve el stock: un aviso por persona, con enlace de baja que funciona, y no se reenvía en el reintento', async () => {
  const { db, rows } = d1();
  const env = pagesEnv(db);
  await alta().handler(pedido(env));
  await alta().handler(pedido(env, { email: 'otra@example.com' }));
  const tokens = Object.fromEntries(rows().map(row => [row.email, row.unsubscribe_token]));

  const mail = resend();
  const run = procesador(mail.fetchFn);
  const stillOut = await run(workerEnv(db), { items: [PAUSED] });
  assert.equal(stillOut.sent, 0, 'sin stock no se avisa');

  const first = await run(workerEnv(db), { items: [BACK] });
  assert.equal(first.sent, 2);
  assert.equal(mail.sent.length, 2);
  for (const message of mail.sent) {
    const [to] = message.body.to;
    const link = `${ORIGIN}/api/stock-waitlist-baja?t=${tokens[to]}`;
    assert.equal(message.body.to.length, 1);
    assert.ok(message.body.text.includes(link));
    assert.ok(message.body.html.includes(link));
    assert.deepEqual(message.body.headers, {
      'List-Unsubscribe': `<${link}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
  }
  assert.equal(new Set(mail.sent.map(message => message.idempotencia)).size, 2, 'una clave de idempotencia por fila');
  assert.ok(rows().every(row => row.status === 'notified' && row.customer_notification_status === 'sent'));

  const retry = await run(workerEnv(db), { items: [BACK] });
  assert.equal(retry.sent, 0);
  assert.equal(mail.sent.length, 2, 'la segunda corrida no manda nada');

  const done = await bajaRequest(env, tokens['lectora@example.com'], 'POST');
  assert.equal(done.status, 200);
  assert.deepEqual(rows().map(row => row.email), ['otra@example.com'], 'la baja del aviso borra el correo');
});

test('una fila anterior a la bandera recibe su token al mandarse el aviso', async () => {
  const { db, rows } = d1();
  await alta().handler(pedido(pagesEnv(db, { AVISO_AGOTADOS_BAJA: undefined })));
  assert.equal(rows()[0].unsubscribe_token, null);

  const mail = resend();
  await procesador(mail.fetchFn)(workerEnv(db), { items: [BACK] });
  const token = rows()[0].unsubscribe_token;
  assert.match(token, BAJA_TOKEN_RE);
  assert.ok(mail.sent[0].body.text.includes(`?t=${token}`));
});

test('falla el envío: el pedido de aviso no se pierde y sale una sola vez cuando el correo vuelve', async () => {
  const { db, rows } = d1();
  await alta().handler(pedido(pagesEnv(db)));
  const token = rows()[0].unsubscribe_token;

  const down = resend({ fail: true });
  const failed = await procesador(down.fetchFn)(workerEnv(db), { items: [BACK] });
  assert.equal(failed.sent, 0);
  assert.equal(failed.failed, 1);
  assert.equal(failed.status, 'partial');
  assert.equal(rows().length, 1);
  assert.equal(rows()[0].status, 'waiting');
  assert.equal(rows()[0].customer_notification_status, 'failed');
  assert.equal(rows()[0].unsubscribe_token, token, 'conserva el mismo enlace de baja');

  const up = resend();
  const run = procesador(up.fetchFn);
  assert.equal((await run(workerEnv(db), { items: [BACK] })).sent, 1);
  assert.equal((await run(workerEnv(db), { items: [BACK] })).sent, 0);
  assert.equal(up.sent.length, 1);
  assert.equal(up.sent[0].idempotencia, down.sent[0].idempotencia, 'el reintento usa la misma clave de idempotencia');
  assert.equal(rows()[0].status, 'notified');
});

test('tope por corrida: manda hasta AVISO_AGOTADOS_TOPE y deja el resto para la siguiente', async () => {
  const { db, rows } = d1();
  const env = pagesEnv(db);
  for (const name of ['a', 'b', 'c']) await alta().handler(pedido(env, { email: `${name}@example.com` }));

  const mail = resend();
  const run = procesador(mail.fetchFn);
  const first = await run(workerEnv(db, { AVISO_AGOTADOS_TOPE: '2' }), { items: [BACK] });
  assert.equal(first.sent, 2);
  assert.equal(first.deferred, 1);
  const second = await run(workerEnv(db, { AVISO_AGOTADOS_TOPE: '2' }), { items: [BACK] });
  assert.equal(second.sent, 1);
  assert.equal(mail.sent.length, 3);
  assert.equal(new Set(mail.sent.map(message => message.body.to[0])).size, 3, 'nadie recibe dos');
  assert.ok(rows().every(row => row.status === 'notified'));
});

test('bandera apagada en el Worker: el aviso sale como antes, sin enlace ni cabeceras ni token', async () => {
  const { db, rows, statements } = d1({ conBaja: false });
  await alta().handler(pedido(pagesEnv(db, { AVISO_AGOTADOS_BAJA: undefined })));
  statements.length = 0;

  const mail = resend();
  const result = await procesador(mail.fetchFn)(workerEnv(db, { AVISO_AGOTADOS_BAJA: undefined }), { items: [BACK] });
  assert.deepEqual(result, { status: 'ok', examined: 1, matched: 1, sent: 1, failed: 0, truncated: false });
  assert.deepEqual(Object.keys(mail.sent[0].body).sort(), ['from', 'html', 'subject', 'text', 'to']);
  assert.doesNotMatch(mail.sent[0].body.text, /baja/);
  assert.ok(statements.every(sql => !/unsubscribe_token/.test(sql)));
  assert.equal(rows()[0].status, 'notified');
});

test('el SQL nuevo queda fuera de migrations/ (mergear no cambia la base) y no toca pedidos', () => {
  for (const file of readdirSync(path.join(ROOT, 'migrations'))) {
    assert.doesNotMatch(read(`migrations/${file}`), /unsubscribe_token|stock_waitlist_rate/, file);
  }
  const sql = read(PARKED_SQL).replace(/^--.*$/gm, '');
  assert.match(sql, /ADD COLUMN unsubscribe_token TEXT;/);
  assert.doesNotMatch(sql, /\b(orders|order_items|order_events)\b/i);
  assert.doesNotMatch(sql, /DROP TABLE/i);
});
