// Lo que una tarea le pide a la API de GitHub sobre este repositorio tiene que figurar en sus permisos. Con el repositorio público
// lo de sólo lectura anda igual aunque falte; al pasarlo a privado deja de andar, y no avisa: la tarea espera hasta rendirse.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const DIR=new URL('../../.github/workflows/',import.meta.url).pathname;
const REGLAS=[
 {pide:/\/check-(runs|suites)\b/,permiso:'checks'},
 {pide:/\/commits\/[^\s"']+\/status(es)?\b/,permiso:'statuses'},
 {pide:/\bgh run (list|view|download)\b|gh api "?repos\/[^\s]*\/actions\/|gh workflow run\b/,permiso:'actions'},
];
// Los permisos de arriba del archivo y los de cada trabajo, sin comentarios. Un trabajo con permisos propios no hereda los de arriba.
export function permisos(texto){
 const out=[];let dentro=null;
 for(const l of texto.split('\n')){
  const p=l.match(/^(\s*)permissions:\s*(\S*)\s*$/);
  if(p){dentro={margen:p[1].length,tiene:{},todo:p[2]};out.push(dentro);continue;}
  if(!dentro||/^\s*(#.*)?$/.test(l))continue;
  const m=l.match(/^(\s*)([a-z-]+):\s*(read|write|none)\s*(#.*)?$/);
  if(m&&m[1].length>dentro.margen)dentro.tiene[m[2]]=m[3];else dentro=null;
 }
 return out;
}
const archivos=fs.readdirSync(DIR).filter(f=>/\.ya?ml$/.test(f)).map(f=>({f,texto:fs.readFileSync(DIR+f,'utf8').split('\n').filter(l=>!/^\s*#/.test(l)).join('\n')}));
test('cada tarea declara lo que le pide a la API de GitHub',()=>{
 const faltan=[];let vistos=0;
 for(const {f,texto} of archivos)for(const r of REGLAS){
  if(!r.pide.test(texto)||/GH_TOKEN:\s*\$\{\{\s*secrets\.(?!GITHUB_TOKEN)/.test(texto))continue;// con una llave propia no cuentan los permisos de la tarea
  vistos++;
  if(!permisos(texto).some(p=>/^(read|write)-all$/.test(p.todo)||['read','write'].includes(p.tiene[r.permiso])))faltan.push(`${f}: falta ${r.permiso}: read`);
 }
 assert.ok(vistos>=8,'la prueba tiene que encontrar las tareas que usan la API: encontró '+vistos);
 assert.deepEqual(faltan,[]);
});
test('las dos verificaciones B12 leen el deploy y siguen sin poder escribir nada',()=>{
 for(const f of ['b12-verificacion-produccion.yml','b12-reconciliacion-y-preview.yml']){
  const p=permisos(archivos.find(a=>a.f===f).texto);
  assert.equal(p.length,1,f);assert.deepEqual(p[0].tiene,{contents:'read',checks:'read'},f);
 }
});
