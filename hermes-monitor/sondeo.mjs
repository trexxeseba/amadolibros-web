// Sondeo temporal de SOLO LECTURA: pares duplicados en Vintage (mismo ISBN por SBS y por Hermes) y gemelos de los marcados DUPLIS activos.
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();const cuenta=CUENTAS.vintage;const ml=crearCliente(fuenteTokenD1(cuenta),{concurrencia:2});const S=String(cuenta.sellerId);
const out=(k,v)=>console.log(k,JSON.stringify(v));
const hermes=JSON.parse(await fs.readFile(new URL('./hermes-items.json',import.meta.url),'utf8'));
const sbs=new Map((await q(`SELECT isbn,item_id FROM ml_vintage_cloud_stock_sync`)).map(r=>[String(r.isbn),r.item_id]));
for(const r of await q(`SELECT isbn,item_id FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND item_id IS NOT NULL`,[S]).catch(()=>[]))if(!sbs.has(String(r.isbn)))sbs.set(String(r.isbn),r.item_id);
out('sbs_isbns',sbs.size);
const pares=Object.entries(hermes).filter(([,h])=>sbs.has(String(h.ean)));
const info=async id=>{const b=await ml.get(`/items/${id}`).catch(e=>({err:String(e.code||e.message)}));return b.err?{id,err:b.err}:{id,status:b.status,sub:b.sub_status,vendidos:b.sold_quantity,precio:b.price,cat:b.catalog_product_id,title:b.title?.slice(0,50)};};
for(const [hid,h] of pares)out('par',{ean:h.ean,fuente:h.fuente,fecha:h.fecha,hermes:await info(hid),sbs:await info(sbs.get(String(h.ean)))});
// Gemelos por título de los DUPLIS activos recientes
const dup=await q(`SELECT DISTINCT item_id FROM ml_vintage_cloud_infractions_seen WHERE subgroup IN ('DUPLIS','DP')`);
for(const {item_id} of dup){const b=await ml.get(`/items/${item_id}`).catch(()=>null);if(!b||b.status!=='active')continue;
 const t=b.title.replace(/[^\p{L}\p{N} ]/gu,' ').split(/\s+/).slice(0,5).join(' ');
 const s=await ml.get(`/users/${S}/items/search?q=${encodeURIComponent(t)}&limit=20`).catch(e=>({err:String(e.code||e.message)}));
 const ids=(s?.results??[]).filter(x=>x!==item_id);const g=[];for(const x of ids.slice(0,6))g.push(await info(x));
 out('dup_activo',{id:item_id,title:b.title,gtin:(b.attributes||[]).find(a=>a.id==='GTIN')?.value_name,sku:b.seller_custom_field,cat:b.catalog_product_id,vendidos:b.sold_quantity,gemelos:g,err:s?.err});}
