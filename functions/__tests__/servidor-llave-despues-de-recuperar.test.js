// seguir-version.sh con la llave de sólo lectura cargada y una vuelta atrás pendiente: la recuperación local va entera
// ANTES de cualquier pedido a la red, incluida la prueba de la llave (git ls-remote por SSH). Y si la recuperación queda
// incompleta, no hay ningún pedido. Dobles de helpers/servidor-autonomia.js más un git y un ssh que anotan cada pedido de
// red junto con cómo estaba la máquina en ese instante. Carpeta temporal: ni systemd, ni servidor, ni GitHub.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {leer,hasta,lineas,mundoVersion} from './helpers/servidor-autonomia.js';

const RESPALDO='var/antes-de-instalar';
const V0={'servidor/correr-sbs.sh':'echo subida v0\n','servidor/lectura-repo.sh':leer('servidor/lectura-repo.sh'),'servidor/github-known-hosts':leer('servidor/github-known-hosts'),
 'servidor/systemd/vintage-sbs.service':'[Service]\nExecStart=/usr/local/lib/vintage/correr-sbs.sh\n','servidor/systemd/vintage-sbs.timer':'[Timer]\nOnUnitActiveSec=60min\n'};
const V1={'servidor/correr-sbs.sh':'echo subida v1 con cambios\n','servidor/guion-nuevo.sh':'echo no existia\n',
 'servidor/systemd/vintage-nuevo.service':'[Service]\nExecStart=/usr/local/lib/vintage/guion-nuevo.sh\n','servidor/systemd/vintage-nuevo.timer':'[Timer]\nOnCalendar=*:0/10\n'};

// El servidor con la versión 0 instalada y la llave cargada (ficticia). Cada pedido de red, de git o de ssh, deja una línea:
// quién pidió, si la copia de la instalación seguía ahí, en qué commit estaba el código, qué horarios había habilitados y qué
// se había anotado en la base hasta ese momento.
function conLlave(t){
 const m=mundoVersion(t),red=m.p('red'),bin=m.p('antes-en-el-path');fs.mkdirSync(bin);
 const foto=`"$( [ -e "${m.p(RESPALDO)}" ] && echo copia_presente || echo sin_copia ) $(cd "${m.repo}" && "${m.prog.bin}/git" rev-parse HEAD) [$(ls "${m.p('etc-systemd-system/timers.target.wants')}" 2>/dev/null | tr '\\n' ' ')] [$(cat "${m.prog.bin}/estados" 2>/dev/null | tr '\\n' ';')]"`;
 fs.writeFileSync(bin+'/git',`#!/usr/bin/env bash
orden=;saltar=
for a in "$@"; do
  if [ -n "$saltar" ]; then saltar=; continue; fi
  case "$a" in -c|-C) saltar=1;; -*) ;; *) orden=$a; break;; esac
done
case "$orden" in fetch|clone|ls-remote|pull|push) echo "git-$orden" ${foto} >> "${red}"; echo $$ >> "${red}.procesos";; esac
exec "${m.prog.bin}/git" "$@"
`,{mode:0o755});
 // "GitHub por SSH": sirve el repositorio de mentira. Con SSH_DOBLE=cuelga no contesta.
 fs.writeFileSync(bin+'/ssh',`#!/usr/bin/env bash
echo "ssh" ${foto} >> "${red}"; echo $$ >> "${red}.procesos"
[ "\${SSH_DOBLE:-}" != cuelga ] || exec sleep 600
exec "${m.prog.bin}/git" upload-pack "${m.origen}"
`,{mode:0o755});
 fs.mkdirSync(m.p('etc-vintage/repo-lectura'),{recursive:true});fs.writeFileSync(m.p('etc-vintage/repo-lectura/llave'),'LLAVE-FICTICIA-DE-PRUEBA\n');
 const extra=x=>({PATH:bin+':'+m.prog.PATH,VINTAGE_REPO_SSH:'git@github.com:trexxeseba/amadolibros-web.git',...x});
 const pedidos=()=>lineas(red),olvidar=()=>{m.prog.olvidar();fs.rmSync(red,{force:true});};
 // La versión 0 trae el ayudante de lectura: se instala (todavía sin él en la máquina) y la revisión siguiente ya lee con la llave.
 m.aprobar(V0);const r=m.correr(extra());assert.equal(r.rc,0,r.salida);olvidar();assert.equal(m.correr(extra()).rc,0);
 assert.equal(fs.readFileSync(m.p('var/lectura'),'utf8'),'con_credencial\n','el servidor lee con la llave');
 assert.deepEqual(pedidos().map(l=>l.split(' ')[0]),['git-ls-remote','ssh','git-fetch','ssh'],'con la llave: la prueba y la bajada, las dos por SSH');
 const antes=m.instalado(),v0=m.cabeza();olvidar();
 // La instalación de la versión 1 cortada (SIGKILL al grupo) después de copiar todo y habilitar su horario nuevo.
 const cortarInstalando=async()=>{const c=m.empezar(extra({INSTALAR_CUELGA:'1'}));await hasta(()=>m.instalado().activos.includes('vintage-nuevo.timer'));assert.equal((await c.cortar()).senal,'SIGKILL');olvidar();};
 // Lo que quedó esperando a un GitHub que no contesta: fuera de systemd (que corta el grupo entero) hay que terminarlo a mano.
 const soltar=()=>{for(const pid of lineas(red+'.procesos'))try{process.kill(Number(pid),'SIGKILL');}catch{}fs.rmSync(red+'.procesos',{force:true});};t.after(soltar);
 return {m,antes,v0,extra,pedidos,olvidar,cortarInstalando,soltar};
}
const repuesto=(v0,v1)=>`sin_copia ${v0} [vintage-sbs.timer ] [version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)};]`;

