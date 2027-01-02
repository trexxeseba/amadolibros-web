// Autonomía del servidor, parte A: ¿vuelve solo después de un reinicio?
// Lee las unidades de servidor/systemd y los guiones tal como están, y corre los guiones reales contra repositorios de
// mentira cortándolos a la mitad (SIGKILL a todo el grupo: lo mismo que un reinicio o que systemd al vencer el tiempo).
// Todo local y ficticio: no hay systemd, ni servidor, ni base, ni Mercado Libre. Lo que sólo se puede ver en la máquina
// de verdad (que systemd dispare cada horario al arrancar) queda para servidor/prueba-autonomia.sh tras-reinicio.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {SERVIDOR,leer,lineas,hasta,lanzar,mundoVersion,mundoSbs} from './helpers/servidor-autonomia.js';
import {esquema,tomarCandado,CANDADO_MS} from '../../scripts/vintage-cloud/corridas.mjs';
import {createKey,TABLE as CLAVES,TTL_MS} from '../../scripts/vintage-cloud/key.mjs';

const UNIDADES=fs.readdirSync(path.join(SERVIDOR,'systemd')).sort();
const RELOJES=UNIDADES.filter(f=>f.endsWith('.timer')),SERVICIOS=UNIDADES.filter(f=>f.endsWith('.service'));
const unidad=f=>leer('servidor/systemd/'+f);
// Valores de una clave en una unidad, sin comentarios.
const valores=(f,clave)=>unidad(f).split('\n').filter(l=>l.startsWith(clave+'=')).map(l=>l.slice(clave.length+1));

// ───────────── Los horarios quedan habilitados y disparan solos después de arrancar ─────────────

test('cada horario se instala en timers.target y tiene su servicio: habilitado, vuelve solo con el arranque',()=>{
 assert.deepEqual(RELOJES,['vintage-estreno.timer','vintage-medidas.timer','vintage-sbs-fechas.timer','vintage-sbs.timer','vintage-version.timer','vintage-vigia.timer'],'si aparece un horario nuevo, sumarlo a estas pruebas');
 for(const f of RELOJES){
  assert.deepEqual(valores(f,'WantedBy'),['timers.target'],f+': sin WantedBy=timers.target, "enable" no lo deja para el arranque');
  assert.ok(SERVICIOS.includes(f.replace('.timer','.service')),f+' no tiene servicio');
  assert.deepEqual(valores(f,'Unit'),[],f+': dispara el servicio de su mismo nombre');
 }
});

test('a cada horario alguien le hace "systemctl enable": ninguno depende de que lo arranquen a mano',()=>{
 // Quién habilita cada uno. "enable" es lo que sobrevive al reinicio; "start" o "--now" solos, no.
 const quien={'vintage-estreno.timer':'servidor/instalar.sh','vintage-medidas.timer':'servidor/instalar.sh','vintage-version.timer':'servidor/arranque.yml',
  'vintage-sbs.timer':'servidor/estrenar-sbs.sh','vintage-sbs-fechas.timer':'servidor/estrenar-sbs.sh','vintage-vigia.timer':'servidor/estrenar-sbs.sh'};
 assert.deepEqual(Object.keys(quien).sort(),RELOJES);
 for(const [reloj,guion] of Object.entries(quien)){
  // estrenar-sbs.sh nombra sus dos horarios con RELOJES=(...): se reemplaza para leerlo como queda al correr.
  let texto=leer(guion);const lista=texto.match(/^RELOJES=\(([^)]*)\)$/m)?.[1];if(lista)texto=texto.replaceAll('"${RELOJES[@]}"',lista);
  // y los habilita con encender PERMISO HORARIO...: cada llamada se lee como el "systemctl enable" que esa función corre.
  if(/^encender\(\) \{[^]*?systemctl enable --now "\$@"[^]*?^\}/m.test(texto))texto=texto.replace(/\bencender [a-z]+ (vintage-[^;\n]*)/g,'systemctl enable --now $1');
  const habilita=texto.split('\n').filter(l=>!/^\s*#/.test(l)).some(l=>/systemctl,? ?\[?.*\benable\b/.test(l.replaceAll(',',' '))&&!/\bdisable\b/.test(l)&&l.includes(reloj));
  assert.ok(habilita,`${guion} tiene que habilitar ${reloj}`);
 }
 // OJO (queda anotado en el PR): a vintage-version.timer lo habilita sólo arranque.yml, que corre una única vez, al crear
 // el servidor. instalar.sh no lo vuelve a habilitar: si alguien lo deshabilita, o el servidor se arma a mano sin
 // arranque.yml, deja de recibir versiones y nada lo repone. Esta prueba no puede ver si en el servidor real está habilitado.
 assert.doesNotMatch(leer('servidor/instalar.sh'),/enable[^\n]*vintage-version/,'hoy instalar.sh no lo habilita; si cambia, actualizar esta nota');
});

