// Pausa preventiva en Amado Vintage (seller 2341378249) de las publicaciones ACTIVAS que:
//  - son de las editoriales de la lista privada de pausa (campo editorial o título), o
//  - mencionan ebook, e-book, libro electrónico, acceso digital o simplemente "digital" o "disco" en el título o en la descripción.
// Orden de Seba, 09/11/2026: sólo Vintage, PAUSAR (no eliminar), guardar el listado con ID, título y
// motivo. Una publicación que cumple varios motivos se cuenta una sola vez (el primero en el orden
// editorial, título, descripción). Nunca toca otra cuenta: processOne revisa el vendedor.
//
//   node scripts/vintage-cloud/pausar-ebook.mjs [--real] [--sin-descripciones] [--respaldo <archivo.jsonl>]
import fs from 'node:fs/promises';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import '../lib/ip-risk-auto.mjs';
import {normalizeText,ipRisk} from '../../worker-sync/ip-risk.js';
import {getIpRiskLists} from '../../worker-sync/ip-risk-lists.js';
import {processOne,SELLER} from './pausar.mjs';
import {bulkItemsPath,bulkEntryItem} from '../../worker-sync/meli-bulk.js';

export const MAX_PAUSAR=6000;
// Las reglas (editoriales y palabras de ebook) viven en el repositorio privado: ver worker-sync/ip-risk-lists.js.

// Motivo por el que una publicación se pausa según su título y su editorial, o null.
export function motivoPorFicha({title,publisher}){
 const {campoEditorial,tituloEditorial,ebook}=getIpRiskLists().pausarEbook;
 const pub=normalizeText(publisher),tit=normalizeText(title);
 if(campoEditorial.test(pub)||tituloEditorial.test(pub))return 'editorial';
 if(tituloEditorial.test(tit))return 'editorial';
 if(ebook.test(tit))return 'ebook_en_titulo';
 return null;
}
// 15/12/2026: lo que el filtro general frena hoy por editorial (Oxford, Macmillan, Longman, etc.). Solo para CONTAR lo ya publicado:
// la pausa real sigue usando la lista corta de arriba.
// 22/12/2026: también cuenta (sin pausar nunca) las activas con una palabra en observación, para medir con datos propios si Mercado Libre
// las baja o no: hoy 'misterio'. OBSERVADAS son grupos del filtro que se quieren medir sobre lo ya publicado.
const OBSERVADAS=new Set(['misterio']);
export function motivoAmplio({title,publisher}){let r=null;try{r=ipRisk(title,publisher);}catch{}return /^editorial/.test(r??'')?'editorial_filtro':OBSERVADAS.has(r)?'obs_'+r:null;}
export const motivoPorDescripcion=text=>getIpRiskLists().pausarEbook.ebook.test(normalizeText(text))?'ebook_en_descripcion':null;
const publisherOf=it=>(it?.attributes??[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a?.id))?.value_name??'';

export async function listActive(ml,log=console.log){
 const all=[];let scroll=null;
 for(let page=0;page<800;page++){
  const q=new URLSearchParams({search_type:'scan',limit:'100',status:'active'});if(scroll)q.set('scroll_id',scroll);
  let r;try{r=await ml.get(`/users/${SELLER}/items/search?${q}`);}catch(e){log(JSON.stringify({barrido:'error_busqueda',error:e.code??String(e)}));break;}
  if(!Array.isArray(r?.results)||!r.results.length)break;all.push(...r.results);scroll=r.scroll_id??null;if(!scroll)break;
 }
 return all;
}

// Devuelve {revisadas,coincidencias:[{id,title,motivo}]}. Primero título y editorial; la descripción
// (una lectura por publicación) sólo para las que no coincidieron, salvo conDescripciones=false.
// 16/12/2026: el conteo del 15/12 se quedó 3 horas reintentando lecturas que Mercado Libre rechazaba una y otra vez (133 grupos con 403,
// más de un minuto de espera cada uno) y GitHub lo cortó sin resultado. Ahora: corta apenas hay muchos rechazos SEGUIDOS (maxFallosSeguidos),
// respeta un presupuesto de tiempo (presupuestoMs), se puede partir en tandas (desde/hasta, en cantidad de publicaciones) y siempre
// informa lo que alcanzó a revisar, con el motivo del rechazo que da Mercado Libre.
export async function buscar(ml,{amplio=false,conDescripciones=true,concurrency=4,log=console.log,espera=ms=>new Promise(r=>setTimeout(r,ms)),maxFallosSeguidos=6,presupuestoMs=45*60*1000,desde=0,hasta=Infinity,ahora=()=>Date.now()}={}){
 const todas=await listActive(ml,log),all=todas.slice(desde,hasta),hits=new Map(),rest=[];let noLeidas=0,seguidos=0,abortado=null,revisadasOk=0;const t0=ahora();
 for(let i=0;i<all.length;i+=20){
  if(ahora()-t0>presupuestoMs){abortado='presupuesto_de_tiempo';break;}
  if(seguidos>=maxFallosSeguidos){abortado='lecturas_rechazadas';break;}
  const group=all.slice(i,i+20);
  // 15/12/2026: Mercado Libre rechazó con 403 cuatro de cada cinco lecturas seguidas y el conteo dio cero sin serlo. Se reintenta con espera
  // y lo que no se pudo leer se informa aparte (no_leidas): un cero con lecturas fallidas no es un cero.
  let r=null,falla=null;
  for(let intento=0;intento<3;intento++){try{r=await ml.get(bulkItemsPath(group,'id,title,status,attributes'));falla=null;break;}catch(e){falla=e;await espera(2000*2**intento);}}
  if(falla){noLeidas+=group.length;seguidos++;log(JSON.stringify({barrido:'error_detalle',error:falla.code??String(falla),detalle:falla.detalle??null,desde:desde+i}));continue;}
  seguidos=0;revisadasOk+=group.length;
  if((i/20)%100===99)log(JSON.stringify({barrido:'avance',revisadas:desde+i+20,de:todas.length,no_leidas:noLeidas}));
  await espera(120);
  for(const e of r??[]){
   const it=bulkEntryItem(e);if(!it||it.status!=='active')continue;
   const ficha={title:it.title,publisher:publisherOf(it)};
   const motivo=motivoPorFicha(ficha)??(amplio?motivoAmplio(ficha):null);
   if(motivo)hits.set(it.id,{id:it.id,title:it.title,motivo,publisher:ficha.publisher});else rest.push({id:it.id,title:it.title});
  }
 }
 let sinDescripcion=0;
 if(conDescripciones){
  let next=0;
  await Promise.all(Array.from({length:concurrency},async()=>{for(;;){
   const it=rest[next++];if(!it)return;
   let d;try{d=await ml.get(`/items/${it.id}/description`);}catch{sinDescripcion++;continue;}
   const motivo=motivoPorDescripcion(d?.plain_text??d?.text??'');
   if(motivo)hits.set(it.id,{id:it.id,title:it.title,motivo});
  }}));
 }
 const coincidencias=[...hits.values()];
 for(const h of coincidencias)log('EBOOK\t'+[h.id,h.motivo,String(h.title??'').replace(/[\t\n]/g,' '),String(h.publisher??'').replace(/[\t\n]/g,' ')].join('\t'));
 return {revisadas:revisadasOk,total_activas:todas.length,desde,hasta:Math.min(hasta,todas.length),no_leidas:noLeidas,abortado,sin_descripcion:sinDescripcion,coincidencias};
}

