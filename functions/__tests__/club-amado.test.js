import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BIENVENIDA, UMBRAL_COLECCIONISTA_UYU, amaditosPorCompra, esCumpleHoy, estadoCuenta, normalizarCumple,
  normalizarEmail, normalizarTelefono, usoMaximo, venceDe,
} from '../_shared/club-logic.js';
import {
  acreditarCompra, acreditarCumples, acreditarPedidosWeb, asegurarMiembro, estadoMiembro, fusionarMiembros,
  miembroPorLlave, usarEnWhatsapp, usoEnPedidoStmt,
} from '../_shared/club-db.js';
import { clubD1, insertarPedido } from './helpers/club-d1.js';
import { createClubPanel } from '../panel/club.js';
import { createSessionToken, deriveSessionSecret, sessionCookieHeader } from '../_shared/panel-auth.js';

const NOW = new Date('2026-12-15T12:00:00.000Z');

// ── Lógica pura ──────────────────────────────────────────────────────────────

test('celulares de la planilla quedan iguales aunque estén escritos distinto', () => {
  for (const v of ['094 197 233', '094197233', '+598 94 197 233', '59894197233', '94197233', '00598 94197233']) {
    assert.equal(normalizarTelefono(v), '094197233', v);
  }
  assert.equal(normalizarTelefono('2410 1234'), '24101234');
  assert.equal(normalizarTelefono('024 1283'), null, 'un número incompleto no se adivina');
  assert.equal(normalizarTelefono(''), null);
});

test('correo y cumpleaños se normalizan o se rechazan', () => {
  assert.equal(normalizarEmail('  Ana@Example.COM '), 'ana@example.com');
  assert.equal(normalizarEmail('sin-arroba'), null);
  assert.equal(normalizarCumple('7/3'), '03-07', 'se escribe día/mes y se guarda mes-día');
  assert.equal(normalizarCumple('29-02'), '02-29');
  assert.equal(normalizarCumple('31-04'), null);
  assert.equal(normalizarCumple('13'), null);
});

test('3 % la primera compra, 5 % desde la segunda, siempre hacia abajo', () => {
  assert.equal(amaditosPorCompra(1500, 0), 45);
  assert.equal(amaditosPorCompra(1500, 1), 75);
  assert.equal(amaditosPorCompra(1999, 0), 59);
  assert.equal(amaditosPorCompra(-10, 3), 0);
});

test('en una compra se usa hasta el 25 % de los libros y nunca más que el saldo', () => {
  assert.equal(usoMaximo(500, 1000), 250);
  assert.equal(usoMaximo(100, 1000), 100);
  assert.equal(usoMaximo(0, 1000), 0);
});

test('saldo, vencimientos y nivel', () => {
  const movs = [
    { tipo: 'bienvenida', monto: 100, fecha: '2025-12-01T00:00:00.000Z', vence_at: venceDe('2025-12-01T00:00:00.000Z') },
    { tipo: 'compra', monto: 60, base_uyu: 2000, fecha: '2026-06-01T00:00:00.000Z', vence_at: venceDe('2026-06-01T00:00:00.000Z') },
    // Se usan 70: primero los 100 de bienvenida, que vencen antes.
    { tipo: 'uso', monto: -70, fecha: '2026-07-01T00:00:00.000Z' },
    // Un uso de un pedido web vencido no descuenta.
    { tipo: 'uso', monto: -40, fecha: '2026-08-01T00:00:00.000Z', cuenta: false },
  ];
  const e = estadoCuenta(movs, NOW);
  assert.equal(e.saldo, 60, 'los 30 que quedaban de la bienvenida vencieron el 1/12; quedan los 60 de la compra');
  assert.deepEqual(e.por_vencer, [], 'la compra vence en junio: todavía no se avisa');
  assert.equal(e.nivel, 'lector');
  assert.equal(e.compras_12m_uyu, 2000);
  assert.equal(e.falta_para_coleccionista, UMBRAL_COLECCIONISTA_UYU - 2000);
});

