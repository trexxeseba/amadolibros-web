// Carga las listas del filtro de propiedad intelectual desde el repositorio PRIVADO (13/12/2026).
// Se importa por efecto: `import '../lib/ip-risk-auto.mjs';` antes de usar el filtro. Usa await de nivel superior,
// así el módulo que lo importa no arranca hasta que las listas estén cargadas.
//
// Fuentes, en orden:
//  1. IP_RISK_LISTS_FILE: ruta a un archivo (por ejemplo una copia del repo privado hecha por el workflow, o una copia local).
//  2. IP_RISK_LISTS_TOKEN (o ESTADO_TOKEN, que ya tienen los workflows): se baja filtro/listas-pi.json del repo privado.
// Sin ninguna fuente configurada no hace nada (pruebas): el filtro queda sin listas y falla cerrado.
// Con una fuente configurada que falla, lanza: el proceso se detiene y el error queda a la vista, en vez de seguir sin filtro.
//
// Copia local (30/12/2026, apagada por defecto, ver ip-risk-copia.mjs): con IP_RISK_COPIA_LOCAL=1, y sólo en el vigía y en la
// corrida de SBS que cuida el token, cada descarga buena deja una copia en el disco y, si el repositorio privado no contesta,
// se usa esa copia mientras sea íntegra y no esté vencida. Nunca para publicar. Sin la variable, todo lo de abajo es lo de siempre.
import fs from 'node:fs';
import {setIpRiskLists,ipRiskListsLoaded} from '../../worker-sync/ip-risk-lists.js';
import {configCopia,fallaSinRespuesta,leerCopia,guardarCopia,marcarListasDeCopia,anotarEstado,avisarCambio} from './ip-risk-copia.mjs';

export const REPO_PRIVADO='trexxeseba/amadolibros-privado',RUTA_LISTAS='filtro/listas-pi.json';

export async function cargarListasPI({env=process.env,fetcher=fetch,copia=configCopia(env),ahora=Date.now()}={}){
 const file=env.IP_RISK_LISTS_FILE,token=env.IP_RISK_LISTS_TOKEN||env.ESTADO_TOKEN;
 let raw,texto=null;
 if(file){
  try{raw=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw new Error('listas_pi_archivo_ilegible');}
 }else if(token){
  try{
   const repo=env.IP_RISK_LISTS_REPO||REPO_PRIVADO,ref=env.IP_RISK_LISTS_REF||'';// sin ref: la rama por defecto del repo privado
   let res;
   try{res=await fetcher(`https://api.github.com/repos/${repo}/contents/${RUTA_LISTAS}${ref?`?ref=${encodeURIComponent(ref)}`:''}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github.raw+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(30000)});}
   catch{throw new Error('listas_pi_sin_red');}
   if(!res.ok)throw new Error('listas_pi_http_'+res.status);
   if(copia){
    // Se guarda el texto tal cual llegó; si la respuesta se corta a mitad de camino cuenta como que no contestó.
    try{texto=await res.text();}catch{throw new Error('listas_pi_sin_red');}
    try{raw=JSON.parse(texto);}catch{throw new Error('listas_pi_json_invalido');}
   }else try{raw=await res.json();}catch{throw new Error('listas_pi_json_invalido');}
  }catch(error){
   if(!copia)throw error;
   return cargarDeCopia(copia,error,ahora);
  }
 }else return null;
 const cargadas=setIpRiskLists(raw);
 if(copia&&texto!==null)copia.resultado={estado:'al_dia',...guardarCopia(copia.dir,texto,{grupos:cargadas.grupos,version:cargadas.version,ahora})};
 return cargadas;
}

// La descarga falló y la copia está encendida. Se usa la copia sólo si el repositorio no contestó y la copia pasa todos los
// controles; si no, se lanza el MISMO error de la descarga: el proceso se detiene como siempre, nunca sigue sin filtro.
function cargarDeCopia(copia,error,ahora){
 if(!fallaSinRespuesta(error)){copia.resultado={estado:'descarga',motivo:String(error?.message??'').replace(/^listas_pi_/,'')};throw error;}
 const leida=leerCopia(copia.dir,{ahora,maxMs:copia.maxMs});
 if(!leida.ok){copia.resultado=leida;throw error;}
 let cargadas;
 try{cargadas=setIpRiskLists(leida.raw);}catch{copia.resultado={estado:'copia_invalida',motivo:'listas'};throw error;}
 marcarListasDeCopia(leida);
 copia.resultado={estado:'copia_local',edadHoras:leida.edadHoras,maxHoras:leida.maxHoras,sha256:leida.sha256};
 return {...cargadas,origen:'copia_local',edad_horas:leida.edadHoras};
}

// Un arranque con la copia encendida: carga y, pase lo que pase, deja anotado en servidor_estado qué pasó (listas al día,
// usando la copia y de cuántas horas, o sin listas y por qué) y avisa por mail si cambió la situación. Anotar y avisar nunca
// lanzan: si las listas se cargaron el programa sigue, y si no, se detiene con el error de la carga.
export async function arrancar({copia,env=process.env,fetcher=fetch,ahora=Date.now(),anotar=null,enviar=null}){
 const dejarALaVista=async()=>{await anotarEstado(copia,{anotar});await avisarCambio(copia,{enviar,ahora});};
 try{
  const cargadas=await cargarListasPI({env,fetcher,copia,ahora});
  if(cargadas?.origen==='copia_local')console.error(JSON.stringify({listas_pi:'copia_local',edad_horas:cargadas.edad_horas,max_horas:copia.resultado.maxHoras,uso:copia.uso}));
  await dejarALaVista();
  return cargadas;
 }catch(error){
  if(copia.resultado)console.error(JSON.stringify({listas_pi:'sin_listas',copia:copia.resultado.estado,motivo:copia.resultado.motivo??null,edad_horas:copia.resultado.edadHoras??null}));
  await dejarALaVista();
  throw error;
 }
}

// Al arrancar: con la copia apagada, la carga de siempre.
async function cargarAlArrancar(){
 const copia=configCopia();
 return copia?arrancar({copia}):cargarListasPI({copia:null});
}

// Importar el módulo carga las listas una vez por proceso.
export const resultadoCarga=ipRiskListsLoaded()?null:await cargarAlArrancar();
