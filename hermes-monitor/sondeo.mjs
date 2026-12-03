// Sondeo de LECTURA (03/12/2026): objetos (no libros) de Vintage contra el filtro; las 3 infracciones que informó ML. No escribe nada.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES} from './lib.mjs';
import {exigirVintage} from './guardia.mjs';
import {ipRisk} from '../worker-sync/ip-risk.js';
const ml = crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]), {concurrencia: 2});
await exigirVintage(ml);
const yo = await ml.get('/users/me');
for (const id of ['MLU718937050', 'MLU760914394', 'MLU757317794']) {
  const it = await ml.get(`/items/${id}`).catch(e => ({__err: e.code}));
  console.log('INFR', id, it.__err ?? '', it.status, JSON.stringify(it.sub_status), it.category_id, it.date_created, it.sold_quantity, JSON.stringify(it.title));
}
const r1 = await ml.get(`/users/${yo.id}`).catch(() => null);
console.log('REPUTACION', JSON.stringify(r1?.seller_reputation ?? null).slice(0, 800));
console.log('STATUS', JSON.stringify(r1?.status ?? null).slice(0, 800));
const inf = await ml.get(`/moderations/infractions/${yo.id}?limit=50`).catch(e => ({__err: e.code}));
for (const i of (inf?.infractions ?? inf?.results ?? [])) console.log('INFRACCION', i.date_created?.slice(0, 10), i.filter_subgroup, i.element_id ?? i.related_item_id, (i.reason ?? '').slice(0, 80));
if (inf?.__err) console.log('INFRACCIONES_ERR', inf.__err);
const ids = [];
for (const status of ['active', 'paused']) {
  let scroll = null;
  for (let p = 0; p < 2000; p++) {
    const q = new URLSearchParams({search_type: 'scan', limit: '100', status}); if (scroll) q.set('scroll_id', scroll);
    const r = await ml.get(`/users/${yo.id}/items/search?${q}`);
    if (!r?.results?.length) break; ids.push(...r.results); scroll = r.scroll_id; if (!scroll) break;
  }
}
console.log('IDS', ids.length);
let objetos = 0, sinLeer = 0; const cats = {};
for (let i = 0; i < ids.length; i += 20) {
  const g = ids.slice(i, i + 20); let r = null;
  for (let t = 0; t < 6 && !(Array.isArray(r) && r.every(e => e?.code === 200)); t++) { if (t) await new Promise(ok => setTimeout(ok, 1500 * t)); r = await ml.get(`/items?ids=${g.join(',')}&attributes=id,title,status,category_id,seller_custom_field,sold_quantity,attributes`).catch(() => null); }
  for (const e of r ?? []) {
    const it = e?.body; if (e?.code !== 200 || !it) { sinLeer++; continue; }
    if (it.category_id === 'MLU1196' || /^(ARNOIA|AMADO|HERMES|CELESA)-/.test(it.seller_custom_field ?? '')) continue;
    objetos++; cats[it.category_id] = (cats[it.category_id] ?? 0) + 1;
    const marca = (it.attributes ?? []).filter(a => ['BRAND', 'MODEL', 'CHARACTER', 'LICENSED_CHARACTER', 'FRANCHISE', 'LINE'].includes(a.id)).map(a => a.value_name).filter(Boolean).join(' ');
    const riesgo = ipRisk(it.title) ?? (marca ? ipRisk(marca) : null);
    console.log('OBJ\t' + [it.id, it.status, riesgo ?? 'pasa', it.sold_quantity ?? 0, it.category_id, String(it.title).replace(/\t/g, ' '), marca.replace(/\t/g, ' ')].join('\t'));
  }
}
console.log('RESUMEN', JSON.stringify({objetos, sinLeer, categorias: Object.keys(cats).length}));
