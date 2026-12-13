// Filtro ultra forzoso (03/12/2026): pruebas que fallan si alguien publica por fuera del filtro o lo afloja.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ipRisk,ipRiskToPublish} from '../ip-risk.js';

const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..','..');
const SKIP=new Set(['node_modules','.git','__tests__','dist','.wrangler','.astro']);
function files(dir,out=[]){
 for(const e of fs.readdirSync(dir,{withFileTypes:true})){
  if(SKIP.has(e.name))continue;
  const p=path.join(dir,e.name);
  if(e.isDirectory())files(p,out);else if(/\.(m?js|py|ts)$/.test(e.name))out.push(p);
 }
 return out;
}

// Los únicos dos lugares que crean publicaciones en Mercado Libre. Los dos pasan por ipRiskToPublish.
const CREADORES=['hermes-monitor/publicar.mjs','worker-sync/publication-meli.js'];
test('nadie crea publicaciones por fuera de los dos caminos con filtro',()=>{
 const crean=files(ROOT).map(p=>path.relative(ROOT,p)).filter(rel=>/['"`]\/items['"`]/.test(fs.readFileSync(path.join(ROOT,rel),'utf8')));
 assert.deepEqual(crean.sort(),[...CREADORES].sort(),'apareció otro archivo que llama a /items: tiene que pasar por el filtro y sumarse a esta lista con aprobación de Seba');
 // 12/12/2026: el doble control posterior vive en worker-sync/post-control.js y lo usan Hermes y el motor SBS (cierra y relee).
 assert.match(fs.readFileSync(path.join(ROOT,'hermes-monitor/publicar.mjs'),'utf8'),/postCreateControl\(/,'falta el doble control después de publicar');
 assert.match(fs.readFileSync(path.join(ROOT,'scripts/vintage-local/engine.mjs'),'utf8'),/postCreateControl\(/,'falta el doble control después de publicar en SBS');
 assert.match(fs.readFileSync(path.join(ROOT,'worker-sync/post-control.js'),'utf8'),/ipRiskToPublish\(item\.title/);
 assert.match(fs.readFileSync(path.join(ROOT,'worker-sync/publication-engine.js'),'utf8'),/ipRiskToPublish\(row\.title,row\.publisher\)/);
});

test('fallar cerrado: sin título no se publica',()=>{
 for(const t of [undefined,null,'','   ','---'])assert.equal(ipRiskToPublish(t,'Anagrama'),'sin_titulo');
 assert.equal(ipRiskToPublish('Cien años de soledad','Acantilado'),null);
});

// Casos de las revisiones externas (Gemini y una segunda IA, 03/12/2026). Quedan afuera a propósito los que pedían aflojar
// "digital", "código", "discos", "pack" e "impreso": el filtro sigue ultra duro hasta que Seba decida otra cosa.
const DEBEN_BLOQUEARSE=[
 ['Libro Digital Society for the IB Diploma'],['Dieci A1 Libro Ebook Interattivo'],['Arriviamo 3','Eli Edizioni'],['Digitalizacion en las empresas','Aranzadi'],
 ['Collar de Spiderman Marvel oficial'],['Estuches escolares Frozen de Disney'],['Solucionario fisica y quimica'],['Reimpresion bajo demanda El tunel'],
 ['Harry Potter saga completa 7 libros'],['Cambridge English exam practice test'],['Cuaderno de ejercicios matematicas 3 de primaria'],['Historia de la filosofia copia saggio'],
 ['Descarga epub El Quijote de la Mancha'],['Licencia digital 1 año plataforma educativa'],['Resumen y analisis de Cien años de soledad'],['The study guide to Cliffs Notes Hamlet'],
 ['Reproduccion de mapas antiguos de Montevideo'],['Fotocopia anillada El Eternauta'],['Muestra gratuita not for resale'],['Version electronica international edition'],
 ['Apostila de matematica caderno do professor'],['Guide pedagogique cahier d exercices'],['Lehrerband Kopiervorlagen Deutsch'],['Clon falsificado de marca generica'],
 ['Ebook Kindle formato digital'],['Instructor test bank global edition'],['Contactar por WhatsApp wa me'],['Bookish Activity Book'],['Livre numerique'],['Material de estudio para el ingreso'],
];
const DEBEN_PASAR=[
 'Historia del diseño y su evolucion','La metamorfosis Franz Kafka','Cien años de soledad Gabriel Garcia Marquez','El imperio de los signos Roland Barthes',
 'Jardineria y paisajismo practico','Cronicas del angel gris Alejandro Dolina','El juguete rabioso Roberto Arlt','La transformacion de la sociedad moderna',
 'Antologia de la literatura fantastica','Historia de las civilizaciones de America','La palabra y los metodos de investigacion','El extranjero Albert Camus',
 'Tratado de la naturaleza humana David Hume','Introduccion a la economia politica','Los limites de la interpretacion Umberto Eco','El laberinto de la soledad Octavio Paz',
 'Atlas de geografia mundial ilustrado','Biografia de Winston Churchill','Poesia hispanoamericana siglo XX','Diccionario de la lengua española',
];
test('casos de las revisiones externas: los riesgosos se bloquean',()=>{for(const [t,e] of DEBEN_BLOQUEARSE)assert.ok(ipRisk(t,e),t);});
test('casos de las revisiones externas: los libros comunes pasan',()=>{for(const t of DEBEN_PASAR)assert.equal(ipRisk(t,'Anagrama'),null,t);});
// "digital", "código" y "discos" siguen bloqueando aunque frenen libros buenos, hasta que Seba decida aflojarlos (03/12/2026).
test('las palabras que las revisiones pedían aflojar siguen bloqueando',()=>{
 for(const t of ['La era digital y el futuro de la humanidad','El codigo Da Vinci','Los discos de la memoria'])assert.ok(ipRisk(t),t);
});

test('Vintage publica siempre en catálogo (03/12/2026): ninguna corrida usa --ambos ni --tradicional y el publicador los rechaza',async()=>{
 const fs=await import('node:fs');
 const wf=fs.readFileSync(new URL('../../.github/workflows/hermes-publicar.yml',import.meta.url),'utf8');
 assert.doesNotMatch(wf,/--ambos|--tradicional/);
 const pub=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 assert.match(pub,/if \(ambos \|\| tradicional\) \{[^}]*process\.exit\(1\)/);
});

test('un error al leer las ofertas de la ficha no se anota como "no ofrece" (03/12/2026)',async()=>{
 const fs=await import('node:fs');
 const pub=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 assert.ok(pub.indexOf("if (lec.error) return")>0&&pub.indexOf("if (lec.error) return")<pub.indexOf("if (!lec.oferta) return"));
});
