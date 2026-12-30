// 30/12/2026: copia local de las listas del filtro de propiedad intelectual, para que el vigía y el cuidado del token del
// servidor sigan si el repositorio privado no contesta. Apagada por defecto, nunca sirve para publicar y, ante cualquier
// duda sobre la copia, el proceso se detiene como siempre. Todo con dobles: nada sale de la máquina y las listas son inventadas.
import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {cargarListasPI} from '../../scripts/lib/ip-risk-auto.mjs';
import {configCopia,usoDelProceso,leerCopia,guardarCopia,listasDeCopia,marcarListasDeCopia,valorEstado,anotarEstado,fallaSinRespuesta,ARCHIVO,DIR_POR_DEFECTO,MAX_HORAS_POR_DEFECTO,MAX_HORAS_TOPE} from '../../scripts/lib/ip-risk-copia.mjs';
import {cloudRun} from '../../scripts/vintage-cloud/run.mjs';
import {anotar} from '../../scripts/vintage-cloud/servidor-estado.mjs';
import {LISTAS_FICTICIAS} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import {ipRisk,ipRiskToPublish,ipRiskListsLoaded} from '../../worker-sync/ip-risk.js';
import {clearIpRiskLists} from '../../worker-sync/ip-risk-lists.js';

const RAIZ=fileURLToPath(new URL('../../',import.meta.url));
const HORA=3600000,LLAVE='llave-de-prueba-que-no-debe-quedar-en-ningun-lado',T0=Date.UTC(2026,11,30,12);
const TEXTO=JSON.stringify(LISTAS_FICTICIAS),GRUPOS=LISTAS_FICTICIAS.patrones.length;
const VIGIA=['/usr/bin/node','/opt/amadolibros-web/scripts/vintage-cloud/vigia.mjs'];
const SBS=accion=>['/usr/bin/node','/var/lib/vintage/sbs/repo/scripts/vintage-cloud/run.mjs','--accion',accion,'--dir','/x'];
const ENCENDIDA={IP_RISK_COPIA_LOCAL:'1'};

afterEach(()=>{clearIpRiskLists();marcarListasDeCopia(null);});
const carpeta=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'copia-listas-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return path.join(d,'listas-pi');};
const copiaEn=(dir,{uso='vigia',maxHoras=MAX_HORAS_POR_DEFECTO}={})=>({uso,dir,maxMs:maxHoras*HORA,resultado:null});
const responde=(texto=TEXTO,status=200)=>async()=>new Response(texto,{status});
const caido=async()=>{throw new TypeError('fetch failed');};
const env={IP_RISK_LISTS_TOKEN:LLAVE};
// Todo lo que hay en la carpeta, en un solo texto: para comprobar que la llave no quedó en ningún archivo.
const todoElDisco=dir=>fs.existsSync(dir)?fs.readdirSync(dir).map(f=>f+'\n'+fs.readFileSync(path.join(dir,f),'utf8')).join('\n'):'';
const sinListas=()=>{assert.equal(ipRiskListsLoaded(),false);assert.equal(ipRiskToPublish('Cien años de soledad','X'),'lista_no_cargada');assert.equal(listasDeCopia(),null);};

// ───────────── Apagada: idéntico a hoy ─────────────

test('apagada por defecto: sin la variable no hay copia, ni para el vigía ni para SBS',()=>{
 assert.equal(configCopia({},VIGIA),null);assert.equal(configCopia({IP_RISK_COPIA_LOCAL_DIR:'/x',IP_RISK_COPIA_LOCAL_MAX_HORAS:'48'},VIGIA),null);
 for(const valor of ['0','','true','si','on',' 1'])assert.equal(configCopia({IP_RISK_COPIA_LOCAL:valor},VIGIA),null,`"${valor}" no la enciende`);
 const c=configCopia(ENCENDIDA,VIGIA);assert.equal(c.uso,'vigia');assert.equal(c.dir,DIR_POR_DEFECTO);assert.equal(c.maxMs,MAX_HORAS_POR_DEFECTO*HORA);
});

test('apagada: una descarga buena no escribe nada y una caída detiene el proceso, aunque haya una copia buena en el disco',async t=>{
 const dir=carpeta(t);
 assert.equal((await cargarListasPI({env,fetcher:responde(),copia:null})).grupos,GRUPOS);
 assert.equal(fs.existsSync(dir),false,'sin encender no se crea la carpeta');
 clearIpRiskLists();
 assert.equal(guardarCopia(dir,TEXTO,{grupos:GRUPOS,ahora:T0}).guardada,true);
 await assert.rejects(()=>cargarListasPI({env,fetcher:caido,copia:null,ahora:T0}),/^Error: listas_pi_sin_red$/);
 // Y sin pasarle nada: este proceso (una prueba) no es el vigía ni SBS, así que tampoco la usa aunque la variable esté.
 await assert.rejects(()=>cargarListasPI({env:{...env,...ENCENDIDA,IP_RISK_COPIA_LOCAL_DIR:dir},fetcher:caido,ahora:T0}),/^Error: listas_pi_sin_red$/);
 sinListas();
});

