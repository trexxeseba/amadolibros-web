// Autonomía del servidor, parte B: 48 horas con GitHub caído.
// Corre los guiones reales (seguir-version.sh, correr-sbs.sh) contra repositorios de mentira, con un git que falla enseguida
// o se queda colgado en todo pedido de red, tantas veces como dispararía systemd en 48 horas. Y corre los programas reales
// del vigía, las medidas y el publicador con una red de mentira donde GitHub no contesta (ningún pedido sale de la máquina).
// Todo ficticio: no hay servidor, base, Mercado Libre ni GitHub de verdad.
//
// QUÉ DEJA DE FUNCIONAR CON GITHUB CAÍDO (cada punto está probado acá abajo):
//  1. Versiones nuevas: no llegan (seguir-version.sh:18). No hay vuelta atrás ni se rompe lo instalado.
//  2. Subida de SBS: no publica (correr-sbs.sh:85, lista de Hermes en la rama hermes-datos). Queda anotado como falla.
//  3. Vigía de denuncias y publicador de SBS completos, si lo caído es api.github.com: los dos bajan las listas del filtro
//     de propiedad intelectual del repositorio privado al arrancar (scripts/lib/ip-risk-auto.mjs:23) y sin ellas no
//     arrancan. El vigía no vigila y SBS ni siquiera cuida el token. ESTO ES UN HALLAZGO, no un arreglo: ver los "todo".
//  4. Reparaciones que necesitan traer código: versión anotada rota o copia del publicador cambiada (correr-sbs.sh:63).
// Siguen: medidas, lector de librerías, estreno, y de SBS el cuidado del token, la prueba y las fechas (salvo el punto 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {RAIZ,leer,lineas,hasta,mundoVersion,mundoSbs,pidenAGitHub} from './helpers/servidor-autonomia.js';

const HORAS=48;

// ───────────── git falla enseguida, 48 horas ─────────────

test('48 horas sin GitHub: seguir-version falla 576 veces sin volver atrás, sin reinstalar y sin tocar la versión instalada',t=>{
 const m=mundoVersion(t);assert.equal(m.correr().rc,0);
 const antes=[m.cabeza(),m.instalada()],instalaciones=m.pasos().length;m.prog.olvidar();
 const aprobadaDuranteLaCaida=m.aprobar();// alguien aprueba una versión en esas horas: el servidor no se entera
 const salidas=m.ciclos(HORAS*12,{GIT_DOBLE:'falla'});
 assert.equal(salidas.length,576);assert.ok(salidas.every(rc=>rc!==0),'cada revisión sale como falla (systemd la anota), ninguna pasa por buena');
 assert.deepEqual([m.cabeza(),m.instalada()],antes,'ni el código ni la versión anotada cambian');
 assert.equal(m.pasos().length,instalaciones,'instalar.sh no corre ni una vez');
 assert.deepEqual(m.prog.systemctl(),[],'no reinicia ni toca ningún servicio');
 assert.equal(m.prog.pedidos().length,576,'un pedido por revisión, nada más');assert.ok(m.limpio(),'la copia del código queda sin cambios');
 const una=m.correr({GIT_DOBLE:'falla'});assert.doesNotMatch(una.salida,/La instalación falló|Queda la versión anterior|Se instala/,'no dispara la vuelta atrás');
 // GitHub vuelve: la primera revisión trae lo aprobado mientras tanto y lo instala una sola vez.
 const r=m.correr();assert.equal(r.rc,0,r.salida);assert.deepEqual([m.cabeza(),m.instalada()],[aprobadaDuranteLaCaida,aprobadaDuranteLaCaida]);
 assert.equal(m.pasos().length,instalaciones+1);assert.equal(m.correr().rc,0);assert.equal(m.pasos().length,instalaciones+1,'y no la repite');
});

