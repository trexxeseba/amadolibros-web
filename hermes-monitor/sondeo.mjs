// Sondeo temporal de SOLO LECTURA: estado del control de stock SBS y duplicados en Vintage.
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();const cuenta=CUENTAS.vintage;const ml=crearCliente(fuenteTokenD1(cuenta),{concurrencia:2});const S=String(cuenta.sellerId);
const out=(k,v)=>console.log(k,JSON.stringify(v));
// Duplicados marcados por ML
const dup=await q(`SELECT item_id,subgroup,created FROM ml_vintage_cloud_infractions_seen WHERE subgroup IN ('DUPLIS','DP') ORDER BY created`);
const hermes=JSON.parse(await fs.readFile(new URL('./hermes-items.json',import.meta.url),'utf8'));
const receipts=new Map((await q(`SELECT isbn,item_id FROM ml_vintage_cloud_stock_sync`)).map(r=>[r.item_id,r.isbn]));
out('recibos_sbs',receipts.size);
const sbsIsbn=new Map([...receipts].map(([i,isbn])=>[isbn,i]));
const cruce=Object.entries(hermes).filter(([id,h])=>sbsIsbn.has(String(h.ean))).map(([id,h])=>({hermes:id,sbs:sbsIsbn.get(String(h.ean)),ean:h.ean,fuente:h.fuente,fecha:h.fecha}));
out('cruce_hermes_sbs_n',cruce.length);out('cruce_muestra',cruce.slice(0,10));
const eanCount={};for(const h of Object.values(hermes))eanCount[h.ean]=(eanCount[h.ean]||0)+1;
out('hermes_ean_repetido',Object.entries(eanCount).filter(([,n])=>n>1).length);
const ids=dup.map(d=>d.item_id).filter(Boolean);
for(const id of ids){const b=await ml.get(`/items/${id}`).catch(e=>({id,err:String(e.code||e.message)}));
 if(b.err){out('dup_item',b);continue;}
 const gtin=(b.attributes||[]).find(a=>a.id==='GTIN')?.value_name;const isbn=String(gtin||'').split(',')[0].trim();
 out('dup_item',{id:b.id,status:b.status,sub:b.sub_status,title:b.title?.slice(0,60),cat:b.catalog_product_id,cl:b.catalog_listing,sku:b.seller_custom_field,gtin,creado:b.date_created,vendidos:b.sold_quantity,en_sbs:receipts.has(b.id),en_hermes:!!hermes[b.id],sbs_mismo_isbn:sbsIsbn.get(isbn)??null,hermes_mismo_isbn:Object.entries(hermes).filter(([,h])=>String(h.ean)===isbn).map(([k])=>k)});
}