test('después de arrancar, cada horario dispara sin depender de una corrida anterior',()=>{
 for(const f of RELOJES){
  const claves=unidad(f).split('\n').map(l=>l.match(/^(On\w+)=/)?.[1]).filter(Boolean);
  // OnUnitActiveSec y OnUnitInactiveSec cuentan desde la corrida anterior: recién arrancado no hay ninguna.
  assert.ok(claves.some(c=>['OnBootSec','OnStartupSec','OnActiveSec','OnCalendar'].includes(c)),f+': sólo cuenta desde la corrida anterior ('+claves+')');
 }
 // Con hora de reloj, lo que se perdió con la máquina apagada se recupera con Persistent. El vigía lo tiene.
 const deReloj=RELOJES.filter(f=>valores(f,'OnCalendar').length);
 assert.deepEqual(valores('vintage-vigia.timer','Persistent'),['true']);
 // Los otros dos no lo necesitan: la medida sale cada 5 minutos, y las fechas tienen siete turnos por noche (una hora entre uno
 // y otro), sólo lecturas. Si se suma un horario de reloj nuevo, decidir acá si necesita Persistent.
 assert.deepEqual(deReloj.filter(f=>!valores(f,'Persistent').length),['vintage-medidas.timer','vintage-sbs-fechas.timer']);
 assert.deepEqual(valores('vintage-medidas.timer','OnCalendar'),['*:2/5']);assert.deepEqual(valores('vintage-sbs-fechas.timer','OnCalendar'),['*-*-* 04..10:07:00 UTC']);
});

test('lo que dice qué está encendido y qué versión hay vive en el disco, no en la memoria ni en /run',()=>{
 const condiciones=SERVICIOS.flatMap(f=>valores(f,'ConditionPathExists'));
 assert.deepEqual([...new Set(condiciones)].sort(),['/etc/vintage/librerias-encendido','/etc/vintage/sbs-encendido','/etc/vintage/vigia-encendido']);
 const estreno=leer('servidor/estrenar-sbs.sh');
 assert.match(estreno,/^ETC=\$\{VINTAGE_ETC:-\/etc\/vintage\}$/m);assert.match(estreno,/^MARCA=\$\{VINTAGE_VERSION_MARCA:-\/var\/lib\/vintage-version\/instalada\}$/m);assert.match(estreno,/^ESTADO=\$\{VINTAGE_ESTRENO:-\/var\/lib\/vintage-version\/estreno\}$/m);
 // Los candados de esta máquina son flock: los tiene el proceso, no el archivo. Reinicio o muerte del proceso los sueltan.
 assert.match(leer('servidor/seguir-version.sh'),/^exec 9>"\$\{VINTAGE_VERSION_LOCK:-\/run\/vintage-version\.lock\}"\nflock -n 9 \|\| exit 0$/m);
 assert.match(leer('servidor/correr-sbs.sh'),/^exec 9>"\$BASE\/corrida\.lock"$/m);
 for(const g of ['servidor/seguir-version.sh','servidor/correr-sbs.sh','servidor/estrenar-sbs.sh'])assert.doesNotMatch(leer(g),/mkdir [^\n]*\.lock|\.pid\b|ln -s [^\n]*lock/,g+': ningún candado hecho con un archivo o carpeta, que quedaría puesto tras un corte');
});

test('el lector de librerías vuelve solo: habilitado en multi-user.target y systemd lo relanza si se cae',()=>{
 const s='vintage-librerias.service';
 assert.deepEqual(valores(s,'WantedBy'),['multi-user.target']);assert.deepEqual(valores(s,'Restart'),['always']);
 assert.match(leer('servidor/cargar-llave.sh'),/systemctl enable vintage-librerias\.service/);
 // El avance y los turnos de cada tienda están en la base y salen del reloj: functions/__tests__/librerias-servidor.test.js
 // ("un reinicio retoma la misma vuelta y nunca arranca una de más") lo prueba con el lector real.
});

// ───────────── Ningún servicio necesita a GitHub para arrancar ─────────────