test('vuelta atrás pendiente y llave cargada: la recuperación termina completa antes del primer pedido de red, que es la prueba de la llave',async t=>{
 const {m,antes,v0,extra,pedidos,cortarInstalando}=conLlave(t),v1=m.aprobar(V1);await cortarInstalando();
 assert.deepEqual([m.instalada(),m.cabeza(),m.instalado().habilitados],[v0,v1,['vintage-nuevo.timer','vintage-sbs.timer']],'así queda la máquina tras el corte');
 assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente')));
 // GitHub anda y acepta la llave. La revisión siguiente: primero repone, después pide.
 const r=m.correr(extra());assert.equal(r.rc,0,r.salida);
 const red=pedidos();assert.deepEqual(red.map(l=>l.split(' ')[0]),['git-ls-remote','ssh','git-fetch','ssh']);
 // En el instante de cada pedido, la máquina ya estaba como antes de la instalación cortada, sin copia pendiente y con el aviso anotado.
 assert.equal(red[0],'git-ls-remote '+repuesto(v0,v1),'la prueba de la llave ve la máquina ya repuesta');
 for(const l of red.slice(0,3))assert.equal(l.split(' ').slice(1).join(' '),repuesto(v0,v1),l);
 assert.match(r.salida,/Quedaba una instalación sin terminar: se repusieron/);
 // Y después, con la red, vuelve a instalar la versión 1 desde cero.
 assert.deepEqual([m.instalada(),m.cabeza()],[v1,v1]);assert.notDeepEqual(m.instalado(),antes);
});

