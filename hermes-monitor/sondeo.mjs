// Sondeo de SOLO LECTURA: publicaciones activas de Vintage sin plazo de disponibilidad.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {idsActivos} from '../precio-ganador/src/publicaciones.mjs';
import {bulkItemsPath, bulkEntryItem} from '../worker-sync/meli-bulk.js';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:4});
const yo=await ml.get('/users/me');
const ids=await idsActivos(ml,yo.id);
const lotes=[];for(let i=0;i<ids.length;i+=20)lotes.push(ids.slice(i,i+20));
const leer=async l=>{for(let n=0;n<3;n++){try{return await ml.get(bulkItemsPath(l,'id,title,category_id,domain_id,sale_terms,price,available_quantity,date_created,catalog_listing,seller_custom_field'));}catch{await new Promise(r=>setTimeout(r,800));}}return [];};
const sin=[];
for(let i=0;i<lotes.length;i+=4)for(const r of await Promise.all(lotes.slice(i,i+4).map(leer)))for(const e of Array.isArray(r)?r:[]){const it=bulkEntryItem(e);if(!it?.id)continue;
 if(!(it.sale_terms??[]).some(t=>t.id==='MANUFACTURING_TIME'))sin.push(it);}
const libro=x=>x.category_id==='MLU1196'||/BOOKS/.test(x.domain_id??'');
console.log('SIN_PLAZO',sin.length,'libros',sin.filter(libro).length,'otros',sin.filter(x=>!libro(x)).length);
const porCat={};for(const x of sin)porCat[x.domain_id??x.category_id]=(porCat[x.domain_id??x.category_id]||0)+1;
console.log('DOMINIOS',JSON.stringify(Object.entries(porCat).sort((a,b)=>b[1]-a[1]).slice(0,15)));
for(const x of sin.filter(libro).slice(0,60))console.log('L',x.id,'|',String(x.title).slice(0,50),'|',x.price,'|',x.available_quantity,'|',String(x.date_created).slice(0,10),'|',x.catalog_listing,'|',x.seller_custom_field);
console.log('IDS_LIBROS',sin.filter(libro).map(x=>x.id).join(','));
