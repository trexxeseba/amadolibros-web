import {isbnDeSku,conSkuNeutro,busquedasSku} from './sku.mjs';
import '../lib/ip-risk-auto.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFullStock} from '../../astro-front/public/assets/meli-vintage-xlsx.mjs';
import {PublicationStore} from '../../worker-sync/publication-store.js';
import {createPublicationService} from '../../worker-sync/publication-engine.js';
import {createPublicationMeli,MercadoLibreError} from '../../worker-sync/publication-meli.js';
import {PublicationError,canonicalIsbn,stockIsFresh,quoteMercadoLibre,sha256,policyHash,normalizedTitle,VINTAGE_STOCK_MAX_HOURS} from '../../worker-sync/publication-policy.js';
import {createSbsStock} from '../../worker-sync/sbs-supplier-stock.js';
import {VintageBulkStore,createVintageBulkFetch,BULK_RUN} from '../../functions/_shared/meli-vintage-bulk.js';
import {vintagePolicy,VINTAGE_COMPETITIVE_MINIMUM_UYU} from '../../worker-sync/vintage-pricing.js';
import {openDatabase} from './db.mjs';
import {marcarSinConfirmar,anotarEspera,anotarEsperaMotor} from '../vintage-cloud/medicion.mjs';
import {conLecturasGuardadas} from './lecturas.mjs';
import {postCreateControl} from '../../worker-sync/post-control.js';
export const SELLER='2341378249';
// Tope duro del objetivo total (incluye los 5 del piloto). El objetivo vigente vive en la base
// (ml_vintage_pub_run_targets) y se sube con scripts/vintage-local/set-target.mjs.
export const MAX_TARGET_TOTAL=100000;
const ENDPOINT='https://www.amadolibros.com/operations/vintage-local';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const PICTURE_WAIT_TRIES=6,PICTURE_WAIT_MS=10000;
export function checkConfiguration(c,now=Date.now()){
 if(c?.version!==1||c.seller_id!==SELLER||c.app_id!=='4741021817925208'||c.run_id!==BULK_RUN||c.endpoint!==ENDPOINT||!/^[a-f0-9]{64}$/.test(c.key??''))throw new Error('invalid_vintage_connection');
 if(c.expires_at<=now)throw new Error('vintage_connection_expired');
 const p=vintagePolicy(c.policy);if(p.minimumSaleUyu<1600||p.availabilityDays!==18)throw new Error('invalid_vintage_policy');return p;
}
export function makeBroker(c,{fetcher=fetch}={}){
 return async(action,args={})=>{
  const res=await fetcher(ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+c.key,'Content-Type':'application/json'},body:JSON.stringify({action,args}),redirect:'manual',signal:AbortSignal.timeout(45000)});
  let body;try{body=await res.json();}catch{throw new MercadoLibreError('local_broker_unavailable',503);}
  if(!res.ok)throw new MercadoLibreError(/^[a-z0-9_]{1,100}$/.test(body.error??'')?body.error:'local_broker_rejected',res.status);return body;
 };
}
function identifiers(item){
 const values=[item.seller_custom_field,...(item.attributes??[]).filter(a=>['ISBN','GTIN','EAN','SELLER_SKU'].includes(a.id)).flatMap(a=>[a.value_name,...(a.values??[]).map(x=>x.name)]),...(item.variations??[]).flatMap(v=>[v.seller_custom_field,...(v.attributes??[]).filter(a=>['ISBN','GTIN','SELLER_SKU'].includes(a.id)).map(a=>a.value_name)])];
 const set=new Set();for(const value of values)try{set.add(canonicalIsbn(isbnDeSku(value)));}catch{}return [...set];
}
// price null: reconciliación de un alta de otra corrida (no se sabe qué precio se envió y
// Precio Ganador o la sincronización pueden haberlo cambiado después). Se exige lo que
// identifica al alta como nuestra (vendedor, ISBN, moneda, piso, 18 días) y no el precio
// exacto, la cantidad 1 ni que siga activa.
// picturesPending (la nube): un alta recién creada que Mercado Libre tiene pausada sólo porque
// todavía descarga las fotos se acepta sin esperar; lo demás se exige igual. Mercado Libre la
// activa sola al terminar la descarga.
export function checkCreated(item,isbn,price,{picturesPending=false}={}){
 const term=(item?.sale_terms??[]).find(x=>x.id==='MANUFACTURING_TIME');
 // Vendido antes de confirmarlo: sin stock pero con ventas sigue siendo nuestro alta.
 const sold=Number(item?.sold_quantity)>0&&item?.available_quantity===0&&['active','paused','closed'].includes(item?.status);
 const known=price!==null;
 const waitingPictures=picturesPending&&item?.status==='paused'&&(item?.sub_status??[]).includes('picture_download_pending')&&item?.available_quantity===1;
 const stateOk=known?sold||waitingPictures||item?.available_quantity===1&&item?.status==='active':sold||['active','paused'].includes(item?.status)&&Number(item?.available_quantity)>=1;
 if(String(item?.seller_id)!==SELLER||!identifiers(item).includes(isbn)||known&&item.price!==price||!(item.price>=VINTAGE_COMPETITIVE_MINIMUM_UYU)||item.currency_id!=='UYU'||!stateOk||Number(term?.value_struct?.number??parseInt(term?.value_name,10))!==18)throw new MercadoLibreError('created_item_check_failed',409);
}
// Sube el objetivo (sin el piloto) a `total`; nunca lo baja ni pasa MAX_TARGET_TOTAL.
export async function raiseTarget(store,total){
 const to=Math.min(total,MAX_TARGET_TOTAL)-5,current=await store.target(BULK_RUN);
 if(current&&to>current.target_published)await store.raiseTarget(BULK_RUN,to,MAX_TARGET_TOTAL-5);
}
// ¿Se llega de `from` a `to` siguiendo las enmiendas registradas en el servidor?
export function amendmentChain(amendments,from,to){
 if(!Array.isArray(amendments))return false;
 const next=new Map(amendments.filter(a=>/^[a-f0-9]{64}$/.test(a?.old_hash??'')&&/^[a-f0-9]{64}$/.test(a?.new_hash??'')).map(a=>[a.old_hash,a.new_hash]));
 const seen=new Set();let at=from;
 while(next.has(at)&&!seen.has(at)){seen.add(at);at=next.get(at);if(at===to)return true;}
 return false;
}
// Fecha en que Mercado Libre creó la ficha de catálogo de cada ISBN: da el orden de la cola (lo más nuevo primero).
export const FICHA_FECHAS_LOCAL='CREATE TABLE IF NOT EXISTS vintage_ficha_fechas (isbn TEXT PRIMARY KEY,creada TEXT,checked_at INTEGER NOT NULL DEFAULT 0)';
// 23/12/2026: el chequeo de stock corre antes con el mismo reloj de pedidos; si Mercado Libre le contestó "demasiados pedidos", el motor
// arrancaba con la pausa puesta y se caía sin publicar (5 horas seguidas esa madrugada). Ahora espera a que termine la pausa, hasta maxMs.
export async function conEsperaDePausa(pedir,{esperar=pause,maxMs=600000,onStatus=()=>{}}={}){
 let esperado=0;
 for(;;){
  try{return await pedir();}
  catch(error){
   const ms=Math.max(5000,(error?.retryAfter||0)*1000+1000);
   if(error?.status!==429||esperado+ms>maxMs)throw error;
   onStatus(JSON.stringify({state:'pausa_de_mercado_libre',seconds:Math.ceil(ms/1000)}));anotarEsperaMotor(ms);esperado+=ms;await esperar(ms);
  }
 }
}
export async function inspectWorkbook(file){
 const bytes=await fs.readFile(file),input=readFullStock(bytes);
 return {...input,source_sha256:await sha256('vintage-bulk-positive-v1:'+await sha256(bytes))};
}
export async function run({excel,connection,directory,target=1000,raiseTargetTo=0,intervalMs=2000,requestTimeoutMs=60000,statusEvery=1,keepIndexDays=0,classifiers=0,classifyOnly=false,maxValidated=300,trustPreparedMs=0,deferPictures=false,productNotFoundAsMissing=false,requeueReviewCodes=[],requeueSkippedOnce=[],blockedIsbns=null,blockedCatalogIds=null,duplicateIsbns=null,catalogOnly=false,shouldStop=null,stopCheckMs=15000,onCloseFailed=null,onClosed=null,onRetenido=null,validateOnly=0,limitNew=0,maxMs=0,robusto=false,restaurarCola=null,registro=null,onStatus=console.log,apiFactory=createPublicationMeli,brokerFactory=makeBroker,readWorkbook=inspectWorkbook,waitFor=pause}){
 if(!Number.isInteger(target)||target<5||target>MAX_TARGET_TOTAL||!Number.isInteger(validateOnly)||validateOnly<0||validateOnly>5)throw new Error('invalid_local_limits');
 const c=JSON.parse(await fs.readFile(connection,'utf8')),policy=checkConfiguration(c);
 if(await policyHash(policy)!==c.policy_hash)throw new Error('connection_policy_changed');
 const input=await readWorkbook(excel);
 if(!stockIsFresh(input.source_date,Date.now(),VINTAGE_STOCK_MAX_HOURS)||input.source_sha256!==c.source_sha256||Date.parse(input.source_date)!==Date.parse(c.source_date))throw new Error('workbook_does_not_match_current_approved_stock');
 await fs.mkdir(directory,{recursive:true});
 const db=openDatabase(path.join(directory,validateOnly?'validation.sqlite':'publisher.sqlite'));
 await db.prepare(FICHA_FECHAS_LOCAL).run();
 const broker=brokerFactory(c),env={ORDERS_DB:db,USER_ID:SELLER,APP_ID:c.app_id,ML_PUBLISHER_MODE:'enabled',ML_PUBLISH_QUEUE_ENABLED:'false'};
 let api,tokenCache=null,reservationsThisProcess=0,failedReadback=false,failedClose=false,capHit=false,sliceDone=false,brakeStop=false;
 const limited=createVintageBulkFetch({intervalMs,cooldownFloorMs:intervalMs<2000?15000:120000,parallel:classifiers>0,cacheTtlMs:classifiers>0?7*86400000:1800000}),rateLog=path.join(directory,'rate-limit-events.jsonl');let listingQuotaHit=false,malRelecturas=0;const reintentables=new Set();
 // Records which endpoint got a real 429 (no ids or tokens) and notices the listing-quota refusal.
 const watched=async(url,options)=>{
  const response=await limited(env,url,options);
  try{
   if(response.status===429)await fs.appendFile(rateLog,JSON.stringify({at:new Date().toISOString(),method:options?.method??'GET',endpoint:new URL(url).pathname.replace(/\d+/g,'#'),retry_after:response.headers.get('retry-after')})+'\n');
   else if(response.status>=400&&(options?.method??'GET')==='POST'&&/quota_exceeded|max_limit_publish/.test(await response.clone().text()))listingQuotaHit=true;
  }catch{}
  return response;
 };
 const lector=robusto?conLecturasGuardadas(watched):watched;
 api=apiFactory({sellerId:SELLER,timeouts:{request:requestTimeoutMs,create:60000},trustPreparedMs,productNotFoundAsMissing,catalogOnly,blockedCatalogIds,onRetenido,tokenProvider:async()=>{if(!tokenCache||tokenCache.expires_at<Date.now()+15000)tokenCache=await broker('token');return tokenCache.access_token;},tokenInvalidator:async(e,token)=>{tokenCache=null;await broker('invalidate',{access_token:token});},fetcher:(url,options)=>lector(url,options)});
 {const crear=api.create;api={...api,create:(e,payload,...a)=>crear(e,conSkuNeutro(payload),...a)};}
 // Motor robusto (23/12/2026): un "demasiados pedidos" al crear es un rechazo seguro (no se creó nada). Se espera y se
 // repite en el lugar, dentro del turno de 5 minutos; antes el libro quedaba "sin confirmar" para siempre.
 if(robusto){const crear=api.create;api={...api,create:(...a)=>conEsperaDePausa(()=>crear(...a),{esperar:waitFor,maxMs:180000,onStatus})};}
 const inFlight=new Set();
 class LocalStore extends VintageBulkStore{
  async reserve(seller,isbn,runId,now,cap,lease){
   if(validateOnly)throw new Error('validation_cannot_reserve');
   if(classifyOnly)throw new Error('classify_only_cannot_reserve');
   // Con la pausa puesta no se reserva: el libro vuelve a la cola sin dejar una reserva colgada.
   if(robusto){const rate=await this.stmt('SELECT cooldown FROM ml_vintage_bulk_rate WHERE id=1').first();if(rate?.cooldown>Date.now())throw new MercadoLibreError('vintage_rate_cooldown',429,Math.ceil((rate.cooldown-Date.now())/1000));}
   // Registro compartido con Hermes (26/12/2026, scripts/vintage-cloud/publicados.mjs). Ocupado o sin respuesta no es "cupo lleno"
   // (eso cortaría la tanda): el libro se aparta o se reintenta más tarde, y se sigue con el próximo.
   if(registro){
    let r;try{r=await registro.reservar(isbn);}catch{throw new MercadoLibreError('registro_no_disponible',503);}
    if(!r.reservado&&r.por.estado==='publicado'&&r.por.origen!=='sbs')throw new PublicationError('ya_publicado_por_hermes',409);
    if(!r.reservado&&r.por.estado!=='publicado')throw new MercadoLibreError('reservado_por_otro',503);
   }
   const result=await broker('reserve',{isbn,policy_hash:c.policy_hash});
   // Cupo del día lleno: no se va a crear, se deja libre.
   if(registro&&!result.reserved&&!result.receipt)await registro.soltar(isbn).catch(()=>{});
   // Reserva nuestra de un intento que Mercado Libre rechazó: la búsqueda por SKU ya comprobó que no existe.
   const propia=!result.reserved&&reintentables.has(isbn)&&result.receipt?.run_id===BULK_RUN&&result.receipt.state!=='published'&&!result.receipt.item_id;
   if(!result.reserved&&!propia){const r=result.receipt;if(r)await this.stmt('INSERT OR IGNORE INTO ml_pub_receipts VALUES(?,?,?,?,?,?,?)',SELLER,r.isbn,r.state,r.item_id??null,r.run_id,r.created_at,r.updated_at).run();return null;}
   reservationsThisProcess++;reintentables.delete(isbn);
   return super.reserve(seller,isbn,runId,now,cap,lease);
  }
  // Lista nueva del proveedor: el servidor borra el recorrido del inventario y lo rehace entero
  // (~15.000 publicaciones, un tercio de la corrida). Con keepIndexDays se conserva un recorrido
  // completo de hace menos de N días. No abre duplicados: los recibos, la reserva por ISBN en el
  // servidor y la búsqueda por SKU de cada candidato siguen igual.
  // El publicador no toma un candidato que un clasificador está revisando en este momento.
  // 14/12/2026 (Seba): la cola va por novedad. Primero los libros cuya ficha de catálogo es más nueva en Mercado Libre
  // (tabla vintage_ficha_fechas, que llena la acción "fechas" de la nube); los que no tienen fecha medida siguen el orden
  // de la planilla, como antes. La planilla de SBS viene por abecedario y no trae fecha de edición.
  async nextJob(id,now,publishing=true){
   const rows=(await this.stmt("SELECT j.* FROM ml_pub_jobs j JOIN ml_pub_runs r ON r.id=j.run_id LEFT JOIN ml_pub_stock s ON s.feed_id=r.feed_id AND s.isbn=j.isbn LEFT JOIN vintage_ficha_fechas f ON f.isbn=j.isbn WHERE j.run_id=? AND j.state IN ('pending','validated','retry') AND (?=1 OR j.state<>'validated') AND j.next_at<=? ORDER BY CASE j.state WHEN 'validated' THEN 0 ELSE 1 END,f.creada IS NULL,f.creada DESC,s.rowid IS NULL,s.rowid,j.isbn LIMIT ?",id,publishing?1:0,now,inFlight.size+1).all()).results;
   return rows.find(r=>!inFlight.has(r.isbn))??null;
  }
  async openJobs(id,now,limit=50,offset=0){return (await this.stmt("SELECT j.isbn FROM ml_pub_jobs j JOIN ml_pub_runs r ON r.id=j.run_id LEFT JOIN ml_pub_stock s ON s.feed_id=r.feed_id AND s.isbn=j.isbn LEFT JOIN vintage_ficha_fechas f ON f.isbn=j.isbn WHERE j.run_id=? AND j.state IN ('pending','retry') AND j.next_at<=? ORDER BY f.creada IS NULL,f.creada DESC,s.rowid IS NULL,s.rowid,j.isbn LIMIT ? OFFSET ?",id,now,limit,offset).all()).results.map(r=>r.isbn);}
  async attachFeed(id,feedId){
   const before=await this.run(id);let keep=null,rows=null;
   try{keep=JSON.parse(before?.index_json??'null');}catch{}
   const fresh=keepIndexDays>0&&keep?.done&&Date.now()-Date.parse(keep.completedAt??'')<keepIndexDays*86400000;
   if(fresh)rows=(await this.stmt('SELECT item_id,isbn,title_key,status FROM ml_pub_index WHERE run_id=?',id).all()).results;
   await super.attachFeed(id,feedId);
   if(rows)await this.saveIndex(id,keep,rows.map(r=>({id:r.item_id,isbn:r.isbn,titleKey:r.title_key,status:r.status})));
  }
  // Altas sin confirmar que ya se buscaron 8 veces sin aparecer (cerca de un día): se revisan una vez por semana y no
  // cada 6 horas. Eran cientos, y gastaban los pedidos que necesita la subida.
  async interrupted(id,now=Date.now()){
   if(!robusto)return super.interrupted(id,now);
   await this.stmt("UPDATE ml_pub_jobs SET state='uncertain',error_code='interrupted_create' WHERE run_id=? AND state='creating'",id).run();
   const dudosas=(await this.stmt("SELECT * FROM ml_pub_jobs WHERE run_id=? AND state='uncertain' AND next_at+(CASE WHEN attempts>=8 THEN 604800000 ELSE 0 END)<=? ORDER BY next_at,isbn LIMIT 5",id,now).all()).results;marcarSinConfirmar(dudosas.map(j=>j.isbn));return dudosas;
  }
  async receiptState(seller,isbn,state,itemId=null){
   if(state==='published'){
    try{
     // El precio enviado queda en el payload del trabajo; el Excel de hoy puede haber cambiado o no traer el ISBN.
     const job=await this.stmt('SELECT payload_json FROM ml_pub_jobs WHERE run_id=? AND isbn=?',BULK_RUN,isbn).first();
     // Sin payload (alta de otra corrida o de una base nueva) no se sabe qué precio se envió:
     // se verifica la identidad del alta sin exigir el precio exacto (checkCreated con null).
     let price=null,sentPublisher=null;try{const sent=JSON.parse(job?.payload_json??'null');price=sent?.price??null;sentPublisher=(sent?.attributes??[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a?.id))?.value_name??null;}catch{}
     if(!Number.isFinite(price))price=null;
     // Mercado Libre downloads pictures after the create, so a new item is briefly paused for that
     // reason only. Wait a bounded time for that exact state; any other mismatch fails at once.
     let created=null;
     for(let attempt=0;;attempt++){
      const item=await api.call(env,'/items/'+itemId);
      try{checkCreated(item,isbn,price,{picturesPending:deferPictures});created=item;break;}
      catch(error){
       if(item?.status!=='paused'||!(item.sub_status??[]).includes('picture_download_pending'))throw error;
       // Pictures still downloading after the wait: defer this book (the service retries it without a new POST
       // and reconciles it by SKU) instead of stopping the whole run. Any other mismatch still stops it.
       if(attempt>=PICTURE_WAIT_TRIES)throw new MercadoLibreError('created_item_pending_pictures',503);
       anotarEspera('fotos',PICTURE_WAIT_MS);await waitFor(PICTURE_WAIT_MS);
      }
     }
     // Control posterior (12/12/2026): lo que quedó publicado (título y atributos que puso la ficha) vuelve a pasar por el filtro de
     // propiedad intelectual, sin excepción por formato físico en digital/digitalización. Si no pasa se cierra y se RELEE para comprobarlo;
     // si no quedó cerrado se registra el MLU, se frena la tanda y se avisa. Corre también cuando el alta se reintenta o se reconcilia.
     const control=await postCreateControl({item:created,itemId,isbn,publisher:sentPublisher,put:(i,body)=>api.call(env,'/items/'+i,{method:'PUT',body}),get:i=>api.call(env,'/items/'+i),wait:waitFor,onCloseFailed,onClosed});
     if(control.cerrada===false){failedClose=true;throw new MercadoLibreError('post_control_close_failed',409);}
     if(control.cerrada)onStatus(JSON.stringify({state:'post_control_closed',item_id:itemId,motivo:control.riesgo}));
    }catch(error){// Un alta que no quedó como se mandó se aparta con su motivo; con tres en la misma corrida el problema es general y se frena.
     if(error.code==='created_item_check_failed'){malRelecturas++;failedReadback=!robusto||malRelecturas>=3;}throw error;}
   }
   // Si esto falla la reserva queda puesta y Hermes no lo toma: no se frena la subida por eso.
   if(registro&&state==='published'&&itemId&&!await registro.publicado(isbn,itemId).catch(()=>false))onStatus(JSON.stringify({state:'registro_sin_anotar',isbn}));
   await broker('report',{isbn,state,...(itemId?{item_id:itemId}:{})});return super.receiptState(seller,isbn,state,itemId);
  }
 }
 const s=new LocalStore(db,{sellerId:SELLER});
 let stopPool=null;
 try{
  await new PublicationStore(db).initialize();await s.initialize();
  if(registro&&!validateOnly)await registro.abrir();
  const supplier=createSbsStock({maxHours:VINTAGE_STOCK_MAX_HOURS});
  const feed=await supplier(env,'begin',{feed_id:c.feed_id,source_date:input.source_date,source_sha256:input.source_sha256,expected_rows:input.rows.length});
  if(feed.state!=='ready'){for(let i=0;i<input.rows.length;i+=200)await supplier(env,'import',{feed_id:c.feed_id,rows:input.rows.slice(i,i+200)});await supplier(env,'commit',{feed_id:c.feed_id});}
  for(const r of c.receipts??[]){if(r.seller_id!==SELLER)throw new Error('foreign_seller_receipt');await s.stmt('INSERT OR IGNORE INTO ml_pub_receipts VALUES(?,?,?,?,?,?,?)',SELLER,r.isbn,r.state,r.item_id??null,r.run_id,r.created_at,r.updated_at).run();}
  let existing=await s.run(BULK_RUN);
  if(existing&&existing.policy_hash!==c.policy_hash){
   // Sólo se acepta una política nueva si el servidor la registró como enmienda de la que
   // tiene la PC (cadena hash anterior -> nuevo). Cualquier otra diferencia sigue siendo fatal.
   if(!amendmentChain(c.amendments,existing.policy_hash,c.policy_hash))throw new Error('local_policy_changed_review_required');
   await s.stmt('UPDATE ml_pub_runs SET policy_json=?,policy_hash=?,approved_hash=? WHERE id=? AND policy_hash=?',JSON.stringify(policy),c.policy_hash,c.policy_hash,BULK_RUN,existing.policy_hash).run();
   await s.stmt("UPDATE ml_pub_jobs SET state='pending',payload_json=NULL,next_at=0,error_code=NULL WHERE run_id=? AND item_id IS NULL AND state IN ('pending','validated','retry') AND NOT EXISTS(SELECT 1 FROM ml_pub_receipts r WHERE r.seller_id=? AND r.isbn=ml_vintage_pub_jobs.isbn)",BULK_RUN,SELLER).run();
   onStatus(JSON.stringify({state:'policy_amended',from:existing.policy_hash.slice(0,12),to:c.policy_hash.slice(0,12)}));
   existing=await s.run(BULK_RUN);
  }
  if(existing&&existing.feed_id!==c.feed_id){
   await s.attachFeed(BULK_RUN,c.feed_id);
   await s.stmt("INSERT OR IGNORE INTO ml_pub_jobs(run_id,isbn,state) SELECT ?,isbn,'pending' FROM ml_pub_stock WHERE feed_id=?",BULK_RUN,c.feed_id).run();
  }
  // Base guardada entre corridas (la nube la cachea): una prueba anterior cortada vuelve a preflight.
  if(existing&&validateOnly&&['auth_error','stock_stale','paused','publishing'].includes(existing.state))await s.stmt("UPDATE ml_pub_runs SET state='preflight',approved_hash=NULL,preflight_limit=? WHERE id=? AND lease_until<?",validateOnly,BULK_RUN,Date.now()).run();
  if(existing&&!validateOnly&&['paused','auth_error','stock_stale'].includes(existing.state))await s.stmt("UPDATE ml_pub_runs SET state='publishing' WHERE id=? AND lease_until<?",BULK_RUN,Date.now()).run();
  if(existing&&!validateOnly)await s.reopenForRaisedTarget(BULK_RUN,Date.now());
  if(!existing){
   await s.createRun({id:BULK_RUN,feedId:c.feed_id,policy,policyHash:c.policy_hash,now:Date.now()});
   if(Array.isArray(c.inventory)&&c.inventory_checkpoint){
    await s.saveIndex(BULK_RUN,c.inventory_checkpoint,c.inventory.map(x=>({id:x.item_id,isbn:x.isbn,titleKey:x.title_key,status:x.status})));
    for(const x of c.identifiers??[])await db.prepare('INSERT OR IGNORE INTO ml_vintage_bulk_identifiers VALUES(?,?,?)').bind(BULK_RUN,x.isbn,x.item_id).run();
   }
   // Un recibo de un libro que ya no viene en la lista de hoy no tiene fila de trabajo en una base
   // nueva (la nube arranca vacía en cada corrida): se crea antes de marcarlo.
   for(const r of c.receipts??[])if(r.run_id===BULK_RUN){await s.stmt("INSERT OR IGNORE INTO ml_pub_jobs(run_id,isbn,state) VALUES(?,?,'pending')",BULK_RUN,r.isbn).run();await s.job(BULK_RUN,r.isbn,r.state==='published'?'published':'uncertain',{itemId:r.item_id??undefined});}
   if(validateOnly)await s.stmt("UPDATE ml_pub_runs SET state='preflight',approved_hash=NULL,preflight_limit=? WHERE id=?",validateOnly,BULK_RUN).run();
  }
  // Base nueva: los apartados con su motivo vuelven de D1, así no se evalúan de nuevo miles de libros.
  if(!existing&&!validateOnly&&restaurarCola)await restaurarCola(db);
  // Base nueva (la nube arranca cada corrida desde D1): el objetivo vuelve al de createRun y hay
  // que subirlo al de campaign.json, como hace set-target en la PC.
  if(!existing&&!validateOnly&&raiseTargetTo){await raiseTarget(s,raiseTargetTo);await s.reopenForRaisedTarget(BULK_RUN,Date.now());}
  // Complete inventory scans persist locally; resume does not start again.
  const localApi={...api,async indexSlice(e,index){
   const next=structuredClone(index);
   if(!next.pending.length){
    const q=new URLSearchParams({search_type:'scan',limit:'100'});if(next.scroll)q.set('scroll_id',next.scroll);
    let page;try{page=await api.call(e,`/users/${SELLER}/items/search?${q}`);}catch(error){if(!next.scroll||![400,404,410].includes(error.status))throw error;q.delete('scroll_id');next.scroll=null;page=await api.call(e,`/users/${SELLER}/items/search?${q}`);}
    if(page.seller_id!==undefined&&String(page.seller_id)!==SELLER)throw new Error('inventory_seller_mismatch');
    if(page.results===null||Array.isArray(page.results)&&!page.results.length)return {index:{...next,done:true,completedAt:new Date().toISOString()},items:[]};
    if(!Array.isArray(page.results)||page.results.some(x=>!/^MLU\d+$/.test(x)))throw new Error('inventory_invalid');
    next.pending=page.results;next.scroll=page.scroll_id??null;
   }
   const consumed=next.pending.slice(0,100),ids=[],items=[];
   for(const id of consumed)if(!await s.stmt('SELECT item_id FROM ml_pub_index WHERE run_id=? AND item_id=?',BULK_RUN,id).first())ids.push(id);
   for(let i=0;i<ids.length;i+=20){
    const group=ids.slice(i,i+20),result=await api.call(e,'/items/bulk?ids='+group.join(',')),remaining=new Set(group);
    if(!Array.isArray(result)||result.length!==group.length)throw new Error('inventory_incomplete');
    for(const r of result){const item=r.body;if((r.status_code??r.code)!==200||String(item?.seller_id)!==SELLER||!remaining.delete(item.id))throw new Error('inventory_item_invalid');
     const isbns=identifiers(item);items.push({id:item.id,isbn:isbns[0]??null,titleKey:normalizedTitle(item.title??item.family_name),status:item.status});
     for(const isbn of isbns)await db.prepare('INSERT OR IGNORE INTO ml_vintage_bulk_identifiers VALUES(?,?,?)').bind(BULK_RUN,isbn,item.id).run();
    }
   }
   return {index:{...next,pending:next.pending.slice(consumed.length),seen:next.seen+items.length},items};
  },async skuItems(e,isbn){const ids=new Set(await api.skuItems(e,isbn));for(const q of busquedasSku(isbn)){const result=await api.call(e,`/users/${SELLER}/items/search?${q}`);if(!Array.isArray(result.results)||result.results.some(x=>!/^MLU\d+$/.test(x)))throw new Error('sku_lookup_invalid');result.results.forEach(x=>ids.add(x));}return [...ids];}};
  const service=createPublicationService({sellerId:SELLER,api:localApi,storeFactory:()=>s,maxJobsPerTick:1,maxIndexSlicesPerTick:1,stockMaxHours:VINTAGE_STOCK_MAX_HOURS,onRetenido});
  const identity=await conEsperaDePausa(()=>api.account(env),{esperar:waitFor,onStatus});if(String(identity.id)!==SELLER)throw new Error('seller_mismatch');
  // Revisiones que con la configuración actual se pueden volver a intentar (p. ej. ficha 404 que
  // ahora se publica sin catálogo): vuelven a pendiente. Nunca toca altas hechas ni dudosas.
  for(const code of requeueReviewCodes)if(/^[a-z0-9_]{1,60}$/.test(code))await s.stmt("UPDATE ml_pub_jobs SET state='pending',error_code=NULL,payload_json=NULL,next_at=0 WHERE run_id=? AND state='review' AND error_code=? AND item_id IS NULL",BULK_RUN,code).run();
  // Retenidos por un motivo que una regla nueva pudo haber resuelto (14/12/2026: ficha sin formato, cuando el proveedor confirma papel):
  // vuelven a pendiente UNA sola vez por motivo, para que el filtro los evalúe de nuevo. Si los retiene otra vez, ahí quedan.
  await s.stmt('CREATE TABLE IF NOT EXISTS vintage_reencolados (code TEXT PRIMARY KEY,at INTEGER NOT NULL,jobs INTEGER NOT NULL)').run();
  for(const code of requeueSkippedOnce)if(/^ip_risk_[a-z0-9_]{1,60}$/.test(code)&&!(await s.stmt('SELECT 1 FROM vintage_reencolados WHERE code=?',code).first())){
   const r=await s.stmt("UPDATE ml_pub_jobs SET state='pending',error_code=NULL,payload_json=NULL,next_at=0 WHERE run_id=? AND state='skipped_ip_risk' AND error_code=? AND item_id IS NULL",BULK_RUN,code).run();
   const jobs=Number(r?.meta?.changes??r?.changes??0);
   await s.stmt('INSERT INTO vintage_reencolados (code,at,jobs) VALUES (?,?,?)',code,Date.now(),jobs).run();
   onStatus(JSON.stringify({reencolados:{code,jobs}}));
  }
  if(robusto&&!validateOnly){
   // Altas que Mercado Libre rechazó sin crear nada, buscadas por SKU al menos dos veces sin aparecer:
   //  - por exceso de pedidos: vuelven a la cola (antes de crear se busca otra vez por SKU);
   //  - por datos (400, 404, 409, 422): se apartan con su motivo.
   const rechazadas=(await s.stmt("SELECT isbn FROM ml_pub_jobs WHERE run_id=? AND state='uncertain' AND item_id IS NULL AND attempts>=3 AND error_code IN ('vintage_rate_cooldown','vintage_rate_budget','ml_http_429') LIMIT 200",BULK_RUN).all()).results;
   for(const {isbn} of rechazadas){
    const r=await s.receipt(SELLER,isbn);if(r&&(r.state==='published'||r.item_id))continue;
    await db.batch([s.stmt("DELETE FROM ml_pub_receipts WHERE seller_id=? AND isbn=? AND state<>'published' AND item_id IS NULL",SELLER,isbn),s.stmt("UPDATE ml_pub_jobs SET state='pending',attempts=0,next_at=0,payload_json=NULL WHERE run_id=? AND isbn=?",BULK_RUN,isbn)]);
    reintentables.add(isbn);
   }
   const apartadas=await s.stmt("UPDATE ml_pub_jobs SET state='review' WHERE run_id=? AND state='uncertain' AND item_id IS NULL AND attempts>=3 AND error_code IN ('ml_http_400','ml_http_404','ml_http_409','ml_http_422')",BULK_RUN).run();
   onStatus(JSON.stringify({sin_confirmar:{vuelven_a_la_cola:rechazadas.length,apartadas:Number(apartadas?.meta?.changes??0)}}));
  }
  // ISBN de publicaciones pausadas por riesgo de propiedad intelectual: nunca se vuelven a dar de alta.
  if(blockedIsbns&&blockedIsbns.size)for(const isbn of blockedIsbns)if(/^\d{13}$/.test(isbn))await s.stmt("UPDATE ml_pub_jobs SET state='skipped_ip_risk',error_code='ip_risk_bloqueada',payload_json=NULL WHERE run_id=? AND isbn=? AND state IN ('pending','validated','retry','review')",BULK_RUN,isbn).run();
  // ISBN que Hermes (Arnoia, Celesa, GLIC) ya publicó en Vintage: SBS no los duplica. Mercado Libre marca los
  // duplicados (DUPLIS) y da de baja una de las dos (09/12/2026).
  if(duplicateIsbns&&duplicateIsbns.size)for(const isbn of duplicateIsbns)if(/^\d{13}$/.test(isbn))await s.stmt("UPDATE ml_pub_jobs SET state='skipped_duplicate',error_code='ya_publicado_por_hermes',payload_json=NULL WHERE run_id=? AND isbn=? AND state IN ('pending','validated','retry','review')",BULK_RUN,isbn).run();
  // Clasificadores: revisan candidatos pendientes en paralelo (sólo lecturas a Mercado Libre) y los
  // dejan 'validated' o descartados. Nunca reservan ni crean: las altas las hace sólo el publicador,
  // de a una, con la reserva por ISBN del servidor.
  const classifyStats={};let stopClassify=false,classifyAuthError=false;
  const countState=state=>{classifyStats[state]=(classifyStats[state]??0)+1;};
  async function classifierWorker(){
   while(!stopClassify){
    const current=await s.run(BULK_RUN);let index={};try{index=JSON.parse(current.index_json);}catch{}
    if(!index.done){await waitFor(3000);continue;}
    if(!classifyOnly&&((await s.counts(BULK_RUN)).find(x=>x.state==='validated')?.n??0)>=maxValidated){await waitFor(2000);continue;}
    const isbn=(await s.openJobs(BULK_RUN,Date.now(),classifiers*3+1)).find(i=>!inFlight.has(i));
    if(!isbn){if(classifyOnly)return;await waitFor(5000);continue;}
    inFlight.add(isbn);
    try{
     const r=await service.classify(env,BULK_RUN,isbn);countState(r.state);
     if(r.state==='auth_error'){classifyAuthError=true;stopClassify=true;}
     else if(r.state==='stock_stale')stopClassify=true;
     else if(r.state==='transient'){
      await s.stmt("UPDATE ml_pub_jobs SET next_at=? WHERE run_id=? AND isbn=? AND state IN ('pending','retry')",Date.now()+300000,BULK_RUN,isbn).run();
      if(r.status===429)await waitFor(Math.max(15000,(r.retryAfter||0)*1000));
     }
    }catch{countState('error');await s.stmt("UPDATE ml_pub_jobs SET next_at=? WHERE run_id=? AND isbn=? AND state IN ('pending','retry')",Date.now()+300000,BULK_RUN,isbn).run();}
    finally{inFlight.delete(isbn);}
   }
  }
  const pool=classifiers>0&&!validateOnly?Promise.all(Array.from({length:classifiers},classifierWorker)):null;
  // Pase lo que pase en el ciclo principal, los clasificadores terminan antes de cerrar la base.
  stopPool=async()=>{stopClassify=true;if(pool)await pool.catch(()=>{});};
  // Sólo clasificar: recorre el inventario si hace falta (sin tick, así nunca se llega a crear) y
  // espera a los clasificadores hasta el tiempo dado o hasta que no queden pendientes.
  if(classifyOnly){
   const started=Date.now();let last=0;
   try{
    for(;;){
     if(maxMs&&Date.now()-started>=maxMs)break;
     const current=await s.run(BULK_RUN);let index={};try{index=JSON.parse(current.index_json);}catch{}
     if(!index.done){const slice=await localApi.indexSlice(env,index);await s.saveIndex(BULK_RUN,slice.index,slice.items);continue;}
     if(!pool||classifyAuthError)break;
     const done=await Promise.race([pool.then(()=>true),waitFor(15000).then(()=>false)]);
     if(Date.now()-last>60000){last=Date.now();onStatus(JSON.stringify({at:new Date().toISOString(),mode:'classify_only',classified:classifyStats}));}
     if(done)break;
    }
   }finally{stopClassify=true;if(pool)await pool;}
   const counts=await s.counts(BULK_RUN);
   return {state:classifyAuthError?'auth_error':'classified',classified:classifyStats,counts,minutes:Math.round((Date.now()-started)/600)/100,published_total:5+await s.publishedCount(BULK_RUN)};
  }
  const start=5+await s.publishedCount(BULK_RUN);let batchStart=start;
  let remoteCache=null,reservationsAtStatus=0,ticks=0,lastStopCheck=0;
  // Turno de publicación: con maxMs el motor cede el tiempo restante a la corrección de
  // precios de lo ya publicado (reparto 70/30 del día, lo fija el autorun).
  const turnStarted=Date.now();
  for(;;){
   if(maxMs&&Date.now()-turnStarted>=maxMs){sliceDone=true;break;}
   // Freno externo (vigía de propiedad intelectual): se consulta cada stopCheckMs, no sólo al arrancar.
   if(shouldStop&&Date.now()-lastStopCheck>=stopCheckMs){lastStopCheck=Date.now();if(await shouldStop()){brakeStop=true;break;}}
   // El estado del servidor (altas del día, total) se pide cada statusEvery vueltas; entre medio se
   // suman las reservas propias, así el tope diario se respeta igual.
   if(!remoteCache||ticks%statusEvery===0){remoteCache=await broker('status');reservationsAtStatus=reservationsThisProcess;}
   ticks++;
   const extra=reservationsThisProcess-reservationsAtStatus,remote={...remoteCache,daily_created:(remoteCache.daily_created??0)+extra,published_total:(remoteCache.published_total??0)+extra},hasUncertain=(await s.counts(BULK_RUN)).some(x=>['creating','uncertain'].includes(x.state)&&x.n>0);const dailyCap=Number.isInteger(remote.daily_cap)&&remote.daily_cap>0?remote.daily_cap:1000;if(!validateOnly)await s.stmt('UPDATE ml_pub_runs SET daily_cap=? WHERE id=? AND daily_cap<>?',dailyCap,BULK_RUN,dailyCap).run();if(remote.daily_created>=dailyCap&&!validateOnly&&!hasUncertain){capHit=true;const capped={at:new Date().toISOString(),seller_id:SELLER,state:'daily_cap_reached',published_total:remote.published_total};await fs.writeFile(path.join(directory,'status.json'),JSON.stringify(capped,null,2));onStatus(JSON.stringify(capped));break;}
   if(!validateOnly&&(remote.published_total>=target||limitNew&&reservationsThisProcess>=limitNew))break;
   const result=await service.tick(env,BULK_RUN),summary=await s.summary(BULK_RUN),published=5+await s.publishedCount(BULK_RUN),status={at:new Date().toISOString(),seller_id:SELLER,mode:validateOnly?'validate_only':'publish',published_total:published,run:summary,state:result.state??summary.state,...(result.error?{error:result.error}:{})};
   if(failedClose)status.state='stopped_close_failed';else if(failedReadback)status.state='stopped_item_readback_failed';else if(listingQuotaHit)status.state='stopped_listing_quota';
   await fs.writeFile(path.join(directory,'status.json'),JSON.stringify(status,null,2));onStatus(JSON.stringify(status));
   if(failedClose||failedReadback||listingQuotaHit)break;
   if(validateOnly&&summary.state==='ready'||['stock_stale','auth_error','complete','complete_with_review'].includes(summary.state))break;
   const activeRun=await s.run(BULK_RUN);
   let wait=Math.max(statusEvery>1?200:1000,activeRun.backoff_until-Date.now(),result.state==='busy'?Math.min(15000,Math.max(1000,activeRun.lease_until-Date.now())):0,remote.daily_created>=dailyCap?60000:0);
   const descanso=published-batchStart>=25;if(descanso){batchStart=published;wait=Math.max(wait,20000);}
   if(activeRun.backoff_until>Date.now())anotarEsperaMotor(activeRun.backoff_until-Date.now());
   else if(wait>1000)anotarEspera(descanso?'descanso_cada_25':'otra',wait);
   if(wait>1000)onStatus(JSON.stringify({state:'waiting',seconds:Math.ceil(wait/1000)}));await waitFor(wait);
  }
  stopClassify=true;if(pool)await pool;
  if(validateOnly)await fs.writeFile(path.join(directory,'items.preview.json'),JSON.stringify(await s.preview(BULK_RUN),null,2));
  const final=failedClose?'stopped_close_failed':brakeStop?'stopped_brake':failedReadback?'stopped_item_readback_failed':listingQuotaHit?'stopped_listing_quota':capHit?'daily_cap_reached':sliceDone?'time_slice_done':(await s.run(BULK_RUN)).state;
  if(sliceDone)await fs.writeFile(path.join(directory,'status.json'),JSON.stringify({at:new Date().toISOString(),seller_id:SELLER,state:final,published_total:5+await s.publishedCount(BULK_RUN)},null,2));
  return {state:final,published_total:5+await s.publishedCount(BULK_RUN),...(classifiers>0?{classified:classifyStats}:{})};
 }finally{if(stopPool)await stopPool();db.close();}
}
async function main(){
 const args=process.argv.slice(2),get=name=>args[args.indexOf(name)+1];
 if(args.includes('--inspect')){const x=await inspectWorkbook(get('--excel'));console.log(JSON.stringify({source_date:x.source_date,rows:x.rows.length,rejected:x.rejected,duplicate_isbns:x.duplicate_isbns,source_sha256:x.source_sha256,fresh:stockIsFresh(x.source_date)}));return;}
 const result=await run({excel:get('--excel'),connection:get('--connection'),directory:get('--directory'),target:Number(args.includes('--target')?get('--target'):1000),validateOnly:Number(args.includes('--validate-only')?get('--validate-only'):0),limitNew:Number(args.includes('--limit-new')?get('--limit-new'):0),maxMs:args.includes('--max-minutes')?Math.max(0,Number(get('--max-minutes'))||0)*60000:0});console.log(JSON.stringify({finished:true,...result}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{console.error(JSON.stringify({error:error.code??error.message??'local_failure',stage:error.stage??null,status:error.status??null}));process.exitCode=1;});
