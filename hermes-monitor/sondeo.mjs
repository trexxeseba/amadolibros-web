// Sondeo de LECTURA (03/12/2026): fichas de catálogo de las publicaciones moderadas (ISBN, formato, tomo). No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 1});
await exigirVintage(ml);
const attrs = o => (o?.attributes ?? []).filter(a => /GTIN|ISBN|FORMAT|COVER|BOOK_|EDITION|VOLUME|LANGUAGE|PUBLISHER|TYPE/.test(a.id)).map(a => `${a.id}=${a.value_name}`).join(' | ');
for (const id of ['MLU1543811562', 'MLU1523278654', 'MLU1531845606', 'MLU1531845484', 'MLU1531871242', 'MLU1531871244']) {
  const it = await ml.get(`/items/${id}`).catch(e => ({__err: e.code}));
  console.log('ITEM', id, it.__err ?? '', it.status, it.catalog_listing, it.catalog_product_id, it.seller_custom_field, JSON.stringify(it.title));
  console.log('  item_attrs', attrs(it));
  if (it.catalog_product_id) { const p = await ml.get(`/products/${it.catalog_product_id}`).catch(e => ({__err: e.code})); console.log('  FICHA', it.catalog_product_id, p.__err ?? '', JSON.stringify(p.name), p.status); console.log('  ficha_attrs', attrs(p)); }
}
for (const isbn of ['9788410855816', '9788410855823', '9788853643636']) {
  const s = await ml.get('/products/search?' + new URLSearchParams({site_id: 'MLU', status: 'active', product_identifier: isbn})).catch(e => ({__err: e.code}));
  console.log('BUSCA', isbn, s.__err ?? '', (s.results ?? []).map(r => r.id + ' ' + JSON.stringify(r.name)).join(' ; '));
}
const attrsCat = await ml.get('/categories/MLU1196/attributes').catch(() => []);
for (const a of attrsCat.filter(a => /FORMAT|COVER|BOOK_TYPE|VOLUME|EDITION/.test(a.id))) console.log('ATRIB_CATEGORIA', a.id, a.name, (a.values ?? []).map(v => v.name).join(', ').slice(0, 300));
