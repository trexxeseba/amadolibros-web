// Sondeo de SOLO LECTURA: plazo de entrega del ganador de catálogo en una muestra de nuestras publicaciones.
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const q=d1Client();
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:2});
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const ids=(await q("SELECT item_id FROM ml_vintage_pub_receipts WHERE seller_id='2341378249' AND state='published' AND item_id IS NOT NULL ORDER BY RANDOM() LIMIT 220",[])).map(r=>r.item_id);
const est={},ganadores=new Map(),lead={};let ej=0;
for(const id of ids){await pausa(250);
 const p=await ml.get(`/items/${id}/price_to_win?version=v2`).catch(e=>({err:e.code}));
 if(ej<2){console.log('EJ',JSON.stringify(p).slice(0,700));ej++;}
 const s=p?.err?('err_'+p.err):(p?.status??'sin_status');est[s]=(est[s]||0)+1;
 const lt=(p?.boosts??[]).find(b=>b.id==='lead_time')?.status??'sin_dato';const kk=s+'|'+lt;lead[kk]=(lead[kk]||0)+1;
 const w=p?.winner?.item_id;if(w&&w!==id)ganadores.set(w,{mio:id,precio_ganador:p.winner.price,precio_mio:p.current_price});}
console.log('ESTADOS',JSON.stringify(est),'ganadores_ajenos',ganadores.size);
console.log('LEAD_TIME',JSON.stringify(lead));
const plazo={},vend={},dif=[],errs={};let ej2=0;
for(const [w,g] of [...ganadores].slice(0,110)){await pausa(300);
 const it=await ml.get(`/items/${w}`).catch(e=>({err:e.code}));
 if(it?.err){errs[it.err]=(errs[it.err]||0)+1;continue;}
 if(ej2<1){console.log('EJ2',JSON.stringify({sale_terms:it.sale_terms,shipping:it.shipping}).slice(0,600));ej2++;}
 const t=(it.sale_terms??[]).find(x=>x.id==='MANUFACTURING_TIME')?.value_name??'inmediata (sin plazo)';
 plazo[t]=(plazo[t]||0)+1;vend[it.seller_id]=(vend[it.seller_id]||0)+1;
 if(g?.precio_mio&&g?.precio_ganador)dif.push(Math.round((g.precio_mio/g.precio_ganador-1)*100));}
console.log('ERRS',JSON.stringify(errs));
console.log('PLAZO_GANADOR',JSON.stringify(plazo));
console.log('VENDEDORES',JSON.stringify(Object.entries(vend).sort((a,b)=>b[1]-a[1]).slice(0,8)));
dif.sort((a,b)=>a-b);console.log('DIF_PRECIO_PCT mediana',dif[Math.floor(dif.length/2)],'n',dif.length);