test('las unidades arrancan con lo que hay en el disco: sin pasos previos, sin exigir red y sin nombrar a GitHub',()=>{
 for(const f of UNIDADES){
  const u=unidad(f).split('\n').filter(l=>!l.startsWith('#')).join('\n');
  assert.doesNotMatch(u,/github|git /i,f+' nombra a GitHub o a git');
  assert.doesNotMatch(u,/^(ExecStartPre|ExecCondition|Requires|Requisite|BindsTo|PartOf|OnFailure)=/m,f+': un paso o una dependencia que puede impedir el arranque');
  // Espera la red si está por llegar (Wants + After), pero no la exige: sin red arranca igual.
  for(const v of [...valores(f,'Wants'),...valores(f,'After')])assert.equal(v,'network-online.target',f);
 }
 for(const f of SERVICIOS){
  const [arranque]=valores(f,'ExecStart');
  assert.match(arranque,/^(\/usr\/local\/lib\/vintage\/[a-z-]+\.sh( [a-z]+)?|\/usr\/local\/bin\/node scripts\/[a-z-]+\/[a-z-]+\.mjs( [a-z]+)?)$/,f+': arranca un programa que ya está instalado en la máquina');
  if(arranque.includes('node '))assert.deepEqual(valores(f,'WorkingDirectory'),['/opt/amadolibros-web'],f);
  // Lo que corre una vez y termina tiene tiempo máximo, y al vencer systemd corta el grupo entero (KillMode por defecto):
  // no queda un hijo vivo con el candado en la mano.
  if(valores(f,'Type').includes('oneshot'))assert.equal(valores(f,'TimeoutStartSec').length,1,f+' sin tiempo máximo');
  assert.deepEqual(valores(f,'KillMode'),[],f);
 }
});

