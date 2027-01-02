// Vigía de infracciones de propiedad intelectual de Amado Vintage (después de la suspensión del
// 08/11/2026: hubo dos avisos de Mercado Libre antes y el publicador siguió como si nada).
//
// En cada corrida lee /moderations/infractions de la cuenta. Si aparece una infracción de propiedad
// intelectual que no estaba vista:
//  - deja el FRENO puesto en D1 (ml_vintage_cloud_flags, clave 'freno_pi'): el publicador no publica
//    más hasta que Seba lo libere (acción 'liberar_freno' del workflow);
//  - manda un mail de ALARMA con la publicación y el motivo.
// La primera vez toma como vistas las infracciones que ya existen (no salta por las viejas).
// Sólo lee de Mercado Libre; escribe sólo en sus tablas de D1.
import {isbnDeSku,isbnFinal} from '../vintage-local/sku.mjs';
import '../lib/ip-risk-auto.mjs';
import {listasDeCopia,soloRetirar} from '../lib/ip-risk-copia.mjs';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {sendMail} from './aviso.mjs';
import {ipRisk} from '../../worker-sync/ip-risk.js';
import {bulkItemsPath,bulkEntryItem} from '../../worker-sync/meli-bulk.js';

export const SELLER='2341378249';
export const FLAG='freno_pi';
const SEEN='ml_vintage_cloud_infractions_seen',FLAGS='ml_vintage_cloud_flags';
// Publicaciones pausadas por riesgo de propiedad intelectual (por el vigía o por la pausa masiva):
// la sincronización de stock nunca las reactiva y el publicador nunca las vuelve a dar de alta.
export const BLOCKED='ml_vintage_cloud_ip_blocked';
export async function blockedSchema(query){
 await query(`CREATE TABLE IF NOT EXISTS ${BLOCKED} (item_id TEXT PRIMARY KEY,isbn TEXT,motivo TEXT,at INTEGER NOT NULL,catalog_id TEXT)`);
 // Tablas viejas sin catalog_id (12/12/2026: se bloquea también la ficha de catálogo): se agrega la columna una sola vez.
 const cols=await query(`SELECT name FROM pragma_table_info('${BLOCKED}')`);
 if(!cols.some(c=>c.name==='catalog_id'))await query(`ALTER TABLE ${BLOCKED} ADD COLUMN catalog_id TEXT`);
}
export async function blockItems(query,rows,now=Date.now()){await blockedSchema(query);for(const r of rows)await query(`INSERT INTO ${BLOCKED}(item_id,isbn,motivo,at,catalog_id) VALUES(?,?,?,?,?) ON CONFLICT(item_id) DO UPDATE SET motivo=excluded.motivo,catalog_id=COALESCE(excluded.catalog_id,${BLOCKED}.catalog_id)`,[r.item_id,r.isbn??null,r.motivo??'',now,r.catalog_id??null]);}
export async function blockedIds(query){await blockedSchema(query);return new Set((await query(`SELECT item_id FROM ${BLOCKED}`)).map(r=>String(r.item_id)));}
export async function blockedCatalogIds(query){await blockedSchema(query);return new Set((await query(`SELECT catalog_id FROM ${BLOCKED} WHERE catalog_id IS NOT NULL AND catalog_id<>''`)).map(r=>String(r.catalog_id)));}
// Hasta el 28/12/2026 los libros que no eran de SBS se bloquearon con el SKU entero (NOYHA-978…): se reconocen también por su ISBN.
export async function blockedIsbns(query){await blockedSchema(query);return new Set((await query(`SELECT isbn FROM ${BLOCKED} WHERE isbn IS NOT NULL AND isbn<>''`)).flatMap(r=>[String(r.isbn),isbnFinal(r.isbn)]).filter(Boolean));}

// Qué publicaciones activas se parecen a una denunciada: misma editorial, o mismo patrón del filtro
// de propiedad intelectual. Decisión de Seba (08/11/2026): ante una denuncia no se defiende, se
// pausa la denunciada y lo parecido, cuanto antes.
export function similarTo(denounced,candidates){
 const pub=String(denounced?.publisher??'').trim().toLowerCase();
 const risk=ipRisk(denounced?.title,denounced?.publisher);
 return candidates.filter(c=>c.id!==denounced.id&&c.status==='active'&&((pub&&String(c.publisher??'').trim().toLowerCase()===pub)||(risk&&ipRisk(c.title,c.publisher)===risk)));
}

