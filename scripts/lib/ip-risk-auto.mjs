// Carga las listas del filtro de propiedad intelectual desde el repositorio PRIVADO (13/12/2026).
// Se importa por efecto: `import '../lib/ip-risk-auto.mjs';` antes de usar el filtro. Usa await de nivel superior,
// así el módulo que lo importa no arranca hasta que las listas estén cargadas.
//
// Fuentes, en orden:
//  1. IP_RISK_LISTS_FILE: ruta a un archivo (por ejemplo una copia del repo privado hecha por el workflow, o una copia local).
//  2. IP_RISK_LISTS_TOKEN (o ESTADO_TOKEN, que ya tienen los workflows): se baja filtro/listas-pi.json del repo privado.
// Sin ninguna fuente configurada no hace nada (pruebas): el filtro queda sin listas y falla cerrado.
// Con una fuente configurada que falla, lanza: el proceso se detiene y el error queda a la vista, en vez de seguir sin filtro.
import fs from 'node:fs';
import {setIpRiskLists,ipRiskListsLoaded} from '../../worker-sync/ip-risk-lists.js';

export const REPO_PRIVADO='trexxeseba/amadolibros-privado',RUTA_LISTAS='filtro/listas-pi.json';

export async function cargarListasPI({env=process.env,fetcher=fetch}={}){
 const file=env.IP_RISK_LISTS_FILE,token=env.IP_RISK_LISTS_TOKEN||env.ESTADO_TOKEN;
 let raw;
 if(file){
  try{raw=JSON.parse(fs.readFileSync(file,'utf8'));}catch{throw new Error('listas_pi_archivo_ilegible');}
 }else if(token){
  const repo=env.IP_RISK_LISTS_REPO||REPO_PRIVADO,ref=env.IP_RISK_LISTS_REF||'';// sin ref: la rama por defecto del repo privado
  let res;
  try{res=await fetcher(`https://api.github.com/repos/${repo}/contents/${RUTA_LISTAS}${ref?`?ref=${encodeURIComponent(ref)}`:''}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github.raw+json','X-GitHub-Api-Version':'2022-11-28'},signal:AbortSignal.timeout(30000)});}
  catch{throw new Error('listas_pi_sin_red');}
  if(!res.ok)throw new Error('listas_pi_http_'+res.status);
  try{raw=await res.json();}catch{throw new Error('listas_pi_json_invalido');}
 }else return null;
 return setIpRiskLists(raw);
}

// Importar el módulo carga las listas una vez por proceso.
export const resultadoCarga=ipRiskListsLoaded()?null:await cargarListasPI();
