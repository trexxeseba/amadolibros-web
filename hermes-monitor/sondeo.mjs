// Sondeo de LECTURA: ¿se puede ver la competencia de un libro en MLU antes de publicarlo?
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const get=async p=>{await pausa(300);try{return await ml.get(p);}catch(e){return {ERR:e.code};}};
const eans=JSON.parse(await fs.readFile('hermes-monitor/eans.json','utf8'));
for(const ean of eans){
 for(const q of [`/products/search?site_id=MLU&product_identifier=${ean}`,`/products/search?status=active&site_id=MLU&q=${ean}`]){const r=await get(q);console.log('ALT',ean,q.split('?')[1].slice(0,40),r?.ERR??r?.paging?.total,r?.results?.[0]?.id??'');}
 const s=await get(`/products/search?status=active&site_id=MLU&product_identifier=${ean}`);
 const pid=s?.results?.[0]?.id;
 console.log('SEARCH',ean,s?.ERR??'',s?.paging?.total??'',pid??'');
 if(!pid)continue;
 const p=await get(`/products/${pid}`);
 console.log('PROD',ean,p?.ERR??'',JSON.stringify({bbw:p?.buy_box_winner?{seller:p.buy_box_winner.seller_id,price:p.buy_box_winner.price,item:p.buy_box_winner.item_id}:p?.buy_box_winner??null,status:p?.status,keys:p&&!p.ERR?Object.keys(p).slice(0,40):null}));
 for(const path of [`/products/${pid}/items?limit=5`,`/products/${pid}/items`,`/sites/MLU/search?product_id=${pid}`]){const r=await get(path);console.log('TRY',path,r?.ERR??('ok '+JSON.stringify(r).slice(0,200)));}
}
