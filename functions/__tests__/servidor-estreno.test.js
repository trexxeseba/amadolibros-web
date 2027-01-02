// Estreno de SBS en el servidor (servidor/estrenar-sbs.sh), con systemd y publicador de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {preparar} from '../../scripts/librerias/catalogo.mjs';
import {anotar,leer,librerias,subidas} from '../../scripts/vintage-cloud/servidor-estado.mjs';

const SCRIPT=new URL('../../servidor/estrenar-sbs.sh',import.meta.url).pathname;
function mundo(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'estreno-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=(...x)=>path.join(dir,...x),leerSi=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8').trim().split('\n').filter(Boolean):[];
 for(const d of ['bin','etc','repo/servidor'])fs.mkdirSync(p(d),{recursive:true});
 const programa=(f,x)=>fs.writeFileSync(f,'#!/bin/bash\n'+x,{mode:0o755});
 programa(p('bin/git'),`cat "${p('head')}"`);
 programa(p('bin/systemctl'),`echo "$*" >> "${p('systemctl')}"`);
 // Saltea las opciones; anota los estados y corre el publicador de mentira.
 programa(p('bin/systemd-run'),`while [[ "$1" == -* ]]; do if [ "$1" = -p ]; then shift 2; else shift; fi; done\nif [[ "$1" == */node ]]; then echo "$4=$5" >> "${p('estados')}"; elif [[ "$1" == */env ]]; then echo vigia >> "${p('pasos')}"; exit $(cat "${dir}/rc-vigia"); else "$@"; fi`);
 programa(p('correr'),`echo "$1" >> "${p('pasos')}"\ncat "${dir}/salida-$1"\nexit $(cat "${dir}/rc-$1")`);
 const sale=(accion,estado,rc=0)=>{fs.writeFileSync(p('salida-'+accion),`clave-secreta\n{"estado":"${estado}","error":null}\n`);fs.writeFileSync(p('rc-'+accion),String(rc));};
 const version=(v,lista='sbs')=>{fs.writeFileSync(p('head'),v+'\n');fs.writeFileSync(p('instalada'),v+'\n');fs.writeFileSync(p('repo/servidor/encendidos'),'# nota sbs\n'+lista+'\n');};
 fs.writeFileSync(p('rc-vigia'),'0');sale('keepalive','token_vigente');sale('prueba','prueba_lista');version('a'.repeat(40));
 const correr=()=>{for(const f of ['pasos','estados','systemctl'])fs.rmSync(p(f),{force:true});
  const r=spawnSync('bash',[SCRIPT],{encoding:'utf8',env:{PATH:p('bin')+':'+process.env.PATH,VINTAGE_REPO_SERVIDOR:p('repo'),VINTAGE_VERSION_MARCA:p('instalada'),VINTAGE_VERSION_LOCK:p('version.lock'),VINTAGE_ETC:p('etc'),VINTAGE_ESTRENO:p('estreno'),VINTAGE_CORRER:p('correr')}});
  assert.equal(r.status,0,r.stderr);return {pasos:leerSi(p('pasos')),estados:leerSi(p('estados')),systemctl:leerSi(p('systemctl')),encendido:fs.existsSync(p('etc/sbs-encendido'))};};
 return {p,sale,version,correr};
}
test('comprueba, prueba y recién ahí enciende; después no repite nada',t=>{
 const m=mundo(t),r=m.correr();
 assert.deepEqual(r.pasos,['keepalive','prueba']);assert.deepEqual(r.estados,['sbs_keepalive=bien','sbs_prueba=bien','sbs=encendido']);
 assert.deepEqual(r.systemctl,['enable --now vintage-sbs.timer vintage-sbs-fechas.timer']);assert.equal(r.encendido,true);
 assert.deepEqual(m.correr().pasos,[]);
 m.version('b'.repeat(40));const n=m.correr();assert.deepEqual([n.pasos,n.systemctl,n.encendido],[['keepalive'],[],true],'una versión nueva se comprueba sin volver a estrenar');
});
test('sin pedido sólo comprueba; al sacarlo de la lista, lo apaga',t=>{
 const m=mundo(t);m.version('a'.repeat(40),'');let r=m.correr();assert.deepEqual([r.pasos,r.systemctl,r.encendido],[['keepalive'],[],false]);
 m.version('b'.repeat(40));assert.equal(m.correr().encendido,true);
 m.version('c'.repeat(40),'');r=m.correr();assert.equal(r.encendido,false);assert.deepEqual(r.systemctl,['disable --now vintage-sbs.timer vintage-sbs-fechas.timer']);assert.equal(r.estados[0],'sbs=apagado');
});
test('ocupado espera y reintenta; una falla no enciende ni insiste, y no se filtra la salida',t=>{
 const m=mundo(t);m.sale('prueba','x',75);let r=m.correr();assert.equal(r.encendido,false);assert.equal(r.estados.at(-1),'sbs_prueba=esperando_turno');
 m.sale('prueba','fallo',1);r=m.correr();assert.deepEqual([r.pasos,r.encendido],[['prueba'],false]);assert.deepEqual(r.estados,['sbs_prueba=fallo codigo:1 estado:fallo']);
 assert.deepEqual(m.correr().pasos,[]);
 m.version('b'.repeat(40));m.sale('prueba','prueba_lista');m.sale('keepalive','frenado_por_infraccion_pi');r=m.correr();
 assert.deepEqual([r.pasos,r.encendido],[['keepalive'],false],'con el freno puesto no se estrena');
});
test('si la comprobación encuentra otra corrida en la máquina, espera y la repite',t=>{
 const m=mundo(t);m.sale('keepalive','x',75);let r=m.correr();assert.deepEqual([r.pasos,r.estados,r.encendido],[['keepalive'],['sbs_keepalive=esperando_turno'],false]);
 m.sale('keepalive','token_vigente');r=m.correr();assert.deepEqual([r.pasos,r.encendido],[['keepalive','prueba'],true]);
});
test('el vigía va primero, se enciende si su vuelta salió bien, no depende de SBS y se apaga al sacarlo de la lista',t=>{
 const m=mundo(t),encendido=()=>fs.existsSync(m.p('etc/vigia-encendido'));m.version('a'.repeat(40),'sbs\nvigia');
 fs.writeFileSync(m.p('rc-vigia'),'1');m.sale('keepalive','x',75);let r=m.correr();
 assert.deepEqual([r.pasos,r.estados[0],encendido(),r.systemctl],[['vigia','keepalive'],'vigia=fallo',false,[]]);
 assert.deepEqual(m.correr().pasos,['keepalive'],'una falla no se repite con la misma versión');
 m.version('b'.repeat(40),'sbs\nvigia');fs.writeFileSync(m.p('rc-vigia'),'0');r=m.correr();
 assert.deepEqual([r.estados[0],encendido(),r.systemctl],['vigia=encendido',true,['enable --now vintage-vigia.timer']],'se enciende aunque SBS esté ocupado');
 m.version('c'.repeat(40));r=m.correr();assert.equal(encendido(),false);assert.equal(r.systemctl[0],'disable --now vintage-vigia.timer');assert.equal(r.estados[0],'vigia=apagado');
});
test('el vigía del servidor corre como el de GitHub: mismo ritmo, mismo corte y con lugar reservado',()=>{
 const f=x=>fs.readFileSync(new URL('../../'+x,import.meta.url),'utf8'),s=f('servidor/systemd/vintage-vigia.service');
 assert.match(s,/^User=vintage$/m);assert.match(s,/^Environment=VINTAGE_RITMO=seguridad$/m);assert.match(s,/^Environment=VIGIA_EJECUTOR=servidor$/m);assert.match(s,/^TimeoutStartSec=8min$/m);assert.match(s,/^ConditionPathExists=\/etc\/vintage\/vigia-encendido$/m);
 assert.match(f('servidor/systemd/vintage-vigia.timer'),/^OnCalendar=\*:0\/10$/m);
});
test('una salida sin resumen es falla, no un corte del guion',t=>{
 const m=mundo(t);fs.writeFileSync(m.p('salida-keepalive'),'algo raro\n');assert.deepEqual(m.correr().estados,['sbs_keepalive=fallo codigo:0 sin_detalle']);
});
test('una falla dice en qué fase y paso fue, aunque después haya otras líneas',t=>{
 const m=mundo(t);m.sale('prueba','x',1);fs.writeFileSync(m.p('salida-prueba'),'{"step":"descarga"}\n{"fase":"vieja"}\n{"estado":"fallo","error":"tiempo_agotado","fase":"lista","paso":"descarga"}\n{"avisos":[]}\n');
 assert.equal(m.correr().estados.at(-1),'sbs_prueba=fallo codigo:1 estado:fallo error:tiempo_agotado fase:lista paso:descarga');
});
test('con la instalación a medias no hace nada',t=>{
 const m=mundo(t);fs.writeFileSync(m.p('instalada'),'b'.repeat(40));assert.deepEqual(m.correr().pasos,[]);
});
test('el estado en D1 acepta sólo valores cortos y conocidos',async()=>{
 const dicho=[],q=async(sql,params)=>{dicho.push(params);return [];};
 await anotar(q,'sbs_prueba','fallo codigo:1 estado:fallo','abc1234',5);assert.deepEqual(dicho[1],['sbs_prueba','fallo codigo:1 estado:fallo','abc1234',5]);
 for(const mal of ['Bearer X','a@b.c',''])await assert.rejects(anotar(q,'sbs',mal),/valor_invalido/);
 assert.deepEqual(await leer(async s=>/^SELECT/.test(s)?[{clave:'sbs',valor:'encendido',version:'a',cuando:0}]:[]),[{clave:'sbs',valor:'encendido',version:'a',cuando:'1970-01-01T00:00:00.000Z'}]);
});