// ¿Es una infracción de propiedad intelectual? Por subgrupo o por el texto del motivo.
// Infracciones que cuentan como problema real además de las de propiedad intelectual: productos prohibidos o
// denuncias confirmadas. Las de fotos, categoría, precio, duplicadas y datos de contacto son avisos de calidad:
// se anotan pero no frenan (Seba, 13/11/2026: sólo frenar ante un problema real).
export const SERIOUS_SUBGROUP=/BRAND_PROTECTION|DENYLIST|TABACO|ALIMENTOS|ARMAS|MEDICAMENTOS/i;
export const isSerious=infraction=>isIp(infraction)||SERIOUS_SUBGROUP.test(String(infraction?.filter_subgroup??''));
export function isIp(infraction){
 const sub=String(infraction?.filter_subgroup??'');
 const reason=String(infraction?.reason??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
 // PPPI1..PPPI6 son los motivos de denuncia de propiedad intelectual (PPPI6: derechos sobre imágenes).
 return /COPIAS|REPLICA|PI_|FAKE|COUNTERFEIT|INTELLECTUAL|PPPI\d?/i.test(sub)||/propiedad intelectual|falsific|no era original|originalidad|replica|copia no autorizada|derechos de autor|imagen(es)? (sin autorizacion|protegida)/.test(reason);
}

async function schema(query){
 await query(`CREATE TABLE IF NOT EXISTS ${SEEN} (id TEXT PRIMARY KEY,item_id TEXT,subgroup TEXT,ip INTEGER NOT NULL,created TEXT,seen_at INTEGER NOT NULL)`);
 await query(`CREATE TABLE IF NOT EXISTS ${FLAGS} (key TEXT PRIMARY KEY,value TEXT NOT NULL,at INTEGER NOT NULL)`);
 // pendiente=1: denuncia anotada cuya reacción todavía no terminó bien (28/12/2026). Antes quedaba como vista apenas se anotaba: si la
 // corrida se cortaba o la reacción fallaba, no se atendía nunca. "tomada" es la corrida responsable: una sola a la vez.
 // Las filas viejas quedan sin marca: ya se atendieron.
 const cols=async()=>new Set((await query(`SELECT name FROM pragma_table_info('${SEEN}')`)).map(c=>c.name));
 let hay=await cols();
 for(const [c,tipo] of [['pendiente','INTEGER'],['tomada','TEXT'],['tomada_at','INTEGER'],['intentos','INTEGER']])if(!hay.has(c)){
  try{await query(`ALTER TABLE ${SEEN} ADD COLUMN ${c} ${tipo}`);}catch(e){hay=await cols();if(!hay.has(c))throw e;}// otra corrida la agregó a la vez
 }
}
// Frenos (13/12/2026, Seba): queda UN solo freno, el de DENUNCIA (clave freno_pi): una infracción, denuncia, aviso grave, reputación o un
// cierre que no se pudo comprobar. Sólo lo levanta Seba (liberar_freno). Una lectura limpia nunca lo toca.
// Se SACÓ el freno de lectura: si el vigía no puede leer el estado de la cuenta (falla, datos incompletos o vigía desactualizado) avisa por mail
// pero NO corta la publicación. Si Mercado Libre suspende la cuenta, él mismo no deja publicar.
export const FLAG_AVISO_LECTURA='aviso_lectura',FLAG_LECTURA_VIEJO='freno_lectura',OK_FLAG='vigia_ok';
const problem=(code,detail={})=>Object.assign(new Error(code),{code,detail});
export const errCode=e=>[e?.code,e?.message].find(x=>/^[a-z0-9_]{1,100}$/.test(x??''))??'vigia_fallo';
// 18/12/2026 (Seba): vuelve un freno de lectura, pero con margen. Si el vigía pasa 2 horas seguidas sin poder leer (desde la
// primera falla), las altas se frenan solas; la primera lectura válida borra el aviso y el freno se levanta solo, sin pedírselo a nadie.
// El mail sale recién a la 3.ª falla seguida (una falla suelta no avisa) y otro cuando entra el freno.
export const FALLAS_PARA_AVISAR=3,MS_PARA_FRENAR=2*3600000;
export async function brakeOn(query,{now=Date.now()}={}){
 await schema(query);
 const row=(await query(`SELECT value,at FROM ${FLAGS} WHERE key=?`,[FLAG]))[0];
 if(row)return {...JSON.parse(row.value),at:row.at,tipo:'denuncia'};
 const av=(await query(`SELECT value,at FROM ${FLAGS} WHERE key=?`,[FLAG_AVISO_LECTURA]))[0];
 if(av&&now-Number(av.at)>=MS_PARA_FRENAR){let v={};try{v=JSON.parse(av.value)??{};}catch{}return {motivo:'vigia_sin_lectura_2h',fuente:v.fuente??null,que:v.que??null,at:av.at,tipo:'lectura'};}
 return null;
}
export async function releaseBrake(query){await schema(query);await query(`DELETE FROM ${FLAGS} WHERE key=?`,[FLAG]);}
// Lectura válida y completa de `fuente` ('denuncias' o 'senales'): anota la hora y borra el aviso de lectura de esa fuente (y la marca vieja de freno de lectura).
// Cuándo fue la última lectura completa de denuncias. Sin ejecutor: la haga quien la haga. Con ejecutor ('servidor'): sólo las suyas,
// para que el vigía de GitHub o el que corre dentro de SBS no tapen que el del servidor se cayó. null: todavía no hubo.
const ejecutorValido=e=>/^[a-z]{1,20}$/.test(e??'')?e:null;
export async function ultimaLectura(query,ejecutor=null){
 await schema(query);
 return Number((await query(`SELECT at FROM ${FLAGS} WHERE key=?`,[ejecutorValido(ejecutor)?`${OK_FLAG}_${ejecutor}`:OK_FLAG]))[0]?.at)||null;
}
export async function markReadOk(query,now=Date.now(),fuente='denuncias'){
 await schema(query);
 const ejecutor=ejecutorValido(process.env.VIGIA_EJECUTOR);
 if(fuente==='denuncias')for(const k of [OK_FLAG,...(ejecutor?[`${OK_FLAG}_${ejecutor}`]:[])])await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[k,'1',now]);
 await query(`DELETE FROM ${FLAGS} WHERE key=?`,[FLAG_LECTURA_VIEJO]);
 const row=(await query(`SELECT value FROM ${FLAGS} WHERE key=?`,[FLAG_AVISO_LECTURA]))[0];
 let stored=null;try{stored=JSON.parse(row?.value??'null');}catch{}
 if(row&&(stored?.fuente??'denuncias')===fuente)await query(`DELETE FROM ${FLAGS} WHERE key=?`,[FLAG_AVISO_LECTURA]);
}
const CAB_VIGIA=['APP: AMADO VINTAGE (VIGÍA DE MERCADO LIBRE)','PROYECTO: FILTRO DE PROPIEDAD INTELECTUAL','COMETIDO: AVISAR CUANDO EL VIGÍA NO PUEDE LEER EL ESTADO DE LA CUENTA Y FRENAR LAS ALTAS SI PASAN 2 HORAS SIN LECTURA'];
const PIE_VIGIA=['','Cómo desactivarlo o modificarlo:','- Este aviso sale de scripts/vintage-cloud/vigia-pi.mjs (función failClosed); el workflow "Vintage vigía" corre cada ~7 minutos.','- Cambiar cuántas fallas avisan o cuántas horas frenan: FALLAS_PARA_AVISAR y MS_PARA_FRENAR en ese mismo archivo.','- Apagar el vigía entero: desactivar el workflow "Vintage vigía" en Actions.'];
// El vigía no pudo leer o recibió datos incompletos. Cuenta las fallas seguidas (se reinician con una lectura válida):
// mail a la 3.ª falla y mail cuando pasan 2 horas desde la primera (ahí brakeOn frena las altas). Devuelve qué mail mandó, o null.
// Una reacción tarda menos que el corte de la tarea (8 minutos). Pasado este tiempo, una denuncia que sigue pendiente es de una
// corrida que se cortó: la retoma la siguiente. Antes no, para no reaccionar dos veces si hay otro vigía corriendo.
export const PENDIENTE_MS=15*60000;
// Veces que se intenta atender una denuncia. Después queda pendiente para revisarla a mano y la vigilancia avisa (sinAtender).
export const MAX_INTENTOS=4;
// Denuncias que siguen sin atender pasada una hora: o se agotaron los intentos, o ningún vigía corre.
export async function sinAtender(query,now=Date.now()){
 try{return (await query(`SELECT id,item_id,intentos FROM ${SEEN} WHERE pendiente=1 AND COALESCE(tomada_at,seen_at)<?`,[now-4*PENDIENTE_MS])).map(f=>({id:String(f.id),item:f.item_id??null,intentos:Number(f.intentos??0)}));}
 catch{return [];}// tabla anterior al cambio: nada pendiente
}
export async function failClosed(query,{fuente='denuncias',que,detalle,send=sendMail,now=Date.now(),runUrl=null}){
 let enviar=null,v=null,desde=now;
 try{
  await schema(query);
  const before=(await query(`SELECT value,at FROM ${FLAGS} WHERE key=?`,[FLAG_AVISO_LECTURA]))[0];
  if(!before){
   v={motivo:'vigia_sin_lectura',fuente,que,detalle:String(detalle??'').slice(0,100),fallas:1,avisado:false,frenado:false};
   if(FALLAS_PARA_AVISAR<=1){v.avisado=true;enviar='aviso';}
   await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[FLAG_AVISO_LECTURA,JSON.stringify(v),now]);
  }else{
   try{v=JSON.parse(before.value)??{};}catch{v={};}
   desde=Number(before.at)||now;
   // Un aviso anterior a este cambio ya mandó su mail: no se repite.
   if(v.fallas===undefined){v.fallas=1;v.avisado=true;}
   v.fallas+=1;v.que=que;v.detalle=String(detalle??'').slice(0,100);
   if(!v.avisado&&v.fallas>=FALLAS_PARA_AVISAR){v.avisado=true;enviar='aviso';}
   if(!v.frenado&&now-desde>=MS_PARA_FRENAR){v.frenado=true;v.avisado=true;enviar='freno';}
   await query(`UPDATE ${FLAGS} SET value=? WHERE key=?`,[JSON.stringify(v),FLAG_AVISO_LECTURA]);
  }
 }catch{enviar='aviso';v=v??{fallas:null};}
 if(!enviar)return null;
 const minutos=Math.max(0,Math.round((now-desde)/60000));
 const det=String(detalle??'sin detalle').slice(0,100);
 const cuerpo=enviar==='freno'
  ?[`El vigía de Amado Vintage lleva ${minutos} minutos sin poder leer ${que} (${det}).`,'',`Las altas de Vintage quedaron FRENADAS: pasaron más de 2 horas sin una lectura válida (regla de Seba del 18/12/2026).`,'El freno se levanta solo en cuanto el vigía vuelva a leer bien: no hay que hacer nada para liberarlo.','Mientras tanto, mirá la cuenta a mano en Mercado Libre (Reputación y Publicaciones con problemas).']
  :[`El vigía de Amado Vintage falló ${v?.fallas??'varias'} veces seguidas leyendo ${que} (${det}).`,'',`Por ahora se sigue publicando. Si en 2 horas desde la primera falla no vuelve a leer bien, las altas se frenan solas y se liberan solas cuando lea.`,'Los frenos por denuncia o infracción siguen funcionando igual.'];
 const asunto=enviar==='freno'?`ALARMA: el vigía lleva 2 horas sin leer ${que}. Altas de Vintage FRENADAS`:`AVISO: el vigía falló ${v?.fallas??''} veces leyendo ${que}. Se sigue publicando`.replace('  ',' ');
 try{await send({asunto,texto:[...CAB_VIGIA,'',...cuerpo,runUrl?`\nCorrida: ${runUrl}`:'',...PIE_VIGIA].join('\n'),prefijo:'Vintage vigía'});}catch{}
 return enviar;
}
// Un cierre que no se pudo comprobar deja una publicación riesgosa a la vista: se registra el MLU, se bloquea su ISBN y se frena
// con un freno de DENUNCIA (lo libera Seba). Si ya hay otro freno de denuncia, se conserva ese. Avisa en cada intento, también al reintentar.
export async function registrarCierreFallido(query,{itemId,isbn=null,catalogId=null,motivo,estado=null,error=null,send=sendMail,now=Date.now(),runUrl=null,origen=''}){
 try{await blockItems(query,[{item_id:itemId,isbn,catalog_id:catalogId,motivo:'cierre_no_comprobado_'+String(motivo??'').slice(0,60)}]);}catch{}
 try{
  await schema(query);
  const before=(await query(`SELECT value FROM ${FLAGS} WHERE key=?`,[FLAG]))[0];
  if(!before)await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES(?,?,?)`,[FLAG,JSON.stringify({motivo:'cierre_no_comprobado',infracciones:[{id:'cierre:'+itemId,item:itemId,title:null,subgroup:'POST_CONTROL',reason:`riesgo ${motivo}; la publicación quedó en estado ${estado??'sin dato'}${error?` (${String(error).slice(0,60)})`:''}`,fecha:null}],reaccion:null}),now]);
 }catch{}
 try{await send({asunto:`ALARMA: no se pudo cerrar ${itemId} (riesgo ${motivo}). Publicadores FRENADOS`,texto:`El control posterior de Amado Vintage (${origen||'motor de altas'}) encontró que la publicación ${itemId} no pasa el filtro de propiedad intelectual (${motivo}), intentó cerrarla y la relectura mostró que sigue en estado ${estado??'sin dato'}${error?` (${String(error).slice(0,60)})`:''}.\n\nQué hacer: cerrala a mano desde Publicaciones (Cerrar publicación). El publicador quedó frenado y no publica más hasta que lo liberes: pedíselo a Claude o corré el workflow "Vintage publicador (nube)" con la acción liberar_freno.${runUrl?`\n\nCorrida: ${runUrl}`:''}`});}catch{}
}

// Revisa las infracciones. getInfractions(offset) devuelve una página (10) de las más nuevas primero.
async function watchInner({query,getInfractions,getItemTitle=async()=>null,getCases=async()=>[],react=null,send=sendMail,now=Date.now(),runUrl=null,maxPages=80,corrida=`${process.env.VIGIA_EJECUTOR??'vigia'}-${process.env.GITHUB_RUN_ID??process.pid}-${now}-${Math.random().toString(36).slice(2,10)}`}){
 await schema(query);
 // Primera corrida: se aprende lo que hay y no se avisa. Se marca con una bandera, no contando
 // filas: en una cuenta sin infracciones la primera corrida no guarda nada y la siguiente volvería
 // a creerse la primera.
 const armed=(await query(`SELECT value FROM ${FLAGS} WHERE key='vigia_armado'`))[0];
 const baseline=!armed;
 if(baseline)await query(`INSERT OR IGNORE INTO ${FLAGS}(key,value,at) VALUES('vigia_armado','1',?)`,[now]);
 const fresh=[];
 // Anota la denuncia a nombre de esta corrida. Si otra corrida la anotó en el mismo instante, la atiende esa: acá se saltea.
 // Si no se pudo anotar, se atiende igual (una denuncia leída se atiende primero) y la lectura queda como no válida.
 const anotar=async(fila,reacciona)=>{
  try{
   await query(`INSERT OR IGNORE INTO ${SEEN}(id,item_id,subgroup,ip,created,seen_at,pendiente,tomada,tomada_at,intentos) VALUES(?,?,?,?,?,?,?,?,?,?)`,[...fila,now,reacciona?1:null,reacciona?corrida:null,reacciona?now:null,reacciona?1:null]);
   return !reacciona||(await query(`SELECT tomada FROM ${SEEN} WHERE id=?`,[fila[0]]))[0]?.tomada===corrida;
  }catch{falla('registro_fallido');return true;}
 };
 // Fallas de lectura o de registro: no cortan la reacción a lo ya leído (una denuncia leída se atiende primero) pero la corrida
 // termina como lectura NO válida (freno de lectura) en finish().
 let lectura=null;const falla=c=>{lectura??=c;};
 try{
  for(let page=0;page<maxPages;page++){
   const list=await getInfractions(page*10);
   if(!Array.isArray(list))throw problem('respuesta_invalida');
   if(!list.length)break;
   for(const inf of list){
    const id=String(inf?.id??'');if(!id){falla('infracciones_incompletas');continue;}
    const seen=(await query(`SELECT id FROM ${SEEN} WHERE id=?`,[id]))[0];
    if(seen)continue;
    const ip=isSerious(inf)?1:0;
    if(await anotar([id,inf.element_id??inf.related_item_id??null,inf.filter_subgroup??null,ip,inf.date_created??null],Boolean(ip&&!baseline))&&ip&&!baseline)fresh.push(inf);
   }
   // Se recorren todas las páginas (no se confía en el orden): son pocas llamadas por hora.
   if(list.length<10)break;
  }
 }catch(e){falla(errCode(e));}
 // Denuncias abiertas del Brand Protection Program: tienen plazo (due_date) y las responde el vendedor
 // en la publicación. Una denuncia abierta nueva frena igual que una infracción.
 let cases=[];try{cases=await getCases();if(!Array.isArray(cases))throw problem('respuesta_invalida');}catch(e){cases=null;falla(errCode(e));}
 // La respuesta de Mercado Libre puede traer un bloque de paginación ({total,offset,limit}) en lugar de casos: no es un caso.
 const openCases=(cases??[]).filter(c=>(c?.id??c?.case_id)!==undefined&&!/^(REJECTED|DISCARDED|DOCUMENTATION_APPROVED|MEMBER_NOT_RESPOND)|closed|finished|resolved/i.test(String(c?.current_status??c?.status??'')));
 for(const c of openCases){
  const id='case:'+String(c.id??c.case_id??'');if(id==='case:')continue;
  const seen=(await query(`SELECT id FROM ${SEEN} WHERE id=?`,[id]))[0];
  if(seen)continue;
  // Una denuncia vieja que recién ahora se alcanza a leer se anota sin alarma: sólo reaccionan las de los últimos 3 días.
  const edad=now-Date.parse(c.date_created??''),reacciona=!baseline&&!(edad>3*86400000);
  if(await anotar([id,c.item_id??c.element_id??null,'BPP_'+String(c.current_status??c.status??''),1,c.date_created??c.due_date??null],reacciona)&&reacciona)fresh.push({id,element_id:c.item_id??c.element_id??null,filter_subgroup:'DENUNCIA_BPP',reason:`Denuncia del Brand Protection Program (${c.current_status??c.status??''}). Vence: ${c.due_date??'sin dato'}.`,date_created:c.date_created??null});
 }
 // Denuncias que otra corrida anotó y no terminó de atender (se cortó o la reacción falló). Tomarlas es una sola operación de la
 // base por denuncia: si dos vigías corren a la vez, la toma uno solo, y el otro recién puede tomarla pasado el margen.
 // Una corrida que no puede reaccionar no las toma: se las deja a una que sí.
 if(react)try{
  const ya=new Set(fresh.map(x=>String(x.id)));
  await query(`UPDATE ${SEEN} SET tomada=?,tomada_at=?,intentos=COALESCE(intentos,0)+1 WHERE pendiente=1 AND COALESCE(tomada_at,seen_at)<? AND COALESCE(intentos,0)<?`,[corrida,now,now-PENDIENTE_MS,MAX_INTENTOS]);
  for(const p of await query(`SELECT id,item_id,subgroup,created,intentos FROM ${SEEN} WHERE pendiente=1 AND tomada=?`,[corrida]))if(!ya.has(String(p.id)))
   fresh.push({id:p.id,element_id:p.item_id,filter_subgroup:p.subgroup,reason:`Quedó sin atender en una corrida anterior; se atiende ahora (intento ${p.intentos} de ${MAX_INTENTOS}).`,date_created:p.created});
 }catch{falla('registro_fallido');}
 // Cierre de la corrida: sólo una lectura completa y bien registrada cuenta como válida y levanta el freno de lectura.
 const finish=async result=>{if(lectura)throw problem(lectura);await markReadOk(query,now,'denuncias');return {...result,freno:await brakeOn(query,{now})};};
 if(!fresh.length)return finish({baseline,nuevas_pi:0,denuncias_abiertas:cases===null?null:openCases.length});
 const items=[];
 for(const inf of fresh){const item=inf.element_id??inf.related_item_id??null;items.push({id:inf.id,item,title:item?await getItemTitle(item):null,subgroup:inf.filter_subgroup??null,reason:inf.reason??'',fecha:inf.date_created??null});}
 // Reacción: pausar la denunciada y lo parecido, y dejarlas bloqueadas para siempre.
 let reaccion=null;
 if(react){try{reaccion=await react(items);}catch(e){reaccion={error:e.code??String(e)};}}
 const value={motivo:'infraccion_pi',infracciones:items,reaccion};
 await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[FLAG,JSON.stringify(value),now]);
 const lines=items.map(i=>`- ${i.title??i.item??'(sin publicación)'}${i.item?` (${i.item})`:''}\n  ${i.subgroup??''}: ${i.reason}\n  ${i.fecha??''}`).join('\n');
 const pausadas=reaccion?.pausadas??[],eliminadas=reaccion?.eliminadas??[];
 const lista=(arr)=>arr.length?'\n'+arr.slice(0,40).map(p=>`- ${p.title??p.id} (${p.id})`).join('\n')+(arr.length>40?`\n… y ${arr.length-40} más`:''):'';
 const reaccionTexto=reaccion?.error?`No se pudo reaccionar (${reaccion.error}): revisá las publicaciones a mano.`:`Se eliminaron ${eliminadas.length} publicaciones marcadas por Mercado Libre (sin reactivarlas) y se pausaron ${pausadas.length} parecidas por editorial o patrón. Todas quedaron bloqueadas: no se reactivan ni se vuelven a publicar.${eliminadas.length?'\n\nELIMINADAS:'+lista(eliminadas):''}${pausadas.length?'\n\nPAUSADAS (parecidas):'+lista(pausadas):''}${reaccion?.errores?.length?`\n\nNo se pudieron tocar ${reaccion.errores.length}: el vigía lo vuelve a intentar en la próxima corrida. Si querés, revisalas a mano.`:''}`;
 // 09/12/2026: guía para responder la denuncia a tiempo (toolkit del Brand Protection Program: 3 a 4 días; si el titular la retira, se borra del historial).
 const guia=items.some(i=>i.subgroup==='DENUNCIA_BPP')?'\n\nCÓMO RESPONDER LA DENUNCIA (antes de 72 horas):\n1. La publicación denunciada ya se eliminó. Si querés responder igual, abrí la denuncia desde Denuncias del Brand Protection Program.\n2. Respondé con la factura de la distribuidora (SBS, Arnoia o Celesa) que prueba que el libro es original y nuevo.\n3. Escribile al titular pidiéndole que retire la denuncia: si la retira, la sanción se borra del historial.\nSi no se responde a tiempo, Mercado Libre la da de baja sola y cuenta como infracción.':'';
 const mail=await send({asunto:`ALARMA: ${items.length} infracción${items.length>1?'es':''} de propiedad intelectual. Publicador FRENADO`,texto:`Mercado Libre marcó ${items.length===1?'una publicación':`${items.length} publicaciones`} de Amado Vintage por propiedad intelectual.\n\n${lines}\n\n${reaccionTexto}${guia}\n\nEl publicador quedó frenado y no publica más hasta que lo liberes: pedíselo a Claude o corré el workflow "Vintage publicador (nube)" con la acción liberar_freno.${runUrl?`\n\nCorrida: ${runUrl}`:''}`});
 // Quedan atendidas sólo si la reacción terminó sin ningún error. Si falló entera o no pudo tocar alguna publicación, siguen
 // pendientes a nombre de esta corrida y otra las retoma pasado el margen. Sólo esta corrida puede darlas por atendidas.
 const completa=!react||Boolean(reaccion&&!reaccion.error&&!reaccion.errores?.length);
 if(completa)for(const i of items)await query(`UPDATE ${SEEN} SET pendiente=NULL WHERE id=? AND (tomada=? OR tomada IS NULL)`,[String(i.id),corrida]);
 const done=await finish({baseline,nuevas_pi:items.length,denuncias_abiertas:cases===null?null:openCases.length,reaccion,mail,sin_atender:completa?0:items.length});
 return {...done,freno:value};
}


// Revisa las infracciones y las denuncias. Falla cerrada: cualquier lectura inválida, dato incompleto o registro fallido deja el freno
// de lectura (ambos motores se frenan) y el error sube a quien llamó. Sólo una lectura completa lo levanta.
export async function watch(options){
 const {query,send=sendMail,now=Date.now(),runUrl=null}=options;
 try{return await watchInner(options);}
 catch(error){await failClosed(query,{fuente:'denuncias',que:'infracciones y denuncias',detalle:errCode(error),send,now,runUrl});throw error;}
}

// Eliminar una publicación (13/12/2026): se cierra y después se borra. Una eliminada no se puede reactivar.
export async function eliminarItem(ml,id){
 if(!/^MLU\d+$/.test(String(id)))throw Object.assign(new Error('id_invalido'),{code:'id_invalido'});
 try{await ml.put(`/items/${id}`,{status:'closed'});}catch(e){if(!/closed|already|invalid_status/i.test(String(e?.code??e?.message??'')))throw e;}
 await ml.put(`/items/${id}`,{deleted:'true'});
}

// Cliente real: lecturas, y la reacción (pausar la denunciada y las parecidas: PUT status paused).
const ITEM_FIELDS='id,title,status,seller_id,seller_custom_field,attributes,catalog_product_id';
const publisherOf=it=>(it?.attributes??[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a?.id))?.value_name??null;
export function makeReact(ml,query){
 return async items=>{
  const pausadas=[],eliminadas=[],errores=[];
  const datos=it=>({id:it.id,title:it.title,isbn:isbnFinal(it.seller_custom_field)??isbnDeSku(it.seller_custom_field),catalog_id:it.catalog_product_id??null});
  const pause=async it=>{try{if(String(it.seller_id)!==SELLER)return;if(it.status==='active')await ml.put(`/items/${it.id}`,{status:'paused'});pausadas.push(datos(it));}catch(e){errores.push({id:it.id,error:e.code??String(e)});}};
  // 13/12/2026 (Seba): la publicación que Mercado Libre marca se ELIMINA directamente (cerrar y borrar), sin reactivarla nunca.
  // Las parecidas siguen pausadas: no las marcó Mercado Libre y borrarlas por patrón sería irreversible.
  const eliminar=async it=>{try{if(String(it.seller_id)!==SELLER)return;await eliminarItem(ml,it.id);eliminadas.push(datos(it));}catch(e){errores.push({id:it.id,error:e.code??String(e)});}};
  for(const i of items){
   if(!i.item)continue;
   let den;try{den=await ml.get(`/items/${i.item}?attributes=${ITEM_FIELDS}`);}catch(e){if(e?.status!==404)errores.push({id:i.item,error:e?.code??String(e)});continue;}// 404: Mercado Libre ya la sacó, no hay nada que eliminar
   await eliminar(den);
   // Parecidas: todas las activas de la cuenta (scan) con misma editorial o mismo patrón.
   const all=[];let scroll=null;
   for(let page=0;page<400;page++){const q=new URLSearchParams({search_type:'scan',limit:'100',status:'active'});if(scroll)q.set('scroll_id',scroll);let r;try{r=await ml.get(`/users/${SELLER}/items/search?${q}`);}catch(e){errores.push({id:'parecidas',error:e?.code??String(e)});break;}if(!Array.isArray(r?.results)||!r.results.length)break;all.push(...r.results);scroll=r.scroll_id??null;if(!scroll)break;}
   for(let k=0;k<all.length;k+=20){const group=all.slice(k,k+20);let r;try{r=await ml.get(bulkItemsPath(group,ITEM_FIELDS));}catch(e){errores.push({id:'parecidas',error:e?.code??String(e)});continue;}const cands=(Array.isArray(r)?r:[]).map(bulkEntryItem).filter(Boolean).map(b=>({...b,publisher:publisherOf(b)}));for(const sim of similarTo({...den,publisher:publisherOf(den)},cands))await pause(sim);}
  }
  const unique=[...new Map(pausadas.map(p=>[p.id,p])).values()],borradas=[...new Map(eliminadas.map(p=>[p.id,p])).values()];
  await blockItems(query,[...borradas.map(p=>({item_id:p.id,isbn:p.isbn,motivo:'reaccion_denuncia_eliminada',catalog_id:p.catalog_id})),...unique.map(p=>({item_id:p.id,isbn:p.isbn,motivo:'reaccion_denuncia',catalog_id:p.catalog_id}))]);
  return {eliminadas:borradas,pausadas:unique,errores};
 };
}
// Otras señales, sólo lectura (Seba, 09/11/2026: vigilar cualquier tipo de suspensión):
//  - Avisos vigentes de Mercado Libre al vendedor (/communications/notices). Uno nuevo de propiedad
//    intelectual frena igual que una infracción; cualquier otro avisa por mail sin frenar.
//  - Reputación (una foto por día). Avisa si cambia el nivel o si cancelaciones o reclamos pasan
//    los valores de referencia de MercadoLíder (1,5 % y 2,5 %: no son umbrales de suspensión, sino alerta temprana).
// 15/12/2026 (Seba): también las demoras de despacho, con la referencia de MercadoLíder (10 %). Con 18 días de entrega y 1.000 altas por día es la señal que faltaba.
export const REP_CANCEL_ALERT=0.015,REP_CLAIMS_ALERT=0.025,REP_DELAY_ALERT=0.10;
const IP_NOTICE=/propiedad intelectual|replicas|falsific|copias no autorizadas|marca registrada|derechos de autor/i;
// Avisos del panel que advierten de una sanción aunque no sean de propiedad intelectual (por ejemplo, compras de cuentas vinculadas).
const SERIOUS_NOTICE=/sancion|suspend|suspens|inhabilit|retiramos|restring|no est[aá] permitido|prohibid/i;
const setBrake=async(query,value,now)=>{const before=(await query(`SELECT value FROM ${FLAGS} WHERE key=?`,[FLAG]))[0];await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[FLAG,JSON.stringify(value),now]);return !before||JSON.parse(before.value)?.motivo!==value.motivo;};
const levelNumber=level=>{const n=Number(String(level??'').match(/^\d+/)?.[0]);return Number.isFinite(n)?n:null;};
const uyDay=ms=>new Date(ms-3*3600000).toISOString().slice(0,10);
const plain=x=>String(x??'').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
export async function watchSignals({query,getNotices=async()=>[],getReputation=async()=>null,getCompetencia=async()=>null,getAccountStatus=async()=>null,send=sendMail,now=Date.now(),runUrl=null}){
 await schema(query);
 const out={avisos_nuevos:0,avisos_pi:0,reputacion:null};
 // Avisos
 let notices=null,leyoSenales=true;
 try{notices=await getNotices();if(notices!=null&&!Array.isArray(notices))throw problem('respuesta_invalida');}catch(e){notices=null;leyoSenales=false;await failClosed(query,{fuente:'senales',que:'los avisos del panel',detalle:errCode(e),send,now,runUrl});}
 if(notices){
  const armed=(await query(`SELECT value FROM ${FLAGS} WHERE key='avisos_armado'`))[0];
  if(!armed)await query(`INSERT OR IGNORE INTO ${FLAGS}(key,value,at) VALUES('avisos_armado','1',?)`,[now]);
  for(const n of notices){
   const id='notice:'+String(n?.id??'');if(id==='notice:')continue;
   if((await query(`SELECT id FROM ${SEEN} WHERE id=?`,[id]))[0])continue;
   const title=plain(n.title??n.label),detail=plain(n.description),ip=IP_NOTICE.test(title+' '+detail)?1:0;
   await query(`INSERT OR IGNORE INTO ${SEEN}(id,item_id,subgroup,ip,created,seen_at) VALUES(?,?,?,?,?,?)`,[id,null,'AVISO_'+String(n.category??''),ip,null,now]);
   if(!armed)continue; // la primera vez sólo se aprende lo vigente
   out.avisos_nuevos++;
   if(ip){
    out.avisos_pi++;
    const value={motivo:'aviso_pi',infracciones:[{id,item:null,title,subgroup:'AVISO_PANEL',reason:detail,fecha:null}],reaccion:null};
    await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[FLAG,JSON.stringify(value),now]);
    await send({asunto:'ALARMA: aviso nuevo de propiedad intelectual. Publicador FRENADO',texto:`Mercado Libre mandó un aviso nuevo a Amado Vintage:\n\n${title}\n${detail}\n\nEl publicador quedó frenado. Revisá las infracciones y las publicaciones antes de liberarlo.${runUrl?`\n\nDetalle: ${runUrl}`:''}`});
   }else if(SERIOUS_NOTICE.test(title+' '+detail)){
    out.avisos_graves=(out.avisos_graves??0)+1;
    await setBrake(query,{motivo:'aviso_grave',infracciones:[{id,item:null,title,subgroup:'AVISO_PANEL',reason:detail,fecha:null}],reaccion:null},now);
    await send({asunto:'ALARMA: aviso de advertencia de Mercado Libre. Publicador FRENADO',texto:`Mercado Libre mandó un aviso a Amado Vintage que advierte de una posible sanción:\n\n${title}\n${detail}\n\nEl publicador quedó frenado. Revisá el aviso en el panel y liberalo cuando lo hayas aclarado.${runUrl?`\n\nDetalle: ${runUrl}`:''}`});
   }else{
    await send({asunto:`aviso nuevo de Mercado Libre: ${title.slice(0,80)}`,texto:`Mercado Libre mandó un aviso nuevo a Amado Vintage (no advierte de sanciones, el publicador no se frenó):\n\n${title}\n${detail}${runUrl?`\n\nDetalle: ${runUrl}`:''}`});
   }
  }
 }
 // Reputación: una foto por día.
 let rep=null;try{rep=await getReputation();}catch{rep=null;}
 if(rep){
  const day=uyDay(now),prev=(await query(`SELECT value FROM ${FLAGS} WHERE key='reputacion'`))[0],before=prev?JSON.parse(prev.value):null;
  const m=rep.metrics??{},snap={day,level:rep.level_id??null,cancelaciones:m.cancellations?.rate??null,reclamos:m.claims?.rate??null,demoras:m.delayed_handling_time?.rate??null,ventas:m.sales?.completed??null,cancelaciones_n:m.cancellations?.value??null,reclamos_n:m.claims?.value??null,demoras_n:m.delayed_handling_time?.value??null,periodo:m.sales?.period??null};
  out.reputacion=snap;
  if(!before||before.day!==day){
   const motivos=[];
   if(before&&before.level&&snap.level&&before.level!==snap.level)motivos.push(`el nivel pasó de ${before.level} a ${snap.level}`);
   if(snap.cancelaciones!==null&&snap.cancelaciones>REP_CANCEL_ALERT)motivos.push(`las cancelaciones están en ${(snap.cancelaciones*100).toFixed(1)} % (referencia 1,5 %)`);
   if(snap.reclamos!==null&&snap.reclamos>REP_CLAIMS_ALERT)motivos.push(`los reclamos están en ${(snap.reclamos*100).toFixed(1)} % (referencia 2,5 %)`);
   if(snap.demoras!==null&&snap.demoras>REP_DELAY_ALERT)motivos.push(`las demoras de despacho están en ${(snap.demoras*100).toFixed(1)} % (referencia 10 %)`);
   await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES('reputacion',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[JSON.stringify(snap),now]);
   const peor=before&&levelNumber(before.level)!==null&&levelNumber(snap.level)!==null&&levelNumber(snap.level)<levelNumber(before.level);
   // 07/12/2026: Mercado Libre achicó el período de 365 a 120 días y la misma cancelación vieja (16/10) pasó de 0,6 % a 2,2 %.
   // El tasa sola no frena: frena si además hay una cancelación o un reclamo NUEVO (sube la cantidad respecto de la foto anterior).
   const subio=(a,b)=>a!==null&&a!==undefined&&b!==null&&b!==undefined&&Number(a)>Number(b);
   const umbral=(snap.cancelaciones!==null&&snap.cancelaciones>REP_CANCEL_ALERT&&subio(snap.cancelaciones_n,before?.cancelaciones_n))||(snap.reclamos!==null&&snap.reclamos>REP_CLAIMS_ALERT&&subio(snap.reclamos_n,before?.reclamos_n))||(snap.demoras!==null&&snap.demoras>REP_DELAY_ALERT&&subio(snap.demoras_n,before?.demoras_n));
   if(peor||umbral){out.reputacion_frena=true;await setBrake(query,{motivo:'reputacion',infracciones:[{id:'reputacion',item:null,title:'Reputación de Vintage',subgroup:'REPUTACION',reason:motivos.join('; '),fecha:null}],reaccion:null},now);}
   if(motivos.length)await send({asunto:(peor||umbral?'ALARMA: ':'')+'reputación de Vintage: '+motivos[0]+(peor||umbral?'. Publicador FRENADO':''),texto:`Reputación de Amado Vintage al ${day}: ${motivos.join('; ')}.\n\nNivel ${snap.level}, ventas ${snap.ventas}, cancelaciones ${snap.cancelaciones===null?'sin dato':(snap.cancelaciones*100).toFixed(2)+' %'}, reclamos ${snap.reclamos===null?'sin dato':(snap.reclamos*100).toFixed(2)+' %'}, demoras de despacho ${snap.demoras===null?'sin dato':(snap.demoras*100).toFixed(2)+' %'}.\nLos valores de referencia son los de MercadoLíder: no son umbrales de suspensión, sino una alerta temprana.${runUrl?`\n\nDetalle: ${runUrl}`:''}`});
  }
 }

 // Estado de la cuenta: si Mercado Libre le sacó la venta o la publicación, es un problema real.
 let cuenta=null;try{cuenta=await getAccountStatus();}catch(e){cuenta=null;leyoSenales=false;await failClosed(query,{fuente:'senales',que:'el estado de la cuenta',detalle:errCode(e),send,now,runUrl});}
 if(cuenta&&(cuenta.vender===false||cuenta.publicar===false)){
  out.cuenta_restringida=true;
  const nuevo=await setBrake(query,{motivo:'cuenta_restringida',infracciones:[{id:'cuenta',item:null,title:'Estado de la cuenta',subgroup:'CUENTA',reason:`vender: ${cuenta.vender}, publicar: ${cuenta.publicar}, códigos: ${(cuenta.codigos??[]).join(', ')||'sin dato'}`,fecha:null}],reaccion:null},now);
  if(nuevo)await send({asunto:'ALARMA: Mercado Libre restringió la cuenta de Vintage. Publicador FRENADO',texto:`Amado Vintage figura sin permiso para ${cuenta.vender===false?'vender':''}${cuenta.vender===false&&cuenta.publicar===false?' y ':''}${cuenta.publicar===false?'publicar':''}. Códigos: ${(cuenta.codigos??[]).join(', ')||'sin dato'}.\n\nEl publicador quedó frenado.${runUrl?`\n\nDetalle: ${runUrl}`:''}`});
 }
 // Competencia en catálogo (price_to_win): una foto por día de una muestra de publicaciones. Seba (10/11/2026):
 // Mercado Libre marcó la cuenta como vendedor no confiable y no hay información pública de cuánto tarda en salir;
 // se mide acá. Avisa cuando aparece alguna que ya no tiene esa razón.
 let comp=null;try{comp=await getCompetencia();}catch{comp=null;}
 if(comp&&comp.total){
  const day=uyDay(now),prev=(await query(`SELECT value FROM ${FLAGS} WHERE key='competencia'`))[0],before=prev?JSON.parse(prev.value):null;
  const snap={day,total:comp.total,por_razon:comp.por_razon};
  out.competencia=snap;
  if(!before||before.day!==day){
   const noConf=m=>Object.entries(m??{}).filter(([k])=>/non_trusted_seller/.test(k)).reduce((a,[,v])=>a+v,0);
   const antes=before?noConf(before.por_razon)/before.total:null,ahora=noConf(snap.por_razon)/snap.total;
   await query(`INSERT INTO ${FLAGS}(key,value,at) VALUES('competencia',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[JSON.stringify(snap),now]);
   if(antes!==null&&ahora<antes)await send({asunto:'catálogo de Vintage: cambió el estado de competencia',texto:`Competencia en catálogo al ${day}: de ${snap.total} publicaciones de la muestra, ${(ahora*100).toFixed(0)} % siguen con razón "vendedor no confiable" (antes ${(antes*100).toFixed(0)} %).\n\nDetalle: ${JSON.stringify(snap.por_razon)}${runUrl?`\n\nDetalle de la corrida: ${runUrl}`:''}`});
  }
 }
 if(leyoSenales)await markReadOk(query,now,'senales');
 return out;
}

