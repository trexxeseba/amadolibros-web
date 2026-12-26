// Club Amado — los imprevistos: devoluciones, correcciones, doble clic y anulaciones.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  acreditarCompra, acreditarPedidosWeb, anularMovimiento, asegurarMiembro, estadoMiembro, miembroPorLlave,
  restablecerMovimiento, usarEnWhatsapp, usoEnPedidoStmt,
} from '../_shared/club-db.js';
import { mensajeWhatsappEnlace } from '../_shared/club-textos.js';
import { correr } from '../../scripts/club-amado/nocturno.mjs';
import { clubD1, insertarPedido } from './helpers/club-d1.js';

const NOW = new Date('2026-12-15T09:30:00.000Z');
const ANTES = new Date('2026-12-09T09:30:00.000Z');
const estado = async (db, id) => (await estadoMiembro(db, id, NOW)).estado;
const ENC = ['TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE', 'Método de pago', 'Banco/cuenta', 'TIPO DE COBRO', 'FECHA DE COBRO', 'MONTO COBRADO $'];
const venta = (titulo, fecha, monto, cel) => [titulo, fecha, monto, cel, 'Transferencia', 'BROU', 'TOTAL - pagó todo junto', fecha, monto];
const hojas = (...filas) => [{ titulo: 'Ventas DICIEMBRE 2026', filas: [['diciembre 2026'], ENC, ...filas] }];
const noche = (db, h, extra = {}) => correr({ db, hojas: h, now: NOW, log: () => {}, ...extra });

async function conUsoWeb(db) {
  insertarPedido(db, { id: 'w', email: 'ana@example.com', amaditos: 80 });
  const { id } = await asegurarMiembro(db, { tipo: 'email', valor: 'ana@example.com', origen: 'web', now: ANTES });
  await usoEnPedidoStmt(db, { miembroId: id, orderId: 'w', publicCode: 'W', monto: 80, baseUyu: 2000, at: '2026-12-10T11:00:00.000Z' }).run();
  return id;
}

test('lo usado en la web sigue descontado cuando el pedido se marca entregado', async () => {
  const db = clubD1();
  const id = await conUsoWeb(db);
  assert.equal((await estado(db, id)).saldo, 20);
  db.raw.prepare("UPDATE orders SET status = 'fulfilled' WHERE id = 'w'").run();
  assert.equal((await estado(db, id)).saldo, 20);
});

test('compra web devuelta: se va lo que sumó, vuelve lo que usó y no cuenta para el nivel', async () => {
  const db = clubD1();
  const id = await conUsoWeb(db);
  await acreditarPedidosWeb(db, { now: NOW });
  assert.equal((await estado(db, id)).saldo, 100 - 80 + 60);
  db.raw.prepare("UPDATE orders SET payment_status = 'refunded' WHERE id = 'w'").run();
  const e = await estado(db, id);
  assert.deepEqual([e.saldo, e.compras_12m_uyu], [100, 0]);
  // La próxima vuelve a ser su primera compra (3 %).
  assert.equal(await acreditarCompra(db, { miembroId: id, id: 'wsp:x', baseUyu: 1000, canal: 'whatsapp', fecha: NOW.toISOString(), now: NOW }), 30);
});

test('devolución después de haber gastado: el saldo nunca queda negativo', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '099123456', origen: 'panel', now: ANTES });
  await acreditarCompra(db, { miembroId: id, id: 'wsp:a', baseUyu: 10000, canal: 'whatsapp', fecha: ANTES.toISOString(), now: ANTES });
  await usarEnWhatsapp(db, { miembroId: id, montoPedido: 350, precioUyu: 2000, now: NOW });
  assert.equal(await anularMovimiento(db, { id: 'wsp:a', miembroId: id, now: NOW }), true);
  assert.equal((await estado(db, id)).saldo, 0);
});

test('un doble clic en Descontar descuenta una sola vez', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '099123456', origen: 'panel', now: ANTES });
  const pedido = { miembroId: id, montoPedido: 50, precioUyu: 2000, clave: 'c1', now: NOW };
  assert.equal((await usarEnWhatsapp(db, pedido)).ok, true);
  assert.equal((await usarEnWhatsapp(db, pedido)).repetido, true);
  assert.equal((await estado(db, id)).saldo, 50);
  assert.equal((await usarEnWhatsapp(db, { ...pedido, clave: 'c2' })).ok, true, 'otra venta sí descuenta');
});