test('48 horas sin GitHub: SBS no publica ni una vez sin lista fresca, pide cuidar el token cada hora, y las fechas siguen',t=>{
 const m=mundoSbs(t),primera=m.correr();assert.equal(primera.rc,0,primera.salida);assert.equal(primera.pasos[0],'run publicar true');
 m.prog.olvidar();let subidas=0,fechas=0;
 for(let h=0;h<HORAS;h++){
  const r=m.correr('publicar',{GIT_DOBLE:'falla'});subidas++;
  assert.equal(r.rc,1,`hora ${h}: sale como falla, nunca como una subida que anduvo`);
  // Sin lista: el guion baja la corrida a mantenimiento (keepalive), avisa la falla, la deja anotada y borra la clave de un uso.
  assert.deepEqual(r.pasos,['run keepalive false','aviso true','estado sbs_lista_hermes no_se_pudo_leer','borrar'],`hora ${h}`);
  assert.match(r.salida,/Versión aprobada ya instalada en esta máquina/);
  // Las fechas de madrugada (04 a 10 UTC) no usan la red de GitHub: siguen.
  if(h%24>=4&&h%24<=10){const f=m.correr('fechas',{GIT_DOBLE:'falla'});fechas++;assert.equal(f.rc,0,f.salida);assert.deepEqual(f.pasos,['run fechas false','aviso false','borrar']);}
 }
 assert.deepEqual([subidas,fechas],[48,14]);
 assert.ok(!m.pasos().slice(primera.pasos.length).some(x=>x.startsWith('run publicar')),'ninguna publicación en las 48 horas');
 assert.deepEqual(m.prog.pedidos(),Array(48).fill('fetch'),'un pedido por subida (la lista de Hermes); las fechas, ninguno');
 assert.deepEqual(m.sobras(),[],'no se acumulan carpetas temporales');assert.deepEqual(fs.readdirSync(path.join(m.base,'motor')),['publisher.sqlite']);
 // GitHub vuelve con la lista cambiada: la subida siguiente publica con la lista leída en ese momento.
 m.enHermes('{"lista":"de hoy"}');const vista=path.join(m.dir,'vista');
 const r=m.correr('publicar',{LISTA_VISTA:vista});assert.equal(r.rc,0,r.salida);assert.deepEqual(r.pasos,['run publicar true','aviso false','estado sbs_lista_hermes leida','borrar']);
 assert.equal(fs.readFileSync(vista,'utf8'),'{"lista":"de hoy"}');
 // OJO: acá el publicador (run.mjs) es un doble. El de verdad, además, necesita api.github.com para arrancar: ver más abajo.
});

// ───────────── git se queda colgado ─────────────

test('GitHub no contesta: seguir-version espera sin trabar nada, y al cortarlo systemd queda todo como estaba',async t=>{
 // El guion no le pone tiempo máximo a su pedido: el corte lo da la unidad. Cada intento colgado dura eso y nada más.
 assert.match(leer('servidor/systemd/vintage-version.service'),/^TimeoutStartSec=15min$/m);
 const m=mundoVersion(t);assert.equal(m.correr().rc,0);const antes=[m.cabeza(),m.instalada()],instalaciones=m.pasos().length;m.prog.olvidar();m.aprobar();
 for(let intento=0;intento<3;intento++){
  const c=m.empezar({GIT_DOBLE:'cuelga'});await hasta(()=>m.prog.pedidos().length===intento+1);
  // Mientras está colgado: otra revisión no se apila (sale enseguida y bien)...
  const t0=Date.now(),otra=m.correr({GIT_DOBLE:'cuelga'});assert.equal(otra.rc,0);assert.ok(Date.now()-t0<3000);assert.equal(m.prog.pedidos().length,intento+1,'la segunda ni llega a pedir');
  // ...y systemd lo corta al vencer el tiempo (acá, enseguida).
  assert.equal((await c.cortar()).senal,'SIGKILL');
  assert.deepEqual([m.cabeza(),m.instalada(),m.pasos().length,m.prog.systemctl()],[...antes,instalaciones,[]],`intento ${intento}: nada cambió`);
 }
 const r=m.correr();assert.equal(r.rc,0,'con GitHub de vuelta, la revisión siguiente no encuentra nada trabado: '+r.salida);assert.notEqual(m.cabeza(),antes[0]);assert.equal(m.instalada(),m.cabeza());
});