test('de los guiones que lanza systemd, sólo dos le piden algo a GitHub, y el publicador siempre con tiempo máximo',()=>{
 const pedidos=g=>leer(g).split('\n').map((l,i)=>[i+1,l]).filter(([,l])=>!/^\s*#/.test(l)&&/\b(git|traer) (-[^ ]+ )*(fetch|clone|ls-remote|pull|push)\b|curl[^\n]*github/.test(l));
 assert.deepEqual(pedidos('servidor/estrenar-sbs.sh'),[],'el estreno no le pide nada a GitHub');
 // seguir-version.sh: su trabajo es ése. Pide una sola vez, la versión aprobada, antes de tocar nada y después de cerrar lo
 // pendiente (que va sin red). Con la llave de sólo lectura el pedido tiene tres formas (con llave, sin ella si la llave falla,
 // y sin llave), todas dentro de traer_aprobada; la prueba de la llave (ls-remote) está en servidor/lectura-repo.sh.
 const v=pedidos('servidor/seguir-version.sh'),g=leer('servidor/seguir-version.sh'),desde=g.indexOf('\ntraer_aprobada() {'),fin=g.indexOf('\n}\n',desde);
 assert.ok(desde>0&&fin>desde);assert.equal(v.length,3);
 for(const [n,l] of v){assert.match(l,/git fetch -q --depth=1 origin "\$RAMA"( \|\| rc=\$\?)?(; then)?$/);const pos=g.split('\n').slice(0,n-1).join('\n').length;assert.ok(pos>desde&&pos<fin,`seguir-version.sh:${n} pide fuera de traer_aprobada`);}
 assert.equal(g.match(/^traer_aprobada$/gm).length,1,'se trae una sola vez');assert.ok(g.indexOf('\ntraer_aprobada\n')>g.indexOf('\n# 2. ¿Hay versión nueva?'),'y después de cerrar lo pendiente');
 assert.match(g.slice(desde,fin),/timeout -k 5 "\$\{VINTAGE_VERSION_ESPERA:-180\}" git fetch/,'con la llave, el pedido tiene tiempo máximo');
 const ayuda=pedidos('servidor/lectura-repo.sh');assert.equal(ayuda.length,1);assert.match(ayuda[0][1],/timeout -k 5 "\$\{VINTAGE_LECTURA_ESPERA:-45\}" git ls-remote/,'y la prueba de la llave también');
 // correr-sbs.sh: todo pedido pasa por traer(), que corta a los $VINTAGE_GIT_ESPERA segundos (90 si no se dice otra cosa).
 const s=leer('servidor/correr-sbs.sh');assert.match(s,/^ESPERA_GIT=\$\{VINTAGE_GIT_ESPERA:-90\}$/m);assert.match(s,/^traer\(\) \{ elegir_una_vez; timeout -k 5 "\$ESPERA_GIT" git "\$@"; \}$/m);
 for(const [n,l] of pedidos('servidor/correr-sbs.sh'))assert.match(l,/\btraer (fetch|clone)\b/,`correr-sbs.sh:${n} le pide a GitHub sin tiempo máximo`);
});

// ───────────── Una corrida cortada a la mitad no bloquea la siguiente ─────────────

test('seguir-version cortado en medio de la instalación: la revisión siguiente no queda trabada y termina de instalar',async t=>{
 const m=mundoVersion(t);assert.equal(m.correr().rc,0);const v0=m.cabeza(),v1=m.aprobar();
 const c=m.empezar({INSTALAR_CUELGA:'1'});await hasta(()=>m.pasos().length===2);
 assert.equal((await c.cortar()).senal,'SIGKILL');
 // Así queda la máquina tras el corte: código nuevo en el disco, pero la versión anotada sigue siendo la anterior.
 assert.deepEqual([m.cabeza(),m.instalada()],[v1,v0]);
 assert.ok(fs.existsSync(m.p('version.lock')),'el archivo del candado queda, pero nadie lo tiene');
 const r=m.correr();assert.equal(r.rc,0,r.salida);assert.deepEqual([m.cabeza(),m.instalada()],[v1,v1]);
 assert.deepEqual(m.pasos().map(x=>x.split(' ')[1]),[v0,v1,v1],'la instalación cortada se repite entera');
 assert.equal(m.prog.systemctl().at(-1),'try-restart vintage-librerias.service');
});

test('si la instalación cortada después falla, vuelve a la última versión que quedó instalada, no a la que estaba a medias',async t=>{
 const m=mundoVersion(t);assert.equal(m.correr().rc,0);const v0=m.cabeza(),v1=m.aprobar();
 const c=m.empezar({INSTALAR_CUELGA:'1'});await hasta(()=>m.pasos().length===2);await c.cortar();
 const r=m.correr({INSTALAR_RC:'1'});assert.equal(r.rc,1);assert.match(r.salida,/La instalación falló/);
 assert.equal(m.instalada(),v0,'la versión anotada no cambia');
 assert.equal(m.cabeza(),v0,'el código vuelve a la versión instalada (antes del arreglo quedaba en la nueva, sin instalar: "volver a la anterior" era volver a sí misma)');
 // Y cuando la instalación anda, avanza.
 assert.equal(m.correr().rc,0);assert.deepEqual([m.cabeza(),m.instalada()],[v1,v1]);
});

test('la versión anotada a medio escribir (vacía o cortada) se repara sola, y mientras tanto el publicador no corre a ciegas',t=>{
 const m=mundoVersion(t);assert.equal(m.correr().rc,0);const v0=m.cabeza();
 for(const roto of ['',v0.slice(0,17)]){
  fs.writeFileSync(m.marca,roto);
  // Con GitHub caído no se puede reparar: falla sin tocar nada...
  assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);assert.equal(fs.readFileSync(m.marca,'utf8'),roto);
  // ...y el publicador, que lee esa misma anotación, no corre: ni publica ni cuida el token hasta que GitHub vuelva.
  const s=mundoSbs(t);fs.writeFileSync(s.marca,roto);const r=s.correr('publicar');assert.equal(r.rc,1);assert.match(r.salida,/no tiene anotada una versión aprobada/);assert.deepEqual(r.pasos,[]);
  // Con GitHub de vuelta, la revisión siguiente reinstala y la anota bien.
  const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.equal(m.instalada(),v0);
 }
});

test('un candado de git que quedó de un corte (index.lock, shallow.lock) no traba al servidor para siempre',t=>{
 // git deja estos archivos mientras escribe. Un corte de luz o un SIGKILL en ese instante los deja puestos y git no los
 // saca solo: todo fetch o checkout posterior falla con "File exists" hasta que alguien los borre a mano.
 for(const candado of ['index.lock','shallow.lock']){
  const m=mundoVersion(t);assert.equal(m.correr().rc,0);const v1=m.aprobar();
  fs.writeFileSync(path.join(m.repo,'.git',candado),'');
  const r=m.correr();assert.equal(r.rc,0,`seguir-version con ${candado} viejo: ${r.salida}`);assert.deepEqual([m.cabeza(),m.instalada()],[v1,v1]);
  // El publicador, igual, en su propia copia: con shallow.lock viejo no podía leer la lista de Hermes y no publicaba más.
  const s=mundoSbs(t);assert.equal(s.correr().rc,0);
  fs.writeFileSync(path.join(s.base,'repo/.git',candado),'');
  const p=s.correr();assert.equal(p.rc,0,`correr-sbs con ${candado} viejo: ${p.salida}`);assert.equal(p.pasos[0],'run publicar true');
 }
});