for(const [nombre,colgado] of [['ssh no contesta',{SSH_DOBLE:'cuelga'}],['git no contesta',{GIT_DOBLE:'cuelga'}]])
test('lo mismo con GitHub colgado ('+nombre+'): la recuperación ya terminó cuando sale el primer pedido',async t=>{
 const {m,antes,v0,extra,pedidos,cortarInstalando,soltar}=conLlave(t),v1=m.aprobar(V1);await cortarInstalando();
 const c=m.empezar(extra({...colgado,VINTAGE_LECTURA_ESPERA:'600',VINTAGE_VERSION_ESPERA:'600'}));t.after(()=>c.cortar());
 await hasta(()=>pedidos().length>0);
 // El primer pedido salió y nadie contesta. La recuperación no lo esperó: ya está hecha y comprobada.
 assert.equal(pedidos()[0],'git-ls-remote '+repuesto(v0,v1));
 const comprobar=()=>{assert.deepEqual(m.instalado(),antes);assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);};
 comprobar();assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);
 // Sigue esperando a GitHub un rato más: no cambia nada. Cortada ahí (como hace systemd al vencer su tiempo), la máquina
 // queda en la versión buena y sin nada pendiente.
 await new Promise(r=>setTimeout(r,500));comprobar();
 const fin=c.cortar();soltar();assert.equal((await fin).senal,'SIGKILL');comprobar();
});

test('si la vuelta atrás queda incompleta no hay ningún pedido de red: ni la prueba de la llave, ni con GitHub andando ni colgado',async t=>{
 const {m,v0,extra,pedidos,olvidar,cortarInstalando}=conLlave(t),v1=m.aprobar(V1);await cortarInstalando();
 for(const red of [{},{SSH_DOBLE:'cuelga'},{GIT_DOBLE:'cuelga'},{GIT_DOBLE:'falla'}]){
  olvidar();const antes=Date.now(),r=m.correr(extra({...red,SYSTEMCTL_FALLA:'disable'}));
  assert.equal(r.rc,1,r.salida);assert.match(r.salida,/NO se pudo completar la vuelta atrás/);
  assert.deepEqual(pedidos(),[],'ningún pedido de git ni de ssh: '+JSON.stringify(red));assert.deepEqual(m.prog.pedidos(),[]);
  // Los dobles colgados esperan 600 segundos: terminar en menos de 30 alcanza para saber que no esperó a nadie, aun con la máquina cargada.
  const tardo=Date.now()-antes;assert.ok(tardo<30000,'y no espera a nadie: '+tardo+' ms');
  assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_incompleta ${v1.slice(0,7)}`]);
  assert.ok(fs.existsSync(m.p(RESPALDO,'pendiente'))&&fs.existsSync(m.p(RESPALDO,'completa')),'la copia y su pendiente quedan');
  assert.equal(m.instalada(),v0);assert.equal(fs.readFileSync(m.p('var/lectura'),'utf8'),'con_credencial\n','ni siquiera se toca el estado de lectura');
 }
 // Cuando systemd responde, la revisión siguiente termina la vuelta atrás y recién ahí pide.
 olvidar();const ok=m.correr(extra());assert.equal(ok.rc,0,ok.salida);
 assert.equal(pedidos()[0],'git-ls-remote '+repuesto(v0,v1));assert.deepEqual([m.instalada(),m.cabeza()],[v1,v1]);
});

test('en el guion, la llave se elige en un solo lugar y ese lugar está después de cerrar lo pendiente',()=>{
 const g=leer('servidor/seguir-version.sh'),pos=x=>{const i=g.indexOf(x);assert.ok(i>0,x);return i;};
 const pendiente=pos('\n# 1. Antes que nada, y sin red'),nueva=pos('\n# 2. ¿Hay versión nueva?'),llamada=pos('\ntraer_aprobada\n');
 assert.ok(pendiente<nueva&&nueva<llamada);
 const fuera=g.slice(0,nueva).split('\n').filter(l=>!/^\s*#/.test(l)&&/elegir_lectura|lectura-repo\.sh|ls-remote|git fetch|git clone|\bssh\b|curl/.test(l));
 assert.deepEqual(fuera,[],'antes del paso 2 no hay nada que use la red ni la llave');
 assert.equal(g.match(/^traer_aprobada$/gm).length,1);
});
