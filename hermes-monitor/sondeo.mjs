// Sondeo de LECTURA: en fichas de catálogo de Planeta y PRH de Mercado Libre Uruguay, ¿quién más vende? ¿hay tienda oficial?
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const get=async p=>{await pausa(300);try{return await ml.get(p);}catch(e){console.log('ERR',p,e.code);return null;}};
const ids=(await fs.readFile('hermes-monitor/ids-tienda.txt','utf8')).split('\n').filter(Boolean);
const vend={},tiendas={};let fichas=0,ofertas=0;
for(const id of ids){const it=await get('/items/'+id);const pid=it?.catalog_product_id;if(!pid)continue;
 const l=await get(`/products/${pid}/items?limit=50`);if(!l)continue;fichas++;
 for(const o of l.results||[]){ofertas++;vend[o.seller_id]=(vend[o.seller_id]||0)+1;if(o.official_store_id)tiendas[o.official_store_id]=(tiendas[o.official_store_id]||0)+1;}
}
console.log('FICHAS',fichas,'OFERTAS',ofertas,'TIENDAS_OFICIALES',JSON.stringify(tiendas));
for(const [s,n] of Object.entries(vend).sort((a,b)=>b[1]-a[1]).slice(0,25)){const u=await get('/users/'+s);console.log('VEND',n,s,u?.nickname,u?.user_type||'',u?.address?.city||'');}
for(const t of Object.keys(tiendas)){const r=await get('/official_stores/'+t);console.log('TIENDA',t,JSON.stringify(r).slice(0,200));}
