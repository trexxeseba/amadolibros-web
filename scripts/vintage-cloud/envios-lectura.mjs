// SOLO LECTURA (23/12/2026, pedido de Seba): cómo están configurados los envíos y el plazo en nuestras cuentas y qué deja ver Mercado Libre de
// las publicaciones de un competidor. Solo GET: el cliente que se usa acá no expone put, post ni delete. Los registros de esta corrida son
// públicos: se imprimen solo campos de una lista permitida (nunca direcciones, mails, teléfonos ni nombres).
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {bulkItemsPath,bulkEntryItem} from '../../worker-sync/meli-bulk.js';
import {HERMES_SELLER_ID} from '../../hermes-monitor/lib.mjs';

import {d1Client} from './d1.mjs';
import {TABLES} from '../mercadolibre/catalogo-competidor.mjs';

const CP='11100'; // Ciudad Vieja, Montevideo
const plazo=x=>(x?.sale_terms??[]).find(t=>t?.id==='MANUFACTURING_TIME')?.value_name??null;
const envio=s=>s?{mode:s.mode??null,logistic_type:s.logistic_type??null,free_shipping:s.free_shipping??null,local_pick_up:s.local_pick_up??null,store_pick_up:s.store_pick_up??null,tags:s.tags??[]}:null;
export const resumenItem=i=>({id:i?.id??i?.item_id??null,titulo:i?.title??null,estado:i?.status??null,catalogo:i?.catalog_listing??null,producto:i?.catalog_product_id??null,user_product:i?.user_product_id??null,tipo:i?.listing_type_id??null,precio:i?.price??null,precio_original:i?.original_price??null,deal_ids:i?.deal_ids??null,stock:i?.available_quantity??null,internacional:i?.international_delivery_mode??null,pais:i?.seller_address?.country?.id??null,estado_uy:i?.seller_address?.state?.id??null,plazo:plazo(i),envio:envio(i?.shipping),tags:i?.tags??[],tienda_oficial:i?.official_store_id??null});
export const resumenOpciones=r=>(r?.options??[]).map(o=>({nombre:o?.name??null,costo:o?.cost??null,costo_lista:o?.list_cost??null,tipo:o?.shipping_method_type??null,entrega:o?.estimated_delivery_time?{tipo:o.estimated_delivery_time.type,fecha:o.estimated_delivery_time.date,despacho_h:o.estimated_delivery_time.handling??null,viaje_h:o.estimated_delivery_time.shipping??null,limite_pago:o.estimated_delivery_time.pay_before??null,plazo_disponibilidad:o.estimated_delivery_time.offset??null}:null}));
export const resumenPrefs=p=>({modes:p?.modes??null,local_pick_up:p?.local_pick_up??null,logistics:(p?.logistics??[]).map(l=>({mode:l?.mode,types:(l?.types??[]).map(t=>({type:t?.type,default:t?.default,status:t?.status}))})),mandatory:p?.mandatory_settings?.mode??null,tags:p?.tags??null,custom_calculator:!!p?.custom_calculator});
const resumenPromo=x=>({tipo:x?.type??null,sub_tipo:x?.sub_type??null,estado:x?.status??null,nombre:x?.name??null,desde:x?.start_date??null,hasta:x?.finish_date??null,pct_ml:x?.meli_percentage??null,pct_vendedor:x?.seller_percentage??null});