export const ESPERA_PERMISO_MS=2*60*1000;
// cliente: lo pasa el Worker en modo comparación (worker-vintage-vigia/); sin él, el de siempre.
export function mlReaders(query,{cliente=null}={}){
 // Espera el permiso de Mercado Libre 2 minutos y no los 8 de siempre: la tarea se corta a los 8 y moría antes de anotar la falla.
 // Del 19 al 21/12/2026 se cancelaron 254 corridas seguidas así, sin mail ni freno.
 const base=cliente??crearCliente(fuenteTokenD1(CUENTAS.vintage,{esperaMaxMs:ESPERA_PERMISO_MS}),{concurrencia:1});
 // Con las listas de la copia local (el repositorio privado no contestó) sólo se puede cerrar, borrar o pausar: nada se reactiva ni se crea.
 const ml=listasDeCopia()?soloRetirar(base):base;
 return {
  react:query?makeReact(ml,query):null,
  getInfractions:async offset=>{const r=await ml.get(`/moderations/infractions/${SELLER}?offset=${offset}&limit=10`);if(!Array.isArray(r?.infractions))throw problem('respuesta_invalida');return r.infractions;},
  getItemTitle:async id=>{try{return (await ml.get(`/items/${id}?attributes=title`))?.title??null;}catch{return null;}},
  getNotices:async()=>{const r=await ml.get('/communications/notices?limit=50&offset=0');if(!Array.isArray(r?.results))throw problem('respuesta_invalida');return r.results;},
  getReputation:async()=>(await ml.get(`/users/${SELLER}`))?.seller_reputation??null,
  getAccountStatus:async()=>{const u=await ml.get(`/users/${SELLER}`);if(!u||typeof u!=='object'||!u.status)throw problem('respuesta_invalida');return {vender:u?.status?.sell?.allow??null,publicar:u?.status?.list?.allow??null,codigos:[...(u?.status?.sell?.codes??[]),...(u?.status?.list?.codes??[])]};},
  getCompetencia:async()=>{
   if(!query)return null;
   const ids=(await query("SELECT item_id FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND item_id IS NOT NULL ORDER BY RANDOM() LIMIT 20",[SELLER])).map(r=>r.item_id);
   const por_razon={};let total=0;
   for(const id of ids){try{const r=await ml.get(`/items/${id}/price_to_win?siteId=MLU&version=v2`);if(r?.status==='not_listed')continue;total++;const k=`${r?.status??'?'}|${[].concat(r?.reason??[]).join('+')||'sin_razon'}`;por_razon[k]=(por_razon[k]??0)+1;}catch{}}
   return {total,por_razon};
  },
  getCases:async()=>{const r=await ml.get('/moderations/pppi/cases?offset=0&date_created=&status=');const list=Array.isArray(r?.results)?r.results:Array.isArray(r?.cases)?r.cases:Array.isArray(r)?r:null;if(!list)throw problem('respuesta_invalida');return list;},
 };
}
