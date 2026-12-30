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
//   IP_RISK_COPIA_LOCAL_MAX_HORAS  antigüedad máxima de la copia, en horas (por defecto 24; tope 168; 0 = guardar y no usar)
// La llave de la descarga nunca pasa por acá: sólo se guarda el contenido descargado.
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

// Guarda una descarga YA validada por el filtro. Escribe en un archivo aparte y lo renombra: un corte a medias deja la copia
// anterior intacta, nunca una copia a medio escribir con el nombre bueno. Nunca lanza: no poder guardar no frena la corrida.
export function guardarCopia(dir,contenido,{grupos,version=null,ahora=Date.now()}={}){
 let temporal=null;
 try{
  if(typeof contenido!=='string'||!contenido||!Number.isInteger(grupos)||grupos<1)return {guardada:false,motivo:'contenido'};
  const bytes=Buffer.byteLength(contenido),anterior=leerCopia(dir,{ahora,maxMs:Infinity});
  if(anterior.ok&&(bytes<anterior.bytes*PROPORCION_MINIMA||(Number.isInteger(anterior.grupos)&&grupos<anterior.grupos*PROPORCION_MINIMA)))return {guardada:false,motivo:'chica'};
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  temporal=path.join(dir,`${ARCHIVO}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`);
  const fd=fs.openSync(temporal,'wx',0o600);
  try{fs.writeSync(fd,JSON.stringify({formato:FORMATO,descargado:ahora,bytes,grupos,version,sha256:suma(ahora,contenido),contenido}));fs.fsyncSync(fd);}
  finally{fs.closeSync(fd);}
  fs.renameSync(temporal,path.join(dir,ARCHIVO));temporal=null;
  return {guardada:true,bytes,grupos};
 }catch(error){
  return {guardada:false,motivo:['EACCES','EPERM','EROFS'].includes(error?.code)?'sin_permiso':'error'};
 }finally{
  if(temporal)try{fs.unlinkSync(temporal);}catch{}
 }
}

// Este proceso cargó las listas de la copia local: sólo puede vigilar y cuidar el token.
let DE_COPIA=null;
export const listasDeCopia=()=>DE_COPIA;
export const marcarListasDeCopia=dato=>{DE_COPIA=dato?{origen:'copia_local',edad_horas:dato.edadHoras,max_horas:dato.maxHoras}:null;};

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