// Segunda parte: fotos guardadas del competidor (cuando Mercado Libre todavía dejaba leer sus ofertas), plazo máximo de la categoría Libros,
// la publicación propia del ISBN consultado y la fecha de entrega que calcula Mercado Libre para publicaciones nuestras con y sin plazo.
async function detalle(){
 const di=(k,v)=>console.log('LEC\t'+k+'\t'+JSON.stringify(v)),q=d1Client(),H=String(HERMES_SELLER_ID);
 const sql=async(k,t,p=[])=>{try{di(k,await q(t,p));}catch(e){di(k,{error:e.code??String(e)});}};
 await sql('fotos',`SELECT id,started_at,nivel,ventas_60d,productos,items,completa FROM ${TABLES.fotos} WHERE seller_id=? ORDER BY id DESC LIMIT 5`,[H]);
 await sql('logistica',`SELECT i.logistica,i.envio_gratis,COUNT(*) filas,COUNT(DISTINCT i.item_id) publicaciones,MIN(i.precio) min_precio,MAX(i.precio) max_precio FROM ${TABLES.items} i JOIN ${TABLES.fotos} f ON f.id=i.foto_id WHERE f.seller_id=? GROUP BY 1,2`,[H]);
 await sql('ejemplos',`SELECT i.item_id,i.producto,i.nombre,i.precio,i.cantidad,i.envio_gratis,i.logistica,f.started_at FROM ${TABLES.items} i JOIN ${TABLES.fotos} f ON f.id=i.foto_id WHERE f.id=(SELECT MAX(foto_id) FROM ${TABLES.items}) AND f.seller_id=? LIMIT 12`,[H]);
 await sql('martes',`SELECT i.item_id,i.precio,i.cantidad,i.envio_gratis,i.logistica,f.started_at FROM ${TABLES.items} i JOIN ${TABLES.fotos} f ON f.id=i.foto_id WHERE f.seller_id=? AND (i.isbn='9788415140153' OR i.nombre LIKE '%viejo profesor%') ORDER BY f.id DESC LIMIT 3`,[H]);
 for(const clave of ['vintage','libros']){
  const ml=crearCliente(fuenteTokenD1(CUENTAS[clave]),{concurrencia:2}),id=CUENTAS[clave].sellerId;
  const get=async p=>{try{return {ok:true,data:await ml.get(p)};}catch(e){return {ok:false,error:e.code??String(e),detalle:e.detalle?.message??null,causa:e.detalle?.cause??null};}};
  if(clave==='vintage'){const c=await get('/categories/MLU1196/sale_terms');di('plazo_maximo',c.ok?(c.data??[]).filter(t=>t.id==='MANUFACTURING_TIME'):c);}
  const ids=new Set();for(const sku of ['9788415140153','AMADO-AR-9788415140153']){const r=await get(`/users/${id}/items/search?seller_sku=${sku}`);if(r.ok)(r.data?.results??[]).forEach(x=>ids.add(x));}
  for(let g=0,scroll=null;g<10;g++){const u=new URLSearchParams({search_type:'scan',status:'active',limit:'100'});if(scroll)u.set('scroll_id',scroll);const r=await get(`/users/${id}/items/search?${u}`);if(!r.ok)break;(r.data?.results??[]).forEach(x=>ids.add(x));scroll=r.data?.scroll_id;if(!scroll)break;}
  const items=[],l=[...ids];for(let i=0;i<l.length;i+=20){const r=await get(bulkItemsPath(l.slice(i,i+20)));if(r.ok)for(const e of Array.isArray(r.data)?r.data:[]){const it=bulkEntryItem(e);if(it)items.push(it);}}
  const c={};for(const it of items){const k=`${plazo(it)??'sin plazo'}|${it.shipping?.mode}|${it.shipping?.logistic_type}`;c[k]=(c[k]??0)+1;}di('muestra_mayor',{cuenta:clave,leidas:items.length,combinaciones:c});
  for(const it of items.filter(i=>/9788415140153/.test(JSON.stringify([i.seller_custom_field,i.attributes]))||/viejo profesor/i.test(i.title??'')))di('mismo_libro',{cuenta:clave,...resumenItem(it)});
  const m=[...items.filter(plazo).slice(0,2),...items.filter(i=>!plazo(i)).slice(0,1)];
  for(const it of m)for(const ruta of [`/items/${it.id}/shipping_options?zip_code=${CP}&quantity=1`,`/items/${it.id}/shipping_options?city_to=TUxVQ0NJVTE2ZGI`,`/items/${it.id}/shipping_options`]){const o=await get(ruta);di('entrega_propia',{cuenta:clave,id:it.id,plazo:plazo(it),ruta:ruta.replace(/.*shipping_options/,''),...(o.ok?{opciones:resumenOpciones(o.data)}:o)});if(o.ok)break;}
 }
}
async function main(){
 if(process.argv.includes('--detalle'))return detalle();
 const di=(k,v)=>console.log('LEC\t'+k+'\t'+JSON.stringify(v));
 const leer=ml=>async p=>{try{return {ok:true,data:await ml.get(p)};}catch(e){return {ok:false,error:e.code??String(e),detalle:e.detalle?.message??null};}};
 const cuentas={};
 for(const clave of ['vintage','libros']){try{cuentas[clave]=leer(crearCliente(fuenteTokenD1(CUENTAS[clave]),{concurrencia:1}));}catch(e){di('sin_acceso',{cuenta:clave,error:e.code??String(e)});}}
 for(const [clave,get] of Object.entries(cuentas)){
  const id=CUENTAS[clave].sellerId;
  const pr=await get(`/users/${id}/shipping_preferences`);di('preferencias',{cuenta:clave,...(pr.ok?resumenPrefs(pr.data):pr)});
  const u=await get(`/users/${id}`);di('usuario',{cuenta:clave,...(u.ok?{pais:u.data?.country_id,tipo:u.data?.user_type,tags:u.data?.tags,shipping_modes:u.data?.shipping_modes??null,nivel:u.data?.seller_reputation?.level_id,lider:u.data?.seller_reputation?.power_seller_status,demoras:u.data?.seller_reputation?.metrics?.delayed_handling_time}:u)});
  const pm=await get(`/seller-promotions/users/${id}?app_version=v2`);di('promos_cuenta',{cuenta:clave,...(pm.ok?{lista:(pm.data?.results??[]).map(resumenPromo)}:pm)});
  // Muestra propia con y sin plazo.
  const s=await get(`/users/${id}/items/search?status=active&limit=100&orders=start_time_desc`),ids=s.ok?(s.data?.results??[]):[];
  const s2=await get(`/users/${id}/items/search?status=active&limit=100&orders=start_time_asc`);if(s2.ok)ids.push(...(s2.data?.results??[]));
  const q=await get(`/users/${id}/items/search?status=active&q=${encodeURIComponent('martes con mi viejo profesor')}&limit=5`);if(q.ok)ids.unshift(...(q.data?.results??[]));else di('busqueda_martes',{cuenta:clave,...q});
  const items=[];for(let i=0;i<ids.length;i+=20){const r=await get(bulkItemsPath(ids.slice(i,i+20)));if(r.ok)for(const e of Array.isArray(r.data)?r.data:[]){const it=bulkEntryItem(e);if(it)items.push(it);}}
  const cuenta={};for(const it of items){const k=`${plazo(it)??'sin plazo'}|${it.shipping?.mode}|${it.shipping?.logistic_type}|catalogo:${it.catalog_listing===true}`;cuenta[k]=(cuenta[k]??0)+1;}
  di('muestra_propia',{cuenta:clave,leidas:items.length,combinaciones:cuenta});
  const elegidos=[...items.filter(i=>/viejo profesor/i.test(i.title??'')).slice(0,2),...items.filter(i=>plazo(i)&&!i.catalog_listing).slice(0,2),...items.filter(i=>plazo(i)&&i.catalog_listing).slice(0,3),...items.filter(i=>!plazo(i)).slice(0,3)];
  for(const it of elegidos){
   const o=await get(`/items/${it.id}/shipping_options?zip_code=${CP}`),p=await get(`/seller-promotions/items/${it.id}?app_version=v2`);
   di('propia',{cuenta:clave,...resumenItem(it),opciones:o.ok?resumenOpciones(o.data):o,promos:p.ok?(Array.isArray(p.data)?p.data:[]).map(resumenPromo):p});
  }
 }
 // Competidor: lo que Mercado Libre deja leer con nuestra credencial.
 const get=cuentas.vintage;if(!get)return;
 const H=HERMES_SELLER_ID;
 const u=await get(`/users/${H}`);di('hermes_usuario',u.ok?{pais:u.data?.country_id,tipo:u.data?.user_type,tags:u.data?.tags??null,desde:u.data?.registration_date??null,ciudad:u.data?.address?.city??null,departamento:u.data?.address?.state??null,nivel:u.data?.seller_reputation?.level_id,lider:u.data?.seller_reputation?.power_seller_status,transacciones:u.data?.seller_reputation?.transactions?.total??null,metricas:u.data?.seller_reputation?.metrics??null}:u);
 for(const p of [`/sites/MLU/search?seller_id=${H}&limit=10`,`/users/${H}/items/search?limit=10`,'/user-products/MLUU5382576667','/sites/MLU/user-products-families/MLUU5382576667']){const r=await get(p);di('hermes_ruta',{ruta:p,ok:r.ok,...(r.ok?{claves:Object.keys(r.data??{}).slice(0,20),items:(r.data?.results??[]).slice(0,10).map(x=>typeof x==='string'?x:resumenItem(x))}:r)});}
 const productos=(process.env.PRODUCTOS??'').split(/[\s,]+/).filter(x=>/^MLU\d+$/.test(x)).slice(0,400);let vistas=0,leidos=0;const errores={},combos={};
 for(const pid of productos){
  if(vistas>=25)break;
  const r=await get(`/products/${pid}/items?limit=50`);
  if(!r.ok){errores[r.error]=(errores[r.error]??0)+1;if((errores.http_403??0)>=15&&!leidos)break;continue;}
  leidos++;
  for(const of of r.data?.results??[]){
   if(Number(of?.seller_id)!==H)continue;
   vistas++;const k=`${plazo(of)??'sin plazo'}|${of.shipping?.mode}|${of.shipping?.logistic_type}`;combos[k]=(combos[k]??0)+1;
   if(vistas<=8){const o=await get(`/items/${of.item_id}/shipping_options?zip_code=${CP}`),d=await get(`/items/${of.item_id}`);di('hermes_oferta',{...resumenItem(of),producto:pid,claves:Object.keys(of),opciones:o.ok?resumenOpciones(o.data):o,detalle:d.ok?resumenItem(d.data):d});}
  }
 }
 di('hermes_catalogo',{productos:productos.length,leidos,ofertas_hermes:vistas,errores,combinaciones:combos});
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)main().catch(e=>{console.log(JSON.stringify({envios:'error',error:e.code??e.message}));process.exit(1);});
