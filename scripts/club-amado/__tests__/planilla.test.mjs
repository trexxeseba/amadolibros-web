import assert from 'node:assert/strict';
import test from 'node:test';

import { analizarPlanilla, celularesDeHoja, esDeLaWeb, fechaDe, mesDeHoja, montoDe } from '../planilla.mjs';

const ENC = ['TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE', 'Método de pago', 'Banco/cuenta', 'TIPO DE COBRO', 'FECHA DE COBRO', 'MONTO COBRADO $', 'QUIEN ANOTO'];
const fila = (titulo, fecha, monto, cel, tipo = 'TOTAL - pagó todo junto') => [titulo, fecha, monto, cel, 'Transferencia', 'BROU', tipo, fecha, monto.replace('$', ''), 'Gaby'];

test('lee mes, fecha y monto como los escribe Gaby', () => {
  assert.deepEqual(mesDeHoja('Ventas DICIEMBRE 2026'), { anio: 2026, mes: 12 });
  assert.deepEqual(mesDeHoja('Vents SETIEMBRE 2026'), { anio: 2026, mes: 9 });
  assert.equal(mesDeHoja('Hoja 18'), null);
  assert.equal(fechaDe('5/11/2026'), '2026-11-05');
  assert.equal(montoDe('$1.620'), 1620);
  assert.equal(montoDe(''), null);
  assert.equal(esDeLaWeb('Química orgánica volumen 2 (WEB)'), true);
  assert.equal(esDeLaWeb('Esperame en el arcoiris  (de la web)'), true);
  assert.equal(esDeLaWeb('Weber, la ética protestante'), false);
});

test('acredita totales, junta seña con saldo, saltea la web y manda lo dudoso a revisión', () => {
  const hojas = [{
    titulo: 'Ventas DICIEMBRE 2026',
    filas: [
      ['diciembre 2026'],
      ENC,
      fila('Biblia de las Américas', '4/12/2026', '$1.950', '094 197 233'),
      fila('El libro de la química (WEB)', '5/12/2026', '$1.850', '091048934'),
      fila('Sanación pránica', '6/12/2026', '$804', '092563611', 'SEÑA - pagó una parte, falta saldo'),
      fila('Sanación pránica', '9/12/2026', '$900', '092 563 611', 'SALDO - pagó lo que faltaba'),
      fila('Confesiones de un chef', '10/12/2026', '$2.250', '024 1283'),
      fila('La mia storia', '10/12/2026', '$750', '099 664 611', 'SEÑA - pagó una parte, falta saldo'),
      fila('Rayuela', '11/12/2026', '$1.500', '099 111 222'),
      fila('Rayuela', '11/12/2026', '$1.500', '099111222'),
      fila('Viejo', '30/11/2026', '$999', '099 333 444'),
      ['VENTAS DICIEMBRE WSP', '', '$194.508'],
    ],
  }];
  const r = analizarPlanilla(hojas, { desde: '2026-12-03' });
  assert.deepEqual(r.creditos.map(c => [c.titulo, c.tel, c.base]), [
    ['Biblia de las Américas', '094197233', 1950],
    ['Sanación pránica', '092563611', 1704],
    ['Rayuela', '099111222', 1500],
  ]);
  assert.deepEqual(r.revision.map(x => [x.titulo, x.fila]), [
    ['Confesiones de un chef', 7],
    ['Rayuela', 10],
  ]);
  assert.match(r.revision[1].motivo, /repetida/);
  assert.deepEqual(r.pendientes.map(p => p.titulo), ['La mia storia']);
  assert.equal(r.creditos.find(c => c.titulo === 'Viejo'), undefined, 'antes del arranque del club no acredita');
});

test('la clave de una venta no cambia si Gaby inserta filas arriba', () => {
  const venta = fila('Rayuela', '11/12/2026', '$1.500', '099 111 222');
  const a = analizarPlanilla([{ titulo: 'Ventas DICIEMBRE 2026', filas: [ENC, venta] }], { desde: '2026-12-03' });
  const b = analizarPlanilla([{ titulo: 'Ventas DICIEMBRE 2026', filas: [ENC, fila('Otro', '11/12/2026', '$100', '099 555 666'), venta] }], { desde: '2026-12-03' });
  assert.equal(a.creditos[0].clave, b.creditos.find(c => c.titulo === 'Rayuela').clave);
});

test('celulares de una hoja vieja para la bienvenida', () => {
  const filas = [['octubre 2026'], ['TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE'], ['A', '1/10/2026', '$1', '099 106 377'], ['B', '1/10/2026', '$1', '024 1283'], ['C', '2/10/2026', '$1', '099106377']];
  assert.deepEqual(celularesDeHoja(filas), ['099106377']);
});

test('un saldo de diciembre encuentra su seña de noviembre, aunque la seña sea de antes del club', () => {
  const hojas = [
    { titulo: 'Ventas NOVIEMBRE 2026', filas: [ENC, fila('Susto', '20/11/2026', '$732', '094 453 900', 'SEÑA - pagó una parte, falta saldo')] },
    { titulo: 'Ventas DICIEMBRE 2026', filas: [ENC, fila('Susto', '5/12/2026', '$732', '094453900', 'SALDO - pagó lo que faltaba')] },
  ];
  const r = analizarPlanilla(hojas, { desde: '2026-12-03' });
  assert.deepEqual(r.creditos.map(c => [c.titulo, c.base]), [['Susto', 1464]]);
  assert.equal(r.pendientes.length, 0);
});

test('historial para el nivel: 12 meses antes del club, sin la web ni lo de después', async () => {
  const { historialDePlanilla } = await import('../planilla.mjs');
  const hojas = [
    { titulo: 'VENTAS ENERO 2026', filas: [['ISBN', 'TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE'], ['978', 'A', '5/1/2026', '$2.750', '095895926'], ['978', 'B', '6/1/2026', '$2.400', 'Instagram']] },
    { titulo: 'Ventas NOVIEMBRE 2026', filas: [ENC, fila('C (WEB)', '5/11/2026', '$1.850', '091048934'), fila('D', '6/11/2026', '$1.000', '099 111 222')] },
    { titulo: 'Ventas DICIEMBRE 2026', filas: [ENC, fila('E', '5/12/2026', '$1.000', '099 111 222')] },
    { titulo: 'VENTAS DICIEMBRE', filas: [['ISBN', 'TITULO', 'FECHA DE VENTA', '$', 'CEL CLIENTE'], ['978', 'F', '1/12/2025', '$2.700', '091 891 851']] },
  ];
  const h = historialDePlanilla(hojas, { desde: '2026-12-03', hace12m: '2025-12-03' });
  assert.deepEqual(h.map(x => [x.tel, x.monto]), [['095895926', 2750], ['099111222', 1000]]);
});
