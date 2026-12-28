// Vigía de propiedad intelectual de Amado Vintage en Cloudflare, en MODO COMPARACIÓN: corre la misma lógica que
// scripts/vintage-cloud/vigia.mjs, pero no pausa, no elimina, no frena y no manda mails. Anota lo que hubiera hecho en
// tablas propias (vintage_vigia_sombra_*) y lo compara con lo que hizo el vigía real. No hay variable que lo active.
import {correr} from '../scripts/vintage-cloud/vigia.mjs';
import {watch,watchSignals,blockItems,errCode,FLAG_AVISO_LECTURA} from '../scripts/vintage-cloud/vigia-pi.mjs';
import {crearConsultas,SOMBRA} from './consultas.js';
import {crearLecturas,hayPausa,MAX_PAGINAS} from './lecturas.js';
import {preparar,comparar,motivoFreno} from './comparacion.js';
import {empezar,terminar} from './latido.js';
export {haySilencio} from './latido.js';

export async function ejecutar({db,fetcher=(...a)=>fetch(...a),reloj=Date.now,sleep}){
 const q=crearConsultas(db),ahora=reloj(),id=await empezar(q.propia,ahora);
 let estado='error',detalle={},lecturas=null;
 try{
  // Con la cuenta en pausa (Mercado Libre contestó "demasiados pedidos" a alguien) la comparación no suma ni uno.
  if(await hayPausa(q,ahora))estado='saltada_por_pausa';
  else{
   const arranque=await preparar(q,ahora),antes=await motivoFreno(q,SOMBRA.frenos);
   const anotar=(tipo,ref,texto=null)=>q.propia(`INSERT INTO ${SOMBRA.acciones}(corrida,tipo,ref,detalle,at) VALUES(?,?,?,?,?)`,[id,tipo,ref,texto,ahora]);
   const send=async m=>{await anotar('mail',m.asunto,m.texto);return 'sombra';};
   // La reacción real elimina la denunciada y barre todas las activas para pausar las parecidas: son cientos de
   // consultas. Acá se anota la denunciada, y que tocaba buscar parecidas, sin pedir nada.
   const react=async items=>{
    const eliminadas=[];
    for(const {item} of items){if(!item)continue;await anotar('eliminar',item);await anotar('pausar_parecidas',item,'no calculadas para no sumar consultas');eliminadas.push({id:item,title:null});}
    await blockItems(q.sombra,eliminadas.map(e=>({item_id:e.id,motivo:'reaccion_denuncia_eliminada'})),ahora);
    return {eliminadas,pausadas:[],errores:[]};
   };
   lecturas=crearLecturas({consultas:q,fetcher,sleep});
   const comun={query:q.sombra,send,now:ahora};
   const r=await correr({
    vigia:()=>watch({...comun,getInfractions:lecturas.getInfractions,getCases:lecturas.getCases,react,maxPages:MAX_PAGINAS}),
    senales:()=>watchSignals({...comun,getNotices:lecturas.getNotices,getReputation:lecturas.getReputation,getAccountStatus:lecturas.getAccountStatus}),
   });
   const despues=await motivoFreno(q,SOMBRA.frenos);
   if(despues&&despues!==antes)await anotar('frenar',despues);
   const sinLeer=(await q.leer(`SELECT key FROM ${SOMBRA.frenos} WHERE key=?`,[FLAG_AVISO_LECTURA])).length>0;
   const error=r.error??r.senales?.error??(sinLeer?'senales_sin_leer':null);
   detalle=error?{error}:{nuevas:r.vigia_pi.nuevas_pi,avisos:r.senales.avisos_nuevos,comparacion:await comparar(q,{arranque,ahora})};
   if(!error)estado='ok';
  }
 }catch(error){estado='error';detalle={error:errCode(error)};}
 const out={estado,pedidos:lecturas?.cuenta.pedidos??0,detalle};
 await terminar(q.propia,id,{fin:reloj(),...out});
 return out;
}

export default {
 async scheduled(_evento,env){console.log(JSON.stringify(await ejecutar({db:env.DB})));},
};
