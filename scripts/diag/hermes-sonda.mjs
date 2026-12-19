// Sonda temporal (18/12/2026), solo lectura: qué vía deja ver si Hermes sigue ofreciendo una ficha. No escribe ni manda mails.
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {CUENTA_HERMES,HERMES_SELLER_ID} from '../../hermes-monitor/lib.mjs';
const fichas=['MLU19988351','MLU19814208','MLU15836544'];
const ml=crearCliente(fuenteTokenD1(CUENTAS[CUENTA_HERMES]),{concurrencia:1,intentos:1});
const UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
for(const p of fichas){
 const out={p};
 try{const r=await ml.get(`/products/${p}/items?limit=50`);out.api_items=(r?.results??[]).length;}catch(e){out.api_items='ERR '+(e.code??e.message);}
 try{const r=await ml.get(`/products/${p}`);out.api_producto={bbw_seller:r?.buy_box_winner?.seller_id??null,bbw_item:r?.buy_box_winner?.item_id??null};}catch(e){out.api_producto='ERR '+(e.code??e.message);}
 for(const url of [`https://www.mercadolibre.com.uy/p/${p}/s`,`https://www.mercadolibre.com.uy/p/${p}`]){
  try{const r=await fetch(url,{headers:{'User-Agent':UA,'Accept-Language':'es-UY,es;q=0.9',Accept:'text/html'},redirect:'follow'});const t=await r.text();
   out[url.endsWith('/s')?'web_s':'web_p']={status:r.status,final:r.url.slice(0,80),largo:t.length,hermes:t.includes(String(HERMES_SELLER_ID))||/hermes ?promos/i.test(t),login:/account-verification|login|captcha/i.test(r.url)};}
  catch(e){out.web='ERR '+e.message;}
 }
 console.log('SONDA',JSON.stringify(out));
}
console.log('SONDA_FIN');