test('sólo el vigía y la corrida de SBS que cuida el token pueden usar la copia; ningún otro programa, aunque herede la variable',()=>{
 assert.equal(usoDelProceso(VIGIA),'vigia');assert.equal(usoDelProceso(SBS('keepalive')),'sbs');assert.equal(usoDelProceso(SBS('publicar')),'sbs');
 for(const accion of ['prueba','fechas','clasificar','numeros','liberar_freno','listar_en_riesgo'])assert.equal(usoDelProceso(SBS(accion)),null,accion);
 assert.equal(usoDelProceso(['/usr/bin/node','/repo/scripts/vintage-cloud/run.mjs']),null,'sin acción, run.mjs hace una prueba');
 for(const programa of ['hermes-monitor/publicar.mjs','scripts/vintage-cloud/web.mjs','scripts/vintage-cloud/web-directo.mjs','scripts/vintage-cloud/pausar.mjs','scripts/vintage-cloud/moderadas.mjs','scripts/vintage-local/engine.mjs','scripts/mercadolibre/auditoria-pi-libros.mjs','otro/vigia.mjs','scripts/vintage-cloud/vigia-pi.mjs']){
  assert.equal(usoDelProceso(['/usr/bin/node','/repo/'+programa,'--accion','keepalive']),null,programa);
  assert.equal(configCopia(ENCENDIDA,['/usr/bin/node','/repo/'+programa,'--accion','keepalive']),null,programa);
 }
 assert.equal(usoDelProceso(['/usr/bin/node']),null);assert.equal(usoDelProceso([]),null);
});

test('la antigüedad máxima es configurable, con un valor por defecto de 24 horas y un tope de 7 días',()=>{
 const max=valor=>configCopia({...ENCENDIDA,IP_RISK_COPIA_LOCAL_MAX_HORAS:valor},VIGIA).maxMs/HORA;
 assert.equal(MAX_HORAS_POR_DEFECTO,24);assert.equal(MAX_HORAS_TOPE,168);
 assert.equal(max('48'),48);assert.equal(max('72'),72);assert.equal(max('0.5'),0.5);assert.equal(max('0'),0,'0 = guardar y no usar');
 assert.equal(max('100000'),168,'un error de tipeo no la vuelve eterna');
 for(const raro of ['','  ','-1','mucho','NaN','Infinity','48h'])assert.equal(max(raro),24,`"${raro}" cae al valor por defecto`);
});

// ───────────── La descarga anda: guarda la copia ─────────────

test('encendida y con la descarga bien: carga las listas recién bajadas y guarda la copia, sin la llave',async t=>{
 const dir=carpeta(t),copia=copiaEn(dir);
 let visto;
 const r=await cargarListasPI({env,fetcher:async(url,opts)=>{visto={url:String(url),opts};return new Response(TEXTO,{status:200});},copia,ahora:T0});
 assert.equal(r.grupos,GRUPOS);assert.equal(r.origen,undefined);assert.equal(listasDeCopia(),null,'con listas frescas no hay ninguna restricción');
 assert.equal(visto.opts.headers.Authorization,'Bearer '+LLAVE);assert.equal(ipRisk('Libro digital'),'digital');
 assert.deepEqual(fs.readdirSync(dir),[ARCHIVO],'un solo archivo, sin temporales');
 const guardado=JSON.parse(fs.readFileSync(path.join(dir,ARCHIVO),'utf8'));
 assert.equal(guardado.contenido,TEXTO);assert.equal(guardado.descargado,T0);assert.equal(guardado.grupos,GRUPOS);assert.equal(guardado.bytes,Buffer.byteLength(TEXTO));assert.match(guardado.sha256,/^[0-9a-f]{64}$/);
 assert.ok(!todoElDisco(dir).includes(LLAVE),'la llave no queda en el disco');
 if(process.platform!=='win32'){assert.equal(fs.statSync(path.join(dir,ARCHIVO)).mode&0o777,0o600);assert.equal(fs.statSync(dir).mode&0o777,0o700);}
 assert.deepEqual({estado:copia.resultado.estado,guardada:copia.resultado.guardada},{estado:'al_dia',guardada:true});
 assert.equal(valorEstado(copia.resultado),'al_dia copia_guardada');
 const leida=leerCopia(dir,{ahora:T0+HORA,maxMs:24*HORA});assert.equal(leida.ok,true);assert.equal(leida.edadHoras,1);
});

