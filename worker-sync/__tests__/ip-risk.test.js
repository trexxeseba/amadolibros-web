// Pruebas del MECANISMO del filtro con listas inventadas (ver fixtures/listas-ficticias.js).
// Las palabras reales y sus casos históricos están en el repositorio privado (filtro/).
import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {ipRisk,ipRiskToPublish,normalizeText,setIpRiskLists,ipRiskListsLoaded} from '../ip-risk.js';
import {clearIpRiskLists,getIpRiskLists} from '../ip-risk-lists.js';
import {cargarListasFicticias,LISTAS_FICTICIAS} from './fixtures/listas-ficticias.js';

beforeEach(()=>cargarListasFicticias());

test('un título con una palabra de la lista devuelve el nombre del grupo',()=>{
 assert.equal(ipRisk('Libro Digital de cocina'),'digital');
 assert.equal(ipRisk('Réplica del manuscrito'),'copia');
 assert.equal(ipRisk('Manual en PDF'),'ebook');
 assert.equal(ipRisk('Aventuras en Quimerilandia'),'marca');
});

test('los títulos comunes pasan',()=>{
 for(const t of ['Cien años de soledad','El nombre de la rosa','Cocina uruguaya','Rayuela','Sapiens: De animales a dioses'])assert.equal(ipRisk(t),null,t);
});

test('acentos, mayúsculas y puntuación no esconden una palabra',()=>{
 assert.equal(normalizeText('Réplica—ÉBOOK!'),'replica ebook');
 assert.ok(ipRisk('LIBRO-DIGITAL'));assert.ok(ipRisk('e.book'));
 assert.ok(ipRisk('Título limpio','Ediciones Ficticias'),'la editorial también se revisa');
});

test('los nombres cortos de editorial sólo se buscan en el campo editorial',()=>{
 assert.equal(ipRisk('Curso de cocina','Abc Edizioni'),'editorial_educativa');
 assert.equal(ipRisk('Curso de cocina','XYZ'),'editorial_educativa');
 assert.equal(ipRisk('Abc de la cocina','Anagrama'),null,'la sigla en el título no frena');
 assert.equal(ipRisk('Xyz y el mar','Siruela'),null);
});

test('las editoriales sólo de campo frenan por editorial, no por título',()=>{
 assert.equal(ipRisk('Pan y vino','La Ficticia'),'editorial_con_convenio');
 assert.equal(ipRisk('La ficticia historia de un pan','Anagrama'),null);
});

test('una arroba en el título, el autor o la editorial deja el libro fuera',()=>{
 assert.equal(ipRisk('Contacto: yo@correo.com'),'arroba');
 assert.equal(ipRisk('Titulo limpio','Editorial@algo'),'arroba');
});

test('para publicar falla cerrado: sin título no se publica',()=>{
 for(const t of [undefined,null,'','   ','---'])assert.equal(ipRiskToPublish(t,'Anagrama'),'sin_titulo');
 assert.equal(ipRiskToPublish('Cien años de soledad','Acantilado'),null);
});

test('13/12/2026: sin listas cargadas no se publica nada y las comparaciones no contestan "limpio"',()=>{
 clearIpRiskLists();
 assert.equal(ipRiskListsLoaded(),false);
 assert.equal(ipRiskToPublish('Cien años de soledad','Acantilado'),'lista_no_cargada');
 assert.throws(()=>ipRisk('Cien años de soledad'),e=>e.code==='lista_palabras_no_cargada');
 assert.throws(()=>getIpRiskLists(),e=>e.code==='lista_palabras_no_cargada');
});

test('listas mal armadas se rechazan y no dejan el filtro a medias',()=>{
 clearIpRiskLists();
 assert.throws(()=>setIpRiskLists(null),/listas_invalidas/);
 assert.throws(()=>setIpRiskLists({...LISTAS_FICTICIAS,patrones:[]}),/listas_invalidas/);
 assert.throws(()=>setIpRiskLists({...LISTAS_FICTICIAS,patrones:[['Grupo Malo','x']]}),/listas_invalidas/);
 assert.throws(()=>setIpRiskLists({...LISTAS_FICTICIAS,patrones:[['ok','(']]}),/listas_invalidas/);
 assert.throws(()=>setIpRiskLists({...LISTAS_FICTICIAS,editorialesCortas:''}),/listas_invalidas/);
 assert.equal(ipRiskListsLoaded(),false);
 assert.deepEqual(setIpRiskLists(LISTAS_FICTICIAS),{grupos:LISTAS_FICTICIAS.patrones.length,version:0,actualizado:'prueba'});
});

test('el código público no contiene listas: el módulo sólo tiene el mecanismo',async()=>{
 const fs=await import('node:fs');
 const src=fs.readFileSync(new URL('../ip-risk.js',import.meta.url),'utf8');
 assert.doesNotMatch(src,/IP_RISK_PATTERNS|\\b\(/,'ip-risk.js no debe traer patrones propios');
 assert.ok(src.split('\n').length<60,'ip-risk.js creció: ¿se coló una lista?');
});
