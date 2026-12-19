// Listas INVENTADAS para las pruebas del repositorio público (13/12/2026).
// Las listas reales (palabras, marcas, editoriales) viven en el repositorio privado; acá sólo hay palabras de mentira que
// ejercitan el mecanismo: grupos por patrón, nombres cortos de editorial, editoriales sólo de campo y reglas de pausa.
import {setIpRiskLists,clearIpRiskLists} from '../../ip-risk-lists.js';

export const LISTAS_FICTICIAS={
 version:0,
 actualizado:'prueba',
 patrones:[
  ['digital','\\bdigital(es)?\\b|\\bdigitaliz\\w*'],
  ['ebook','\\be ?books?\\b|\\bpdf\\b'],
  ['copia','\\bcopia\\b|\\breplica\\b|\\bfacsimil\\b'],
  ['marca','\\bzorbex\\b|\\bquimerilandia\\b'],
  ['editorial_reclamada','\\bediciones ficticias\\b|\\beditorial pirata falsa\\b'],
  ['material_de_curso','\\bworkbook\\b|\\bcuaderno de ejercicios\\b|\\bteacher s guide\\b'],
  ['misterio','\\bmisterios?\\b|\\bmisterios[oa]s?\\b']
 ],
 editorialesCortas:'^(abc|xyz)(\\s|$)',
 editorialesSoloCampo:'\\b(la ficticia|panificadora)\\b',
 pausarEbook:{
  campoEditorial:'^hodderx\\b|^(abc|xyz)( edizioni)?$',
  tituloEditorial:'\\b(hodderx|abc edizioni)\\b',
  ebook:'\\be ?books?\\b|\\blibro electronico\\b|\\bdigital(es)?\\b'
 }
};
export const cargarListasFicticias=()=>setIpRiskLists(LISTAS_FICTICIAS);
export {clearIpRiskLists};