test('una descarga que el filtro rechaza no se guarda, y no poder escribir la copia no frena la corrida',async t=>{
 const dir=carpeta(t);
 await assert.rejects(()=>cargarListasPI({env,fetcher:responde(JSON.stringify({patrones:[]})),copia:copiaEn(dir),ahora:T0}),/listas_invalidas/);
 await assert.rejects(()=>cargarListasPI({env,fetcher:responde('{no es json'),copia:copiaEn(dir),ahora:T0}),/listas_pi_json_invalido/);
 assert.equal(fs.existsSync(dir),false);sinListas();
 // La carpeta no se puede crear (hay un archivo en su lugar): la corrida sigue con las listas recién bajadas.
 const ocupado=path.join(path.dirname(dir),'ocupado');fs.writeFileSync(ocupado,'x');
 const copia=copiaEn(path.join(ocupado,'adentro'));
 assert.equal((await cargarListasPI({env,fetcher:responde(),copia,ahora:T0})).grupos,GRUPOS);
 assert.equal(copia.resultado.guardada,false);assert.match(valorEstado(copia.resultado),/^al_dia copia_no_guardada:(error|sin_permiso)$/);
});

test('una descarga sospechosamente chica respecto de la copia buena no la reemplaza',async t=>{
 const dir=carpeta(t),grande={...LISTAS_FICTICIAS,patrones:[...LISTAS_FICTICIAS.patrones,...Array.from({length:20},(_,i)=>['inventado_'+i,'\\bzzzz'+i+'\\b'])]};
 assert.equal(guardarCopia(dir,JSON.stringify(grande),{grupos:grande.patrones.length,ahora:T0}).guardada,true);
 const copia=copiaEn(dir);
 // La descarga es válida y es la que se usa en esta corrida (como hoy); lo que no hace es pisar la copia.
 assert.equal((await cargarListasPI({env,fetcher:responde(),copia,ahora:T0+HORA})).grupos,GRUPOS);
 assert.equal(valorEstado(copia.resultado),'al_dia copia_no_guardada:chica');
 const queda=leerCopia(dir,{ahora:T0+HORA,maxMs:24*HORA});assert.equal(queda.grupos,grande.patrones.length);assert.equal(queda.edadHoras,1,'la copia conserva su fecha: vence a su tiempo');
 // Un cambio normal de tamaño sí la reemplaza.
 const algoMenor={...grande,patrones:grande.patrones.slice(0,20)};
 assert.equal(guardarCopia(dir,JSON.stringify(algoMenor),{grupos:20,ahora:T0+2*HORA}).guardada,true);
});

// ───────────── La descarga falla: copia fresca ─────────────

test('repositorio privado caído con copia fresca: arranca con la copia, queda marcado que sólo vigila y se anota la antigüedad',async t=>{
 const dir=carpeta(t);
 await cargarListasPI({env,fetcher:responde(),copia:copiaEn(dir),ahora:T0});clearIpRiskLists();
 for(const [nombre,fetcher] of [['sin red',caido],['tiempo de espera',async()=>{throw new DOMException('The operation was aborted due to timeout','TimeoutError');}],['503',responde('caído',503)],['502',responde('',502)],['429',responde('',429)],['respuesta cortada',async()=>({ok:true,status:200,text:async()=>{throw new TypeError('terminated');}})]]){
  const copia=copiaEn(dir);
  const r=await cargarListasPI({env,fetcher,copia,ahora:T0+13*HORA});
  assert.deepEqual({grupos:r.grupos,origen:r.origen,edad_horas:r.edad_horas},{grupos:GRUPOS,origen:'copia_local',edad_horas:13},nombre);
  assert.deepEqual(listasDeCopia(),{origen:'copia_local',edad_horas:13,max_horas:24},nombre);
  assert.equal(ipRisk('Libro digital'),'digital','el vigía puede comparar con la copia');
  assert.equal(valorEstado(copia.resultado),'copia_local edad_h:13 max_h:24');
  clearIpRiskLists();marcarListasDeCopia(null);
 }
 // Justo en el límite todavía vale; un milisegundo después, no.
 assert.equal((await cargarListasPI({env,fetcher:caido,copia:copiaEn(dir),ahora:T0+24*HORA})).origen,'copia_local');
});

test('la copia no tapa una llave rechazada ni un archivo que no está: eso no es una caída y se detiene como hoy',async t=>{
 const dir=carpeta(t);
 await cargarListasPI({env,fetcher:responde(),copia:copiaEn(dir),ahora:T0});clearIpRiskLists();
 for(const status of [401,403,404,400]){
  const copia=copiaEn(dir);
  await assert.rejects(()=>cargarListasPI({env,fetcher:responde('no',status),copia,ahora:T0+HORA}),new RegExp('^Error: listas_pi_http_'+status+'$'));
  assert.equal(valorEstado(copia.resultado),'sin_listas descarga:http_'+status);sinListas();
 }
 const copia=copiaEn(dir);
 await assert.rejects(()=>cargarListasPI({env,fetcher:responde('{no es json'),copia,ahora:T0+HORA}),/listas_pi_json_invalido/);
 assert.equal(valorEstado(copia.resultado),'sin_listas descarga:json_invalido');sinListas();
 assert.ok(fallaSinRespuesta(new Error('listas_pi_sin_red')));assert.ok(fallaSinRespuesta(new Error('listas_pi_http_500')));
 for(const m of ['listas_pi_http_404','listas_pi_json_invalido','listas_invalidas_patrones','listas_pi_archivo_ilegible','otra_cosa'])assert.equal(fallaSinRespuesta(new Error(m)),false,m);
});

