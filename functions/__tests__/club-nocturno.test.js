import assert from 'node:assert/strict';
import test from 'node:test';

import { correr, leerPlanillaOSeguir } from '../../scripts/club-amado/nocturno.mjs';
import { estadoMiembro, miembroPorLlave } from '../_shared/club-db.js';
import { clubD1, insertarPedido } from './helpers/club-d1.js';

const NOW = new Date('2026-12-15T09:30:00.000Z');
const ENC = ['TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE', 'Método de pago', 'Banco/cuenta', 'TIPO DE COBRO', 'FECHA DE COBRO', 'MONTO COBRADO $'];
const HOJAS = [
  { titulo: 'Ventas OCTUBRE 2026', filas: [['octubre 2026'], ['TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE'], ['Viejo', '1/10/2026', '$1.330', '099 106 377']] },
  { titulo: 'Ventas DICIEMBRE 2026', filas: [['diciembre 2026'], ENC,
    ['Rayuela', '10/12/2026', '$2.000', '099 106 377', 'Transferencia', 'BROU', 'TOTAL - pagó todo junto', '10/12/2026', '2.000'],
    ['Sin cel', '11/12/2026', '$1.000', '024 1283', 'Transferencia', 'BROU', 'TOTAL - pagó todo junto', '11/12/2026', '1.000'],
  ] },
];

test('la corrida nocturna acredita, deja lo dudoso para revisar y da la bienvenida, sin duplicar', async () => {
  const db = clubD1();
  insertarPedido(db, { id: 'web1', email: 'web@example.com', paidAt: '2026-12-12T12:00:00.000Z' });
  insertarPedido(db, { id: 'viejo', email: 'vieja@example.com', paidAt: '2026-10-12T12:00:00.000Z' });
  const log = () => {};
  const r1 = await correr({ db, hojas: HOJAS, now: NOW, log });
  const r2 = await correr({ db, hojas: HOJAS, now: NOW, log });
  assert.equal(r1.ventas_acreditadas, 1);
  assert.equal(r1.para_revisar, 1);
  assert.deepEqual(r1.web, { acreditados: 1, amaditos: 60 });
  assert.equal(r1.bienvenidas, 1, 'la clienta web de octubre recibe bienvenida; los demás ya entraron al acreditar');
  assert.deepEqual([r2.ventas_acreditadas, r2.para_revisar, r2.bienvenidas], [0, 0, 0]);
  assert.deepEqual(r2.web, { acreditados: 0, amaditos: 0 });

  const tel = await miembroPorLlave(db, 'tel', '099106377');
  assert.equal((await estadoMiembro(db, tel, NOW)).estado.saldo, 100 + 60);
  const vieja = await miembroPorLlave(db, 'email', 'vieja@example.com');
  assert.equal((await estadoMiembro(db, vieja, NOW)).estado.saldo, 100);

  // Las compras de antes del club cuentan para el nivel, sin dar amaditos.
  assert.equal(r1.historial_nuevo, 2, 'la venta de octubre por WhatsApp y el pedido web de octubre');
  assert.equal(r2.historial_nuevo, 0);
  const e = (await estadoMiembro(db, tel, NOW)).estado;
  assert.equal(e.compras_12m_uyu, 1330 + 2000);
  assert.equal(e.saldo, 160, 'el historial no suma amaditos');
  assert.equal((await estadoMiembro(db, tel, NOW)).movimientos.some(m => m.tipo === 'historial'), false, 'no se muestra como movimiento');
});

test('en modo prueba no escribe nada', async () => {
  const db = clubD1();
  const r = await correr({ db, hojas: HOJAS, now: NOW, dryRun: true, log: () => {} });
  assert.equal(r.ventas_acreditadas, 1);
  assert.equal(db.raw.prepare('SELECT COUNT(*) n FROM club_miembros').get().n, 0);
});

test('si la planilla no se puede leer, la web y las bienvenidas se acreditan igual', async () => {
  const db = clubD1();
  insertarPedido(db, { id: 'web1', email: 'web@example.com', paidAt: '2026-12-12T12:00:00.000Z' });
  const { hojas, errorPlanilla } = await leerPlanillaOSeguir(async () => { throw new Error('403'); });
  assert.equal(errorPlanilla, '403');
  const r = await correr({ db, hojas, now: NOW, log: () => {} });
  assert.deepEqual(r.web, { acreditados: 1, amaditos: 60 });
  assert.equal(r.ventas_acreditadas, 0);
});
