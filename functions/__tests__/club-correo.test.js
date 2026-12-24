import assert from 'node:assert/strict';
import test from 'node:test';

import { acreditarCompra, asegurarMiembro, estadoMiembro, miembroPorLlave } from '../_shared/club-db.js';
import { normalizarCodigo } from '../_shared/club-enlaces.js';
import { abrirSesionClub } from '../_shared/club-sesion.js';
import { crearCorreoHandler, crearEntrarHandler } from '../api/_club_handler.js';
import { clubD1, insertarPedido } from './helpers/club-d1.js';

const NOW = new Date('2026-12-17T12:00:00.000Z');
const EMAIL = 'ana@example.com';

async function armar({ tel = '099000015', db = clubD1() } = {}) {
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: tel, origen: 'planilla', now: NOW });
  const cookie = (await abrirSesionClub(db, { miembroId: id, via: 'whatsapp', now: NOW })).split(';')[0];
  const mails = [];
  const fetchFn = async (_url, init) => { mails.push(JSON.parse(init.body)); return new Response('{}'); };
  const pedir = async (body, { now = NOW, conSesion = true, handler = crearCorreoHandler } = {}) => {
    const res = await handler({ getNow: () => now, fetchFn })({
      request: new Request('https://www.amadolibros.com/api/club/correo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://www.amadolibros.com', ...(conSesion ? { Cookie: cookie } : {}) },
        body: JSON.stringify(body),
      }),
      env: { ORDERS_DB: db, RESEND_API_KEY: 'x', SALES_NOTIFICATION_FROM: 'Amado <a@example.com>' },
    });
    return { status: res.status, ...(await res.json()) };
  };
  const codigo = () => mails.at(-1).text.match(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/m)[0];
  return { db, id, mails, pedir, codigo };
}

test('el código se acepta como la persona lo escriba', () => {
  assert.equal(normalizarCodigo(' abcd-2345 '), 'ABCD2345');
  assert.equal(normalizarCodigo('ABCD234'), null);
  assert.equal(normalizarCodigo('ABCD-2340'), null, 'el 0 no se usa');
  assert.equal(normalizarCodigo(null), null);
});

test('un cliente de WhatsApp suma su correo y conserva saldo y compras', async () => {
  const c = await armar();
  await acreditarCompra(c.db, { miembroId: c.id, id: 'wsp:a:1', baseUyu: 2000, canal: 'whatsapp', fecha: NOW.toISOString(), now: NOW });
  assert.equal((await c.pedir({ email: ' Ana@Example.com ' })).ok, true);
  assert.deepEqual(c.mails[0].to, [EMAIL]);
  assert.equal(await miembroPorLlave(c.db, 'email', EMAIL), null, 'pedir el código todavía no suma nada');
  const r = await c.pedir({ email: EMAIL, codigo: c.codigo().toLowerCase() });
  assert.equal(r.ok, true);
  assert.equal(r.cuenta.saldo, 160, 'una sola bienvenida');
  assert.deepEqual(r.cuenta.contactos.map(x => x.tipo).sort(), ['email', 'tel']);
  assert.equal(await miembroPorLlave(c.db, 'email', EMAIL), c.id);
});

test('si el correo ya tenía cuenta, queda todo junto y suman sus compras web', async () => {
  const c = await armar();
  const otra = await asegurarMiembro(c.db, { tipo: 'email', valor: EMAIL, origen: 'registro', now: NOW });
  insertarPedido(c.db, { total: 2000 });
  await c.pedir({ email: EMAIL });
  const r = await c.pedir({ email: EMAIL, codigo: c.codigo() });
  assert.equal(r.cuenta.saldo, 160);
  assert.notEqual(otra.id, c.id);
  assert.equal((await estadoMiembro(c.db, c.id, NOW)).llaves.length, 2);
});

test('el código no sirve en otra cuenta, con otro correo, vencido ni dos veces', async () => {
  const c = await armar();
  await c.pedir({ email: EMAIL });
  const codigo = c.codigo();
  const ajena = await armar({ tel: '099123456', db: c.db });
  assert.equal((await ajena.pedir({ email: EMAIL, codigo })).status, 400);
  assert.equal((await c.pedir({ email: 'otra@example.com', codigo })).status, 400);
  assert.equal((await c.pedir({ email: EMAIL, codigo: '' })).status, 400);
  assert.equal((await c.pedir({ email: EMAIL, codigo }, { now: new Date(NOW.getTime() + 31 * 60_000) })).status, 400);
  assert.equal((await c.pedir({ t: codigo }, { handler: crearEntrarHandler })).status, 410, 'no abre sesiones');
  assert.equal((await c.pedir({ email: EMAIL, codigo })).ok, true);
  assert.equal((await c.pedir({ email: EMAIL, codigo })).status, 409, 'la cuenta ya tiene correo');
});

test('sin sesión no se manda nada y se respeta el límite de correos', async () => {
  const c = await armar();
  assert.equal((await c.pedir({ email: EMAIL }, { conSesion: false })).status, 401);
  assert.equal(c.mails.length, 0);
  for (let i = 0; i < 3; i++) assert.equal((await c.pedir({ email: EMAIL })).ok, true);
  assert.equal((await c.pedir({ email: EMAIL })).status, 429);
  assert.equal(c.mails.length, 3);
});
