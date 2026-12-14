// Filtro de propiedad intelectual para altas automáticas (Amado Vintage, decisión de Seba 08/11/2026,
// después de la suspensión de la cuenta por "réplicas, falsificaciones y copias no autorizadas").
//
// Ultra agresivo a propósito: si el título o la editorial tienen una palabra de riesgo, el libro no se
// publica nunca, aunque sea un libro en papel legítimo. Perder un libro bueno cuesta poco; otra
// suspensión cuesta la cuenta.
//
// Reglas en el repositorio privado. Sin listas no se autoriza ninguna alta.
import {getIpRiskLists,ipRiskListsLoaded} from './ip-risk-lists.js';
export {setIpRiskLists,ipRiskListsLoaded} from './ip-risk-lists.js';

export function normalizeText(text){
 return String(text??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
// Para publicar (03/12/2026, fallar cerrado): un libro sin título no se publica nunca. ipRisk sigue devolviendo null con texto
// vacío porque el vigía y las auditorías lo usan para comparar publicaciones, no para autorizarlas.
export function ipRiskToPublish(title,publisher){
 if(!ipRiskListsLoaded())return 'lista_no_cargada';
 if(!normalizeText(title))return 'sin_titulo';
 return ipRisk(title,publisher);
}
export function ipRisk(title,publisher){return evaluar(title,publisher,false);}

// Vintage permite aprobar «copia» a mano solo si es el único motivo.
// Cada editorial se evalúa por separado para conservar las reglas de inicio de campo.
export function riesgoVintage(title,...publishers){
 if(!ipRiskListsLoaded())return 'lista_no_cargada';
 if(!normalizeText(title))return 'sin_titulo';
 const sellos=new Set(publishers.filter(Boolean));
 if(!sellos.size)sellos.add('');
 let copia=null;
 for(const sello of sellos){
  const r=evaluar(title,sello,true);
  if(r==='copia')copia=r;
  else if(r)return r;
 }
 return copia;
}
function evaluar(title,publisher,priorizarOtros){
 // Regla de Seba (20/11/2026): una @ en el título, el autor o la editorial deja el libro fuera, sin limpiar nada.
 if(/@/.test([title,publisher].filter(Boolean).join(' ')))return 'arroba';
 const listas=getIpRiskLists();
 const text=normalizeText([title,publisher].filter(Boolean).join(' '));
 if(!text)return null;
 let copia=null;
 for(const [name,re] of listas.patrones)if(re.test(text)){
  if(priorizarOtros&&name==='copia')copia=name;
  else return name;
 }
 // Nombres cortos de editoriales educativas y titulares con convenio: sólo se buscan en el campo editorial, nunca en el título.
 if(listas.editorialesCortas.test(normalizeText(publisher)))return 'editorial_educativa';
 if(listas.editorialesSoloCampo.test(normalizeText(publisher)))return 'editorial_con_convenio';
 return copia;
}
