// Vuelta atrás de servidor/seguir-version.sh: los casos que encontró la revisión independiente del PR 1249.
// Cortes en medio de la instalación combinados con GitHub caído u otra versión aprobada, pasos que fallan después de
// instalar, y una parada que systemd no logra hacer. Todo con los dobles de helpers/servidor-autonomia.js, en una carpeta
// temporal: ni systemd, ni servidor, ni base, ni red.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {leer,hasta,mundoVersion} from './helpers/servidor-autonomia.js';

const V0={'servidor/correr-sbs.sh':'echo subida v0\n','servidor/estrenar-sbs.sh':'echo estreno v0\n',
 'servidor/systemd/vintage-sbs.service':'[Service]\nExecStart=/usr/local/lib/vintage/correr-sbs.sh\n','servidor/systemd/vintage-sbs.timer':'[Timer]\nOnUnitActiveSec=60min\n'};
const V1={'servidor/correr-sbs.sh':'echo subida v1 con cambios\n','servidor/guion-nuevo.sh':'echo no existia\n',
 'servidor/systemd/vintage-nuevo.service':'[Service]\nExecStart=/usr/local/lib/vintage/guion-nuevo.sh\n','servidor/systemd/vintage-nuevo.timer':'[Timer]\nOnCalendar=*:0/10\n'};
// Versión 2: se aprueba después, sin el guion ni el horario que traía la 1.
const V2={'servidor/correr-sbs.sh':'echo subida v2\n','servidor/guion-nuevo.sh':null,'servidor/systemd/vintage-nuevo.service':null,'servidor/systemd/vintage-nuevo.timer':null};
function conV0(t){
 const m=mundoVersion(t);m.aprobar(V0);const r=m.correr();assert.equal(r.rc,0,r.salida);
 const antes=m.instalado();assert.deepEqual([antes.habilitados,antes.activos],[['vintage-sbs.timer'],['vintage-sbs.timer']]);
 return {m,antes,v0:m.cabeza()};
}
const RESPALDO='var/antes-de-instalar';
// La instalación de la versión 1 cortada (SIGKILL al grupo) después de copiar todo y habilitar su horario nuevo.
async function cortarInstalando(m){
 const c=m.empezar({INSTALAR_CUELGA:'1'});await hasta(()=>m.instalado().activos.includes('vintage-nuevo.timer'));
 assert.equal((await c.cortar()).senal,'SIGKILL');
}

// ───────────── Caso 1: corte después de copiar ─────────────