test('informa cuántas fichas guardó cada librería mudada',async()=>{
 const db=new DatabaseSync(':memory:'),q=async(sql,p=[])=>db.prepare(sql).all(...p),ahora=1e12,H=3600000;await preparar(q);
 for(const [url,fuente,estado,hace] of [['a','desvan','leido',H/2],['b','desvan','leido',5*H],['c','desvan','leido',30*H],['d','desvan','sin_ficha',H/2],['e','sanz','leido',H/2]])await q('INSERT INTO librerias_libros(url,fuente,estado,visto_at,leido_at) VALUES(?,?,?,?,?)',[url,fuente,estado,ahora,ahora-hace]);
 await q("INSERT INTO librerias_turnos(fuente,dueno,vence,desde) VALUES('desvan','servidor-desvan-x1',?,?)",[ahora+H,ahora]);
 assert.deepEqual(await librerias(q,['desvan','kier'],ahora),[
  {libreria:'desvan',lector:'servidor',leyendo:true,fichas_24h:2,fichas_1h:1,ultima:new Date(ahora-H/2).toISOString(),corte:null},
  {libreria:'kier',lector:null,leyendo:false,fichas_24h:0,fichas_1h:0,ultima:null,corte:null}]);
});

test('informa las últimas subidas de SBS y desde dónde corrieron, sin texto libre',async()=>{
 const db=new DatabaseSync(':memory:'),q=async(sql,p=[])=>db.prepare(sql).all(...p);
 assert.deepEqual(await subidas(q),[],'sin corridas no falla');
 for(const f of [['123.1',1000,2000,'tope_diario_alcanzado',null,0],['local-5',5000,6000,'fallo','Algo con detalle',7],['local-9',9000,null,null,null,null]])await q('INSERT INTO vintage_corridas(id,inicio,fin,estado,motivo,altas) VALUES(?,?,?,?,?,?)',f);
 assert.deepEqual((await subidas(q)).map(c=>[c.subida_sbs,c.fin,c.estado,c.motivo,c.altas]),[['servidor',null,null,null,null],['servidor','1970-01-01T00:00:06.000Z','fallo','otro',7],['github','1970-01-01T00:00:02.000Z','tope_diario_alcanzado',null,0]]);
});
