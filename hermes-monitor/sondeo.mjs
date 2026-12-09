// Sondeo temporal de SOLO LECTURA: estado del control de stock SBS y duplicados en Vintage.
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();const cuenta=CUENTAS.vintage;const ml=crearCliente(fuenteTokenD1(cuenta),{concurrencia:2});const S=String(cuenta.sellerId);
const out=(k,v)=>console.log(k,JSON.stringify(v));
out('stock_estados',await q(`SELECT desired_status,applied_status,last_error,count(*) n,min(next_at) min_next,max(attempts) max_att FROM ml_vintage_cloud_stock_sync GROUP BY 1,2,3 ORDER BY n DESC`));
out('stock_pendientes_pausa',await q(`SELECT count(*) n,sum(next_at<=?) vencidas FROM ml_vintage_cloud_stock_sync WHERE desired_status='paused' AND (applied_status IS NULL OR applied_status<>'paused')`,[Date.now()]));
out('stock_falta_desde',await q(`SELECT count(*) n,sum(desired_status IS NULL) sin_decidir FROM ml_vintage_cloud_stock_sync WHERE missing_since>0`));
// Duplicados marcados por ML
const dup=await q(`SELECT item_id,subgroup,created FROM ml_vintage_cloud_infractions_seen WHERE subgroup IN ('DUPLIS','DP') ORDER BY created`);
const hermes=JSON.parse(await fs.readFile(new URL('./hermes-items.json',import.meta.url),'utf8'));
const receipts=new Map((await q(`SELECT isbn,item_id FROM ml_pub_receipts WHERE seller_id=? AND state='published' AND item_id IS NOT NULL`,[S])).map(r=>[r.item_id,r.isbn]));
out('recibos_sbs',receipts.size);
const sbsIsbn=new Map([...receipts].map(([i,isbn])=>[isbn,i]));
const cruce=Object.entries(hermes).filter(([id,h])=>sbsIsbn.has(String(h.ean))).map(([id,h])=>({hermes:id,sbs:sbsIsbn.get(String(h.ean)),ean:h.ean,fuente:h.fuente,fecha:h.fecha}));
out('cruce_hermes_sbs_n',cruce.length);out('cruce_muestra',cruce.slice(0,10));
const eanCount={};for(const h of Object.values(hermes))eanCount[h.ean]=(eanCount[h.ean]||0)+1;
out('hermes_ean_repetido',Object.entries(eanCount).filter(([,n])=>n>1).length);
const ids=dup.map(d=>d.item_id).filter(Boolean);
for(let i=0;i<ids.length;i+=20){const r=await ml.get(`/items?ids=${ids.slice(i,i+20).join(',')}&attributes=id,status,sub_status,title,catalog_product_id,seller_custom_field,catalog_listing,date_created,sold_quantity,attributes`);
 for(const e of r??[]){const b=e.body||{};const gtin=(b.attributes||[]).find(a=>a.id==='GTIN')?.value_name;
  out('dup_item',{id:b.id,status:b.status,sub:b.sub_status,title:b.title?.slice(0,60),cat:b.catalog_product_id,cl:b.catalog_listing,sku:b.seller_custom_field,gtin,creado:b.date_created,vendidos:b.sold_quantity,en_recibos:receipts.has(b.id),en_hermes:!!hermes[b.id]});
  if(b.catalog_product_id){const s=await ml.get(`/users/${S}/items/search?catalog_product_id=${b.catalog_product_id}`).catch(e=>({err:String(e.code||e.message)}));out('  gemelos_cat',{id:b.id,res:s?.results??s});}
  if(gtin){const s=await ml.get(`/users/${S}/items/search?seller_sku=AMADO-AR-${String(gtin).split(',')[0].trim()}`).catch(e=>({err:String(e.code||e.message)}));out('  gemelos_sku',{id:b.id,res:s?.results??s});}
 }}