test('caso 1: corte después de copiar y GitHub caído: la revisión siguiente repone lo anterior ANTES de pedirle nada a la red',async t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);await cortarInstalando(m);
 assert.deepEqual([m.instalada(),m.cabeza(),m.instalado().habilitados],[v0,v1,['vintage-nuevo.timer','vintage-sbs.timer']],'así queda la máquina tras el corte');
 m.prog.olvidar();const r=m.correr({GIT_DOBLE:'falla'});
 assert.notEqual(r.rc,0,'GitHub sigue caído: la revisión sale como falla');
 assert.deepEqual(m.instalado(),antes,'guiones, unidades, horarios habilitados y activos, como antes de la instalación cortada');
 assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0],'versión anotada y código, la anterior');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`],'y queda anotado');
 assert.equal(fs.existsSync(m.p(RESPALDO)),false);
 // Con GitHub de vuelta, reintenta la versión nueva desde cero.
 const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.deepEqual([m.instalada(),m.cabeza()],[v1,v1]);
});

test('caso 1, variante: tras el corte se aprueba otra versión sin el horario nuevo: no queda habilitado ni activo nada de la cortada',async t=>{
 const {m,v0}=conV0(t);m.aprobar(V1);await cortarInstalando(m);
 const v2=m.aprobar(V2),r=m.correr();
 assert.equal(r.rc,0,r.salida);assert.deepEqual([m.instalada(),m.cabeza()],[v2,v2]);assert.notEqual(v2,v0);
 const i=m.instalado();
 assert.deepEqual([i.habilitados,i.activos],[['vintage-sbs.timer'],['vintage-sbs.timer']],'el horario de la versión cortada no sigue habilitado ni andando');
 assert.deepEqual(Object.keys(i.unidades).filter(f=>f.includes('nuevo')),[],'ni sus unidades en el disco');
 assert.deepEqual(Object.keys(i.guiones),['correr-sbs.sh','estrenar-sbs.sh','instalar.sh'],'ni su guion');assert.equal(i.guiones['correr-sbs.sh'],'echo subida v2\n');
});

test('caso 1, el otro lado: un corte DESPUÉS de confirmar la instalación no revierte una instalación buena',t=>{
 const {m,antes,v0}=conV0(t);
 // La copia de lo anterior, como queda guardada mientras se instala.
 const copia=m.p('copia-v0');fs.cpSync(m.p('usr-local-lib-vintage'),copia+'/ejecutables',{recursive:true});
 fs.mkdirSync(copia+'/unidades/timers.target.wants',{recursive:true});
 for(const f of ['vintage-sbs.service','vintage-sbs.timer'])fs.copyFileSync(m.p('etc-systemd-system',f),copia+'/unidades/'+f);
 fs.symlinkSync('../vintage-sbs.timer',copia+'/unidades/timers.target.wants/vintage-sbs.timer');
 const v1=m.aprobar(V1);assert.equal(m.correr().rc,0);const buena=m.instalado();assert.equal(m.instalada(),v1);
 // El corte llega justo después de anotar la versión y antes de borrar la copia: la copia y su "pendiente" quedan en el disco.
 fs.cpSync(copia,m.p(RESPALDO),{recursive:true,verbatimSymlinks:true});
 fs.writeFileSync(m.p(RESPALDO,'version'),v0+'\n');fs.writeFileSync(m.p(RESPALDO,'completa'),'');fs.writeFileSync(m.p(RESPALDO,'pendiente'),v1+'\n');
 m.prog.olvidar();
 for(const extra of [{GIT_DOBLE:'falla'},{}]){m.correr(extra);assert.deepEqual(m.instalado(),buena,'la versión 1 quedó bien instalada: no se le repone encima la 0');}
 assert.notDeepEqual(buena,antes);assert.deepEqual([m.instalada(),m.cabeza()],[v1,v1]);assert.equal(fs.existsSync(m.p(RESPALDO)),false,'la copia que sobraba se borra');
 assert.ok(!m.prog.estados().some(x=>/fallo/.test(x)),'y no se anota una falla que no hubo');
});

// ───────────── Caso 2: falla después de instalar ─────────────

test('caso 2: instala bien pero falla el reinicio del lector: es una instalación fallida, con vuelta atrás completa y aviso',t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);m.prog.olvidar();
 const r=m.correr({SYSTEMCTL_FALLA:'try-restart'});
 assert.equal(r.rc,1);assert.match(r.salida,/La instalación falló\. Queda la versión anterior/);
 assert.deepEqual(m.instalado(),antes);assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
 // El lector no estaba corriendo: se lo mira después de reponer y no hay nada que reiniciar.
 assert.deepEqual(m.prog.systemctl().filter(x=>/librerias/.test(x)),['is-active vintage-librerias.service','try-restart vintage-librerias.service','is-active vintage-librerias.service']);
 const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.equal(m.instalada(),v1);
});

test('caso 2: la versión se anota de forma atómica: nunca queda un archivo a medio escribir',t=>{
 const s=leer('servidor/seguir-version.sh');
 assert.match(s,/echo "\$NUEVA" > "\$MARCA\.nueva" && mv -f "\$MARCA\.nueva" "\$MARCA"/);assert.doesNotMatch(s,/> "\$MARCA"/,'nada escribe directo sobre la anotación');
 const {m}=conV0(t);assert.deepEqual(fs.readdirSync(m.p('var')),['instalada']);
});

// ───────────── Caso 3: no se pudo apagar lo que agregó la versión fallida ─────────────

test('caso 3: si systemd no logra apagar el horario nuevo, la vuelta atrás se informa incompleta y la copia se conserva',t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);m.prog.olvidar();
 const r=m.correr({INSTALAR_RC:'1',SYSTEMCTL_FALLA:'disable'});
 assert.equal(r.rc,1);assert.doesNotMatch(r.salida,/con sus guiones y unidades repuestos/);assert.match(r.salida,/NO se pudo completar la vuelta atrás/);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
 assert.ok(m.instalado().activos.includes('vintage-nuevo.timer'),'el horario nuevo sigue andando: eso es lo que se informa');
 assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente'))&&fs.existsSync(m.p(RESPALDO,'completa')),'la copia buena queda guardada');assert.equal(m.instalada(),v0);
 // La revisión siguiente lo vuelve a intentar antes que nada, y cuando systemd responde termina.
 m.prog.olvidar();const r2=m.correr({GIT_DOBLE:'falla'});assert.notEqual(r2.rc,0);
 assert.deepEqual(m.instalado(),antes);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
});

test('caso 3: con una vuelta atrás incompleta no se instala otra versión encima',t=>{
 const {m,v0}=conV0(t);m.aprobar(V1);assert.equal(m.correr({INSTALAR_RC:'1',SYSTEMCTL_FALLA:'disable'}).rc,1);
 const v2=m.aprobar(V2),antes=m.pasos().length,pedidos=m.prog.pedidos().length;
 const r=m.correr({SYSTEMCTL_FALLA:'disable'});assert.equal(r.rc,1);assert.match(r.salida,/NO se pudo completar/);
 assert.equal(m.pasos().length,antes,'no corre el instalador de la versión 2');assert.equal(m.instalada(),v0);
 assert.equal(m.prog.pedidos().length,pedidos,'ni le pide nada a GitHub en esa revisión');
 const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.equal(m.instalada(),v2);assert.deepEqual(m.instalado().activos,['vintage-sbs.timer']);
});

// ───────────── El lector de librerías y la primera instalación ─────────────

// El lector corriendo: en el doble, su archivo dice qué proceso es y con qué código arrancó.
const LECTOR='etc-systemd-system.activas/vintage-librerias.service';
const lector=m=>{const [pid,codigo]=fs.readFileSync(m.p(LECTOR),'utf8').trim().split(' ');return {pid,codigo};};
function conLector(t){const x=conV0(t);fs.writeFileSync(x.m.p(LECTOR),`100 ${x.v0}\n`);return {...x,antes:x.m.instalado()};}
// La instalación de la versión 1 cortada justo después de reiniciar el lector y antes de anotar la versión.
async function cortarTrasReiniciarLector(m,v1){
 const c=m.empezar({SYSTEMCTL_CUELGA:'try-restart'});await hasta(()=>lector(m).codigo===v1);
 assert.equal((await c.cortar()).senal,'SIGKILL');
}

test('corte después de reiniciar el lector y antes de anotar la versión: la vuelta atrás, sin GitHub, deja al lector corriendo el código repuesto',async t=>{
 const {m,antes,v0}=conLector(t),v1=m.aprobar(V1);await cortarTrasReiniciarLector(m,v1);
 assert.deepEqual([m.instalada(),m.cabeza(),lector(m).codigo],[v0,v1,v1],'así queda tras el corte: el lector ya corre la versión 1');
 const proceso=lector(m).pid;m.prog.olvidar();
 assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);assert.deepEqual(m.instalado(),antes);
 assert.equal(lector(m).codigo,v0,'el lector corre el código repuesto');assert.notEqual(lector(m).pid,proceso,'y es un proceso nuevo');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
});

test('si el lector no se puede reiniciar con el código repuesto, la vuelta atrás queda incompleta: copia y pendiente se conservan y se reintenta',async t=>{
 const {m,v0}=conLector(t),v1=m.aprobar(V1);await cortarTrasReiniciarLector(m,v1);
 m.prog.olvidar();const r=m.correr({GIT_DOBLE:'falla',SYSTEMCTL_FALLA:'restart'});
 assert.equal(r.rc,1);assert.match(r.salida,/NO se pudo completar/);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
 assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente'))&&fs.existsSync(m.p(RESPALDO,'completa')),'la copia y su pendiente quedan');
 assert.equal(lector(m).codigo,v1,'el lector sigue con el código nuevo: eso es lo que se informa');assert.deepEqual(m.prog.pedidos(),[],'y no se le pide nada a GitHub');
 // Tampoco alcanza con que systemd diga que reinició: tiene que ser otro proceso.
 m.prog.olvidar();const mudo=m.p('mudo');fs.mkdirSync(mudo);
 fs.writeFileSync(mudo+'/systemctl',`#!/usr/bin/env bash\n[ "$1" = restart ] && exit 0\nexec "${m.prog.bin}/systemctl" "$@"\n`,{mode:0o755});
 assert.equal(m.correr({GIT_DOBLE:'falla',PATH:mudo+':'+m.prog.PATH}).rc,1);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
 // La revisión siguiente lo vuelve a intentar y, cuando el lector reinicia, termina.
 m.prog.olvidar();assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.equal(lector(m).codigo,v0);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
});