test('GitHub no contesta: cada subida de SBS espera lo que dice su tiempo máximo, se corta sin publicar y la siguiente arranca limpia',t=>{
 const m=mundoSbs(t);assert.equal(m.correr().rc,0);m.prog.olvidar();
 for(let h=0;h<3;h++){
  const r=m.correr('publicar',{GIT_DOBLE:'cuelga',VINTAGE_GIT_ESPERA:'1'});
  assert.equal(r.rc,1);assert.deepEqual(r.pasos,['run keepalive false','aviso true','estado sbs_lista_hermes no_se_pudo_leer','borrar'],`subida ${h}`);
  assert.ok(r.ms<12000,`se corta al segundo, no a los 600 que duraría el cuelgue: ${r.ms} ms`);assert.deepEqual(m.sobras(),[]);
 }
 // Lo que no necesita la red ni se entera: no pide nada y no espera.
 for(const accion of ['keepalive','prueba','fechas']){const r=m.correr(accion,{GIT_DOBLE:'cuelga',VINTAGE_GIT_ESPERA:'1'});assert.equal(r.rc,0,accion+': '+r.salida);assert.ok(r.ms<8000,accion);}
 assert.deepEqual(m.prog.pedidos(),['fetch','fetch','fetch']);
 // En el servidor el tiempo máximo es 90 segundos por pedido, y la corrida entera tiene el de la unidad.
 assert.match(leer('servidor/correr-sbs.sh'),/^ESPERA_GIT=\$\{VINTAGE_GIT_ESPERA:-90\}$/m);assert.match(leer('servidor/systemd/vintage-sbs.service'),/^TimeoutStartSec=170min$/m);
});

test('con GitHub caído, lo que necesita traer código no se repara: copia cambiada u otra versión anotada cortan sin publicar',t=>{
 const m=mundoSbs(t);assert.equal(m.correr().rc,0);const copia=path.join(m.base,'repo');
 fs.appendFileSync(path.join(copia,'scripts/vintage-cloud/run.mjs'),'\n// alguien lo tocó');
 for(const accion of ['publicar','keepalive']){const r=m.correr(accion,{GIT_DOBLE:'falla'});assert.equal(r.rc,1);assert.match(r.salida,/No se pudo traer la versión aprobada/);assert.deepEqual(r.pasos,[],'con código que no es el aprobado no corre nada: tampoco cuida el token');}
 // Máquina recién armada (sin la copia del publicador) y GitHub caído: tampoco arranca.
 const nueva=mundoSbs(t),r=nueva.correr('keepalive',{GIT_DOBLE:'falla'});assert.notEqual(r.rc,0);assert.deepEqual(r.pasos,[]);
});

// ───────────── Los programas reales: quién le pide qué a GitHub ─────────────

test('inventario: qué archivos de cada servicio del servidor le piden algo a GitHub',()=>{
 // Si esta lista cambia, cambió lo que el servidor necesita de GitHub: actualizar la tabla del PR y pensarlo dos veces.
 const LISTAS='scripts/lib/ip-risk-auto.mjs',AVISO_UNICO='scripts/lib/mail-ml.mjs';
 assert.deepEqual(pidenAGitHub('scripts/vintage-cloud/servidor-medidas.mjs'),[],'medidas');
 assert.deepEqual(pidenAGitHub('scripts/librerias/servidor.mjs'),[],'lector de librerías');
 assert.deepEqual(pidenAGitHub('scripts/vintage-cloud/servidor-estado.mjs'),[],'estado del servidor');
 assert.deepEqual(pidenAGitHub('scripts/vintage-cloud/key.mjs'),[],'clave de corrida');
 assert.deepEqual(pidenAGitHub('scripts/vintage-cloud/vigia.mjs'),[LISTAS,AVISO_UNICO],'vigía');
 assert.deepEqual(pidenAGitHub('scripts/vintage-cloud/run.mjs'),[LISTAS,AVISO_UNICO,'worker-sync/ip-risk-env.js'],'publicador de SBS');
 assert.deepEqual(pidenAGitHub('scripts/vintage-cloud/aviso.mjs'),[AVISO_UNICO],'aviso');
 // mail-ml.mjs (avisoUnico) sólo le escribe a GitHub con ESTADO_TOKEN, que el servidor no tiene; e ip-risk-env.js es la carga
 // de listas del Worker de Cloudflare, que el publicador importa pero no usa para sí.
 assert.match(leer('scripts/lib/mail-ml.mjs'),/const token = env\.ESTADO_TOKEN;\n\s+if \(!token\) \{[^\n]*return true; \}/);
 assert.doesNotMatch(leer('servidor/publicadores.secret.example')+leer('servidor/recibir-claves.sh'),/ESTADO_TOKEN|IP_RISK_LISTS_FILE/,'el servidor no tiene ESTADO_TOKEN ni una copia local de las listas');
 // Las listas sí: IP_RISK_LISTS_TOKEN es obligatoria en el servidor, y con ella cargada el programa las baja de api.github.com
 // al arrancar (30 segundos de espera como mucho) y si no puede, no arranca.
 assert.match(leer('servidor/correr-sbs.sh'),/for v in [^\n]*IP_RISK_LISTS_TOKEN/);assert.match(leer('servidor/recibir-claves.sh'),/^OBLIGATORIAS=[^\n]*"IP_RISK_LISTS_TOKEN"/m);
 assert.match(leer(LISTAS),/https:\/\/api\.github\.com\/repos\/\$\{repo\}\/contents\/[^\n]*AbortSignal\.timeout\(30000\)/);assert.match(leer(LISTAS),/catch\{throw new Error\('listas_pi_sin_red'\);\}/);
});

