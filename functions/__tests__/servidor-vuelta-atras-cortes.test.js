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
 // El lector se había mandado a reiniciar con el código nuevo: se lo vuelve a mandar, ya con el anterior en el disco.
 assert.equal(m.prog.systemctl().filter(x=>x==='try-restart vintage-librerias.service').length,2);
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
 assert.equal(r.rc,1);assert.doesNotMatch(r.salida,/con sus guiones y unidades repuestos/);assert.match(r.salida,/NO se pudieron reponer/);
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
