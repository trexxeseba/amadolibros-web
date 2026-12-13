// Filtro de propiedad intelectual para altas automáticas (Amado Vintage, decisión de Seba 08/11/2026,
// después de la suspensión de la cuenta por "réplicas, falsificaciones y copias no autorizadas").
//
// Ultra agresivo a propósito: si el título o la editorial tienen una palabra de riesgo, el libro no se
// publica nunca, aunque sea un libro en papel legítimo. Perder un libro bueno cuesta poco; otra
// suspensión cuesta la cuenta.
//
// 13/12/2026: las listas (palabras, editoriales, reglas de pausa) y la historia de cada palabra viven en el
// repositorio PRIVADO (filtro/listas-pi.json y filtro/CAMBIOS.md), no acá. Este archivo sólo tiene el mecanismo:
// normalizar el texto y compararlo con las listas que cargó setIpRiskLists() (ver ip-risk-lists.js).
// Sin listas cargadas el filtro falla cerrado: ipRiskToPublish devuelve 'lista_no_cargada' y no se publica nada;
// ipRisk (comparaciones, auditorías) lanza lista_palabras_no_cargada en lugar de contestar "limpio".
import {getIpRiskLists,ipRiskListsLoaded} from './ip-risk-lists.js';
export {setIpRiskLists,ipRiskListsLoaded} from './ip-risk-lists.js';

export function normalizeText(text){
 return String(text??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
// Devuelve el nombre del grupo de riesgo que coincide, o null si el texto está limpio.
// ipRisk(título, editorial): el título y la editorial se revisan juntos; los nombres cortos de
// editoriales educativas, sólo en la editorial.
// Para publicar (03/12/2026, fallar cerrado): un libro sin título no se publica nunca. ipRisk sigue devolviendo null con texto
// vacío porque el vigía y las auditorías lo usan para comparar publicaciones, no para autorizarlas.
export function ipRiskToPublish(title,publisher){
 if(!ipRiskListsLoaded())return 'lista_no_cargada';
 if(!normalizeText(title))return 'sin_titulo';
 return ipRisk(title,publisher);
}
export function ipRisk(title,publisher){
 // Regla de Seba (20/11/2026): una @ en el título, el autor o la editorial deja el libro fuera, sin limpiar nada.
 if(/@/.test([title,publisher].filter(Boolean).join(' ')))return 'arroba';
 const listas=getIpRiskLists();
 const text=normalizeText([title,publisher].filter(Boolean).join(' '));
 if(!text)return null;
 for(const [name,re] of listas.patrones)if(re.test(text))return name;
 // Nombres cortos de editoriales educativas y titulares con convenio: sólo se buscan en el campo editorial, nunca en el título.
 if(listas.editorialesCortas.test(normalizeText(publisher)))return 'editorial_educativa';
 if(listas.editorialesSoloCampo.test(normalizeText(publisher)))return 'editorial_con_convenio';
 return null;
}