test('la instalación falla con el lector corriendo: también ahí se lo deja con el código repuesto, y si no se puede queda incompleta',t=>{
 const {m,antes,v0}=conLector(t),v1=m.aprobar(V1);
 // El lector pudo arrancar con el código nuevo mientras se instalaba (lo levanta systemd, no este guion).
 fs.writeFileSync(m.p(LECTOR),`200 ${v1}\n`);m.prog.olvidar();
 assert.equal(m.correr({INSTALAR_RC:'1',SYSTEMCTL_FALLA:'restart'}).rc,1);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente')));
 m.prog.olvidar();fs.writeFileSync(m.p(LECTOR),`200 ${v1}\n`);
 assert.equal(m.correr({INSTALAR_RC:'1'}).rc,1);assert.equal(lector(m).codigo,v0);assert.deepEqual(m.instalado(),antes);
 assert.equal(m.prog.estados()[0],`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`);
});

test('primera instalación, sin versión anotada: corte tras copiar y GitHub caído: el código vuelve al commit que había antes',async t=>{
 const m=mundoVersion(t),c0=m.cabeza(),vacio=m.instalado();assert.equal(m.instalada(),null);
 const v0=m.aprobar(V0);assert.notEqual(v0,c0);
 const c=m.empezar({INSTALAR_CUELGA:'1'});await hasta(()=>m.instalado().activos.includes('vintage-sbs.timer'));assert.equal((await c.cortar()).senal,'SIGKILL');
 assert.deepEqual([m.instalada(),m.cabeza()],[null,v0],'así queda tras el corte');
 m.prog.olvidar();assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.equal(m.cabeza(),c0,'el código volvió al commit anterior a la instalación cortada');assert.deepEqual(m.instalado(),vacio);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v0.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
 const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);
});

