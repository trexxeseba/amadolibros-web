// Copia local de las listas del filtro de propiedad intelectual, para el servidor (30/12/2026).
//
// Para qué: el vigía de denuncias y el cuidado del token bajan las listas del repositorio privado en cada arranque. Si ese
// servicio no contesta, hoy no arrancan. Con esto encendido, cada descarga buena deja una copia en el disco de la máquina y,
// si la descarga falla porque el servicio no contesta, se usa esa copia mientras sea íntegra y no esté vencida.
//
// Lo que NO hace, a propósito:
//  - No sirve para publicar. La copia sólo la pueden usar el vigía (vigia.mjs) y la corrida de SBS, y la corrida de SBS con
//    copia cuida el token, vigila y se corta antes de preparar o publicar nada (run.mjs).
//  - No reemplaza a la descarga: siempre se intenta primero. La copia entra sólo si no hubo respuesta (sin red, tiempo de
//    espera, error 5xx o 429). Una llave rechazada (401, 403, 404) o un archivo mal formado NO se tapan con la copia.
//  - Ante cualquier duda (sin copia, rota, cortada, de otra forma, vencida, con fecha del futuro) no se usa: el proceso se
//    detiene igual que hoy.
//
// Apagado por defecto. Se enciende con IP_RISK_COPIA_LOCAL=1 en el entorno del proceso. Sin esa variable este módulo no lee
// ni escribe nada y la carga es la de siempre.
//   IP_RISK_COPIA_LOCAL_DIR        carpeta de la copia (por defecto /var/lib/vintage/listas-pi)
//   IP_RISK_COPIA_LOCAL_MAX_HORAS  antigüedad máxima de la copia, en horas (por defecto 24; tope 168; 0 = guardar y no usar).
//                                  Las unidades del vigía y de SBS del servidor la traen en 72, a la vista. El límite es
//                                  inclusivo: a las 72 horas exactas la copia vale; un instante después, no.
// La llave de la descarga nunca pasa por acá: sólo se guarda el contenido descargado.
//
// Avisos (los manda el propio servidor, porque la vigilancia corre en GitHub y puede no estar): un mail al entrar en
// contingencia, uno al quedarse sin listas (copia vencida, rota o ausente) y uno al recuperarse. Lo ya avisado se recuerda en
// un archivo al lado de la copia, no en la base: si no se puede escribir ese archivo, no se manda nada, así nunca hay un mail
// por vuelta. Una falla al avisar no frena nada.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const ARCHIVO='listas-pi.copia.json',DIR_POR_DEFECTO='/var/lib/vintage/listas-pi';
export const MAX_HORAS_POR_DEFECTO=24,MAX_HORAS_TOPE=168,FORMATO=1;
// Una descarga que pesa (o trae) menos de la mitad que la copia buena anterior no la reemplaza: se conserva la anterior.
export const PROPORCION_MINIMA=0.5;
const HORA=3600000,RELOJ_TOLERANCIA_MS=5*60000;

const suma=(descargado,contenido)=>crypto.createHash('sha256').update(`${FORMATO}\n${descargado}\n${contenido}`).digest('hex');
const horas=ms=>Math.floor(ms/HORA);

// Quién puede usar la copia: sólo el vigía y la corrida de SBS que cuida el token. Sale del programa que se lanzó, no de
// una variable: así ningún otro publicador (Hermes, la web, el motor de la PC) la usa aunque herede el entorno.
export function usoDelProceso(argv=process.argv){
 const programa=String(argv?.[1]??'').replace(/\\/g,'/');
 if(/(^|\/)scripts\/vintage-cloud\/vigia\.mjs$/.test(programa))return 'vigia';
 if(/(^|\/)scripts\/vintage-cloud\/run\.mjs$/.test(programa)){
  const i=argv.indexOf('--accion');
  // publicar entra para que, con copia, la corrida igual cuide el token y vigile; run.mjs la corta antes de publicar.
  return i>0&&['keepalive','publicar'].includes(argv[i+1])?'sbs':null;
 }
 return null;
}

// null = apagado (o un programa que no puede usar la copia): la carga es la de siempre.
export function configCopia(env=process.env,argv=process.argv){
 if(env?.IP_RISK_COPIA_LOCAL!=='1')return null;
 const uso=usoDelProceso(argv);
 if(!uso)return null;
 const pedido=String(env.IP_RISK_COPIA_LOCAL_MAX_HORAS??'').trim(),n=Number(pedido);
 const maxHoras=pedido!==''&&Number.isFinite(n)&&n>=0?Math.min(MAX_HORAS_TOPE,n):MAX_HORAS_POR_DEFECTO;
 return {uso,dir:env.IP_RISK_COPIA_LOCAL_DIR||DIR_POR_DEFECTO,maxMs:maxHoras*HORA,resultado:null};
}

