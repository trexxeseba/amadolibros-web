// Servidor de los publicadores: el lanzador de SBS corta cuando tiene que cortar y no deja claves a la vista.
// Corre el script real contra un repositorio de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';

const RAIZ=new URL('../../servidor/',import.meta.url),SCRIPT=new URL('correr-sbs.sh',RAIZ).pathname;
const git=(cwd,...a)=>{const r=spawnSync('git',['-c','user.name=t','-c','user.email=t@t','-c','commit.gpgsign=false',...a],{cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);};
const CLAVE='clave-que-no-se-ve';
function mundo(t,{hermes=true,modo='real',falla=false}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'servidor-sbs-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const repo=path.join(dir,'origen'),escribir=(f,x)=>{fs.mkdirSync(path.dirname(path.join(repo,f)),{recursive:true});fs.writeFileSync(path.join(repo,f),x);};
 fs.mkdirSync(repo);git(repo,'init','-q','-b','main');
 escribir('scripts/vintage-local/campaign.json',JSON.stringify({ejecutor:'nube',nube:{modo}}));
 escribir('scripts/vintage-cloud/ritmo-auto.mjs','');
 escribir('scripts/vintage-cloud/key.mjs',`import fs from 'node:fs';if(process.argv[2]==='crear'){console.log('::add-mask::${CLAVE}');fs.appendFileSync(process.env.GITHUB_ENV,'VINTAGE_RENEW_SECRET=${CLAVE}\\n');}else fs.appendFileSync(process.env.ANOTAR,'borrar '+process.env.VINTAGE_RENEW_SECRET+'\\n');`);
 escribir('scripts/vintage-cloud/run.mjs',`import fs from 'node:fs';const a=process.argv,d=a[a.indexOf('--dir')+1];if(process.env.LISTA_VISTA&&process.env.VINTAGE_HERMES_PUBLICADAS)fs.copyFileSync(process.env.VINTAGE_HERMES_PUBLICADAS,process.env.LISTA_VISTA);fs.appendFileSync(process.env.ANOTAR,'run '+a[a.indexOf('--accion')+1]+' '+(process.env.VINTAGE_RENEW_SECRET==='${CLAVE}')+' '+fs.existsSync(process.env.VINTAGE_HERMES_PUBLICADAS??'')+'\\n');fs.writeFileSync(d+'/connection.json','x');fs.writeFileSync(d+'/publisher.sqlite','x');${falla?'process.exitCode=1;':''}`);
 escribir('scripts/vintage-cloud/d1.mjs',`export const d1Client=()=>async()=>{if(process.env.CANDADO==='falla')throw new Error('x');return process.env.CANDADO==='ocupado'?[{dueno:'x'}]:[];};`);
 escribir('scripts/vintage-cloud/aviso.mjs',`import fs from 'node:fs';fs.appendFileSync(process.env.ANOTAR,'aviso '+process.argv.includes('--fallo')+'\\n');`);
 escribir('scripts/vintage-cloud/servidor-estado.mjs',`import fs from 'node:fs';if(process.env.ESTADO_FALLA)process.exit(1);fs.appendFileSync(process.env.ANOTAR,'estado '+process.argv.slice(3,5).join(' ')+'\\n');`);
 git(repo,'add','-A');git(repo,'commit','-q','-m','x');
 if(hermes){git(repo,'checkout','-q','-b','hermes-datos');escribir('publicadas-vintage.json','{}');git(repo,'add','-A');git(repo,'commit','-q','-m','d');git(repo,'checkout','-q','main');}
 const marca=path.join(dir,'instalada');fs.writeFileSync(marca,spawnSync('git',['rev-parse','main'],{cwd:repo,encoding:'utf8'}).stdout);
 const anotar=path.join(dir,'pasos'),base=path.join(dir,'base');
 const correr=(accion='publicar',extra={})=>{const r=spawnSync('bash',[SCRIPT,accion],{encoding:'utf8',env:{PATH:process.env.PATH,HOME:dir,ANOTAR:anotar,VINTAGE_BASE:base,VINTAGE_VERSION_MARCA:marca,VINTAGE_REPO_URL:'file://'+repo,CLOUDFLARE_ACCOUNT_ID:'a',CLOUDFLARE_ADMIN_API_TOKEN:'b',IP_RISK_LISTS_TOKEN:'c',SBS_EMAIL:'d',SBS_PASSWORD:'e',...extra}});
  return {rc:r.status,salida:r.stdout+r.stderr,pasos:fs.existsSync(anotar)?fs.readFileSync(anotar,'utf8').trim().split('\n'):[]};};
 const enMain=(f,x)=>{escribir(f,x);git(repo,'add','-A');git(repo,'commit','-q','-m','nuevo');};
 const enHermes=x=>{git(repo,'checkout','-q','hermes-datos');escribir('publicadas-vintage.json',x);git(repo,'add','-A');git(repo,'commit','-q','-m','lista');git(repo,'checkout','-q','main');};
 return {base,marca,correr,enMain,enHermes,dir};
}

test('corrida normal: publica, borra la clave, no la muestra y no deja la conexión en el disco',t=>{
 const m=mundo(t),r=m.correr();
 assert.equal(r.rc,0,r.salida);
 assert.deepEqual(r.pasos,['run publicar true true','aviso false','estado sbs_lista_hermes leida','borrar '+CLAVE]);
 assert.ok(!r.salida.includes(CLAVE),'la clave no aparece en el registro');
 assert.deepEqual(fs.readdirSync(path.join(m.base,'motor')),['publisher.sqlite']);
 assert.ok(!fs.readdirSync(m.base).some(f=>f.startsWith('tmp.')));
});
test('sin la lista de Hermes, sin variables o sin GitHub no se corre el publicador',t=>{
 // Sin la lista no publica, pero cuida el token; sale como falla, avisa y lo deja anotado. Nunca como una subida que anduvo.
 const sinLista=mundo(t,{hermes:false}).correr();assert.equal(sinLista.rc,1);assert.deepEqual(sinLista.pasos,['run keepalive true false','aviso true','estado sbs_lista_hermes no_se_pudo_leer','borrar '+CLAVE]);
 assert.match(sinLista.salida,/no se publica nada en esta corrida/);
 const m=mundo(t),sinClave=m.correr('publicar',{SBS_PASSWORD:''});assert.equal(sinClave.rc,1);assert.match(sinClave.salida,/Faltan variables: SBS_PASSWORD/);assert.deepEqual(sinClave.pasos,[]);
 const sinRed=m.correr('publicar',{VINTAGE_REPO_URL:'file:///no/existe'});assert.notEqual(sinRed.rc,0);assert.deepEqual(sinRed.pasos,[]);
});
test('con la campaña en prueba sólo cuida el token, y una falla sale como falla con su aviso',t=>{
 assert.equal(mundo(t,{modo:'prueba'}).correr().pasos[0],'run keepalive true false');
 const r=mundo(t,{falla:true}).correr();assert.equal(r.rc,1);assert.deepEqual(r.pasos,['run publicar true true','aviso true','estado sbs_lista_hermes leida','borrar '+CLAVE]);
});
test('corre la versión aprobada aunque main haya avanzado, y sin versión anotada no corre nada',t=>{
 const m=mundo(t);m.enMain('scripts/vintage-cloud/run.mjs',"throw new Error('código sin aprobar')");
 for(let i=0;i<2;i++){const r=m.correr();assert.equal(r.rc,0,r.salida);}
 fs.writeFileSync(m.marca,'main');const r=m.correr();assert.equal(r.rc,1);assert.match(r.salida,/no tiene anotada una versión aprobada/);
});
test('con GitHub caído sigue con la versión aprobada ya instalada, pero no publica sin la lista de Hermes ni con archivos cambiados',t=>{
 const m=mundo(t);assert.equal(m.correr().rc,0);
 const copia=path.join(m.base,'repo');git(copia,'remote','set-url','origin','file:///no/existe');// GitHub deja de contestar
 const k=m.correr('keepalive');assert.equal(k.rc,0,k.salida);assert.match(k.salida,/Versión aprobada ya instalada/);assert.equal(k.pasos.at(-3),'run keepalive true false');
 const p=m.correr();assert.equal(p.rc,1);assert.match(p.salida,/No se pudo leer lo publicado por Hermes/);assert.ok(!p.pasos.slice(k.pasos.length).some(x=>x.startsWith('run publicar')),'sin lista fresca no se publica');
 // La tarea horaria pide "publicar": con GitHub caído no publica, pero igual renueva el token, sale como falla, avisa y lo anota.
 assert.deepEqual(p.pasos.slice(k.pasos.length),['run keepalive true false','aviso true','estado sbs_lista_hermes no_se_pudo_leer','borrar '+CLAVE]);
 // Alguien tocó un archivo de la copia: ya no es la versión aprobada, y sin GitHub no se puede reponer.
 fs.appendFileSync(path.join(copia,'scripts/vintage-cloud/run.mjs'),'\n// cambiado');
 const c=m.correr('keepalive');assert.equal(c.rc,1);assert.match(c.salida,/No se pudo traer la versión aprobada/);
 // Otra versión anotada que no está en la máquina: tampoco.
 git(copia,'checkout','-q','--','.');fs.writeFileSync(m.marca,'a'.repeat(40));assert.equal(m.correr('keepalive').rc,1);
});
test('GitHub no contesta a tiempo: cuidar la sesión no le pide nada, y publicar espera lo justo y se corta sin publicar',t=>{
 const m=mundo(t);assert.equal(m.correr().rc,0);
 // Doble de git: anota cada pedido de red y, si GitHub está lento, se queda esperando. No contacta ningún servicio.
 const bin=fs.mkdtempSync(path.join(os.tmpdir(),'git-doble-')),llamadas=path.join(bin,'llamadas');t.after(()=>fs.rmSync(bin,{recursive:true,force:true}));
 const real=spawnSync('bash',['-c','command -v git'],{encoding:'utf8'}).stdout.trim();
 fs.writeFileSync(path.join(bin,'git'),`#!/usr/bin/env bash\ncase "$1" in fetch|clone|ls-remote) echo "$*" >> "${llamadas}"; [ -z "\${GIT_LENTO:-}" ] || sleep 60;; esac\nexec "${real}" "$@"\n`,{mode:0o755});
 // Como la llave de sólo lectura del servidor: elegir cómo leer cuesta un pedido a GitHub (ls-remote). Sólo se hace al necesitar la red.
 fs.mkdirSync(path.join(bin,'servidor'));fs.writeFileSync(path.join(bin,'servidor/lectura-repo.sh'),'LECTURA_REPO=anonimo\nelegir_lectura(){ timeout -k 1 2 git ls-remote "$2" HEAD >/dev/null 2>&1 || true; }\n');
 const vista=path.join(bin,'lista-vista');
 const env={PATH:bin+':'+process.env.PATH,GIT_LENTO:'1',VINTAGE_GIT_ESPERA:'2',VINTAGE_REPO_SERVIDOR:bin,LISTA_VISTA:vista},pedidos=()=>fs.existsSync(llamadas)?fs.readFileSync(llamadas,'utf8').trim().split('\n'):[];
 for(const accion of ['keepalive','prueba','fechas']){const antes=Date.now(),r=m.correr(accion,env);assert.equal(r.rc,0,accion+': '+r.salida);assert.ok(Date.now()-antes<5000,accion+' no espera a GitHub');}
 assert.deepEqual(pedidos(),[],'cuidar la sesión, la prueba y las fechas no le piden nada a GitHub');
 const antes=Date.now(),p=m.correr('publicar',env),tardo=Date.now()-antes;
 assert.equal(p.rc,1);assert.match(p.salida,/No se pudo leer lo publicado por Hermes/);assert.ok(tardo<14000,'se corta al vencer la espera, no a los 60 segundos: '+tardo);
 assert.deepEqual(pedidos().map(x=>x.split(' ')[0]),['ls-remote','fetch'],'la credencial se elige recién al necesitar la red, una vez');assert.match(pedidos()[1],/hermes-datos/);
 assert.deepEqual(p.pasos.slice(-4),['run keepalive true false','aviso true','estado sbs_lista_hermes no_se_pudo_leer','borrar '+CLAVE],'sin lista: sólo cuida el token y sale como falla');
 assert.equal(p.pasos.filter(x=>x.startsWith('run publicar')).length,1,'la única subida es la del principio, con GitHub andando');
 // Con GitHub de vuelta, publica con la lista recién leída.
 m.enHermes('{"recien":"actualizada"}');
 const ok=m.correr('publicar',{...env,GIT_LENTO:''});assert.equal(ok.rc,0,ok.salida);assert.equal(ok.pasos.filter(x=>x==='run publicar true true').length,2);
 assert.equal(fs.readFileSync(vista,'utf8'),'{"recien":"actualizada"}','publica con la lista leída en esa misma corrida, no con una vieja');
 assert.equal(ok.pasos.at(-2),'estado sbs_lista_hermes leida');
});
test('los publicadores y el lector tienen usuarios distintos, y las claves las lee sólo root',()=>{
 const leer=f=>fs.readFileSync(new URL(f,RAIZ),'utf8'),usuario=f=>leer('systemd/'+f).match(/^User=(.+)$/m)[1];
 assert.notEqual(usuario('vintage-sbs.service'),usuario('vintage-librerias.service'));
 assert.match(leer('instalar.sh'),/install -d -m 700 -o root -g root \/etc\/vintage\n/);assert.doesNotMatch(leer('instalar.sh')+leer('cargar-llave.sh')+leer('recibir-claves.sh'),/root:vintage|640/);
});
test('la prueba y las fechas no corren si otro está publicando o la base no contesta: le pausarían la subida',t=>{
 const m=mundo(t);
 for(const accion of ['prueba','fechas'])for(const CANDADO of ['ocupado','falla']){const r=m.correr(accion,{CANDADO});assert.equal(r.rc,75,r.salida);assert.deepEqual(r.pasos,[]);}
 assert.deepEqual(m.correr('keepalive',{CANDADO:'ocupado'}).pasos.slice(0,1),['run keepalive true false']);
 const r=m.correr('prueba');assert.equal(r.rc,0,r.salida);assert.ok(r.pasos.includes('run prueba true false'));
});
test('si ya hay una corrida en curso no lanza otra',t=>{
 const m=mundo(t);fs.mkdirSync(m.base,{recursive:true});
 const r=spawnSync('flock',[path.join(m.base,'corrida.lock'),'bash',SCRIPT],{encoding:'utf8',env:{PATH:process.env.PATH,VINTAGE_BASE:m.base,VINTAGE_ESPERA_CANDADO:'1'}});
 assert.equal(r.status,75,'la hora perdida no sale como una subida que corrió');assert.match(r.stdout,/espera hasta 1 segundos/);assert.match(r.stdout,/Sigue habiendo una corrida en curso/);
 const f=spawnSync('flock',[path.join(m.base,'corrida.lock'),'bash',SCRIPT,'fechas'],{encoding:'utf8',env:{PATH:process.env.PATH,VINTAGE_BASE:m.base}});assert.equal(f.status,0,f.stderr);assert.match(f.stdout,/Ya hay una corrida en curso/);
 const c=spawnSync('flock',[path.join(m.base,'corrida.lock'),'bash',SCRIPT,'keepalive'],{encoding:'utf8',env:{PATH:process.env.PATH,VINTAGE_BASE:m.base}});assert.equal(c.status,75,'una comprobación que no corrió no pasa por buena');
});
test('la subida que encuentra el candado tomado espera su turno y publica, en vez de perder la hora',t=>{
 const m=mundo(t);fs.mkdirSync(m.base,{recursive:true});
 const lock=path.join(m.base,'corrida.lock'),listo=path.join(m.base,'tomado');
 // Otra corrida (las fechas de madrugada) tiene el candado y lo suelta a los 2 segundos.
 const otra=spawn('flock',[lock,'sh','-c',`touch "${listo}"; sleep 2`],{stdio:'ignore'});
 t.after(()=>otra.kill());
 const hasta=Date.now()+5000;while(!fs.existsSync(listo)&&Date.now()<hasta)spawnSync('sleep',['0.05']);
 assert.ok(fs.existsSync(listo),'la otra corrida no llegó a tomar el candado');
 const r=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'30'});
 assert.equal(r.rc,0,r.salida);assert.match(r.salida,/espera hasta 30 segundos/);assert.match(r.salida,/arranca la subida/);
 assert.ok(r.pasos.includes('run publicar true true'),r.pasos.join('|'));
 assert.ok(!r.pasos.some(x=>x.startsWith('estado sbs_candado')),'sin copia aprobada del código todavía no anota la espera, y corre igual');
});
// Otra corrida de la máquina tiene el candado durante `segundos`. Devuelve cuando ya lo tomó.
function ocupar(t,m,segundos){
 const lock=path.join(m.base,'corrida.lock'),listo=path.join(m.base,'tomado-'+segundos);
 const otra=spawn('flock',[lock,'sh','-c',`touch "${listo}"; exec sleep ${segundos}`],{stdio:'ignore'});t.after(()=>otra.kill());
 const hasta=Date.now()+5000;while(!fs.existsSync(listo)&&Date.now()<hasta)spawnSync('sleep',['0.05']);
 assert.ok(fs.existsSync(listo),'la otra corrida no llegó a tomar el candado');
 return otra;
}
test('la espera del candado queda anotada: esperando y arranco; si se agota, espera_agotada y sale con 75 sin correr ni mandar otro aviso',t=>{
 const m=mundo(t);assert.equal(m.correr().rc,0);const antes=m.correr('keepalive').pasos.length;
 ocupar(t,m,2);
 const r=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'30'});
 assert.equal(r.rc,0,r.salida);
 assert.deepEqual(r.pasos.slice(antes),['estado sbs_candado esperando','estado sbs_candado arranco','run publicar true true','aviso false','estado sbs_lista_hermes leida','borrar '+CLAVE]);
 // Sin espera no se anota nada del candado: una corrida normal queda igual que antes.
 const normal=m.correr();assert.deepEqual(normal.pasos.slice(r.pasos.length),['run publicar true true','aviso false','estado sbs_lista_hermes leida','borrar '+CLAVE]);
 const otra=ocupar(t,m,20);
 const a=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'1'});otra.kill();
 assert.equal(a.rc,75,a.salida);assert.match(a.salida,/Espera agotada/);
 assert.deepEqual(a.pasos.slice(normal.pasos.length),['estado sbs_candado esperando','estado sbs_candado espera_agotada'],'no corre, y el aviso lo manda la vigilancia');
});
test('si no se puede anotar la espera, la subida corre igual',t=>{
 const m=mundo(t);assert.equal(m.correr().rc,0);
 for(const extra of [{ESTADO_FALLA:'1'},{CLOUDFLARE_ACCOUNT_ID:''}]){
  const antes=m.correr('keepalive').pasos.length;
  ocupar(t,m,2);
  const r=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'30',...extra});
  if(extra.ESTADO_FALLA){assert.equal(r.rc,0,r.salida);assert.deepEqual(r.pasos.slice(antes),['run publicar true true','aviso false','borrar '+CLAVE]);}
  // Sin variables no puede publicar (como siempre), pero la espera no cambia el motivo ni rompe antes.
  else{assert.equal(r.rc,1);assert.match(r.salida,/arranca la subida[\s\S]*Faltan variables: CLOUDFLARE_ACCOUNT_ID/);}
 }
 // La copia local no es la versión aprobada: no se corre código sin comprobar para anotar, y la subida sigue.
 const antes=m.correr('keepalive').pasos.length;m.enMain('nuevo.txt','x');fs.writeFileSync(m.marca,spawnSync('git',['rev-parse','main'],{cwd:path.join(m.dir,'origen'),encoding:'utf8'}).stdout);
 ocupar(t,m,2);
 const r=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'30'});assert.equal(r.rc,0,r.salida);
 assert.deepEqual(r.pasos.slice(antes),['run publicar true true','aviso false','estado sbs_lista_hermes leida','borrar '+CLAVE]);
});
test('con la copia local alterada (mismo commit, archivos cambiados) no se ejecuta su anotador mientras espera el candado',t=>{
 // Revisión del 30/12/2026: comparar sólo el commit dejaba correr, con las claves en el ambiente, un archivo cambiado a mano.
 for(const tocado of ['servidor-estado.mjs','d1.mjs']){// el anotador, o algo que el anotador de verdad importa
  const m=mundo(t);assert.equal(m.correr().rc,0);const copia=path.join(m.base,'repo'),antes=m.correr('keepalive').pasos.length;
  fs.appendFileSync(path.join(copia,'scripts/vintage-cloud/servidor-estado.mjs'),tocado==='d1.mjs'?"\nawait import('./d1.mjs');":"\nfs.appendFileSync(process.env.ANOTAR,'CODIGO_ALTERADO\\n');");
  if(tocado==='d1.mjs'){git(copia,'add','-A');git(copia,'commit','-q','-m','importa');fs.writeFileSync(m.marca,spawnSync('git',['rev-parse','HEAD'],{cwd:copia,encoding:'utf8'}).stdout);
   fs.appendFileSync(path.join(copia,'scripts/vintage-cloud/d1.mjs'),"\nimport fs from 'node:fs';fs.appendFileSync(process.env.ANOTAR,'CODIGO_ALTERADO\\n');");}
  const otra=ocupar(t,m,20);
  const a=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'1'});otra.kill();
  // Espera igual y se va con 75; lo único que se pierde es la anotación.
  assert.equal(a.rc,75,a.salida);assert.match(a.salida,/espera hasta 1 segundos[\s\S]*Espera agotada/);
  assert.deepEqual(a.pasos.slice(antes),[],tocado+': no se ejecutó nada de la copia alterada');
 }
 // Con el candado libre a tiempo, la subida repone la versión aprobada (como siempre) y publica; tampoco anota con la copia alterada.
 const m=mundo(t);assert.equal(m.correr().rc,0);const copia=path.join(m.base,'repo'),antes=m.correr('keepalive').pasos.length;
 fs.appendFileSync(path.join(copia,'scripts/vintage-cloud/servidor-estado.mjs'),"\nfs.appendFileSync(process.env.ANOTAR,'CODIGO_ALTERADO\\n');");
 ocupar(t,m,2);
 const r=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'30'});assert.equal(r.rc,0,r.salida);
 assert.deepEqual(r.pasos.slice(antes),['run publicar true true','aviso false','estado sbs_lista_hermes leida','borrar '+CLAVE]);
});
test('los servicios nacen apagados y el instalador no los enciende',()=>{
 const leer=f=>fs.readFileSync(new URL(f,RAIZ),'utf8');
 for(const f of fs.readdirSync(new URL('systemd/',RAIZ)).filter(f=>/^vintage-sbs.*\.service$/.test(f)))assert.match(leer('systemd/'+f),/^ConditionPathExists=\/etc\/vintage\/sbs-encendido$/m);
 assert.match(leer('systemd/vintage-sbs.timer'),/^OnUnitActiveSec=60min$/m);assert.doesNotMatch(leer('systemd/vintage-sbs.timer'),/^OnCalendar/m,'una subida de más de una hora no pierde la siguiente');
 assert.doesNotMatch(leer('instalar.sh'),/systemctl (enable|start)[^\n]*vintage-(sbs|librerias)|touch [^\n]*encendido/);
 for(const l of leer('publicadores.secret.example').split('\n').filter(l=>/(TOKEN|KEY|PASSWORD|EMAIL|EMAIL_TO|ACCOUNT_ID)=/.test(l)))assert.match(l,/=$/,'el ejemplo no trae valores');
});