// ───────────── La descarga falla y la copia no sirve: no arranca ─────────────

test('copia vencida, rota, vacía, cortada, de otra forma o con fecha del futuro: no arranca, igual que hoy',async t=>{
 const base=carpeta(t),archivo=dir=>path.join(dir,ARCHIVO);
 const nueva=nombre=>{const dir=path.join(base,nombre);assert.equal(guardarCopia(dir,TEXTO,{grupos:GRUPOS,ahora:T0}).guardada,true);return dir;};
 const editar=(dir,f)=>{const c=JSON.parse(fs.readFileSync(archivo(dir),'utf8'));fs.writeFileSync(archivo(dir),JSON.stringify(f(c)??c));};
 const casos=[
  ['sin copia',()=>path.join(base,'no-existe'),0,'sin_listas sin_copia'],
  ['vencida',()=>nueva('vencida'),24*HORA+1,'sin_listas copia_vencida edad_h:24 max_h:24'],
  ['muy vencida',()=>nueva('muy-vencida'),30*24*HORA,'sin_listas copia_vencida edad_h:720 max_h:24'],
  ['vacía',()=>{const d=nueva('vacia');fs.writeFileSync(archivo(d),'');return d;},HORA,'sin_listas copia_invalida:cortada'],
  ['cortada por la mitad',()=>{const d=nueva('cortada');const x=fs.readFileSync(archivo(d),'utf8');fs.writeFileSync(archivo(d),x.slice(0,Math.floor(x.length/2)));return d;},HORA,'sin_listas copia_invalida:cortada'],
  ['un byte cambiado en el contenido',()=>{const d=nueva('byte');editar(d,c=>{c.contenido=c.contenido.replace('zorbex','zorbey');});return d;},HORA,'sin_listas copia_invalida:suma'],
  ['fecha retocada para que parezca nueva',()=>{const d=nueva('fecha');editar(d,c=>{c.descargado+=10*HORA;});return d;},30*HORA,'sin_listas copia_invalida:suma'],
  ['contenido recortado con la suma vieja',()=>{const d=nueva('recorte');editar(d,c=>{c.contenido=c.contenido.slice(0,50);});return d;},HORA,'sin_listas copia_invalida:suma'],
  ['tamaño que no coincide',()=>{const d=nueva('tamano');editar(d,c=>{c.bytes-=1;});return d;},HORA,'sin_listas copia_invalida:tamano'],
  ['otra forma',()=>{const d=nueva('forma');editar(d,c=>{c.formato=2;});return d;},HORA,'sin_listas copia_invalida:forma'],
  ['sin suma',()=>{const d=nueva('sin-suma');editar(d,c=>{delete c.sha256;});return d;},HORA,'sin_listas copia_invalida:forma'],
  ['las listas a secas, sin sobre',()=>{const d=nueva('a-secas');fs.writeFileSync(archivo(d),TEXTO);return d;},HORA,'sin_listas copia_invalida:forma'],
  ['fecha del futuro (reloj corrido)',()=>nueva('futuro'),-HORA,'sin_listas copia_invalida:reloj'],
  ['una carpeta en lugar del archivo',()=>{const d=path.join(base,'carpeta');fs.mkdirSync(archivo(d),{recursive:true});return d;},HORA,'sin_listas copia_invalida:ilegible'],
 ];
 for(const [nombre,armar,despues,anotado] of casos){
  const copia=copiaEn(armar());
  await assert.rejects(()=>cargarListasPI({env,fetcher:caido,copia,ahora:T0+despues}),/^Error: listas_pi_sin_red$/,nombre);
  assert.equal(valorEstado(copia.resultado),anotado,nombre);sinListas();
 }
});

test('una copia íntegra pero con listas que el filtro no acepta (vacías o mal formadas) tampoco se usa',async t=>{
 const base=carpeta(t);
 // guardarCopia sólo recibe contenido ya validado; acá se arma a mano un sobre con la suma bien y listas malas adentro.
 for(const [nombre,listas] of [['sin patrones',{...LISTAS_FICTICIAS,patrones:[]}],['sin editoriales',{patrones:LISTAS_FICTICIAS.patrones}],['patrón que no compila',{...LISTAS_FICTICIAS,patrones:[['marca','(']]}],['no es un objeto',[]]]){
  const dir=path.join(base,nombre.replace(/\W/g,'-'));
  assert.equal(guardarCopia(dir,JSON.stringify(listas),{grupos:3,ahora:T0}).guardada,true);
  assert.equal(leerCopia(dir,{ahora:T0,maxMs:HORA}).ok,true,'la suma está bien: lo que falla es el contenido');
  const copia=copiaEn(dir);
  await assert.rejects(()=>cargarListasPI({env,fetcher:caido,copia,ahora:T0+HORA}),/^Error: listas_pi_sin_red$/,nombre);
  assert.equal(valorEstado(copia.resultado),'sin_listas copia_invalida:listas',nombre);sinListas();
 }
 assert.equal(guardarCopia(path.join(base,'nada'),'',{grupos:3}).guardada,false);assert.equal(guardarCopia(path.join(base,'nada'),TEXTO,{grupos:0}).guardada,false);
 assert.equal(fs.existsSync(path.join(base,'nada')),false);
});

