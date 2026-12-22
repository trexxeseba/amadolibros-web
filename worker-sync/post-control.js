// Control posterior al alta de Amado Vintage (12/12/2026). Lo usan los dos motores: Hermes (hermes-monitor/publicar.mjs)
// y SBS (scripts/vintage-local/engine.mjs). Dos piezas puras, sin red propia (reciben put/get):
// - itemPostRisk: lo que quedó publicado (título y atributos de texto que puso la ficha) vuelve a pasar por el filtro.
// - closeAndVerify: cierra la publicación y la VUELVE A LEER para comprobar que quedó cerrada. Un PUT sin error no alcanza.
import {riesgoVintage,ipRiskToPublish} from './ip-risk.js';
import {textoAtributos,textoAtributosSinGenero,formatoNoFisico,editoriales} from './ficha-gate.js';

// Devuelve el motivo de riesgo del ítem ya creado, o null. Sin excepción por formato físico en digital/digitalización.
export function itemPostRisk(item,{publisher=null}={}){
 if(!item||typeof item!=='object')return 'item_ilegible';
 const titulo=ipRiskToPublish(item.title,publisher);
 if(titulo&&titulo!=='copia')return titulo;
 const texto=[item.title,item.family_name,textoAtributos(item)].filter(Boolean).join(' ');
 let riesgo=riesgoVintage(texto,publisher,...editoriales(item));
 // 22/12/2026: el 21/12 este control cerró (o intentó cerrar) un libro porque "misterio" estaba en el género de la ficha, y el filtro
 // previo, que desde el 18/12 no frena por el género, lo había dejado pasar. Mismo criterio que la ficha: se vuelve a mirar sin el género.
 if(riesgo==='misterio'){
  const sinGenero=[item.title,item.family_name,textoAtributosSinGenero(item)].filter(Boolean).join(' ');
  riesgo=riesgoVintage(sinGenero,publisher,...editoriales(item));
 }
 if(riesgo&&riesgo!=='copia')return riesgo;
 if(formatoNoFisico(item))return 'formato_no_fisico';
 return riesgo||titulo;
}

const codeOf=e=>String(e?.code??e?.message??'fallo').replace(/[^a-z0-9_ .:-]/gi,'').slice(0,80)||'fallo';

// put(itemId,body) y get(itemId) son los del motor. Hasta `tries` intentos; cerrado = status "closed" en la relectura.
export async function closeAndVerify({itemId,put,get,tries=3,wait=async()=>{},waitMs=1500,cooldownWaitMs=45000}){
 let last={estado:null,error:'sin_intentos'};
 // 22/12/2026: si el cierre choca con la pausa del reloj de pedidos (vintage_rate_cooldown / 429, que dura minutos), esperar y volver a
 // intentar hasta 4 veces más antes de darlo por no comprobado: el 21/12 tres intentos seguidos en 1,5 s no alcanzaban y se frenó todo.
 let extraCooldown=4;const enPausa=e=>/cooldown|429/i.test(String(e??''));
 for(let intento=1;intento<=tries;intento++){
  let putError=null;
  try{await put(itemId,{status:'closed'});}catch(e){putError=codeOf(e);}
  try{
   const item=await get(itemId);
   if(item?.status==='closed')return {closed:true,intentos:intento,estado:'closed'};
   last={estado:item?.status??null,sub_status:item?.sub_status??[],error:putError};
  }catch(e){last={estado:null,error:putError??codeOf(e),relectura_fallida:true};}
  if(enPausa(last.error)&&extraCooldown>0){extraCooldown--;tries++;await wait(cooldownWaitMs);continue;}
  if(intento<tries)await wait(waitMs);
 }
 return {closed:false,intentos:tries,...last};
}

// Control completo de un alta recién creada, igual para Hermes y SBS. `item` es la relectura del ítem creado.
//  - sin riesgo (o riesgo exento por quien llama): {riesgo:null}, no toca nada.
//  - con riesgo: cierra y relee. Cerrado: {riesgo,cerrada:true}. No cerrado: avisa por onCloseFailed (cada vez que pasa, también al
//    reintentar) y devuelve {riesgo,cerrada:false}; quien llama frena la tanda.
export async function postCreateControl({item,itemId,isbn=null,put,get,wait,publisher=null,exempt=()=>false,onCloseFailed=null,onClosed=null}){
 const riesgo=itemPostRisk(item,{publisher});
 if(!riesgo||exempt(riesgo))return {riesgo:null,cerrada:null};
 const cierre=await closeAndVerify({itemId,put,get,wait});
 if(!cierre.closed){
  const catalogId=item?.catalog_product_id??null;
  if(onCloseFailed)await onCloseFailed({itemId,isbn,catalogId,title:item?.title??null,publisher,motivo:riesgo,estado:cierre.estado,error:cierre.error});
  return {riesgo,cerrada:false,cierre};
 }
 if(onClosed)await onClosed({itemId,isbn,catalogId:item?.catalog_product_id??null,title:item?.title??null,publisher,motivo:riesgo});
 return {riesgo,cerrada:true,cierre};
}
