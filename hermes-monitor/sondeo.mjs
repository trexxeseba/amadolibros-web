// Sondeo temporal de SOLO LECTURA (12/12/2026): pasa todas las activas de Vintage por el filtro vigente y cuenta
// cuánto pesan Planeta y Penguin Random House. No escribe nada en Mercado Libre.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {ipRiskToPublish} from '../worker-sync/ip-risk.js';
import {normalizeText} from '../worker-sync/ip-risk.js';
const S=String(CUENTAS.vintage.sellerId);const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:4});
const GRUPOS={
 planeta:/\b(planeta|geoplaneta|seix barral|destino|paidos|espasa|booket|tusquets|critica|ariel|temas de hoy|minotauro|austral|lunwerg|libros cupula|cupula|martinez roca|deusto|peninsula|emece|crossbooks|timun mas|alienta|diana|zenith|planeta junior|planeta comic)\b/,
 penguin:/\b(penguin|random house|alfaguara|debolsillo|lumen|grijalbo|plaza ?(y|&)? ?janes|sudamericana|debate|taurus|reservoir|montena|nube de tinta|ediciones b|b de bolsillo|b de blok|salamandra|mondadori|aguilar|beascoa|suma de letras|conecta|vintage espanol|caballo de troya)\b/};
const ids=[];let scroll=null;
for(let p=0;p<1000;p++){const q=new URLSearchParams({search_type:'scan',limit:'100',status:'active'});if(scroll)q.set('scroll_id',scroll);
 const r=await ml.get(`/users/${S}/items/search?${q}`);if(!r?.results?.length)break;ids.push(...r.results);scroll=r.scroll_id;if(!scroll)break;}
console.log('ACTIVAS',ids.length);
const cont={};const peso={planeta:[0,0,0],penguin:[0,0,0]};let leidas=0;
const pub=it=>(it.attributes||[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a.id))?.value_name||'';
const grupos=[];for(let i=0;i<ids.length;i+=20)grupos.push(ids.slice(i,i+20));
let k=0;const pendientes=[];
async function worker(){while(k<grupos.length){const g=grupos[k++];let r=null;
 for(let t=0;t<3&&!r;t++)r=await ml.get(`/items?ids=${g.join(',')}`).catch(()=>null);
 if(!Array.isArray(r)){pendientes.push(...g);continue;}
 for(const e of r){const it=e?.body;if(e?.code!==200||!it){pendientes.push(e?.body?.id??null);continue;}leidas++;
  if(it.status!=='active')continue;
  const ed=pub(it);const sold=it.sold_quantity??0;const n=normalizeText(ed);
  for(const [g,re] of Object.entries(GRUPOS))if(re.test(n)){peso[g][0]++;peso[g][1]+=sold;if(sold>0)peso[g][2]++;}
  const motivo=ipRiskToPublish(it.title,ed);if(!motivo)continue;cont[motivo]=(cont[motivo]||0)+1;
  console.log(['FLAG',it.id,motivo,sold,it.catalog_listing?'cat':'nocat',(it.title||'').replace(/\t/g,' '),ed.replace(/\t/g,' '),it.seller_custom_field||''].join('\t'));}}}
await Promise.all([worker(),worker(),worker(),worker()]);
for(let vuelta=0;vuelta<4&&pendientes.filter(Boolean).length;vuelta++){
 const resto=[...new Set(pendientes.filter(Boolean))];pendientes.length=0;grupos.length=0;k=0;
 for(let i=0;i<resto.length;i+=20)grupos.push(resto.slice(i,i+20));
 await new Promise(r=>setTimeout(r,20000));await Promise.all([worker(),worker()]);
}
console.log('LEIDAS',leidas,'FALLAS',pendientes.length);console.log('CONTEO',JSON.stringify(cont));console.log('PESO',JSON.stringify(peso));