test('con antigüedad máxima 0 la copia se guarda pero nunca se usa',async t=>{
 const dir=carpeta(t);
 await cargarListasPI({env,fetcher:responde(),copia:copiaEn(dir,{maxHoras:0}),ahora:T0});clearIpRiskLists();
 await assert.rejects(()=>cargarListasPI({env,fetcher:caido,copia:copiaEn(dir,{maxHoras:0}),ahora:T0+1}),/listas_pi_sin_red/);sinListas();
});

// ───────────── Escritura a medias ─────────────

test('una escritura cortada a medias no deja una copia aceptada: ni sola, ni pisando la buena',async t=>{
 const dir=carpeta(t);fs.mkdirSync(dir,{recursive:true});
 // Corte antes de renombrar: queda sólo el temporal, a medio escribir. No hay copia.
 fs.writeFileSync(path.join(dir,ARCHIVO+'.4242.abcdef.tmp'),JSON.stringify({formato:1,descargado:T0,contenido:TEXTO}).slice(0,120));
 assert.equal(leerCopia(dir,{ahora:T0}).estado,'sin_copia');
 await assert.rejects(()=>cargarListasPI({env,fetcher:caido,copia:copiaEn(dir),ahora:T0}),/listas_pi_sin_red/);sinListas();
 // Con una copia buena y un temporal roto al lado: vale la buena.
 assert.equal(guardarCopia(dir,TEXTO,{grupos:GRUPOS,ahora:T0}).guardada,true);
 assert.equal((await cargarListasPI({env,fetcher:caido,copia:copiaEn(dir),ahora:T0+HORA})).origen,'copia_local');
 clearIpRiskLists();marcarListasDeCopia(null);
 // Falla al escribir (el disco no deja renombrar): la copia anterior queda intacta y no queda ningún temporal propio.
 const real=fs.renameSync;t.mock.method(fs,'renameSync',()=>{throw Object.assign(new Error('EIO'),{code:'EIO'});});
 const antes=fs.readFileSync(path.join(dir,ARCHIVO),'utf8'),archivosAntes=fs.readdirSync(dir).sort();
 assert.deepEqual(guardarCopia(dir,TEXTO,{grupos:GRUPOS,ahora:T0+2*HORA}),{guardada:false,motivo:'error'});
 t.mock.restoreAll();assert.equal(fs.renameSync,real);
 assert.equal(fs.readFileSync(path.join(dir,ARCHIVO),'utf8'),antes);assert.deepEqual(fs.readdirSync(dir).sort(),archivosAntes);
 // Carpeta de sólo lectura (como la ve hoy el vigía bajo systemd): no guarda, lo dice, y no lanza.
 t.mock.method(fs,'openSync',()=>{throw Object.assign(new Error('EROFS'),{code:'EROFS'});});
 assert.deepEqual(guardarCopia(dir,TEXTO,{grupos:GRUPOS,ahora:T0+2*HORA}),{guardada:false,motivo:'sin_permiso'});
 t.mock.restoreAll();
});

// ───────────── Publicar con copia: bloqueado ─────────────

const campana=(ejecutor,modo)=>({target_total:80000,ejecutor,nube:{modo,tanda:50,tope_diario:300}});
function corrida(accion,campaign){
 const pasos=[],deps={
  vigia:async()=>{pasos.push('vigia');return {nuevas_pi:0};},
  renewClient:()=>async a=>{pasos.push('token:'+a);return a==='keepalive'?{refreshed:false,expires_at:T0+5*HORA}:{};},
  renew:async()=>{pasos.push('lista_sbs');return {};},inspect:async()=>{pasos.push('planilla');return {rows:[]};},sync:async()=>{pasos.push('stock');return {};},
  engine:async()=>{pasos.push('motor');return {};},broker:()=>async()=>{pasos.push('broker');return {daily_created:0};},
 };
 return {pasos,ir:()=>cloudRun({action:accion,directory:path.join(os.tmpdir(),'no-se-usa-copia-listas'),campaign,env:{VINTAGE_RENEW_SECRET:'r'.repeat(40),SBS_EMAIL:'a@b.c',SBS_PASSWORD:'x'},query:async()=>[],deps})};
}