// Diagnóstico corto (unos segundos): prueba formas de leer 20 publicaciones y muestra qué responde Mercado Libre a cada una.
export async function sonda(ml,log=console.log){
 const r=await ml.get(`/users/${SELLER}/items/search?search_type=scan&limit=20&status=active`);const ids=r?.results??[];
 const intentos={'bulk_20_con_atributos':bulkItemsPath(ids,'id,title,status,attributes'),'items_ids_20_(dado_de_baja)':`/items?ids=${ids.join(',')}`,'1_suelta':`/items/${ids[0]}`};
 for(const [nombre,ruta] of Object.entries(intentos)){
  try{await ml.get(ruta);log(JSON.stringify({sonda:nombre,ok:true}));}catch(e){log(JSON.stringify({sonda:nombre,ok:false,error:e.code??String(e),detalle:e.detalle??null}));}
  await new Promise(r=>setTimeout(r,1500));
 }
}

async function main(){
 const args=process.argv.slice(2),get=n=>args.includes(n)?args[args.indexOf(n)+1]:undefined,real=args.includes('--real');
 const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:4});
 if(args.includes('--sonda')){await sonda(ml);return;}
 const found=await buscar(ml,{amplio:!real,conDescripciones:!args.includes('--sin-descripciones'),desde:Number(get('--desde')??0),hasta:get('--hasta')?Number(get('--hasta')):Infinity});
 const porMotivo={};for(const h of found.coincidencias)porMotivo[h.motivo]=(porMotivo[h.motivo]??0)+1;
 console.log('=== BUSQUEDA ===');console.log(JSON.stringify({revisadas:found.revisadas,total_activas:found.total_activas,desde:found.desde,hasta:found.hasta,abortado:found.abortado,no_leidas:found.no_leidas,sin_descripcion:found.sin_descripcion,a_pausar:found.coincidencias.length,por_motivo:porMotivo}));
 if(found.abortado){console.log(JSON.stringify({barrido:'incompleto',motivo:found.abortado,aviso:'el conteo NO es completo: no usar este número para decidir'}));process.exitCode=1;if(real)return;}
 if(found.coincidencias.length>MAX_PAUSAR){console.log(JSON.stringify({pausa:'no_se_hace',motivo:'demasiadas_coincidencias',tope:MAX_PAUSAR}));process.exitCode=1;return;}
 if(!real)return;
 const archivo=get('--respaldo')??'artifacts/vintage/respaldo-ebook.jsonl';
 await fs.mkdir(archivo.replace(/[^/]*$/,'')||'.',{recursive:true});await fs.writeFile(archivo,'');
 const respaldo=async item=>{await fs.appendFile(archivo,JSON.stringify(item)+'\n');};
 const cuenta={};let next=0;
 await Promise.all(Array.from({length:2},async()=>{for(;;){const h=found.coincidencias[next++];if(!h)return;const r=await processOne(ml,h.id,{real:true,respaldo});cuenta[r.resultado]=(cuenta[r.resultado]??0)+1;console.log('PAUSA_EBOOK\t'+[r.id,h.motivo,r.resultado,String(r.titulo??h.title??'').replace(/[\t\n]/g,' '),r.error??''].join('\t'));}}));
 console.log('=== PAUSA_EBOOK ===');console.log(JSON.stringify({total:found.coincidencias.length,resultados:cuenta}));
 if((cuenta.sigue_activa??0)>0||(cuenta.error??0)>0||(cuenta.no_se_pudo_leer??0)>0)process.exitCode=1;
}
if(process.argv[1]?.endsWith('pausar-ebook.mjs'))await main();
