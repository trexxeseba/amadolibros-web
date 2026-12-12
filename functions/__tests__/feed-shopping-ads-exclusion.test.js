import test from 'node:test';
import assert from 'node:assert/strict';
import { renderFeedItem, shoppingAdsExcluded, SHOPPING_ADS_MIN_PRICE, SHOPPING_ADS_MIN_PRICE_LOW_TICKET } from '../feed.xml.js';
import { SHOPPING_ADS_ALLOWLIST } from '../_shared/shopping-ads-allowlist.js';

const cats = { items: { MLU1: ['infantil-juvenil'], MLU2: ['literatura-ficcion'], MLU3: [['juegos-actividades', 'x']] }, categories: [] };
const book = (id, price) => ({ id, title: `Libro ${id}`, price, currency_id: 'UYU', available_quantity: 1, status: 'active', condition: 'new' });

test('Shopping pago: fuera lo de menos de $1.500 en cualquier tema', () => {
  assert.equal(SHOPPING_ADS_MIN_PRICE, 1500);
  assert.equal(shoppingAdsExcluded(book('MLU2', 1499), cats, null), true);
  assert.equal(shoppingAdsExcluded(book('MLU2', 1500), cats, null), false);
});

test('Shopping pago: infantil, juegos y otros productos necesitan $2.500 o más', () => {
  assert.equal(SHOPPING_ADS_MIN_PRICE_LOW_TICKET, 2500);
  assert.equal(shoppingAdsExcluded(book('MLU1', 2000), cats, null), true);
  assert.equal(shoppingAdsExcluded(book('MLU3', 2490), cats, null), true);
  assert.equal(shoppingAdsExcluded(book('MLU1', 12000), cats, null), false, 'packs caros siguen');
  assert.equal(shoppingAdsExcluded(book('MLU2', 2000), cats, null), false);
});

test('Shopping pago: el feed marca excluded_destination y no saca el producto', () => {
  const out = renderFeedItem(book('MLU1', 900), null, cats);
  assert.match(out, /<g:excluded_destination>Shopping_ads<\/g:excluded_destination>/);
  assert.match(out, /<g:id>MLU1<\/g:id>/);
  assert.match(renderFeedItem(book('MLU2', 3000), null, cats), /excluded_destination/, 'fuera de la selección de regalables');
  assert.doesNotMatch(renderFeedItem(book('MLU647873827', 12000), null, cats), /excluded_destination/, 'Narnia está en la selección');
});

test('Shopping pago: selección de regalables de diciembre', () => {
  assert.ok(SHOPPING_ADS_ALLOWLIST.size >= 150 && SHOPPING_ADS_ALLOWLIST.size <= 300);
  assert.equal(shoppingAdsExcluded(book('MLU647873827', 12000), cats), false);
  assert.equal(shoppingAdsExcluded(book('MLU2', 5000), cats), true);
  assert.equal(shoppingAdsExcluded(book('MLU2', 5000), cats, new Set()), false, 'lista vacía: rige la regla de precio');
});

test('Shopping pago: vale por ISBN aunque llegue la otra publicación del mismo libro', () => {
  const maus = { ...book('MLU884315670', 3990), isbn: '9788417910891' };
  assert.equal(shoppingAdsExcluded(maus, cats), false, 'Maus llega al feed con la otra publicación');
  assert.equal(shoppingAdsExcluded({ ...book('MLU9', 3990), isbn: '9780000000002' }, cats), true);
});
