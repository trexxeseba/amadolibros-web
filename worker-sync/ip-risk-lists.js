// Listas del filtro de propiedad intelectual (13/12/2026, pedido de Seba): las palabras, las editoriales y las reglas
// de pausa NO viven en este repositorio público. Están en el repositorio privado (filtro/listas-pi.json) y se cargan al
// arrancar cada proceso con setIpRiskLists(). Si no hay listas cargadas, el filtro falla cerrado: no se publica nada.
// Este módulo no tiene datos propios: sólo valida, compila y guarda lo que le entregan.

let LISTS=null;

const regex=(value,what)=>{
 if(typeof value!=='string'||!value)throw new Error('listas_invalidas_'+what);
 try{return new RegExp(value);}catch{throw new Error('listas_invalidas_'+what);}
};

// raw: {patrones:[[grupo,expresión]...], editorialesCortas, editorialesSoloCampo, pausarEbook:{campoEditorial,tituloEditorial,ebook}}
export function setIpRiskLists(raw){
 if(!raw||typeof raw!=='object'||!Array.isArray(raw.patrones)||!raw.patrones.length)throw new Error('listas_invalidas_patrones');
 const patrones=raw.patrones.map(p=>{
  if(!Array.isArray(p)||typeof p[0]!=='string'||!/^[a-z0-9_]{1,60}$/.test(p[0]))throw new Error('listas_invalidas_grupo');
  return [p[0],regex(p[1],'patron')];
 });
 const pe=raw.pausarEbook??{};
 LISTS={
  patrones,
  editorialesCortas:regex(raw.editorialesCortas,'editoriales_cortas'),
  editorialesSoloCampo:regex(raw.editorialesSoloCampo,'editoriales_solo_campo'),
  pausarEbook:{
   campoEditorial:regex(pe.campoEditorial,'pausar_campo'),
   tituloEditorial:regex(pe.tituloEditorial,'pausar_titulo'),
   ebook:regex(pe.ebook,'pausar_ebook')
  },
  version:raw.version??null,
  actualizado:raw.actualizado??null
 };
 return {grupos:patrones.length,version:LISTS.version,actualizado:LISTS.actualizado};
}
export const ipRiskListsLoaded=()=>LISTS!==null;
export function getIpRiskLists(){
 if(!LISTS)throw Object.assign(new Error('lista_palabras_no_cargada'),{code:'lista_palabras_no_cargada'});
 return LISTS;
}
// Sólo para pruebas: deja el módulo como recién arrancado.
export const clearIpRiskLists=()=>{LISTS=null;};