test('la subida de SBS cortada a la mitad: la siguiente corre, publica y no deja restos de la cortada en el disco',async t=>{
 const m=mundoSbs(t),c=m.empezar('publicar',{RUN_CUELGA:'1'});await hasta(()=>m.pasos().includes('run publicar true'));
 assert.equal((await c.cortar()).senal,'SIGKILL');
 // Lo que deja un corte: el archivo del candado (sin dueño), la carpeta temporal de esa corrida y la conexión en el disco.
 assert.ok(fs.existsSync(path.join(m.base,'corrida.lock')));assert.equal(m.sobras().length,1);assert.ok(fs.existsSync(path.join(m.base,'motor/connection.json')));
 assert.ok(!m.pasos().includes('borrar'),'la limpieza de salida no llegó a correr');
 const r=m.correr();assert.equal(r.rc,0,r.salida);assert.doesNotMatch(r.salida,/corrida en curso/);
 assert.deepEqual(r.pasos,['run publicar true','aviso false','estado sbs_lista_hermes leida','borrar']);
 assert.deepEqual(m.sobras(),[],'la carpeta temporal de la corrida cortada (lista de Hermes, reporte y, por un instante, la clave de un uso) no queda acumulándose');
 assert.deepEqual(fs.readdirSync(path.join(m.base,'motor')),['publisher.sqlite'],'la conexión que quedó del corte se borra al terminar la corrida siguiente');
});

test('si del corte queda vivo un proceso con el candado, la subida siguiente se saltea sin romper nada (systemd no deja que pase)',async t=>{
 // Fuera de systemd puede pasar: muere el guion y queda un hijo. Con systemd no: al cortar mata el grupo entero.
 const m=mundoSbs(t);fs.mkdirSync(m.base,{recursive:true});
 const dueno=lanzar(['-c','exec 9>"$1"; flock 9; sleep 600','-',path.join(m.base,'corrida.lock')],{PATH:process.env.PATH});t.after(()=>dueno.cortar());
 await hasta(()=>spawnSync('flock',['-n',path.join(m.base,'corrida.lock'),'true']).status===1);
 // La subida espera su turno (45 minutos en el servidor; acá, un segundo) y después se va sin correr: sale con 75 (ocupado),
 // que systemd muestra distinto de una subida que corrió. No rompe nada ni deja restos.
 const r=m.correr('publicar',{VINTAGE_ESPERA_CANDADO:'1'});assert.equal(r.rc,75);assert.match(r.salida,/Sigue habiendo una corrida en curso: no se lanza otra/);assert.deepEqual(r.pasos,[]);
 await dueno.cortar();const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.equal(ok.pasos[0],'run publicar true');
});

// El estreno (estrenar-sbs.sh) con systemd y publicador de mentira, como servidor-estreno.test.js. Con CORTE puesto, el paso
// pedido se queda a mitad para poder cortarlo.
function mundoEstreno(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autonomia-estreno-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=(...x)=>path.join(dir,...x),V='a'.repeat(40);for(const d of ['bin','etc','repo/servidor'])fs.mkdirSync(p(d),{recursive:true});
 const programa=(f,x)=>fs.writeFileSync(f,'#!/bin/bash\n'+x,{mode:0o755});
 programa(p('bin/git'),`cat "${p('head')}"`);programa(p('bin/systemctl'),`echo "$*" >> "${p('systemctl')}"`);
 programa(p('bin/systemd-run'),`while [[ "$1" == -* ]]; do if [ "$1" = -p ]; then shift 2; else shift; fi; done\nif [[ "$1" == */node ]]; then echo "$4=$5" >> "${p('estados')}"; elif [[ "$1" == */env ]]; then echo vigia >> "${p('pasos')}"; [ "\${CORTE:-}" != vigia ] || sleep 600; else "$@"; fi`);
 programa(p('correr'),`echo "$1" >> "${p('pasos')}"\n[ "\${CORTE:-}" != "$1" ] || sleep 600\necho '{"estado":"'$([ "$1" = keepalive ] && echo token_vigente || echo prueba_lista)'","error":null}'`);
 const version=(v,lista)=>{fs.writeFileSync(p('head'),v+'\n');fs.writeFileSync(p('instalada'),v+'\n');fs.writeFileSync(p('repo/servidor/encendidos'),lista+'\n');};
 const env=extra=>({PATH:p('bin')+':'+process.env.PATH,VINTAGE_REPO_SERVIDOR:p('repo'),VINTAGE_VERSION_MARCA:p('instalada'),VINTAGE_ETC:p('etc'),VINTAGE_ESTRENO:p('estreno'),VINTAGE_CORRER:p('correr'),VINTAGE_VERSION_LOCK:p('version.lock'),...extra});
 const SCRIPT=path.join(SERVIDOR,'estrenar-sbs.sh');
 const correr=()=>{for(const f of ['pasos','systemctl','estados'])fs.rmSync(p(f),{force:true});const r=spawnSync('bash',[SCRIPT],{encoding:'utf8',env:env()});assert.equal(r.status,0,r.stderr);return {pasos:lineas(p('pasos')),systemctl:lineas(p('systemctl'))};};
 const cortarEn=async paso=>{fs.rmSync(p('pasos'),{force:true});const c=lanzar([SCRIPT],env({CORTE:paso}));await hasta(()=>lineas(p('pasos')).includes(paso));await c.cortar();};
 return {p,V,version,correr,cortarEn,encendido:x=>fs.existsSync(p('etc',x+'-encendido'))};
}