test('anular y restablecer; lo de la web y lo de otra persona no se anula a mano', async () => {
  const db = clubD1();
  const { id } = await asegurarMiembro(db, { tipo: 'tel', valor: '099123456', origen: 'panel', now: ANTES });
  const uso = await usarEnWhatsapp(db, { miembroId: id, montoPedido: 50, precioUyu: 2000, now: NOW });
  assert.equal(await anularMovimiento(db, { id: uso.id, miembroId: 'otra', now: NOW }), false);
  assert.equal(await anularMovimiento(db, { id: uso.id, miembroId: id, now: NOW }), true);
  assert.equal(await anularMovimiento(db, { id: uso.id, miembroId: id, now: NOW }), false, 'dos veces no hace nada');
  assert.equal((await estado(db, id)).saldo, 100);
  assert.equal((await estadoMiembro(db, id, NOW)).movimientos.length, 2, 'la marca no se muestra como movimiento');
  assert.equal(await restablecerMovimiento(db, { id: uso.id, miembroId: id }), true);
  assert.equal((await estado(db, id)).saldo, 50);
  const web = await conUsoWeb(db);
  assert.equal(await anularMovimiento(db, { id: 'uso-web:w', miembroId: web, now: NOW }), false);
});

for (const [que, fila, tel] of [
  ['el monto', venta('Rayuela', '10/12/2026', '2.100', '099 000 011'), '099000011'],
  ['el título', venta('Rayuela (edición nueva) Cortázar', '10/12/2026', '2.100', '099 000 011'), '099000011'],
  ['la fecha', venta('Rayuela', '11/12/2026', '2.100', '099 000 011'), '099000011'],
  ['el celular', venta('Rayuela', '10/12/2026', '2.100', '099 000 020'), '099000020'],
]) {
  test(`si Gaby corrige ${que} en la planilla, la venta suma una sola vez`, async () => {
    const db = clubD1();
    await noche(db, hojas(venta('Rayuela', '10/12/2026', '2.000', '099 000 011')));
    const r = await noche(db, hojas(fila));
    assert.deepEqual([r.corregidas, r.ventas_acreditadas, r.sin_fila], [1, 1, 0]);
    const e = await estado(db, await miembroPorLlave(db, 'tel', tel));
    assert.deepEqual([e.saldo, e.compras_12m_uyu], [100 + 63, 2100], 'sigue siendo la primera compra: 3 %');
    const otra = await noche(db, hojas(fila));
    assert.deepEqual([otra.corregidas, otra.ventas_acreditadas], [0, 0]);
  });
}

test('una venta nueva del mismo cliente no se confunde con una corrección', async () => {
  const db = clubD1();
  const rayuela = venta('Rayuela', '10/12/2026', '2.000', '099 000 011');
  await noche(db, hojas(rayuela));
  const r = await noche(db, hojas(rayuela, venta('Ficciones', '10/12/2026', '1.000', '099 000 011')));
  assert.deepEqual([r.corregidas, r.ventas_acreditadas], [0, 1]);
  assert.equal((await estado(db, await miembroPorLlave(db, 'tel', '099000011'))).saldo, 100 + 60 + 50);
});

test('una fila borrada va a revisión: no se quita nada sin que lo decida el equipo', async () => {
  const db = clubD1();
  const queda = venta('Ficciones', '10/12/2026', '1.000', '099 222 333');
  await noche(db, hojas(venta('Rayuela', '10/12/2026', '2.000', '099 000 011'), queda));
  const r = await noche(db, hojas(queda));
  assert.equal(r.sin_fila, 1);
  const fila = db.raw.prepare("SELECT * FROM club_revision WHERE id LIKE 'sinfila:%'").get();
  assert.equal(fila.titulo, 'Rayuela');
  assert.equal((await estado(db, await miembroPorLlave(db, 'tel', '099000011'))).saldo, 160);
});

test('si la planilla se lee vacía o le faltan muchas filas, no se corrige nada', async () => {
  const db = clubD1();
  const filas = Array.from({ length: 10 }, (_, i) => venta(`Libro ${i}`, '10/12/2026', '1.000', `099 106 30${i}`));
  await noche(db, hojas(...filas));
  for (const h of [[], hojas(filas[0])]) {
    const r = await noche(db, h);
    assert.deepEqual([r.corregidas, r.sin_fila], [0, 0]);
  }
  assert.equal(db.raw.prepare("SELECT COUNT(*) n FROM club_movimientos WHERE id LIKE 'anula:%'").get().n, 0);
});

test('el mensaje de WhatsApp ofrece las dos formas de usarlos', () => {
  const t = mensajeWhatsappEnlace({ nombre: 'Martín Pérez', url: 'https://x/mi-cuenta?t=1', saldo: 350 });
  assert.match(t, /^Hola Martín/);
  assert.match(t, /1\. Por acá/);
  assert.match(t, /2\. Desde tu cuenta/);
  assert.match(t, /350 amaditos/);
});