// Red de mentira para los programas reales de Node: reemplaza fetch antes de que carguen. GitHub no contesta; la base
// (Cloudflare) contesta vacío; cualquier otro destino recibe un error. Anota a quién se le pidió. Nada sale de la máquina.
function redSinGitHub(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autonomia-red-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const doble=path.join(dir,'red.mjs'),pedidos=path.join(dir,'pedidos'),listas=path.join(dir,'listas-ficticias.json');
 fs.writeFileSync(doble,`import fs from 'node:fs';
globalThis.fetch=async url=>{
 const host=new URL(String(url?.url??url)).host;fs.appendFileSync(${JSON.stringify(pedidos)},host+'\\n');
 if(/(^|\\.)github(usercontent)?\\.com$/.test(host))throw new TypeError('fetch failed');
 if(host==='api.cloudflare.com')return new Response(JSON.stringify({success:true,result:[{results:[]}]}),{status:200,headers:{'content-type':'application/json'}});
 return new Response('{}',{status:404,headers:{'content-type':'application/json'}});
};
`);
 // Listas inventadas, con la forma que pide worker-sync/ip-risk-lists.js. No son las de verdad.
 fs.writeFileSync(listas,JSON.stringify({version:'ficticia',patrones:[['marca_inventada','zzzz-no-existe']],editorialesCortas:'zzzz-a',editorialesSoloCampo:'zzzz-b',pausarEbook:{campoEditorial:'zzzz-c',tituloEditorial:'zzzz-d',ebook:'zzzz-e'}}));
 const env=extra=>({PATH:process.env.PATH,HOME:dir,CLOUDFLARE_ACCOUNT_ID:'cuenta-ficticia',CLOUDFLARE_ADMIN_API_TOKEN:'ficticio',IP_RISK_LISTS_TOKEN:'ficticio',EN_RIESGO_MAILS:'off',VINTAGE_CIERRE_MAIL:'off',VIGIA_EJECUTOR:'servidor',...extra});
 const node=(args,extra={})=>{fs.rmSync(pedidos,{force:true});const r=spawnSync(process.execPath,['--no-warnings','--experimental-sqlite','--import',doble,...args],{cwd:RAIZ,encoding:'utf8',env:env(extra),timeout:60000});
  return {rc:r.status,salida:r.stdout+r.stderr,pedidos:lineas(pedidos),aGitHub:lineas(pedidos).filter(h=>/github/.test(h))};};
 return {node,listas};
}
const IMPORTAR_PUBLICADOR=['--input-type=module','-e',"await import('./scripts/vintage-cloud/run.mjs');console.log('publicador cargado')"];