// La copia entra sólo cuando el servicio no contestó. Lo demás (llave rechazada, archivo inexistente o mal formado) no.
export const fallaSinRespuesta=error=>/^listas_pi_(sin_red|http_(5\d\d|429))$/.test(error?.message??'');

// Lee y comprueba la copia. No carga nada en el filtro: devuelve el contenido para que lo valide quien llama.
export function leerCopia(dir,{ahora=Date.now(),maxMs=MAX_HORAS_POR_DEFECTO*HORA}={}){
 const mal=motivo=>({ok:false,estado:'copia_invalida',motivo});
 let texto;
 try{texto=fs.readFileSync(path.join(dir,ARCHIVO),'utf8');}
 catch(error){return error?.code==='ENOENT'?{ok:false,estado:'sin_copia'}:mal('ilegible');}
 let c;
 try{c=JSON.parse(texto);}catch{return mal('cortada');}
 if(!c||typeof c!=='object'||c.formato!==FORMATO||!Number.isSafeInteger(c.descargado)||typeof c.contenido!=='string'||!c.contenido||typeof c.sha256!=='string')return mal('forma');
 if(c.sha256!==suma(c.descargado,c.contenido))return mal('suma');
 if(c.bytes!==Buffer.byteLength(c.contenido))return mal('tamano');
 let raw;
 try{raw=JSON.parse(c.contenido);}catch{return mal('contenido');}
 const edadMs=ahora-c.descargado;
 if(edadMs<-RELOJ_TOLERANCIA_MS)return mal('reloj');
 const dato={raw,edadMs:Math.max(0,edadMs),edadHoras:horas(Math.max(0,edadMs)),maxHoras:horas(maxMs),grupos:c.grupos,bytes:c.bytes,sha256:c.sha256};
 if(dato.edadMs>maxMs)return {ok:false,estado:'copia_vencida',...dato,raw:undefined};
 return {ok:true,...dato};
}

