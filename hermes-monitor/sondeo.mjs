// Sondeo de LECTURA: ¿qué publicaciones de la lista están en catálogo?
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:2});
const ids=(await fs.readFile('hermes-monitor/ids-cat.txt','utf8')).split('\n').filter(Boolean);
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const out=[];
for(let i=0;i<ids.length;i+=1){
 const lote=ids.slice(i,i+1);
 let r=null;
 for(let t=0;t<4&&!r;t++){try{r=await ml.get('/items/'+lote[0]).then(b=>[{code:200,body:b}]);}catch(e){console.log('ERR',lote[0],e.code,JSON.stringify(e.detalle||'').slice(0,120));await pausa(3000*(t+1));}}
 for(const x of r||[]){const b=x.body||{};out.push([b.id||'?',x.code,b.catalog_listing,b.catalog_product_id||'',b.status,b.sold_quantity].join('\t'));}
 await pausa(300);
}
console.log('CATALOGO_INICIO');console.log(out.join('\n'));console.log('CATALOGO_FIN',out.length);