test('con GitHub caído las medidas del servidor siguen: el programa real mide, guarda y no le pide nada a GitHub',t=>{
 const r=redSinGitHub(t).node(['scripts/vintage-cloud/servidor-medidas.mjs','medir']);
 assert.equal(r.rc,0,r.salida);assert.deepEqual(r.aGitHub,[]);assert.ok(r.pedidos.length>=2&&r.pedidos.every(h=>h==='api.cloudflare.com'),'sólo habla con la base: '+r.pedidos);
});

test('con las listas del filtro en un archivo de la máquina, el vigía y el publicador arrancan sin pedirle nada a GitHub',t=>{
 // No es lo que hay hoy en el servidor (no tiene IP_RISK_LISTS_FILE): muestra que la única dependencia es la descarga.
 const red=redSinGitHub(t);
 const v=red.node(['scripts/vintage-cloud/vigia.mjs'],{IP_RISK_LISTS_FILE:red.listas});
 assert.deepEqual(v.aGitHub,[],v.salida);assert.ok(v.pedidos.includes('api.cloudflare.com'),'el vigía llega a consultar la base: '+v.salida);assert.doesNotMatch(v.salida,/listas_pi/);
 const p=red.node(IMPORTAR_PUBLICADOR,{IP_RISK_LISTS_FILE:red.listas});
 assert.equal(p.rc,0,p.salida);assert.match(p.salida,/publicador cargado/);assert.deepEqual(p.aGitHub,[]);
});

// HALLAZGO DOCUMENTADO, sin arreglar. Hoy, con api.github.com caído, estos dos programas mueren al cargar con
// "listas_pi_sin_red" (scripts/lib/ip-risk-auto.mjs:24), antes de hacer nada:
//  - el vigía de denuncias (cada 10 minutos) no lee ninguna infracción mientras dure la caída;
//  - el publicador de SBS no cuida el token ni siquiera en mantenimiento: el guion lo baja a "keepalive" (prueba de arriba),
//    pero run.mjs no llega a arrancar.
// Está pensado así para publicar (sin listas, el filtro falla cerrado). No se arregla acá porque la salida es una decisión
// sobre el filtro: usar la última copia buena de las listas guardada en la máquina, y por cuánto tiempo darla por válida.
// Cuando se resuelva, estas dos pruebas pasan y se les saca el "todo".
test('el vigía de denuncias debería seguir vigilando con api.github.com caído',{todo:'hoy no arranca sin bajar las listas del repositorio privado; ver el PR'},t=>{
 const r=redSinGitHub(t).node(['scripts/vintage-cloud/vigia.mjs']);
 assert.doesNotMatch(r.salida,/listas_pi_sin_red/,'el vigía murió al cargar: '+r.salida.trim().split('\n').find(l=>/listas_pi/.test(l)));
 assert.ok(r.pedidos.includes('api.cloudflare.com'),'tendría que llegar a leer la base');
});
test('el publicador de SBS debería poder cuidar el token con api.github.com caído',{todo:'hoy no arranca sin bajar las listas del repositorio privado; ver el PR'},t=>{
 const r=redSinGitHub(t).node(IMPORTAR_PUBLICADOR);
 assert.equal(r.rc,0,'run.mjs murió al cargar: '+r.salida.trim().split('\n').find(l=>/listas_pi/.test(l)));
});
// Lo que sí se puede afirmar hoy, en verde: muere antes de hablar con nadie más (ni base ni Mercado Libre) y enseguida.
test('hoy, con api.github.com caído, el vigía y el publicador se detienen al cargar, sin tocar la base ni Mercado Libre',t=>{
 const red=redSinGitHub(t);
 for(const args of [['scripts/vintage-cloud/vigia.mjs'],IMPORTAR_PUBLICADOR]){
  const r=red.node(args);assert.notEqual(r.rc,0);assert.match(r.salida,/listas_pi_sin_red/);assert.deepEqual(r.pedidos,['api.github.com'],'un solo pedido, a GitHub, y nada más');
 }
 // Dentro de su tiempo máximo: 30 segundos de espera por las listas contra 8 minutos de la unidad.
 assert.match(leer('servidor/systemd/vintage-vigia.service'),/^TimeoutStartSec=8min$/m);
});