test('lo que sobra de un crédito vencido se pierde y lo que vence pronto se avisa', () => {
  const movs = [
    { tipo: 'bienvenida', monto: 100, fecha: '2025-12-10T00:00:00.000Z', vence_at: '2026-12-10T00:00:00.000Z' },
    { tipo: 'compra', monto: 50, base_uyu: 1000, fecha: '2026-01-20T00:00:00.000Z', vence_at: '2027-01-20T00:00:00.000Z' },
  ];
  const e = estadoCuenta(movs, NOW);
  assert.equal(e.saldo, 50);
  assert.deepEqual(e.por_vencer, [{ dia: '2027-01-20', vence_at: '2027-01-20T00:00:00.000Z', monto: 50 }]);
});

test('Coleccionista desde el umbral de compras de 12 meses', () => {
  const e = estadoCuenta([{ tipo: 'compra', monto: 10, base_uyu: UMBRAL_COLECCIONISTA_UYU, fecha: '2026-11-01T00:00:00.000Z', vence_at: '2027-11-01T00:00:00.000Z' }], NOW);
  assert.equal(e.nivel, 'coleccionista');
  assert.equal(e.nivel_nombre, 'Coleccionista');
  assert.equal(e.falta_para_coleccionista, 0);
});

test('cumpleaños: el 29/2 se festeja el 28 en años no bisiestos', () => {
  assert.equal(esCumpleHoy('03-07', '2027-03-07'), true);
  assert.equal(esCumpleHoy('02-29', '2027-02-28'), true);
  assert.equal(esCumpleHoy('02-29', '2028-02-28'), false);
  assert.equal(esCumpleHoy('02-29', '2028-02-29'), true);
});

// ── Base ─────────────────────────────────────────────────────────────────────

test('al entrar al club se crea la ficha con 100 de bienvenida, una sola vez', async () => {
  const db = clubD1();
  const a = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'planilla', now: NOW });
  const b = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'planilla', now: NOW });
  assert.equal(a.nuevo, true);
  assert.equal(b.nuevo, false);
  assert.equal(a.id, b.id);
  const { estado } = await estadoMiembro(db, a.id, NOW);
  assert.equal(estado.saldo, BIENVENIDA);
});

test('una compra se acredita una sola vez aunque se repita la corrida', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'planilla', now: NOW });
  const base = { miembroId: id, baseUyu: 2000, canal: 'whatsapp', fecha: '2026-12-10T12:00:00.000Z', now: NOW };
  assert.equal(await acreditarCompra(db, { ...base, id: 'wsp:x:1' }), 60);
  assert.equal(await acreditarCompra(db, { ...base, id: 'wsp:x:1' }), 0);
  assert.equal(await acreditarCompra(db, { ...base, id: 'wsp:x:2' }), 100, 'la segunda compra ya va al 5 %');
  const { estado } = await estadoMiembro(db, id, NOW);
  assert.equal(estado.saldo, 100 + 60 + 100);
});

test('los pedidos web pagados suman por correo, sin el envío, y sólo desde que arrancó el club', async () => {
  const db = clubD1();
  insertarPedido(db, { id: 'viejo', paidAt: '2026-11-20T12:00:00.000Z' });
  insertarPedido(db, { id: 'nuevo', total: 2000, envio: 250, paidAt: '2026-12-10T12:00:00.000Z' });
  insertarPedido(db, { id: 'abierto', status: 'open', paymentStatus: 'not_started' });
  const r1 = await acreditarPedidosWeb(db, { now: NOW });
  const r2 = await acreditarPedidosWeb(db, { now: NOW });
  assert.deepEqual(r1, { acreditados: 1, amaditos: 60 });
  assert.deepEqual(r2, { acreditados: 0, amaditos: 0 });
  const id = await miembroPorLlave(db, 'email', 'ana@example.com');
  const { estado } = await estadoMiembro(db, id, NOW);
  assert.equal(estado.saldo, 160);
});

