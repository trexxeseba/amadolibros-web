import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agrupar, canal, informe, paginasIa } from '../../scripts/reports/origen/origen-visitas.mjs';

test('separa Instagram y Google, pagos y gratis', () => {
  assert.equal(canal('ig', 'paid'), 'Instagram: anuncios');
  assert.equal(canal('l.instagram.com', 'referral'), 'Instagram: perfil, historias y enlaces');
  assert.equal(canal('google', 'cpc'), 'Google: anuncios');
  assert.equal(canal('google', 'organic'), 'Google y otros buscadores (gratis)');
  assert.equal(canal('(direct)', '(none)'), 'Directo (sin origen conocido)');
  assert.equal(canal('(not set)', '(not set)'), 'Sin identificar');
});

test('suma visitas y acciones por origen', () => {
  const [a, b] = agrupar([['google', 'cpc', '10', '6'], ['ig', 'social', '3', '1'], ['ig', 'referral', '2', '1']], [['ig', 'social', 'whatsapp_click', '2'], ['google', 'cpc', 'page_view', '99']]);
  assert.deepEqual([a.canal, a.visitas, a.whatsapp_click], ['Google: anuncios', 10, 0]);
  assert.deepEqual([b.visitas, b.interesadas, b.whatsapp_click], [5, 2, 2]);
  assert.match(informe({ uruguay: [a, b], resto: 4, campanas: [], fuentes: [['ig', 'so|cial', '3']], dias: 30 }), /\| ig \| so cial \| 3 \|/);
});

test('las páginas de entrada cuentan solo a los asistentes de IA', () => {
  const ia = paginasIa([['chatgpt.com', '(not set)', '/libro/a?x=1', '3'], ['gemini.google.com', 'referral', '/libro/a', '2'], ['google', 'organic', '/libro/a', '50'], ['chatgpt.com', 'referral', '/contacto', '1']], [['chatgpt.com', 'referral', '/contacto', '4']]);
  assert.deepEqual(ia, [['/libro/a', 5, 0], ['/contacto', 1, 4]]);
  assert.match(informe({ uruguay: [], resto: 0, campanas: [], fuentes: [], ia, dias: 30 }), /\| \/libro\/a \| 5 \| 0 \|/);
});
