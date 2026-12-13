// Sondeo de LECTURA: por mes de publicación, ¿cuántas novedades de Celesa ya tienen ficha de catálogo en MLU y desde cuándo?
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const get=async p=>{await pausa(250);try{return await ml.get(p);}catch(e){return {ERR:e.code};}};
const lista=JSON.parse(await fs.readFile('hermes-monitor/eans.json','utf8'));
const res={};
for(const [mes,ean] of lista){res[mes]??={total:0,con_ficha:0,creadas:[]};res[mes].total++;
 const s=await get(`/products/search?status=active&site_id=MLU&product_identifier=${ean}`);const pid=s?.results?.[0]?.id;
 if(!pid)continue;res[mes].con_ficha++;const p=await get(`/products/${pid}`);res[mes].creadas.push((p?.date_created||'').slice(0,10));}
for(const [m,r] of Object.entries(res))console.log('MES',m,r.total,r.con_ficha,r.creadas.sort().join(','));