test('el uso en un pedido web descuenta mientras el pedido corre y vuelve si el pedido vence', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'email', valor: 'ana@example.com', origen: 'registro', now: NOW });
  const orderId = insertarPedido(db, { status: 'open', paymentStatus: 'not_started', expiresAt: '2026-12-15T12:30:00.000Z', amaditos: 40, miembro: id });
  await db.batch([usoEnPedidoStmt(db, { miembroId: id, orderId, publicCode: 'AL-1', monto: 40, baseUyu: 2000, at: NOW.toISOString() })]);
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 60);
  const despues = new Date('2026-12-15T13:00:00.000Z');
  assert.equal((await estadoMiembro(db, id, despues)).estado.saldo, 100, 'el pedido venció sin pagarse');
  db.raw.prepare("UPDATE orders SET status = 'paid', payment_status = 'approved' WHERE id = ?").run(orderId);
  assert.equal((await estadoMiembro(db, id, despues)).estado.saldo, 60, 'se pagó: el uso vuelve a contar');
});

test('canje por WhatsApp: tope del 25 % del precio y del saldo', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'panel', now: NOW });
  const r = await usarEnWhatsapp(db, { miembroId: id, montoPedido: 100, precioUyu: 300, libro: 'Libro', creadoPor: 'Gaby', now: NOW });
  assert.deepEqual([r.ok, r.monto, r.recortado], [true, 75, true]);
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 25);
  const sinSaldo = await usarEnWhatsapp(db, { miembroId: id, montoPedido: 100, precioUyu: 50, libro: 'Otro', now: NOW });
  assert.equal(sinSaldo.ok, true);
  assert.equal(sinSaldo.monto, 12);
});

test('al fusionar dos fichas de la misma persona se suman los movimientos sin duplicar la bienvenida', async () => {
  const db = clubD1();
  const tel = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'planilla', now: NOW });
  const mail = await asegurarMiembro(db, { tipo: 'email', valor: 'ana@example.com', origen: 'registro', now: NOW });
  await acreditarCompra(db, { miembroId: tel.id, id: 'wsp:a:1', baseUyu: 2000, canal: 'whatsapp', fecha: '2026-12-10T12:00:00.000Z', now: NOW });
  await fusionarMiembros(db, { deId: tel.id, aId: mail.id });
  assert.equal(await miembroPorLlave(db, 'tel', '094197233'), mail.id);
  const { estado } = await estadoMiembro(db, mail.id, NOW);
  assert.equal(estado.saldo, 100 + 60);
});

test('regalo de cumpleaños una vez por año', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'panel', now: NOW });
  db.raw.prepare("UPDATE club_miembros SET cumple = '12-15' WHERE id = ?").run(id);
  assert.deepEqual(await acreditarCumples(db, { now: NOW }), { regalados: 1 });
  assert.deepEqual(await acreditarCumples(db, { now: NOW }), { regalados: 0 });
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 200);
});

// ── Panel ────────────────────────────────────────────────────────────────────

const PANEL_ENV = { APP_ENV: 'production', PANEL_PASSWORD: 'una-clave-larga-de-prueba' };
async function panel(db, campos) {
  const cookie = sessionCookieHeader(await createSessionToken(await deriveSessionSecret(PANEL_ENV.PANEL_PASSWORD))).split(';')[0];
  const init = campos
    ? { method: 'POST', headers: { Cookie: cookie, Origin: 'https://www.amadolibros.com' }, body: new URLSearchParams(campos) }
    : { headers: { Cookie: cookie } };
  const res = await createClubPanel({ getNow: () => NOW })({ request: new Request('https://www.amadolibros.com/panel/club', init), env: { ...PANEL_ENV, ORDERS_DB: db } });
  return { status: res.status, html: await res.text() };
}

test('panel: sin sesión manda al login', async () => {
  const res = await createClubPanel()({ request: new Request('https://www.amadolibros.com/panel/club'), env: { ...PANEL_ENV, ORDERS_DB: clubD1() } });
  assert.equal(res.status, 303);
  assert.equal(res.headers.get('location'), 'https://www.amadolibros.com/panel?ir=club');
});

test('panel: con la contraseña ofrece registrar el equipo; con la huella ya no', async () => {
  const db = clubD1();
  assert.match((await panel(db)).html, /id="registrar-hello"/);
  const token = await createSessionToken(await deriveSessionSecret(PANEL_ENV.PANEL_PASSWORD), { ttlSeconds: 30 * 24 * 3600 });
  const res = await createClubPanel()({ request: new Request('https://www.amadolibros.com/panel/club', { headers: { Cookie: `amado_panel_session=${token}` } }), env: { ...PANEL_ENV, ORDERS_DB: db } });
  assert.doesNotMatch(await res.text(), /id="registrar-hello"/);
});

