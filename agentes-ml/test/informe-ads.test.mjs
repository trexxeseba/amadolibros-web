import test from 'node:test';
import assert from 'node:assert/strict';
import { armarInformeAds, totalizar, asunto, diasDelMes, sumarDias, clasificarAnuncios } from '../src/informe-ads.mjs';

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
  assert.ok(!r.html.includes('Vieja'));
  assert.match(r.texto, /Mes: gastó \$1\.800 de \$60\.000 \(3 %\)/);
  assert.match(r.texto, /Nada: ninguna campaña activa gastó sin vender/);
  assert.equal(asunto(r), 'Mercado Ads 2026-12-06: hoy $300, mes $1.800 de $60.000');
  assert.equal(asunto(r, true).startsWith('PRUEBA - '), true);
});
test('marca campañas que gastan sin vender, las que pierden y el ritmo que pasa el tope', () => {
  const semana = [c(1, 'Sin ventas', 'active', 500, 0), c(2, 'Pierde', 'active', 400, 300), c(3, 'Fuerte', 'active', 14000, 60000)];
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

const ad = (id, titulo, campania, cost, clicks, units, total) => ({ id, item: 'MLU' + id, titulo, campania, m: { cost, clicks, cpc: clicks ? cost / clicks : 0, units_quantity: units, total_amount: total } });
test('anuncios: pausar los que gastan sin vender o con clic caro, revisar los que pierden', () => {
  const nombres = new Map([['1', 'Navidad']]);
  const { pausar, revisar } = clasificarAnuncios([
    ad(1, 'Sin ventas caro', 1, 400, 20, 0, 0), ad(2, 'Clic a 30', 1, 90, 3, 0, 0), ad(3, 'Poco gasto', 1, 40, 2, 0, 0),
    ad(4, 'Pierde', 1, 300, 30, 1, 200), ad(5, 'Gana', 1, 300, 30, 4, 2400),
  ], nombres);
  assert.deepEqual(pausar.map(a => a.titulo), ['Sin ventas caro', 'Clic a 30']);
  assert.match(pausar[1].motivo, /clic caro \(\$30 cada uno\)/);
  assert.equal(pausar[0].campania, 'Navidad');
  assert.deepEqual(revisar.map(a => a.titulo), ['Pierde']);
});
test('el informe muestra sólo campañas activas, con cantidad de ventas, y los anuncios para pausar', () => {
  const semana = [{ ...c(1, 'Navidad', 'active', 700, 5600), metrics: { cost: 700, total_amount: 5600, units_quantity: 7 } }, c(2, 'Apagada', 'paused', 200, 0)];
  const r = armarInformeAds({ fecha: '2026-12-10', hoy: [], semana, mes: semana, tope: 60000, anuncios: [ad(9, 'Libro caro', 1, 250, 8, 0, 0)] });
  assert.match(r.texto, /Navidad: 7 ventas, gastó \$700/);
  assert.ok(!r.texto.includes('Apagada') && !r.html.includes('Apagada'));
  assert.match(r.texto, /ANUNCIOS PARA PAUSAR \(1\)/);
  assert.match(r.html, /Libro caro/);
  assert.equal(r.anuncios_pausar, 1);
  assert.match(asunto(r), /1 anuncios para pausar$/);
});
test('si no se pudieron leer los anuncios, el informe sale igual y lo dice', () => {
  const r = armarInformeAds({ fecha: '2026-12-10', hoy: [], semana: [], mes: [], tope: 60000, anuncios: null });
  assert.match(r.texto, /no se pudieron leer los anuncios/);
  assert.equal(r.anuncios_pausar, 0);
});
test('el html escapa los títulos', () => {
  const r = armarInformeAds({ fecha: '2026-12-10', hoy: [], semana: [], mes: [], tope: 60000, anuncios: [ad(9, '<b>x</b>', 1, 250, 8, 0, 0)] });
  assert.ok(!r.html.includes('<b>x</b>') && r.html.includes('&lt;b&gt;x'));
});
test('la proyección cuenta sólo las campañas activas y los anuncios de campañas pausadas no se listan', () => {
  const semana = [c(1, 'Navidad', 'active', 4760, 30000), c(2, 'Apagada', 'paused', 13600, 20000)];
  const hoy = [c(1, 'Navidad', 'active', 684, 2857), c(2, 'Apagada', 'paused', 0, 0)];
  const r = armarInformeAds({ fecha: '2026-12-20', hoy, semana, mes: [c(1, 'Navidad', 'active', 10000, 60000), c(2, 'Apagada', 'paused', 40662, 118838)], tope: 60000, anuncios: [ad(8, 'De la apagada', 2, 350, 20, 0, 0), ad(9, 'De Navidad', 1, 235, 19, 0, 0)] });
  assert.equal(r.ritmo, 684);
  assert.equal(r.proyeccion, 50662 + 684 * 11);
  assert.match(r.texto, /cerca de \$684 por día\) el mes cierra en \$58\.186, dentro del tope/);
  assert.equal(r.anuncios_pausar, 1);
  assert.ok(r.html.includes('De Navidad') && !r.html.includes('De la apagada'));
});
