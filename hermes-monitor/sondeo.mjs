// Sondeo temporal de SOLO LECTURA: pasa las publicaciones activas de Vintage por el filtro nuevo (09/12/2026) y el anterior.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {ipRiskToPublish} from '../worker-sync/ip-risk.js';
import {ipRiskToPublish as viejo} from './ip-risk-viejo.js';
const S=String(CUENTAS.vintage.sellerId);const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:4});
const ids=[];let scroll=null;
for(let p=0;p<1000;p++){const q=new URLSearchParams({search_type:'scan',limit:'100',status:'active'});if(scroll)q.set('scroll_id',scroll);
 const r=await ml.get(`/users/${S}/items/search?${q}`);if(!r?.results?.length)break;ids.push(...r.results);scroll=r.scroll_id;if(!scroll)break;}
console.log('ACTIVAS',ids.length);
const cont={};let leidas=0,fallas=0;const pub=it=>(it.attributes||[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a.id))?.value_name||'';
const grupos=[];for(let i=0;i<ids.length;i+=20)grupos.push(ids.slice(i,i+20));
let k=0;const pendientes=[];
async function worker(){while(k<grupos.length){const g=grupos[k++];let r=null;
 for(let t=0;t<3&&!r;t++)r=await ml.get(`/items?ids=${g.join(',')}`).catch(()=>null);
 if(!Array.isArray(r)){pendientes.push(...g);continue;}
 for(const e of r){const it=e?.body;if(e?.code!==200||!it){pendientes.push(e?.body?.id??null);continue;}leidas++;
  if(it.status!=='active')continue;
  const ed=pub(it);const nuevo=ipRiskToPublish(it.title,ed)??(ed.trim()?null:'sin_editorial');const ant=viejo(it.title,ed);
  if(!nuevo)continue;const tipo=ant?'ya_antes':'nuevo';cont[tipo+':'+nuevo]=(cont[tipo+':'+nuevo]||0)+1;
  console.log(['FLAG',it.id,tipo,nuevo,it.sold_quantity??0,(it.title||'').replace(/\t/g,' '),ed.replace(/\t/g,' '),it.seller_custom_field||''].join('\t'));}}}
await Promise.all([worker(),worker(),worker(),worker()]);
// Segunda pasada lenta para lo que falló (límite de pedidos de Mercado Libre).
for(let vuelta=0;vuelta<4&&pendientes.filter(Boolean).length;vuelta++){
 const resto=[...new Set(pendientes.filter(Boolean))];pendientes.length=0;grupos.length=0;k=0;
 for(let i=0;i<resto.length;i+=20)grupos.push(resto.slice(i,i+20));
 await new Promise(r=>setTimeout(r,20000));await Promise.all([worker(),worker()]);
}
fallas=pendientes.length;
console.log('LEIDAS',leidas,'FALLAS',fallas);console.log('CONTEO',JSON.stringify(cont));