test('panel: Gaby suma a un cliente, genera el enlace y descuenta en una venta', async () => {
  const db = clubD1();
  const buscar = await panel(db, { accion: 'buscar', quien: '094 197 233' });
  assert.match(buscar.html, /todavía no está en el club/);
  const enlace = await panel(db, { accion: 'enlace', quien: '094197233' });
  assert.match(enlace.html, /Enlace listo/);
  assert.match(enlace.html, /https:\/\/wa\.me\/59894197233\?text=/);
  assert.match(enlace.html, /\/mi-cuenta\?t=[A-Za-z0-9_-]{43}/);
  const usar = await panel(db, { accion: 'usar', quien: '094197233', precio: '200', monto: '100', libro: 'Rayuela' });
  assert.match(usar.html, /se descontaron 50 amaditos/);
  assert.match(usar.html, /Mandarle el precio final por WhatsApp/);
  assert.match(decodeURIComponent(usar.html.match(/wa\.me\/59894197233\?text=([^"]+)/)[1]), /«Rayuela» te queda en \$150\.\s+Te quedan 50 amaditos/);
  assert.match(usar.html, /anotá \$150 en MONTO COBRADO/);
  const id = await miembroPorLlave(db, 'tel', '094197233');
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 50);
});

test('panel: anular un descuento, restablecerlo y el mismo formulario enviado dos veces', async () => {
  const db = clubD1();
  await panel(db, { accion: 'sumar', quien: '094197233' });
  const clave = '11111111-2222-4333-8444-555555555555';
  const campos = { accion: 'usar', quien: '094197233', precio: '2000', monto: '40', libro: 'Rayuela', clave };
  await panel(db, campos);
  assert.match((await panel(db, campos)).html, /ya estaba hecho/);
  const id = await miembroPorLlave(db, 'tel', '094197233');
  const saldo = async () => (await estadoMiembro(db, id, NOW)).estado.saldo;
  assert.equal(await saldo(), 60);
  const anulado = await panel(db, { accion: 'anular', quien: '094197233', mov: `uso-wsp:${clave}` });
  assert.match(anulado.html, /Anulado\./);
  assert.match(anulado.html, /Restablecer/);
  assert.equal(await saldo(), 100);
  await panel(db, { accion: 'restablecer', quien: '094197233', mov: `uso-wsp:${clave}` });
  assert.equal(await saldo(), 60);
});

test('panel: una venta borrada de la planilla se anula o se deja desde la revisión', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '094197233', origen: 'planilla', now: NOW });
  await acreditarCompra(db, { miembroId: id, id: 'wsp:k:1', baseUyu: 2000, canal: 'whatsapp', fecha: NOW.toISOString(), now: NOW });
  db.raw.prepare("INSERT INTO club_revision (id, hoja, fila, titulo, fecha, monto_uyu, telefono, motivo, creado_at) VALUES ('sinfila:wsp:k:1','Ya no está en la planilla',0,'Rayuela','2026-12-10',2000,NULL,'x','2026-12-11T00:00:00Z')").run();
  assert.match((await panel(db)).html, /Dejarla/);
  assert.match((await panel(db, { accion: 'rev-descartar', id: 'sinfila:wsp:k:1' })).html, /Venta anulada/);
  assert.equal((await estadoMiembro(db, id, NOW)).estado.saldo, 100);
});

test('panel: filas de la planilla para revisar se acreditan o descartan una vez', async () => {
  const db = clubD1();
  db.raw.prepare("INSERT INTO club_revision (id, hoja, fila, titulo, fecha, monto_uyu, telefono, motivo, creado_at) VALUES ('rev:abc:2','Ventas DICIEMBRE 2026',5,'Rayuela','2026-12-10',2000,'094 197 233','Parece repetida','2026-12-11T00:00:00Z')").run();
  const r = await panel(db, { accion: 'rev-acreditar', id: 'rev:abc:2' });
  assert.match(r.html, /Acreditada: \+60 amaditos/);
  const otra = await panel(db, { accion: 'rev-acreditar', id: 'rev:abc:2' });
  assert.match(otra.html, /ya estaba resuelta/);
});