test('SBS con las listas de la copia: cuida el token y vigila, y se corta antes de preparar o publicar nada',async()=>{
 marcarListasDeCopia({edadHoras:13,maxHoras:24});
 const cuida=corrida('keepalive',campana('nube','real')),r=await cuida.ir();
 assert.equal(r.estado,'token_vigente');assert.deepEqual(r.listas_pi,{origen:'copia_local',edad_horas:13,max_horas:24});assert.deepEqual(cuida.pasos,['token:keepalive','vigia']);
 for(const accion of ['publicar','prueba','clasificar','numeros','fechas']){
  const c=corrida(accion,campana('nube','real'));
  await assert.rejects(c.ir,e=>e.code==='listas_pi_copia_local_no_publica'&&e.detail.edad_horas===13,accion);
  assert.deepEqual(c.pasos,['token:keepalive','vigia'],accion+': el token se cuidó y se vigiló; nada más');
 }
 // Con el publicador apagado no hay nada que cortar: sale como siempre.
 const apagado=corrida('publicar',campana('nube','apagado'));
 assert.equal((await apagado.ir().catch(e=>({estado:e.code}))).estado,'publicar_no_habilitado');
 const apagadoPrueba=corrida('prueba',campana('nube','apagado'));assert.equal((await apagadoPrueba.ir()).estado,'apagado');
});

test('SBS con listas recién bajadas no cambia: la misma corrida sigue de largo',async()=>{
 assert.equal(listasDeCopia(),null);
 const c=corrida('publicar',campana('nube','real'));
 const r=await c.ir().catch(e=>({error:e.code??e.message}));
 assert.notEqual(r.error,'listas_pi_copia_local_no_publica');assert.equal(r.listas_pi,undefined);
 assert.ok(c.pasos.includes('lista_sbs'),'llega a pedir la lista de SBS: '+c.pasos);
});

// ───────────── Que se vea: servidor_estado ─────────────

test('lo anotado en servidor_estado pasa la validación de servidor-estado.mjs y dice si se usa la copia, su antigüedad o por qué no hay listas',async()=>{
 const sha='ab'.repeat(32),casos=[
  [{estado:'al_dia',guardada:true},'al_dia copia_guardada'],[{estado:'al_dia',guardada:false,motivo:'sin_permiso'},'al_dia copia_no_guardada:sin_permiso'],
  [{estado:'copia_local',edadHoras:13,maxHoras:24,sha256:sha},'copia_local edad_h:13 max_h:24'],[{estado:'copia_vencida',edadHoras:30,maxHoras:24},'sin_listas copia_vencida edad_h:30 max_h:24'],
  [{estado:'sin_copia'},'sin_listas sin_copia'],[{estado:'copia_invalida',motivo:'suma'},'sin_listas copia_invalida:suma'],[{estado:'descarga',motivo:'http_404'},'sin_listas descarga:http_404'],
  [{estado:'descarga',motivo:'Algo RARO; con "comillas" y '+LLAVE},null],
 ];
 for(const [uso,clave] of [['vigia','listas_pi_vigia'],['sbs','listas_pi_sbs']])for(const [resultado,esperado] of casos){
  const sql=[],vistos=[];
  assert.equal(await anotarEstado({uso,resultado},{anotar:async(c,v,ver)=>{vistos.push([c,v,ver]);await anotar(async(q,p)=>{sql.push([q,p]);return [];},c,v,ver,T0);}}),true);
  assert.equal(vistos[0][0],clave);if(esperado)assert.equal(vistos[0][1],esperado);
  assert.equal(vistos[0][2],resultado.sha256?sha.slice(0,40):'');
  assert.deepEqual(sql.at(-1)[1],[clave,vistos[0][1],vistos[0][2],T0],'quedó escrito en la tabla');
  assert.ok(!JSON.stringify(vistos).includes(LLAVE.slice(0,12))||/^[a-z0-9_: ]+$/.test(vistos[0][1]));
 }
});

test('anotar nunca frena ni rompe el arranque: sin resultado no anota, y una base caída o colgada se deja atrás',async()=>{
 assert.equal(await anotarEstado(null),false);assert.equal(await anotarEstado({uso:'vigia',resultado:null},{anotar:async()=>{throw new Error('no debería llamarse');}}),false);
 assert.equal(await anotarEstado({uso:'vigia',resultado:{estado:'sin_copia'}},{anotar:async()=>{throw new Error('cloudflare_transporte');}}),false);
 const t0=Date.now();
 assert.equal(await anotarEstado({uso:'vigia',resultado:{estado:'sin_copia'}},{anotar:()=>new Promise(()=>{}),esperaMs:50}),false);
 assert.ok(Date.now()-t0<2000);
});

// ───────────── Los programas de verdad, con una red de mentira ─────────────

