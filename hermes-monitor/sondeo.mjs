// Sondeo de LECTURA (07/12/2026): ventas canceladas y demoradas recientes de Vintage. No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 1});
await exigirVintage(ml);
const yo = await ml.get('/users/me');
console.log('REP', JSON.stringify(yo.seller_reputation?.metrics ?? null));
for (const st of ['cancelled', 'paid']) {
  const r = await ml.get('/orders/search?' + new URLSearchParams({seller: String(yo.id), 'order.status': st, sort: 'date_desc', limit: '30'})).catch(e => ({__err: e.code}));
  console.log('TOTAL', st, r.__err ?? '', r.paging?.total);
  for (const o of r.results ?? []) {
    const it = o.order_items?.[0]?.item ?? {};
    console.log('ORD\t' + [st, o.id, o.date_created?.slice(0, 16), o.status, o.status_detail?.code ?? o.status_detail ?? '', JSON.stringify(o.cancel_detail ?? null), it.id, it.seller_custom_field ?? '', String(it.title ?? '').slice(0, 60)].join('\t'));
  }
}