test('si el código no queda en el commit de la versión buena, la vuelta atrás no se da por completa',async t=>{
 const {m,v0}=conV0(t),v1=m.aprobar(V1);await cortarInstalando(m);
 // La copia no dice a qué versión corresponde: no hay forma de comprobar a dónde volvió el código.
 fs.rmSync(m.p(RESPALDO,'version'));m.prog.olvidar();
 const r=m.correr({GIT_DOBLE:'falla'});assert.equal(r.rc,1);assert.match(r.salida,/NO se pudo completar/);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente')));assert.equal(m.cabeza(),v1);
 // Lo mismo si dice una versión que no está en la máquina.
 fs.writeFileSync(m.p(RESPALDO,'version'),'0'.repeat(40)+'\n');m.prog.olvidar();
 assert.equal(m.correr({GIT_DOBLE:'falla'}).rc,1);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
 fs.writeFileSync(m.p(RESPALDO,'version'),v0+'\n');m.prog.olvidar();
 assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);assert.equal(m.cabeza(),v0);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);
});

// ───────────── El lector tiene que quedar como estaba antes de instalar ─────────────

const corriendo=m=>fs.existsSync(m.p(LECTOR))&&Number(lector(m).pid)>0;
const previo=m=>fs.readFileSync(m.p(RESPALDO,'lector'),'utf8').trim();

