// Vuelta atrás completa de servidor/seguir-version.sh, con fallo controlado.
// instalar.sh copia guiones a /usr/local/lib/vintage y unidades a /etc/systemd/system, recarga systemd y habilita horarios.
// Si falla DESPUÉS de copiar, volver el código al commit anterior no alcanza: quedarían los guiones y unidades de la versión
// nueva. Acá el instalador de mentira hace esos mismos pasos y después falla, y se compara byte a byte lo que queda instalado.
// Todo en una carpeta temporal: ni systemd, ni servidor, ni base.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {leer,hasta,mundoVersion} from './helpers/servidor-autonomia.js';

// Versión 0: dos guiones y un horario. Versión 1: cambia un guion y el servicio, agrega un guion y un horario nuevo.
const V0={'servidor/correr-sbs.sh':'echo subida v0\n','servidor/estrenar-sbs.sh':'echo estreno v0\n',
 'servidor/systemd/vintage-sbs.service':'[Service]\nExecStart=/usr/local/lib/vintage/correr-sbs.sh\n','servidor/systemd/vintage-sbs.timer':'[Timer]\nOnUnitActiveSec=60min\n'};
const V1={'servidor/correr-sbs.sh':'echo subida v1 con cambios\n','servidor/guion-nuevo.sh':'echo no existia\n',
 'servidor/systemd/vintage-sbs.service':'[Service]\nExecStart=/usr/local/lib/vintage/correr-sbs.sh otra-cosa\n',
 'servidor/systemd/vintage-nuevo.service':'[Service]\nExecStart=/usr/local/lib/vintage/guion-nuevo.sh\n','servidor/systemd/vintage-nuevo.timer':'[Timer]\nOnCalendar=*:0/10\n'};
function conV0(t){
 const m=mundoVersion(t);m.aprobar(V0);const r=m.correr();assert.equal(r.rc,0,r.salida);
 // Otra unidad de la máquina que no es de Vintage: nadie la toca.
 fs.writeFileSync(m.p('etc-systemd-system/ssh.service'),'[Service]\nExecStart=/usr/sbin/sshd\n');
 // Permisos de las carpetas como en el servidor: los servicios corren con otro usuario y tienen que poder entrar.
 for(const d of ['usr-local-lib-vintage','etc-systemd-system'])fs.chmodSync(m.p(d),0o755);
 const antes=m.instalado();
 assert.deepEqual(Object.keys(antes.guiones),['correr-sbs.sh','estrenar-sbs.sh','instalar.sh']);assert.deepEqual(antes.habilitados,['vintage-sbs.timer']);
 assert.equal(antes.guiones['correr-sbs.sh'],V0['servidor/correr-sbs.sh']);assert.equal(antes.unidades['vintage-sbs.service'],V0['servidor/systemd/vintage-sbs.service']);
 return {m,antes,v0:m.cabeza()};
}
const restos=m=>fs.existsSync(m.p('var/antes-de-instalar'));

test('la instalación nueva copia todo y después falla: quedan los guiones y unidades de la versión anterior, byte a byte',t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);m.prog.olvidar();
 const r=m.correr({INSTALAR_RC:'1'});
 assert.equal(r.rc,1);assert.match(r.salida,/La instalación falló\. Queda la versión anterior \([0-9a-f]{7}\), con sus guiones y unidades repuestos/);
 assert.deepEqual(m.instalado(),antes,'guiones, unidades y horarios habilitados quedan exactamente como antes de instalar');
 assert.equal(m.instalada(),v0,'la versión anotada no cambió');assert.equal(m.cabeza(),v0,'el código volvió al commit anterior');
 // Lo que la versión nueva agregó no queda encendido ni en el disco: se apagó, se deshabilitó y se recargó systemd al final.
 const llamadas=m.prog.systemctl();
 assert.ok(llamadas.includes('enable --now vintage-nuevo.timer'),'la instalación fallida llegó a habilitarlo');
 assert.ok(llamadas.indexOf('disable --now vintage-nuevo.timer')>llamadas.indexOf('enable --now vintage-nuevo.timer'));assert.ok(llamadas.includes('disable --now vintage-nuevo.service'));
 assert.deepEqual(llamadas.slice(-2),['daemon-reload','is-active vintage-librerias.service'],'recarga systemd y, con todo repuesto, mira el lector');assert.ok(!llamadas.some(x=>/disable[^\n]*vintage-sbs/.test(x)),'lo que ya estaba encendido no se apaga');
 assert.ok(!llamadas.some(x=>/^(try-)?restart/.test(x)),'no reinicia el lector: no está corriendo');
 // Queda anotado para verlo desde afuera, con la versión que no se pudo instalar.
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);
 assert.equal(restos(m),false,'no queda nada pendiente: con todo repuesto, la copia se borra');
 // Las carpetas conservan sus permisos (la copia guardada es sólo de root) y cada guion sigue siendo ejecutable.
 for(const d of ['usr-local-lib-vintage','etc-systemd-system'])assert.equal(fs.statSync(m.p(d)).mode&0o777,0o755,d);
 assert.equal(fs.statSync(m.p('usr-local-lib-vintage/correr-sbs.sh')).mode&0o777,0o755);assert.equal(fs.statSync(m.p('etc-systemd-system/vintage-sbs.service')).mode&0o777,0o644);
});

