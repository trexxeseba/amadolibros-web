import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

import { onRequest, renderList } from '../panel/busquedas.js';
import { createSessionToken, deriveSessionSecret } from '../_shared/panel-auth.js';
import { buildPendingEmail, SQL } from '../../scripts/ops/busquedas-pendientes.mjs';
import { responseDeadline, deadlineLabel } from '../../shared/book-request-deadline.js';

const ID = '11111111-2222-4333-8444-555555555555';

function database() {
    const db = new DatabaseSync(':memory:');
    for (const file of ['0016_book_requests', '0023_book_request_contacts', '0027_book_request_contact_name']) {
        db.exec(readFileSync(`migrations/${file}.sql`, 'utf8'));
    }
    db.prepare("INSERT INTO book_requests (id, public_code, request_type, query, status, created_at) VALUES (?, 'PL-1', 'exacto', 'Libro <A>', 'received', '2026-12-14T15:00:00.000Z')").run(ID);
    db.prepare("INSERT INTO book_request_contacts (request_id, contact_type, contact_value, contact_name, created_at) VALUES (?, 'whatsapp', '099 123 456', 'Marta', '2026-12-14T15:00:00.000Z')").run(ID);
    const d1 = {
        prepare: sql => ({ bind: (...args) => ({
            run: async () => db.prepare(sql).run(...args),
            all: async () => ({ results: db.prepare(sql).all(...args) }),
        }) }),
    };
    return { raw: db, d1, status: () => db.prepare('SELECT status FROM book_requests').get().status };
}

const PASSWORD = 'clave-de-prueba';
async function call(db, { method = 'GET', form, session = true, origin } = {}) {
    const headers = new Headers();
    if (session) headers.set('cookie', `amado_panel_session=${await createSessionToken(await deriveSessionSecret(PASSWORD))}`);
    if (origin) headers.set('Origin', origin);
    return onRequest({
        request: new Request('https://www.amadolibros.com/panel/busquedas', { method, headers, body: form ? new URLSearchParams(form) : undefined }),
        env: { ORDERS_DB: db.d1, PANEL_PASSWORD: PASSWORD },
    });
}

test('plazo: 24 horas de lunes a jueves y 72 desde el viernes, en hora de Montevideo', () => {
    assert.equal(responseDeadline('2026-12-14T15:00:00.000Z').toISOString(), '2026-12-15T15:00:00.000Z');
    assert.equal(responseDeadline('2026-12-18T15:00:00.000Z').toISOString(), '2026-12-21T15:00:00.000Z');
    // Jueves 23:00 en Montevideo ya es viernes en UTC: sigue siendo de 24 horas.
    assert.equal(responseDeadline('2026-12-18T02:00:00.000Z').toISOString(), '2026-12-19T02:00:00.000Z');
    assert.deepEqual(deadlineLabel('2026-12-14T15:00:00.000Z', new Date('2026-12-16T12:00:00.000Z')), { overdue: true, text: 'Vencida desde ayer' });
    assert.equal(deadlineLabel('2026-12-14T15:00:00.000Z', new Date('2026-12-15T12:00:00.000Z')).text, 'Vence hoy a las 12:00');
});

test('el correo resume los pendientes y lleva a la página, sin teléfonos', () => {
    const db = database();
    const mail = buildPendingEmail(db.raw.prepare(SQL).all(), new Date('2026-12-16T12:00:00.000Z'));
    assert.equal(mail.subject, 'Búsquedas sin responder: 1 (1 vencida)');
    assert.ok(mail.html.includes('https://www.amadolibros.com/panel/busquedas'));
    assert.match(mail.html, /Libro &lt;A&gt;/);
    assert.doesNotMatch(mail.html + mail.text, /099 123 456/);
});

test('sin sesión del panel no se ve ni se cambia nada', async () => {
    const db = database();
    const view = await call(db, { session: false });
    assert.equal(view.status, 401);
    assert.doesNotMatch(await view.text(), /Marta|099 123 456/);
    await call(db, { method: 'POST', session: false, form: { id: ID, accion: 'respondida' } });
    assert.equal(db.status(), 'received');
    const foreign = await call(db, { method: 'POST', origin: 'https://otro.example', form: { id: ID, accion: 'respondida' } });
    assert.equal(foreign.status, 403);
    assert.equal(db.status(), 'received');
});

test('la página muestra cada pedido con sus botones y permite marcarlo y reabrirlo', async () => {
    const db = database();
    const html = await (await call(db)).text();
    for (const expected of [/Marta/, /wa\.me\/59899123456\?text=Hola%20Marta/, /Ya la respondí/, /La estoy buscando/, /Libro &lt;A&gt;/]) assert.match(html, expected);

    assert.equal((await call(db, { method: 'POST', form: { id: ID, accion: 'buscando' } })).status, 303);
    assert.equal(db.status(), 'in_progress');
    await call(db, { method: 'POST', form: { id: ID, accion: 'respondida' } });
    assert.equal(db.status(), 'answered');
    assert.equal(db.raw.prepare(SQL).all().length, 0);
    await call(db, { method: 'POST', form: { id: ID, accion: 'reabrir' } });
    assert.equal(db.status(), 'received');
    await call(db, { method: 'POST', form: { id: ID, accion: 'borrar' } });
    assert.equal(db.status(), 'received');
});

test('los pedidos anteriores al lanzamiento quedan aparte y no cuentan como pendientes', () => {
    const html = renderList([{ id: 'a', public_code: 'PL-0', query: 'Viejo', status: 'received', created_at: '2026-11-01T12:00:00.000Z' }]);
    assert.match(html, /0 por responder/);
    assert.match(html, /Anteriores sin marcar \(1\)/);
});
