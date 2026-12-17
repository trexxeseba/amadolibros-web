// Vintage sales -> Airtable; operational summary -> one owned ML note per order.
// Never log customer/order data: this repository and Actions logs are public.
import {normalizeIsbn,itemIsbn} from '../../precios-amado/src/isbn.mjs';
export const SELLER = '2341378249';
export const BASE = 'appA7zwO1Yo0FGTvz';
export const TABLE = 'tblhcKFTWeTJwH5GJ';
// Opción de color propia en Canal: distingue las ventas de Vintage de las consultas de Amado Libros.
export const CHANNEL = 'VINTAGE';
export const START = '2026-11-09T03:00:00.000Z';
export const F = {
 id:'ML Venta ID', pack:'ML Pack ID', buyer:'Comprador ML', sale:'Estado venta ML',
 shipping:'Estado envío ML', follow:'Seguimiento para ML', sync:'Sincronización ML',
 noteId:'Nota ML ID', noteText:'Nota ML sincronizada', synced:'Última sincronización ML',
 category:'Categoría', title:'Título', date:'Fecha consulta', state:'Estado', channel:'Canal',
 detail:'Detalle canal', price:'Precio', payment:'Medio de pago',
 notes:'NOTAS', responsible:'Responsable', supplier:'Pedido en', bought:'Fecha compra',
 eta:'Entrega estimada', seen:'Visto',
 // Datos de una consulta de Amado Libros: si una fila los tiene, nunca se rellena.
 message:'Mensaje original', quote:'Cotización enviada', client:'Cliente', photo:'Foto'
};
export const fail = code => Object.assign(new Error(code), {code});
export const safeError = e => /^[a-z0-9_]+$/.test(e?.code || '') ? e.code : 'error_no_clasificado';
export function id(value) {
 if (typeof value === 'number' && !Number.isSafeInteger(value)) throw fail('id_inseguro');
 const s=String(value ?? '');
 if (!/^\d{1,18}$/.test(s)) throw fail('id_invalido');
 return s;
}
const clean = value => String(value ?? '').replace(/\s+/g,' ').trim();
const short = (value,n) => [...clean(value)].slice(0,n).join('');
export function validateOrder(o,expected) {
 if(id(o.id)!==id(expected)||String(o.seller?.id)!==SELLER)throw fail('venta_cuenta_incorrecta');
 if(o.currency_id!=='UYU')throw fail('moneda_no_uyu');
 if(!Array.isArray(o.order_items)||!o.order_items.length)throw fail('venta_sin_items');
 if(!Number.isFinite(o.total_amount)||o.total_amount<0||!Number.isFinite(Date.parse(o.date_created)))throw fail('venta_invalida');
 return o;
}
export function noteTarget(o) {
 return o.pack_id ? '/packs/'+id(o.pack_id)+'/notes' : '/orders/'+id(o.id)+'/notes';
}
export function unpackNotes(body) {
 const a=Array.isArray(body)?body:Array.isArray(body?.results)?body.results:null;
 if(!a)throw fail('notas_respuesta_invalida');
 return a.flatMap(x=>Array.isArray(x?.results)?x.results:[x]).map(n=>{
  if(!n||n.id===undefined||typeof n.note!=='string')throw fail('nota_invalida');
  return {...n,id:String(n.id)};
 });
}
export function buildSummary(f,orderId) {
 const parts=['[AMADO '+id(orderId)+']',
  'Gestión: '+short(f[F.state]||'pendiente',35)];
 if(f[F.responsible])parts.push('Resp: '+short(f[F.responsible],20));
 if(f[F.supplier])parts.push('Proveedor: '+short(f[F.supplier],30));
 if(f[F.bought])parts.push('Compra: '+short(f[F.bought],10));
 if(f[F.eta])parts.push('Prevista: '+short(f[F.eta],10));
 if(f[F.sale] && f[F.sale]!=='paid')parts.push('ML: '+short(f[F.sale],24));
 if(f[F.shipping])parts.push('Envío: '+short(f[F.shipping],40));
 if(f[F.follow])parts.push('Acción: '+clean(f[F.follow]));
 return short(parts.join(' | '),300);
}
export function selectNote(notes,f,orderId) {
 const marker='[AMADO '+id(orderId)+']';
 const owned=notes.filter(n=>n.note.startsWith(marker));
 if(owned.length>1)throw fail('notas_duplicadas_revisar');
 const saved=f[F.noteId];
 if(saved && (!owned.length || owned[0].id!==saved))throw fail('nota_borrada_o_identidad_cambiada');
 if(owned[0] && f[F.noteText] && owned[0].note!==f[F.noteText] && owned[0].note!==buildSummary(f,orderId))throw fail('nota_editada_manualmente');
 // After uncertain POST, adopt only an exact match; never adopt arbitrary marker text.
 if(owned[0] && !f[F.noteText] && owned[0].note!==buildSummary(f,orderId))throw fail('nota_sin_recibo_revisar');
 return owned[0]||null;
}
export function importedFields(o,shipment) {
 const f={
  [F.id]:id(o.id),[F.pack]:o.pack_id?id(o.pack_id):'',
  [F.buyer]:clean([o.buyer?.first_name,o.buyer?.last_name,o.buyer?.nickname].filter(Boolean).join(' | ')),
  [F.sale]:o.status,[F.shipping]:shipment?clean([shipment.status,shipment.substatus].filter(Boolean).join(' / ')):'sin envío informado'
 };
 return f;
}