// Reemplaza fetch antes de que cargue el programa. El repositorio privado contesta según DOBLE_LISTAS (ok, caido o un código);
// la base (Cloudflare) contesta vacío y anota lo que se le escribe. Al primer pedido que ya no es de la carga de listas (la
// base por otra cosa, o cualquier otro destino) corta el proceso con el código 42: el programa arrancó. Nada sale de la máquina.
function mundo(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'copia-listas-red-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const doble=path.join(dir,'red.mjs'),pedidos=path.join(dir,'pedidos'),copia=path.join(dir,'estado','listas-pi');
 fs.writeFileSync(doble,`import fs from 'node:fs';
const anota=x=>fs.appendFileSync(${JSON.stringify(pedidos)},JSON.stringify(x)+'\\n');
globalThis.fetch=async(url,opts={})=>{
 const host=new URL(String(url?.url??url)).host,modo=process.env.DOBLE_LISTAS;
 if(host==='api.github.com'){
  anota({host,llave:String(opts.headers?.Authorization??'').length>7});
  if(modo==='ok')return new Response(${JSON.stringify(TEXTO)},{status:200});
  if(modo==='caido')throw new TypeError('fetch failed');
  return new Response('no',{status:Number(modo)});
 }
 if(host==='api.cloudflare.com'){
  const cuerpo=JSON.parse(opts.body??'{}');
  if(/servidor_estado/.test(cuerpo.sql??'')){anota({host,estado:cuerpo.params??null});return new Response(JSON.stringify({success:true,result:[{results:[]}]}),{status:200});}
 }
 anota({host,arranco:true});console.log('ARRANCO');process.exit(42);
};
`);
 const lineas=()=>fs.existsSync(pedidos)?fs.readFileSync(pedidos,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
 const correr=(programa,listas,extra={})=>{
  fs.rmSync(pedidos,{force:true});
  const r=spawnSync(process.execPath,['--no-warnings','--experimental-sqlite','--import',doble,...programa],{cwd:RAIZ,encoding:'utf8',timeout:60000,
   env:{PATH:process.env.PATH,HOME:dir,CLOUDFLARE_ACCOUNT_ID:'cuenta-ficticia',CLOUDFLARE_ADMIN_API_TOKEN:'ficticio',IP_RISK_LISTS_TOKEN:LLAVE,EN_RIESGO_MAILS:'off',VINTAGE_CIERRE_MAIL:'off',VIGIA_EJECUTOR:'servidor',VINTAGE_RENEW_SECRET:'r'.repeat(40),DOBLE_LISTAS:listas,IP_RISK_COPIA_LOCAL_DIR:copia,...extra}});
  const p=lineas();
  return {rc:r.status,salida:r.stdout+r.stderr,pedidos:p,hosts:p.map(x=>x.host),estado:p.filter(x=>x.estado?.length).map(x=>x.estado.slice(0,2).join('=')),arranco:p.some(x=>x.arranco)};
 };
 return {correr,copia,dir};
}
const P_VIGIA=['scripts/vintage-cloud/vigia.mjs'],P_SBS=accion=>['scripts/vintage-cloud/run.mjs','--accion',accion,'--dir','motor-que-no-se-usa'];

test('programas reales, apagada: con el repositorio privado caído el vigía y SBS se detienen al cargar, como hoy, y no escriben nada',t=>{
 const m=mundo(t);
 for(const programa of [P_VIGIA,P_SBS('keepalive'),P_SBS('publicar')]){
  // Ni con una copia buena en el disco: sin la variable no se mira.
  fs.rmSync(m.copia,{recursive:true,force:true});guardarCopia(m.copia,TEXTO,{grupos:GRUPOS});const antes=todoElDisco(m.copia);
  const r=m.correr(programa,'caido');
  assert.notEqual(r.rc,0);assert.notEqual(r.rc,42);assert.match(r.salida,/listas_pi_sin_red/);assert.deepEqual(r.hosts,['api.github.com'],'un solo pedido y nada más: '+r.salida);
  assert.equal(todoElDisco(m.copia),antes);
  const ok=m.correr(programa,'ok');assert.equal(ok.rc,42,ok.salida);assert.deepEqual(ok.estado,[],'apagada no anota nada');assert.equal(todoElDisco(m.copia),antes,'ni toca la copia');
 }
});

test('programas reales, encendida: la descarga buena guarda la copia; con el repositorio caído el vigía y el cuidado del token arrancan con ella y lo anotan',t=>{
 const m=mundo(t);
 for(const [programa,clave] of [[P_VIGIA,'listas_pi_vigia'],[P_SBS('keepalive'),'listas_pi_sbs'],[P_SBS('publicar'),'listas_pi_sbs']]){
  fs.rmSync(m.copia,{recursive:true,force:true});
  // Sin copia todavía y el repositorio caído: no arranca.
  const sin=m.correr(programa,'caido',ENCENDIDA);
  assert.notEqual(sin.rc,42);assert.match(sin.salida,/listas_pi_sin_red/);assert.equal(sin.arranco,false);assert.deepEqual(sin.estado,[clave+'=sin_listas sin_copia']);
  // La descarga anda: arranca y deja la copia.
  const ok=m.correr(programa,'ok',ENCENDIDA);
  assert.equal(ok.rc,42,ok.salida);assert.deepEqual(ok.estado,[clave+'=al_dia copia_guardada']);assert.deepEqual(fs.readdirSync(m.copia),[ARCHIVO]);
  // El repositorio deja de contestar: arranca igual, con la copia, y queda anotado.
  for(const falla of ['caido','503']){
   const r=m.correr(programa,falla,ENCENDIDA);
   assert.equal(r.rc,42,'tendría que haber arrancado: '+r.salida);assert.doesNotMatch(r.salida,/listas_pi_sin_red|listas_pi_http/);
   assert.deepEqual(r.estado,[clave+'=copia_local edad_h:0 max_h:24']);assert.match(r.salida,/"listas_pi":"copia_local","edad_horas":0,"max_horas":24/);
   assert.equal(r.hosts[0],'api.github.com','primero se intenta la descarga, siempre');
   // La llave no aparece en la salida ni en el disco.
   assert.ok(!r.salida.includes(LLAVE));assert.ok(!todoElDisco(m.copia).includes(LLAVE));assert.ok(!JSON.stringify(r.pedidos).includes(LLAVE));
  }
  // Copia vencida (máximo de 0 horas): vuelve a no arrancar, y dice por qué.
  const vencida=m.correr(programa,'caido',{...ENCENDIDA,IP_RISK_COPIA_LOCAL_MAX_HORAS:'0'});
  assert.notEqual(vencida.rc,42);assert.match(vencida.salida,/listas_pi_sin_red/);assert.deepEqual(vencida.estado,[clave+'=sin_listas copia_vencida edad_h:0 max_h:0']);assert.equal(vencida.arranco,false);
  // Copia rota: tampoco.
  fs.writeFileSync(path.join(m.copia,ARCHIVO),fs.readFileSync(path.join(m.copia,ARCHIVO),'utf8').slice(0,300));
  const rota=m.correr(programa,'caido',ENCENDIDA);
  assert.notEqual(rota.rc,42);assert.match(rota.salida,/listas_pi_sin_red/);assert.deepEqual(rota.estado,[clave+'=sin_listas copia_invalida:cortada']);
  // Llave rechazada: la copia no lo tapa.
  guardarCopia(m.copia,TEXTO,{grupos:GRUPOS});
  const rechazada=m.correr(programa,'401',ENCENDIDA);
  assert.notEqual(rechazada.rc,42);assert.match(rechazada.salida,/listas_pi_http_401/);assert.deepEqual(rechazada.estado,[clave+'=sin_listas descarga:http_401']);
 }
});

test('programas reales, encendida: lo que no es vigilar ni cuidar el token nunca usa la copia, aunque esté fresca',t=>{
 const m=mundo(t);guardarCopia(m.copia,TEXTO,{grupos:GRUPOS});
 const antes=todoElDisco(m.copia);
 const importar=f=>['--input-type=module','-e',`await import('./${f}');console.log('cargado')`];
 for(const programa of [P_SBS('prueba'),P_SBS('fechas'),P_SBS('clasificar'),['scripts/vintage-cloud/run.mjs'],importar('scripts/vintage-cloud/run.mjs'),importar('hermes-monitor/publicar.mjs'),importar('scripts/vintage-local/engine.mjs'),importar('scripts/vintage-cloud/pausar.mjs')]){
  const r=m.correr(programa,'caido',ENCENDIDA);
  assert.notEqual(r.rc,0,programa.join(' '));assert.notEqual(r.rc,42,programa.join(' '));assert.match(r.salida,/listas_pi_sin_red/,programa.join(' '));
  assert.deepEqual(r.hosts,['api.github.com'],programa.join(' '));assert.equal(todoElDisco(m.copia),antes);
 }
});

test('la copia vive en ip-risk-copia.mjs: el filtro, la carga de Cloudflare y las unidades del servidor no cambian',()=>{
 const leer=f=>fs.readFileSync(path.join(RAIZ,f),'utf8');
 for(const f of ['worker-sync/ip-risk.js','worker-sync/ip-risk-lists.js','worker-sync/ip-risk-env.js','servidor/correr-sbs.sh','servidor/systemd/vintage-vigia.service','servidor/systemd/vintage-sbs.service','servidor/publicadores.secret.example','scripts/vintage-cloud/vigilancia.mjs'])
  assert.doesNotMatch(leer(f),/COPIA_LOCAL|ip-risk-copia/,f+' no enciende ni usa la copia');
 // El módulo nuevo no habla con la red y no conoce la llave.
 const codigo=leer('scripts/lib/ip-risk-copia.mjs').split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n');
 assert.doesNotMatch(codigo,/fetch\(|https?:\/\/|TOKEN|Authorization/);
 // La carga sigue intentando primero la descarga, con el mismo tiempo de espera y el mismo error.
 const carga=leer('scripts/lib/ip-risk-auto.mjs');
 assert.match(carga,/https:\/\/api\.github\.com\/repos\/\$\{repo\}\/contents\/[^\n]*AbortSignal\.timeout\(30000\)/);assert.match(carga,/catch\{throw new Error\('listas_pi_sin_red'\);\}/);
});
