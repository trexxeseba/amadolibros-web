import test from 'node:test';
import assert from 'node:assert/strict';
import { armarInformeAds, totalizar, asunto, diasDelMes, sumarDias } from '../src/informe-ads.mjs';

const c = (id, name, status, cost, total) => ({ id, name, status, metrics: { cost, total_amount: total } });

test('totaliza gasto y ventas, y tolera campañas sin métricas', () => {
  assert.deepEqual(totalizar([c(1, 'A', 'active', 100.4, 900), { id: 2 }, c(3, 'C', 'paused', '50', null)]), { gasto: 150, ventas: 900 });
});
test('fechas: días del mes y resta de días', () => {
  assert.equal(diasDelMes('2026-12-06'), 31);
  assert.equal(diasDelMes('2027-02-10'), 28);
  assert.equal(sumarDias('2026-12-06', -6), '2026-11-30');
});
test('mes dentro del tope: sin alerta, con proyección y campañas ordenadas por gasto', () => {
  const semana = [c(1, 'Ganadoras', 'active', 700, 5600), c(2, 'Tarot', 'active', 1400, 9800), c(3, 'Vieja', 'paused', 0, 0)];
  const r = armarInformeAds({ fecha: '2026-12-06', hoy: [c(1, 'Ganadoras', 'active', 90, 500), c(2, 'Tarot', 'active', 210, 0)], semana, mes: [c(1, 'Ganadoras', 'active', 600, 5000), c(2, 'Tarot', 'active', 1200, 8000)], tope: 60000 });
  assert.deepEqual([r.hoy, r.mes, r.proyeccion, r.alerta, r.para_mirar], [{ gasto: 300, ventas: 500 }, { gasto: 1800, ventas: 13000 }, 9300, '', 0]);
  assert.ok(r.texto.indexOf('- Tarot:') < r.texto.indexOf('- Ganadoras:'));
  assert.ok(!r.texto.includes('Vieja'));
  assert.match(r.texto, /Gastado en el mes: \$1\.800 de un tope de \$60\.000 \(3 %\)/);
  assert.match(r.texto, /Nada: ninguna campaña gastó sin vender/);
  assert.equal(asunto(r), 'Mercado Ads 2026-12-06: hoy $300, mes $1.800 de $60.000');
  assert.equal(asunto(r, true).startsWith('PRUEBA - '), true);
});
test('marca campañas que gastan sin vender, las que pierden y el ritmo que pasa el tope', () => {
  const semana = [c(1, 'Sin ventas', 'active', 500, 0), c(2, 'Pierde', 'active', 400, 300)];
  const r = armarInformeAds({ fecha: '2026-12-10', hoy: [], semana, mes: [c(1, 'x', 'active', 25000, 90000)], tope: 60000 });
  assert.equal(r.alerta, 'el ritmo pasa el tope');
  assert.equal(r.para_mirar, 3);
  assert.match(r.texto, /Sin ventas: gastó \$500 en 7 días y no vendió nada/);
  assert.match(r.texto, /Pierde: vendió menos \(\$300\) de lo que gastó \(\$400\)/);
  assert.match(asunto(r), /^ALERTA publicidad\. /);
});
test('tope superado y cerca del tope', () => {
  const base = { fecha: '2026-12-28', hoy: [], semana: [], tope: 60000 };
  assert.equal(armarInformeAds({ ...base, mes: [c(1, 'x', 'active', 61000, 1)] }).alerta, 'TOPE SUPERADO');
  assert.equal(armarInformeAds({ ...base, mes: [c(1, 'x', 'active', 50000, 1)] }).alerta, 'cerca del tope');
});
