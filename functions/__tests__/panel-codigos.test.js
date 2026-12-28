import test from 'node:test';
import assert from 'node:assert/strict';
import { origen, resumen, renderPage, isTestRow } from '../panel/codigos.js';

const now = Date.UTC(2026, 11, 3, 15, 0);
const rows = [
  { ref: 'AL-AAAA', created_at: now - 3_600_000, page: '/libro/MLU1/x', product_id: 'MLU1', click_id: 'Cj0KCQ_abc123', click_id_type: 'gclid', utm_source: 'google', utm_campaign: 'titulos_stock' },
  { ref: 'AL-BBBB', created_at: now - 7_200_000, page: '/libro/MLU2/y', product_id: 'MLU2', click_id: 'Cj0KCQ_def456', click_id_type: 'gclid', utm_source: '', utm_campaign: '' },
  { ref: 'AL-CCCC', created_at: now - 10 * 86_400_000, page: '/regalos', product_id: '', click_id: '', click_id_type: '', utm_source: '', utm_campaign: '' },
  { ref: 'AL-ZZZZ', created_at: now - 3_600_000, page: '/verificacion', product_id: '', click_id: '', utm_source: '', utm_campaign: '' },
  { ref: 'AL-YTPV', created_at: now - 3_600_000, page: '/libro/MLU3/z', product_id: 'MLU3', click_id: 'TEST_prueba_efectividad_123', click_id_type: 'gclid', utm_source: '', utm_campaign: '' },
];

test('codigos: separa las pruebas propias', () => {
  assert.equal(isTestRow(rows[3]), true);
  assert.equal(isTestRow(rows[4]), true);
  assert.equal(isTestRow(rows[0]), false);
});

test('codigos: nombra el origen en palabras', () => {
  assert.equal(origen(rows[0]), 'Anuncio: Títulos en stock');
  assert.equal(origen(rows[1]), 'Anuncio de Google (Shopping o Marca)');
  assert.equal(origen(rows[2]), 'Sin origen conocido');
  assert.equal(origen({ utm_source: 'instagram' }), 'Instagram');
  assert.equal(origen({ utm_source: 'constructor' }), 'Otra fuente (constructor)');
});

test('codigos: cuenta totales y últimos 7 días sin las pruebas', () => {
  const s = resumen(rows, now);
  assert.equal(s.total, 3);
  assert.equal(s.google, 2);
  assert.equal(s.ultimos7, 2);
  assert.equal(s.google7, 2);
});

test('codigos: la página muestra los códigos y escapa el texto', () => {
  const evil = { ...rows[2], ref: 'AL-DDDD', page: '<script>x</script>' };
  const html = renderPage([...rows, evil], now);
  assert.match(html, /AL-AAAA/);
  assert.doesNotMatch(html, /AL-YTPV/);
  assert.doesNotMatch(html, /<script>x/);
  assert.match(html, /2<\/b> consultas por WhatsApp desde la web en los últimos 7 días/);
});