const buyerName = o => clean([o.buyer?.first_name,o.buyer?.last_name].filter(Boolean).join(' ')) || clean(o.buyer?.nickname) || 'sin cliente';
export const legacyTitle = o => o.order_items.map(i=>clean(i.item?.title)+' × '+i.quantity).join('\n');
// Publicación * ISBN * SKU * cliente. items: Map(item_id -> publicación de ML).
export function saleTitle(o,items) {
 const star = v => clean(v).replace(/\s*\*\s*/g,' ');
 return o.order_items.map(line=>{
  const {isbn,sku}=lineCodes(line,items.get(String(line.item?.id||'')));
  const units=line.quantity>1?' (x'+line.quantity+')':'';
  return [star(line.item?.title)+units,isbn||'sin ISBN',star(sku)||'sin SKU',star(buyerName(o))].join(' * ');
 }).join('\n');
}
export function lineCodes(line,item) {
 const variation=(item?.variations||[]).find(v=>String(v.id)===String(line.item?.variation_id));
 const attr=(src,key)=>{const a=(src?.attributes||[]).find(x=>x?.id===key);return a?.value_name||a?.values?.[0]?.name||'';};
 const sku=clean(line.item?.seller_sku||line.item?.seller_custom_field||variation?.seller_custom_field||attr(variation,'SELLER_SKU')||item?.seller_custom_field||attr(item,'SELLER_SKU'));
 const isbn=itemIsbn(variation)||itemIsbn(item)||normalizeIsbn(sku.match(/(?:^|\D)(97[89]\d{10})(?!\d)/)?.[1]);
 return {isbn,sku};
}
// Una sola lectura por publicación y corrida.
export function itemReader(ml) {
 const cache=new Map();
 return async itemId=>{
  if(!/^MLU\d+$/.test(itemId))throw fail('publicacion_invalida');
  if(!cache.has(itemId)){
   const item=await ml.get('/items/'+itemId+'?include_attributes=all');
   if(item.id!==itemId||String(item.seller_id)!==SELLER)throw fail('publicacion_cuenta_incorrecta');
   cache.set(itemId,item);
  }
  return cache.get(itemId);
 };
}
export async function orderItems(o,readItem) {
 const items=new Map();
 for(const line of o.order_items){const itemId=String(line.item?.id||'');items.set(itemId,await readItem(itemId));}
 return items;
}
export async function classifyOrder(o,items) {
 const kinds=[];
 for(const line of o.order_items){
  const itemId=String(line.item?.id||'');
  const item=items.get(itemId);
  if(!item)throw fail('publicacion_invalida');
  if(!item.domain_id)throw fail('tipo_libro_no_verificable');
  if(item.domain_id!=='MLU-BOOKS'){kinds.push('notBook');continue;}
  const term=(item.sale_terms||[]).find(t=>t.id==='MANUFACTURING_TIME');
  const days=Number(term?.value_struct?.number ?? String(term?.value_name||'').match(/^\s*(\d+)/)?.[1] ?? 0);
  if(!Number.isFinite(days))throw fail('plazo_no_verificable');
  kinds.push(days>0?'demand':'stock');
 }
 if(kinds.every(k=>k==='demand'))return 'demand';
 if(kinds.includes('demand'))throw fail('orden_mixta_revisar');
 return kinds.includes('notBook')?'notBook':'stock';
}

