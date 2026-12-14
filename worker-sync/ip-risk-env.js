// Carga de las listas del filtro en Cloudflare (Pages Functions y Worker), 13/12/2026.
// Las listas no están en este repositorio: viven en el repo PRIVADO (filtro/listas-pi.json). En Cloudflare se leen de:
//  1. env.IP_RISK_LISTS_JSON  (secreto con el contenido del archivo), o
//  2. env.IP_RISK_LISTS_TOKEN (o ESTADO_TOKEN): se baja el archivo del repo privado y se guarda en memoria mientras viva el proceso.
// Nunca lanza: si no hay listas devuelve false y el filtro, sin listas, no deja publicar nada (falla cerrado).
import {setIpRiskLists,ipRiskListsLoaded} from './ip-risk-lists.js';

const REPO='trexxeseba/amadolibros-privado',RUTA='filtro/listas-pi.json';
let pendiente=null;

export async function ensureIpRiskLists(env,{fetcher=(...a)=>globalThis.fetch(...a)}={}){
 if(ipRiskListsLoaded())return true;
 if(!pendiente){
  pendiente=(async()=>{
   try{
    if(env?.IP_RISK_LISTS_JSON){setIpRiskLists(JSON.parse(env.IP_RISK_LISTS_JSON));return true;}
    const token=env?.IP_RISK_LISTS_TOKEN||env?.ESTADO_TOKEN;
    if(!token)return false;
    const res=await fetcher(`https://api.github.com/repos/${env.IP_RISK_LISTS_REPO||REPO}/contents/${RUTA}`,{headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github.raw+json','X-GitHub-Api-Version':'2022-11-28','User-Agent':'amado-filtro-pi'}});
    if(!res.ok)return false;
    setIpRiskLists(await res.json());return true;
   }catch{return false;}
  })().finally(()=>{pendiente=null;});
 }
 return pendiente;
}
