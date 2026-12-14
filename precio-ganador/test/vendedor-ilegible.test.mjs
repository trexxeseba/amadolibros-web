import { test } from 'node:test';
import assert from 'node:assert/strict';
import { competencia, nuevoCacheVendedores } from '../src/competencia.mjs';

// Desde el 23/11/2026 Mercado Libre responde 403 (PolicyAgent) en /products/{id}/items.
const item = { id: 'MLU1', price: 2000, currency_id: 'UYU', catalog_listing: true, catalog_product_id: 'MLU99', demanda: true, available_quantity: 1 };
const err = status => Object.assign(new Error('http_' + status), { status, code: 'http_' + status });
const getCon = productos => async path => {
  if (path.includes('/price_to_win')) return { status: 'competing', price_to_win: 1800, winner: { item_id: 'MLU500', price: 1800 } };
  if (path.startsWith('/products/MLU99/items')) throw err(productos);
  if (path.includes('/shipping_options')) return { options: [{ display: 'recommended', estimated_delivery_time: { schedule: 400, unit: 'hours' } }] };
  throw new Error('sin mock ' + path);
};
const opciones = () => ({ sellerId: '2341378249', soloContraDemanda: true, descuento: 0.01, excluirVendedores: new Set(['pocholib']), cacheVendedores: nuevoCacheVendedores() });

test('si Mercado Libre responde 403 al leer las ofertas, se compite igual y se anota que el vendedor no se pudo leer', async () => {
  const c = await competencia({ get: getCon(403) }, item, opciones());
  assert.equal(c.error, undefined);
  assert.equal(c.marcada, true);
  assert.equal(c.ganadorVendedor, null);
  assert.equal(c.vendedor_ilegible, 'http_403');
  assert.equal(c.entrega_ganador, 'demanda');
});

test('otros errores al leer las ofertas siguen siendo error de consulta', async () => {
  await assert.rejects(competencia({ get: getCon(500) }, item, opciones()), e => e.status === 500);
});