test('la revisión siguiente reintenta la misma versión; si vuelve a fallar repone otra vez, y cuando anda queda la nueva',t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);
 for(let i=0;i<3;i++){const r=m.correr({INSTALAR_RC:'1'});assert.equal(r.rc,1);assert.deepEqual(m.instalado(),antes,'intento '+i);assert.equal(m.instalada(),v0);}
 assert.equal(m.pasos().filter(x=>x==='instalar '+v1).length,3,'una instalación por revisión: no insiste en bucle dentro de la misma');
 m.prog.olvidar();const r=m.correr();assert.equal(r.rc,0,r.salida);
 const ahora=m.instalado();assert.deepEqual([m.instalada(),m.cabeza()],[v1,v1]);
 assert.equal(ahora.guiones['correr-sbs.sh'],V1['servidor/correr-sbs.sh']);assert.equal(ahora.guiones['guion-nuevo.sh'],V1['servidor/guion-nuevo.sh']);
 assert.deepEqual(ahora.habilitados,['vintage-nuevo.timer','vintage-sbs.timer']);assert.equal(restos(m),false,'la copia de lo anterior se borra al instalar bien');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=instalada ${v1.slice(0,7)}`]);
 // Sin versión nueva, la revisión no hace nada: ni copia, ni anota.
 m.prog.olvidar();assert.equal(m.correr().rc,0);assert.deepEqual([m.prog.systemctl(),m.prog.estados()],[[],[]]);
});

test('si tampoco se puede reponer, no insiste: lo anota, y la revisión siguiente termina la vuelta atrás con la copia buena',t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);m.prog.olvidar();
 // La instalación falla y, además, systemd no deja recargar: la reposición no se puede dar por terminada.
 const r=m.correr({INSTALAR_RC:'1',SYSTEMCTL_FALLA:'daemon-reload'});
 assert.equal(r.rc,1);assert.match(r.salida,/NO se pudo completar la vuelta atrás/);
 assert.equal(m.pasos().filter(x=>x==='instalar '+v1).length,1,'un solo intento de instalar');assert.equal(m.prog.systemctl().filter(x=>x==='daemon-reload').length,2,'y uno solo de reponer (el otro es del instalador)');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);assert.equal(m.instalada(),v0);
 // La copia de lo anterior queda guardada. La revisión siguiente NO la reemplaza por lo que hay ahora en la máquina:
 // primero termina la vuelta atrás con esa copia, y recién después vuelve a intentar la instalación (que falla de nuevo y se repone).
 assert.ok(fs.existsSync(m.p('var/antes-de-instalar/pendiente')));assert.equal(fs.statSync(m.p('var/antes-de-instalar')).mode&0o777,0o700,'la copia guardada es sólo de root');
 fs.writeFileSync(m.p('usr-local-lib-vintage/correr-sbs.sh'),'a medias\n');// lo instalado queda peor entre una revisión y otra
 const r2=m.correr({INSTALAR_RC:'1'});assert.equal(r2.rc,1);assert.match(r2.salida,/con sus guiones y unidades repuestos/);
 assert.deepEqual(m.instalado(),antes);assert.equal(m.prog.estados().at(-1),`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`);
});

test('se retira la versión que no instaló: la revisión siguiente termina la vuelta atrás aunque no haya nada nuevo que instalar',t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);
 assert.equal(m.correr({INSTALAR_RC:'1',SYSTEMCTL_FALLA:'daemon-reload'}).rc,1);
 // Alguien vuelve la rama aprobada a la versión anterior (lo normal ante una versión que no instala).
 fs.writeFileSync(path.join(m.origen,'.git/refs/heads/servidor-aprobado'),v0+'\n');m.prog.olvidar();
 const r=m.correr();assert.equal(r.rc,0,r.salida);assert.match(r.salida,/Quedaba una instalación sin terminar: se repusieron/);
 assert.deepEqual(m.instalado(),antes);assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);assert.equal(restos(m),false);
 assert.equal(m.pasos().at(-1).startsWith('instalar '+v0),false,'no reinstala la versión que ya estaba instalada');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`],'anotado con la versión que no instaló');
 m.prog.olvidar();assert.equal(m.correr().rc,0);assert.deepEqual(m.prog.systemctl(),[],'y después, nada más que hacer');
});

