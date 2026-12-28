// El chequeo manual de Hermes sólo escribe el historial: no puede vaciar ni pisar el registro de lo publicado (auditoría, 28/12/2026).
// Corre los pasos reales del workflow contra un repositorio de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';

const yml=fs.readFileSync(new URL('../../.github/workflows/hermes-chequeo.yml',import.meta.url),'utf8');
const paso=n=>{const s=yml.slice(yml.indexOf(`- name: ${n}`)),fin=s.indexOf('\n      - ',10),bloque=s.slice(0,fin<0?undefined:fin);return bloque.slice(bloque.indexOf('run: |')+6).replace(/^ {10}/gm,'');};
function mundo(t,{registro='{"a":{"item_id":"MLU1"}}',rama=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chequeo-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=(...x)=>path.join(dir,...x),env={PATH:process.env.PATH,HOME:dir,RUNNER_TEMP:p('tmp'),GIT_AUTHOR_NAME:'x',GIT_AUTHOR_EMAIL:'x@x',GIT_COMMITTER_NAME:'x',GIT_COMMITTER_EMAIL:'x@x'};
 const git=(cwd,...a)=>execFileSync('git',a,{cwd,env,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
 for(const d of ['tmp','origen'])fs.mkdirSync(p(d));
 git(p('origen'),'init','-q','--bare','-b','main');git(dir,'clone','-q',p('origen'),p('repo'));
 const subir=(ref,archivos)=>{for(const [f,c] of Object.entries(archivos))fs.writeFileSync(p('repo',f),c);git(p('repo'),'add','-A');git(p('repo'),'commit','-q','-m','x');git(p('repo'),'push','-q','origin',`HEAD:${ref}`);};
 if(rama)subir('hermes-datos',{'historial.json':'[]','publicadas-vintage.json':registro,'publicadas-libros-error.json':'{"b":1}'});
 const correr=n=>spawnSync('bash',['-e','-c',paso(n)],{cwd:p('repo'),env,encoding:'utf8'});
 return {p,subir,correr,ver:f=>git(p('origen'),'show',`hermes-datos:${f}`),commits:()=>Number(git(p('origen'),'rev-list','--count','hermes-datos'))};
}
const TRAER='Traer el historial',GUARDAR='Guardar el historial';
test('guarda el historial nuevo y deja igual todo lo demás, sin reescribir la rama',t=>{
 const m=mundo(t);assert.equal(m.correr(TRAER).status,0);
 // Aunque la copia de trabajo quede vacía, el registro de la rama no cambia; y lo que otro guardó mientras tanto se conserva.
 fs.writeFileSync(m.p('tmp/datos/publicadas-vintage.json'),'{}');fs.writeFileSync(m.p('tmp/datos/historial.json'),'[1]');
 m.subir('hermes-datos',{'publicadas-vintage.json':'{"a":{"item_id":"MLU1"},"c":{"item_id":"MLU2"}}'});
 const r=m.correr(GUARDAR);assert.equal(r.status,0,r.stderr);
 assert.equal(m.ver('historial.json'),'[1]');assert.equal(m.ver('publicadas-vintage.json'),'{"a":{"item_id":"MLU1"},"c":{"item_id":"MLU2"}}');assert.equal(m.ver('publicadas-libros-error.json'),'{"b":1}');
 assert.equal(m.commits(),3);
});
test('sin registro legible corta antes de chequear',t=>{
 for(const caso of [{registro:'{}'},{registro:'[]'},{registro:'{"a":'},{rama:false}])assert.notEqual(mundo(t,caso).correr(TRAER).status,0,JSON.stringify(caso));
});
test('el chequeo nunca fuerza el envío',()=>assert.doesNotMatch(yml,/push[^\n]*(-f|--force)|'\{\}'/));