test('el estreno cortado a la mitad no apaga ni desarma nada de lo que ya estaba encendido',async t=>{
 const m=mundoEstreno(t);m.version(m.V,'sbs\nvigia');m.correr();assert.deepEqual([m.encendido('sbs'),m.encendido('vigia')],[true,true]);
 // Versión nueva, y el reinicio llega en medio de su comprobación.
 m.version('b'.repeat(40),'sbs\nvigia');await m.cortarEn('keepalive');
 const r=m.correr();assert.deepEqual([m.encendido('sbs'),m.encendido('vigia')],[true,true]);
 assert.ok(!r.systemctl.some(x=>x.startsWith('disable')),'ningún horario se deshabilita');
 // La comprobación cortada no es una falla: se repite una vez, sin tocar lo encendido, y como sale bien no se vuelve a correr.
 assert.deepEqual(r.pasos,['keepalive']);assert.deepEqual(m.correr().pasos,[]);
 // Y con la instalación a medias (versión anotada distinta del código, o vacía) el estreno espera sin tocar nada.
 fs.writeFileSync(m.p('instalada'),'');assert.deepEqual(m.correr(),{pasos:[],systemctl:[]});
});

// Un reinicio en medio de un paso no cuenta como falla (#1264): el horario lo repite y lo que estaba por encenderse se enciende
// con la misma versión. Antes quedaba apagado hasta que llegara otra.
test('un reinicio en medio del primer estreno no deja el encendido esperando a la próxima versión aprobada',async t=>{
 for(const paso of ['vigia','keepalive','prueba']){
  const m=mundoEstreno(t);m.version(m.V,'sbs\nvigia');await m.cortarEn(paso);
  for(let i=0;i<3;i++)m.correr();// tres vueltas más del horario, misma versión
  assert.deepEqual([m.encendido('vigia'),m.encendido('sbs')],[true,true],`cortado en ${paso}: vigía ${m.encendido('vigia')?'encendido':'APAGADO'}, SBS ${m.encendido('sbs')?'encendido':'APAGADO'}`);
 }
});

// ───────────── Candados fuera de la máquina (base): vencen solos ─────────────

test('el candado de la subida en la base y la clave de un uso vencen solos si la corrida muere',async()=>{
 const db=new DatabaseSync(':memory:'),q=async(sql,p=[])=>db.prepare(sql).all(...p),ahora=1e12;await esquema(q);
 assert.equal(await tomarCandado(q,'corrida-que-muere',ahora),true);
 assert.equal(await tomarCandado(q,'la-siguiente',ahora+CANDADO_MS-1),false,'mientras no venció, nadie más publica');
 assert.equal(await tomarCandado(q,'la-siguiente',ahora+CANDADO_MS),true,'a los 10 minutos queda libre sin que nadie lo suelte');
 assert.ok(CANDADO_MS<=60*60000,'vence antes de la subida siguiente (una por hora)');
 // La clave de corrida que no se llegó a borrar: vence a las 4 horas y la limpia la corrida siguiente al crear la suya.
 await createKey(q,ahora);await createKey(q,ahora+TTL_MS);
 assert.equal((await q(`SELECT COUNT(*) n FROM ${CLAVES}`))[0].n,1);
});