export function newFields(o,shipment,items) {
 return {...importedFields(o,shipment),
  [F.title]:saleTitle(o,items),
  [F.date]:o.date_created,[F.state]:shipment?.status==='delivered'?'entregado':'pago_total',[F.channel]:CHANNEL,
  [F.follow]:'Verificar si ya se compró al proveedor y completar seguimiento.',
  [F.detail]:'Mercado Libre | AMADO_VINTAGE | Venta '+id(o.id),
  [F.price]:o.total_amount,[F.payment]:'Mercado Pago',[F.seen]:false,
  [F.notes]:'Venta importada por API. Importe total de la orden en UYU; no es el neto liquidado. Pago del cliente confirmado; compra al proveedor NO confirmada.\nDetalle: https://www.mercadolibre.com.uy/ventas/'+id(o.id)+'/detalle\n'+o.order_items.map(i=>'Publicación '+clean(i.item?.id)+' | cantidad '+i.quantity+' | precio unitario '+i.unit_price).join('\n')
 };
}
const sameTitle = (a,b) => clean(a).replace(/[\s.]+$/,'')===clean(b).replace(/[\s.]+$/,'');
const filled = v => Array.isArray(v)?v.length>0:v!==undefined&&v!==null&&v!=='';
// Qué se le puede corregir a una fila existente sin pisar al equipo:
// - el título, solo si sigue siendo el que cargó el proceso;
// - los datos base que faltan, solo si la fila no tiene una consulta de Amado Libros adentro.
export function repairs(fields,o,shipment,items) {
 const fresh=newFields(o,shipment,items),out={};
 const title=fields[F.title];
 if(!filled(title)||title.includes('[título truncado en email]')||sameTitle(title,legacyTitle(o)))out[F.title]=fresh[F.title];
 const customer=[F.message,F.quote,F.client,F.photo].some(k=>filled(fields[k]));
 if(!customer)for(const k of [F.date,F.state,F.price])if(!filled(fields[k]))out[k]=fresh[k];
 return out;
}
export const needsRepair = (f,o) => !filled(f[F.title])||f[F.title].includes('[título truncado en email]')||sameTitle(f[F.title],legacyTitle(o))||[F.date,F.state,F.price].some(k=>!filled(f[k]));
// Venta caída en Mercado Libre: se marca sola solo si todavía nadie compró el libro.
// Si ya está comprado (o en otro estado del equipo) no se toca: ese libro hay que resolverlo.
export const CANCELLED = 'CANCELADO';
export const shouldCancel = (f,o) => o.status==='cancelled' && f[F.state]==='pago_total' && !filled(f['Pedido en']) && !filled(f['Fecha compra']);
const changed = (before,after) => Object.fromEntries(Object.entries(after).filter(([k,v])=>(before[k]??'')!==v));
export async function syncSales({ml,at,real=false,start=START,now=()=>new Date().toISOString(),wait=ms=>new Promise(r=>setTimeout(r,ms))}) {
 const stats={read:0,created:0,updated:0,notesWritten:0,unchanged:0,aliases:0,skippedStock:0,skippedNotBook:0,repaired:0,cancelled:0,withIsbn:0,withSku:0,errors:0};
 const me=await ml.get('/users/me');
 if(String(me.id)!==SELLER||me.site_id!=='MLU')throw fail('token_no_es_vintage');
 const readItem=itemReader(ml);
 const count=(o,items)=>{const c=o.order_items.map(l=>lineCodes(l,items.get(String(l.item?.id||''))));if(c.every(x=>x.isbn))stats.withIsbn++;if(c.every(x=>x.sku))stats.withSku++;};
 const rows=await at.list();
 const byId=new Map();
 for(const r of rows){
  const key=id(r.fields[F.id]);
  if(byId.has(key))throw fail('airtable_venta_duplicada');
  byId.set(key,r);
 }
 const discovered=await ml.search(start);
 const orderCache=new Map(), packOrders=new Map();
 for(const orderId of discovered.map(id)){
  const o=validateOrder(await ml.get('/orders/'+orderId),orderId);
  orderCache.set(orderId,o);
  if(o.pack_id){const p=id(o.pack_id);packOrders.set(p,[...(packOrders.get(p)||[]),orderId]);}
 }
 // Email sale links can carry a pack ID. Resolve only an exact, unambiguous
 // API relationship, before importing anything; never match by title/buyer.
 for(const [key,row] of [...byId]){
  if(orderCache.has(key)||!packOrders.has(key))continue;
  const matches=packOrders.get(key);
  if(matches.length!==1)throw fail('pack_email_con_varias_ordenes_revisar');
  const canonical=matches[0];
  if(byId.has(canonical))throw fail('airtable_pack_y_orden_duplicados');
  const fields={[F.id]:canonical,[F.pack]:key};
  if(real)await at.patch(row.id,fields);
  row.fields={...row.fields,...fields};
  byId.delete(key);byId.set(canonical,row);stats.aliases++;
 }
 const ids=[...new Set([...byId.keys(),...discovered.map(id)])];
 for(const orderId of ids){
  let row=byId.get(orderId);
  try {
   const o=orderCache.get(orderId)||validateOrder(await ml.get('/orders/'+orderId),orderId);
   stats.read++;
   if(!row && (o.status!=='paid'||Date.parse(o.date_created)<Date.parse(start)))continue;
   let items=null;
   if(!row){
    items=await orderItems(o,readItem);
    const kind=await classifyOrder(o,items);
    if(kind!=='demand'){stats[kind==='stock'?'skippedStock':'skippedNotBook']++;continue;}
   }
   let shipment=null;
   if(o.shipping?.id)shipment=await ml.get('/shipments/'+id(o.shipping.id));
   const incoming=importedFields(o,shipment);
   if(!row){
    if(!real){stats.created++;count(o,items);await ml.get(noteTarget(o)).then(unpackNotes); continue;}
    // La fila nace completa en una sola escritura: nunca queda una fila a medio
    // cargar que alguien pueda confundir con una fila libre.
    row=await at.create(newFields(o,shipment,items));stats.created++;count(o,items);
   }else{
    let fix={};
    if(needsRepair(row.fields,o)){
     items=await orderItems(o,readItem);
     fix=repairs(row.fields,o,shipment,items);
     if(Object.keys(fix).length){stats.repaired++;count(o,items);}
    }
    if(shouldCancel({...row.fields,...fix},o)){fix[F.state]=CANCELLED;stats.cancelled++;}
    const patch=changed(row.fields,{...incoming,...fix});
    if(real&&Object.keys(patch).length){await at.patch(row.id,patch);stats.updated++;}
   }
   // Reread immediately before composing: keep current human edits.
   if(real)row=await at.get(row.id);
   const f={...row.fields,...incoming};
   if (!ml.write) {
    // Read every available surface: a seller may have used the order or the pack.
    const archive = 'Respaldo notas manuales ML';
    const targets = [...new Set([noteTarget(o), '/orders/'+orderId+'/notes'])];
    const previous = f[archive] || '';
    let snapshot = previous;
    let unavailable = false;
    for (const path of targets) {
     try {
      for (const entry of unpackNotes(await ml.get(path))) {
       if (!entry.note || (entry.id === String(f[F.noteId]) && entry.note === f[F.noteText])) continue;
       const block = path+' #'+entry.id+'\n'+entry.note;
       if (!snapshot.split('\n\n---\n\n').includes(block)) snapshot += (snapshot?'\n\n---\n\n':'')+block;
      }
     } catch { unavailable = true; }
    }
    if (real) await at.patch(row.id,{
     ...(snapshot!==previous ? {[archive]:snapshot} : {}),
     [F.sync]:unavailable?'Solo lectura ML: lectura parcial':'Solo lectura ML',
     [F.synced]:now()
    });
    if (unavailable) stats.errors++;
    continue;
   }
   const desired=buildSummary(f,orderId), target=noteTarget(o);
   const notes=unpackNotes(await ml.get(target));
   const old=selectNote(notes,f,orderId);
   if(!real){if(!old||old.note!==desired)stats.notesWritten++;else stats.unchanged++;continue;}
   if(!old||old.note!==desired){
    // No blind write retries. A timeout is reconciled by reading this marker next run.
    await ml.write(old?'PUT':'POST',old?target+'/'+encodeURIComponent(old.id):target,{note:desired});
    stats.notesWritten++;
   }else stats.unchanged++;
   let confirmed;
   // ML can acknowledge a note before its GET is consistent. Retry reads only.
   for(const delay of [0,1000,2000,4000,8000]){
    if(delay)await wait(delay);
    confirmed=unpackNotes(await ml.get(target)).filter(n=>n.note.startsWith('[AMADO '+orderId+']'));
    if(confirmed.length===1&&confirmed[0].note===desired)break;
    if(confirmed.length>1)throw fail('notas_duplicadas_revisar');
   }
   if(confirmed.length!==1||confirmed[0].note!==desired)throw fail('nota_no_confirmada');
   // Detect a human edit during the API call; next run sends the new content.
   const latest=await at.get(row.id);
   const stillCurrent=buildSummary({...latest.fields,...incoming},orderId)===desired;
   await at.patch(row.id,{
    [F.noteId]:confirmed[0].id,[F.noteText]:desired,
    [F.sync]:stillCurrent?'OK':'Pendiente: seguimiento cambió durante la sincronización',
    [F.synced]:now()
   });
  }catch(e){
   stats.errors++;
   if(real&&row)await at.patch(row.id,{[F.sync]:'Error: '+safeError(e)}).catch(()=>{});
   // Only fixed error codes, never response bodies, IDs, names or notes.
   if(ml.reportError)ml.reportError(safeError(e));
  }
 }
 return stats;
}