// Escribe en un archivo aparte y lo renombra: un corte a medias deja el archivo anterior intacto, nunca uno a medio escribir
// con el nombre bueno. Lanza si no puede; no deja temporales propios.
function escribirEntero(dir,nombre,texto){
 let temporal=null;
 try{
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  temporal=path.join(dir,`${nombre}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const fd=fs.openSync(temporal,'wx',0o600);
  try{fs.writeSync(fd,texto);fs.fsyncSync(fd);}
  finally{fs.closeSync(fd);}
  fs.renameSync(temporal,path.join(dir,nombre));temporal=null;
 }finally{
  if(temporal)try{fs.unlinkSync(temporal);}catch{}
 }
}

// Guarda una descarga YA validada por el filtro. Nunca lanza: no poder guardar no frena la corrida.
export function guardarCopia(dir,contenido,{grupos,version=null,ahora=Date.now()}={}){
 try{
  if(typeof contenido!=='string'||!contenido||!Number.isInteger(grupos)||grupos<1)return {guardada:false,motivo:'contenido'};
  const bytes=Buffer.byteLength(contenido),anterior=leerCopia(dir,{ahora,maxMs:Infinity});
  if(anterior.ok&&(bytes<anterior.bytes*PROPORCION_MINIMA||(Number.isInteger(anterior.grupos)&&grupos<anterior.grupos*PROPORCION_MINIMA)))return {guardada:false,motivo:'chica'};
  escribirEntero(dir,ARCHIVO,JSON.stringify({formato:FORMATO,descargado:ahora,bytes,grupos,version,sha256:suma(ahora,contenido),contenido}));
  return {guardada:true,bytes,grupos};
 }catch(error){
  return {guardada:false,motivo:['EACCES','EPERM','EROFS'].includes(error?.code)?'sin_permiso':'error'};
 }
}

// Este proceso cargó las listas de la copia local: sólo puede vigilar y cuidar el token.
let DE_COPIA=null;
export const listasDeCopia=()=>DE_COPIA;
export const marcarListasDeCopia=dato=>{DE_COPIA=dato?{origen:'copia_local',edad_horas:dato.edadHoras,max_horas:dato.maxHoras}:null;};

// Con las listas de la copia, a Mercado Libre sólo se le puede RETIRAR: cerrar, borrar o pausar una publicación, que es lo que
// hace el vigía ante una denuncia. Cualquier otra escritura (reactivar, crear, cambiar precio, stock o texto) se rechaza acá,
// antes de salir. vigia-pi.mjs envuelve su cliente con esto cuando el proceso cargó las listas de la copia.
const RETIROS_PERMITIDOS=[['status','closed'],['status','paused'],['deleted','true']];
export function soloRetirar(ml){
 const no=()=>{throw Object.assign(new Error('listas_pi_copia_local_solo_retira'),{code:'listas_pi_copia_local_solo_retira'});};
 return {...ml,
  put:async(ruta,cuerpo)=>{
   const claves=cuerpo&&typeof cuerpo==='object'?Object.keys(cuerpo):[];
   if(!/^\/items\/MLU\d+$/.test(String(ruta))||claves.length!==1||!RETIROS_PERMITIDOS.some(([k,v])=>claves[0]===k&&cuerpo[k]===v))no();
   return ml.put(ruta,cuerpo);
  },
  post:async()=>no(),delete:async()=>no(),
 };
}

// Lo que queda a la vista en servidor_estado (claves listas_pi_vigia y listas_pi_sbs). Sólo letras, números, _ : y espacios.
export function valorEstado(r){
 const edad=r?.edadHoras===undefined?'':` edad_h:${r.edadHoras} max_h:${r.maxHoras}`;
 const limpio=x=>String(x??'').toLowerCase().replace(/[^a-z0-9_]/g,'_').slice(0,60)||'sin_dato';
 switch(r?.estado){
  case 'al_dia':return 'al_dia '+(r.guardada?'copia_guardada':'copia_no_guardada:'+limpio(r.motivo));
  case 'copia_local':return 'copia_local'+edad;
  case 'copia_vencida':return 'sin_listas copia_vencida'+edad;
  case 'sin_copia':return 'sin_listas sin_copia';
  case 'copia_invalida':return 'sin_listas copia_invalida:'+limpio(r.motivo);
  default:return 'sin_listas descarga:'+limpio(r?.motivo);
 }
}

// Anota el resultado en D1 para que la vigilancia o el supervisor puedan avisar. Nunca lanza ni demora el arranque más de
// esperaMs: si la base no contesta, la corrida sigue (o se detiene) igual.
export async function anotarEstado(copia,{anotar=null,esperaMs=8000}={}){
 if(!copia?.resultado)return false;
 let reloj;
 try{
  const hacer=anotar??(async(clave,valor,version)=>{
   const [{anotar:escribir},{d1Client}]=await Promise.all([import('../vintage-cloud/servidor-estado.mjs'),import('../vintage-cloud/d1.mjs')]);
   await escribir(d1Client(),clave,valor,version);
  });
  const sha=String(copia.resultado.sha256??'');
  const tope=new Promise(r=>{reloj=setTimeout(()=>r(false),esperaMs);});
  return await Promise.race([hacer('listas_pi_'+copia.uso,valorEstado(copia.resultado),/^[0-9a-f]{64}$/.test(sha)?sha.slice(0,40):'').then(()=>true,()=>false),tope]);
 }catch{return false;}
 finally{clearTimeout(reloj);}
}

// ───────────── Avisos por mail ─────────────
export const MARCA_AVISO='aviso.json',INTENTOS_AVISO=3;
const situacionDe=r=>r.estado==='al_dia'?'al_dia':r.estado==='copia_local'?'contingencia':'sin_listas';
export function leerMarca(dir){
 try{const m=JSON.parse(fs.readFileSync(path.join(dir,MARCA_AVISO),'utf8'));return m&&['al_dia','contingencia','sin_listas'].includes(m.situacion)?m:null;}catch{return null;}
}

// Qué avisar según lo último avisado (marca) y lo que pasó en este arranque. Pura. null = nada que hacer.
// Un cambio de situación manda un mail; la misma situación sólo reintenta un mail que no salió, hasta INTENTOS_AVISO veces.
export function decidirAviso(marca,r,{ahora=Date.now(),uso='vigia'}={}){
 if(!r?.estado)return null;
 const situacion=situacionDe(r),antes=marca?.situacion??'al_dia';
 let nueva;
 if(situacion!==antes)nueva={situacion,desde:ahora,intentos:1,enviado:false};
 else if(situacion!=='al_dia'&&marca.enviado!==true&&Number(marca.intentos)<INTENTOS_AVISO)nueva={situacion,desde:Number(marca.desde)||ahora,intentos:(Number(marca.intentos)||0)+1,enviado:false};
 else return null;
 const quien=uso==='sbs'?'la corrida de SBS':'el vigía de denuncias',pie='\n\nLo detectó '+quien+' del servidor. Es un mail por situación, no uno por corrida.';
 let asunto,texto;
 if(situacion==='contingencia'){
  const quedan=Math.max(0,r.maxHoras-r.edadHoras);
  asunto='AVISO: el servidor vigila con la copia local de las listas del filtro';
  texto=`El repositorio privado de las listas del filtro de propiedad intelectual no contestó. El vigía de denuncias y el cuidado del token de Vintage siguen andando en el servidor con la copia guardada en la máquina, que tiene ${r.edadHoras} horas.\n\nLa copia vale hasta las ${r.maxHoras} horas: le quedan ${quedan} horas. Si para entonces el repositorio sigue sin contestar, el vigía del servidor se detiene y llega una alarma.\n\nNo se publica ni se prepara nada con la copia: sólo se vigila (ante una denuncia se elimina la denunciada y se pausan las parecidas) y se cuida el token.\n\nNo hay que hacer nada si se arregla solo: llega otro mail cuando vuelva.`;
 }else if(situacion==='sin_listas'){
  const edad=r.edadHoras===undefined?'':` Tiene ${r.edadHoras} horas y el máximo es de ${r.maxHoras} horas.`;
  const [que,detalle]=r.estado==='copia_vencida'?['la copia de las listas del filtro venció','El repositorio privado de las listas sigue sin contestar y la copia guardada en la máquina ya no se puede usar.'+edad]
   :r.estado==='sin_copia'?['no hay copia de las listas del filtro','El repositorio privado de las listas no contestó y en la máquina no hay ninguna copia guardada.']
   :r.estado==='copia_invalida'?['la copia de las listas del filtro está dañada',`El repositorio privado de las listas no contestó y la copia guardada en la máquina no pasó los controles (${String(r.motivo??'').replace(/[^a-z0-9_]/g,'')}).`]
   :/^http_40[13]$/.test(r.motivo??'')?['la llave de las listas del filtro fue rechazada',`El repositorio privado rechazó la llave del servidor (${r.motivo}). No es una caída: la copia no se usa en este caso. Hay que revisar la llave.`]
   :['no se pudieron bajar las listas del filtro',`La descarga falló (${String(r.motivo??'').replace(/[^a-z0-9_]/g,'')}) y no es una caída que la copia pueda cubrir.`];
  asunto='ALARMA: el vigía del servidor está DETENIDO: '+que;
  texto=detalle+'\n\nSin listas el vigía de denuncias del servidor NO vigila y la corrida de SBS no cuida el token: es el comportamiento de siempre, para no seguir sin filtro. No se publica nada.\n\nSi el vigía de GitHub está funcionando, sigue vigilando por su lado. Pasale este mail a Claude.';
 }else{
  asunto='AVISO: el servidor volvió a bajar las listas del filtro';
  texto='El repositorio privado de las listas del filtro volvió a contestar. El servidor usa las listas recién bajadas'+(r.guardada?' y renovó la copia local.':'; la copia local no se pudo renovar ('+String(r.motivo??'').replace(/[^a-z0-9_]/g,'')+').')+' Todo vuelve a lo normal.';
 }
 return {marca:nueva,mail:{asunto,texto:texto+pie,inmediato:true}};
}

// Avisa si cambió la situación. Primero deja escrito qué va a avisar y recién después manda: si no puede escribirlo, no
// manda (así nunca sale un mail por vuelta). Nunca lanza ni demora el arranque más de esperaMs.
export async function avisarCambio(copia,{enviar=null,ahora=Date.now(),esperaMs=20000}={}){
 let reloj;
 try{
  if(!copia?.resultado)return 'nada';
  const decision=decidirAviso(leerMarca(copia.dir),copia.resultado,{ahora,uso:copia.uso});
  if(!decision)return 'nada';
  try{escribirEntero(copia.dir,MARCA_AVISO,JSON.stringify(decision.marca));}catch{return 'sin_marca';}
  const mandar=enviar??(async mail=>(await import('../vintage-cloud/aviso.mjs')).sendMail(mail));
  const tope=new Promise(r=>{reloj=setTimeout(()=>r('sin_respuesta'),esperaMs);});
  const salida=await Promise.race([Promise.resolve().then(()=>mandar(decision.mail)).then(x=>x==='enviado'?'enviado':String(x??'error'),()=>'error'),tope]);
  if(salida==='enviado')try{escribirEntero(copia.dir,MARCA_AVISO,JSON.stringify({...decision.marca,enviado:true}));}catch{}
  return salida;
 }catch{return 'error';}
 finally{clearTimeout(reloj);}
}
