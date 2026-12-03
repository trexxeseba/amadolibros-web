// Sondeo de LECTURA (03/12/2026): qué pedido de los que hace el motor de SBS responde 403 con el token de Vintage. No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 1});
await exigirVintage(ml);
const seller = CUENTAS[CUENTA_HERMES].sellerId;
const probar = async (nombre, path) => { try { const r = await ml.get(path); console.log('OK ', nombre, JSON.stringify(r).slice(0, 140)); return r; } catch (e) { console.log('ERR', nombre, e.code ?? e.status ?? String(e).slice(0, 120), JSON.stringify(e.body ?? e.detail ?? e.message ?? '').slice(0, 300)); return null; } };
for (const isbn of ['9780141439518', '9788861826885', '9780007350803']) {
  console.log('== ISBN', isbn);
  const s = await probar('products/search', '/products/search?' + new URLSearchParams({site_id: 'MLU', status: 'active', product_identifier: isbn}));
  const id = s?.results?.[0]?.id;
  if (id) { const p = await probar('products/{id}', `/products/${id}`); await probar('products/{id}/items', `/products/${id}/items`); if (p?.domain_id) await probar('catalog_domains', `/catalog_domains/${p.domain_id}`); }
}
await probar('domain_discovery', '/sites/MLU/domain_discovery/search?' + new URLSearchParams({q: 'Libro Pride and Prejudice', limit: '3'}));
await probar('listing_prices', '/sites/MLU/listing_prices?' + new URLSearchParams({price: '1990', listing_type_id: 'gold_special', category_id: 'MLU1196'}));
await probar('categories', '/categories/MLU1196');
await probar('categories/attributes', '/categories/MLU1196/attributes');
await probar('shipping_preferences', `/users/${seller}/shipping_preferences`);
await probar('items/search', `/users/${seller}/items/search?seller_sku=AMADO-AR-9780141439518`);
await probar('users/me', '/users/me');
