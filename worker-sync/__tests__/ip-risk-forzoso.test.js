// Filtro ultra forzoso (03/12/2026): pruebas que fallan si alguien publica por fuera del filtro o lo afloja.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ipRisk,ipRiskToPublish} from '../ip-risk.js';
import {cargarListasFicticias} from './fixtures/listas-ficticias.js';
cargarListasFicticias();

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

// Los casos reales de las revisiones externas (palabras de riesgo) están en el repositorio privado (filtro/).
// Acá se prueba el mecanismo con la lista inventada: lo riesgoso se bloquea y lo común pasa.
const DEBEN_BLOQUEARSE=[['Libro Digital de cocina'],['Manual PDF'],['Replica de mapas antiguos'],['Aventuras en Quimerilandia'],['Curso','Abc Edizioni'],['Workbook de ejercicios'],['Titulo limpio','Ediciones Ficticias']];
const DEBEN_PASAR=['Historia del diseño y su evolucion','La metamorfosis Franz Kafka','Cien años de soledad Gabriel Garcia Marquez','Atlas de geografia mundial ilustrado','Diccionario de la lengua española'];
test('casos de prueba: los riesgosos se bloquean',()=>{for(const [t,e] of DEBEN_BLOQUEARSE)assert.ok(ipRisk(t,e),t);});
test('casos de prueba: los libros comunes pasan',()=>{for(const t of DEBEN_PASAR)assert.equal(ipRisk(t,'Anagrama'),null,t);});
test('13/12/2026: "digital" sigue bloqueando aunque frene libros buenos',()=>{
 for(const t of ['La era digital y el futuro de la humanidad','Digitalizacion de archivos'])assert.ok(ipRisk(t),t);
});

test('Vintage publica siempre en catálogo (03/12/2026); las únicas excepciones son las novedades, Celesa (13/12/2026) los 48 de Agrícola Jerez (Seba, 23/12/2026) y 20 por día de las librerías de España (Seba, 24/12/2026)',async()=>{
 const fs=await import('node:fs');
 const wf=fs.readFileSync(new URL('../../.github/workflows/hermes-publicar.yml',import.meta.url),'utf8');
 assert.doesNotMatch(wf,/--tradicional/);
 const conAmbos=wf.split('\n').filter(l=>/--ambos/.test(l));
 assert.equal(conAmbos.length,4);
 for(const l of conAmbos)assert.match(l,/--fuente=(novedades|celesa|jerez|librerias)/);
 const pub=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 assert.match(pub,/const fueraDeCatalogo = novedades \? 'novedades' : celesa \? 'celesa' : jerez \? 'jerez' : librerias && ambos \? 'librerias' : null;/);
 assert.match(pub,/if \(tradicional \|\| \(ambos && !fueraDeCatalogo\)\) \{[^}]*process\.exit\(1\)/);
 assert.match(pub,/if \(novedades && !pilotoNovedadesVigente\(\)\)/);
});

test('un error al leer las ofertas de la ficha no se anota como "no ofrece" (03/12/2026)',async()=>{
 const fs=await import('node:fs');
 const pub=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 assert.ok(pub.indexOf("if (lec.error) return")>0&&pub.indexOf("if (lec.error) return")<pub.indexOf("if (!lec.oferta) return"));
});