test('reinicio en medio de la instalación, después de copiar: la revisión siguiente, si falla, repone lo anterior y no lo que quedó a medias',async t=>{
 const {m,antes,v0}=conV0(t),v1=m.aprobar(V1);
 const c=m.empezar({INSTALAR_CUELGA:'1'});await hasta(()=>fs.existsSync(m.p('etc-systemd-system/timers.target.wants/vintage-nuevo.timer')));
 assert.equal((await c.cortar()).senal,'SIGKILL');
 // Así queda la máquina tras el corte: guiones y unidades de la versión nueva, con la anterior anotada.
 assert.equal(m.instalado().guiones['correr-sbs.sh'],V1['servidor/correr-sbs.sh']);assert.deepEqual([m.cabeza(),m.instalada()],[v1,v0]);
 const r=m.correr({INSTALAR_RC:'1'});assert.equal(r.rc,1);
 assert.deepEqual(m.instalado(),antes,'se repone la copia tomada antes del corte, no una copia de lo que quedó a medias');assert.deepEqual([m.cabeza(),m.instalada()],[v0,v0]);
});

test('un guion que está corriendo no se rompe cuando se lo repone: se reemplaza el archivo, no se le pisa el contenido',t=>{
 const {m}=conV0(t);m.aprobar(V1);
 const abierto=fs.openSync(m.p('usr-local-lib-vintage/correr-sbs.sh'),'r');t.after(()=>fs.closeSync(abierto));// como bash leyendo su guion
 assert.equal(m.correr({INSTALAR_RC:'1'}).rc,1);
 assert.equal(fs.readFileSync(abierto,'utf8'),V0['servidor/correr-sbs.sh'],'quien lo tenía abierto sigue viendo el suyo, entero');
 assert.match(leer('servidor/seguir-version.sh'),/cp -a --remove-destination --parents -t "\$EJECUTABLES"/);
});

test('la vuelta atrás sólo toca lo de Vintage y no vuelve a correr ningún instalador',()=>{
 const s=leer('servidor/seguir-version.sh');
 assert.match(s,/^EJECUTABLES=\$\{VINTAGE_EJECUTABLES:-\/usr\/local\/lib\/vintage\}$/m);assert.match(s,/^UNIDADES=\$\{VINTAGE_UNIDADES:-\/etc\/systemd\/system\}$/m);
 assert.equal([...s.matchAll(/find \. -name 'vintage-\*'/g)].length,2,'de /etc/systemd/system sólo mira lo que se llama vintage-*');
 assert.equal([...s.matchAll(/^\s*(if ! )?bash servidor\/instalar\.sh/gm)].length,1,'instalar.sh corre una vez por revisión; la reposición no lo usa');
 // Los mismos lugares donde instala el instalador de verdad.
 const i=leer('servidor/instalar.sh');assert.match(i,/install -m 755 "\$AQUI\/correr-sbs\.sh" \/usr\/local\/lib\/vintage\/correr-sbs\.sh/);assert.match(i,/install -m 644 "\$AQUI"\/systemd\/\*\.service "\$AQUI"\/systemd\/\*\.timer \/etc\/systemd\/system\//);
});