test('el lector corría antes de instalar, el reinicio lo para y no lo levanta: no es una vuelta atrás completa con las librerías apagadas',t=>{
 const {m,antes,v0}=conLector(t),v1=m.aprobar(V1);m.prog.olvidar();
 const r=m.correr({LECTOR_NO_ARRANCA:'1'});
 assert.equal(r.rc,1);assert.equal(corriendo(m),false,'el lector quedó apagado');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`],'y eso no se informa como recuperado');
 assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente'))&&fs.existsSync(m.p(RESPALDO,'completa')),'la copia y su pendiente quedan');
 assert.equal(previo(m),'activo','en la copia quedó anotado que antes de instalar corría');
 // Otra revisión en la que sigue sin levantar: lo anotado no se pisa con el estado de ahora (apagado).
 m.prog.olvidar();assert.equal(m.correr({GIT_DOBLE:'falla',LECTOR_NO_ARRANCA:'1'}).rc,1);
 assert.equal(previo(m),'activo');assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);assert.deepEqual(m.prog.pedidos(),[]);
 // Cuando levanta, termina: corriendo, con el código repuesto.
 m.prog.olvidar();assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.ok(corriendo(m));assert.equal(lector(m).codigo,v0);assert.deepEqual(m.instalado(),antes);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
});

test('el lector se paró durante una instalación cortada: la vuelta atrás lo vuelve a levantar, y si no puede queda incompleta',async t=>{
 const {m,v0}=conLector(t),v1=m.aprobar(V1);await cortarInstalando(m);fs.rmSync(m.p(LECTOR));m.prog.olvidar();
 assert.equal(m.correr({GIT_DOBLE:'falla',SYSTEMCTL_FALLA:'restart'}).rc,1);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);assert.equal(previo(m),'activo','el estado de antes sobrevive al corte');
 m.prog.olvidar();assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.ok(corriendo(m));assert.equal(lector(m).codigo,v0);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);
});

test('systemd dice que reinició el lector pero no queda ningún proceso: tampoco es una vuelta atrás completa',async t=>{
 const {m,v0}=conLector(t),v1=m.aprobar(V1);await cortarTrasReiniciarLector(m,v1);m.prog.olvidar();
 const r=m.correr({GIT_DOBLE:'falla',LECTOR_SIN_PROCESO:'1'});
 assert.equal(r.rc,1);assert.equal(lector(m).pid,'0');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
 assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente'))&&fs.existsSync(m.p(RESPALDO,'completa')),'la copia y su pendiente quedan');
 // A la revisión siguiente systemd ya lo levantó por su cuenta (Restart=always): corre lo repuesto, alcanza con comprobarlo.
 fs.writeFileSync(m.p(LECTOR),`300 ${v0}\n`);m.prog.olvidar();
 assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
 assert.ok(!m.prog.systemctl().some(x=>/restart/.test(x)),'no lo reinicia otra vez: el proceso con el código nuevo ya no existía');assert.equal(lector(m).pid,'300');
});

test('si a la revisión siguiente el lector sigue sin proceso, se lo vuelve a levantar',async t=>{
 const {m,v0}=conLector(t),v1=m.aprobar(V1);await cortarTrasReiniciarLector(m,v1);
 assert.equal(m.correr({GIT_DOBLE:'falla',LECTOR_SIN_PROCESO:'1'}).rc,1);m.prog.olvidar();
 assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.ok(corriendo(m));assert.equal(lector(m).codigo,v0);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);
});

test('un lector que estaba apagado antes de instalar no se enciende al volver atrás',async t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);m.prog.olvidar();
 assert.equal(m.correr({INSTALAR_RC:'1'}).rc,1);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.deepEqual(m.instalado(),antes);
 assert.equal(fs.existsSync(m.p(LECTOR)),false);assert.ok(!m.prog.systemctl().some(x=>/^(re)?start/.test(x)),'ni se intenta');
 // Lo mismo tras un corte.
 await cortarInstalando(m);assert.equal(previo(m),'apagado');m.prog.olvidar();
 assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);assert.equal(fs.existsSync(m.p(LECTOR)),false);assert.equal(m.cabeza(),v0);
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);
});

test('si la copia no dice cómo estaba el lector antes de instalar, la vuelta atrás no se da por completa',async t=>{
 const {m}=conLector(t),v1=m.aprobar(V1);await cortarInstalando(m);fs.rmSync(m.p(RESPALDO,'lector'));m.prog.olvidar();
 assert.equal(m.correr({GIT_DOBLE:'falla'}).rc,1);assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
});
