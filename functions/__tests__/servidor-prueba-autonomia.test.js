// El guion del ensayo real (servidor/prueba-autonomia.sh) con cortafuegos, systemd y GitHub de mentira.
// Lo que importa acá es la seguridad del guion: que no haga nada sin la confirmación, que no corra solo, que no esté instalado
// en ningún lado y que saque el bloqueo SIEMPRE: al terminar, al interrumpirlo y aunque lo maten sin aviso.
// El ensayo de verdad no se corre desde las pruebas: los programas que toca (iptables, systemctl, git...) son dobles.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {RAIZ,SERVIDOR,leer,lineas,hasta} from './helpers/servidor-autonomia.js';

const GUION=path.join(SERVIDOR,'prueba-autonomia.sh'),FRASE='--confirmo-ensayo-en-este-servidor',V='a'.repeat(40);
const DORMIR=spawnSync('bash',['-c','command -v sleep'],{encoding:'utf8'}).stdout.trim();

function mundo(t){
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'ensayo-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 const p=(...x)=>path.join(d,...x),programa=(f,x)=>fs.writeFileSync(p('bin',f),'#!/bin/bash\nD='+JSON.stringify(d)+'\n'+x+'\n',{mode:0o755});
 for(const x of ['bin','etc','base'])fs.mkdirSync(p(x));
 programa('id','echo "${ID_DOBLE:-0}"');
 // Cortafuegos de mentira: anota cada orden y recuerda si la cadena existe y si está puesta en la salida.
 const cortafuegos=`n=$(basename "$0"); echo "$n $*" >> "$D/cortafuegos"; shift # -w
case "$1" in
 -S) [ -e "$D/$n.cadena" ];;
 -N) [ ! -e "$D/$n.cadena" ] && : > "$D/$n.cadena";;
 -A) echo "$4" >> "$D/$n.cadena";;
 -C) grep -qx -- "$4" "$D/$n.cadena" 2>/dev/null;;
 -I) : > "$D/$n.puesto";;
 -D) [ -e "$D/$n.puesto" ] && rm -f "$D/$n.puesto";;
 -F) [ -e "$D/$n.cadena" ] && : > "$D/$n.cadena";;
 -X) [ -e "$D/$n.cadena" ] && rm -f "$D/$n.cadena";;
esac`;
 programa('iptables',cortafuegos);programa('ip6tables',cortafuegos);
 programa('getent','if [ "$1" = ahostsv4 ]; then echo "192.0.2.10 STREAM github.com"; echo "192.0.2.10 DGRAM"; echo "192.0.2.11 STREAM api.github.com"; [ ! -e "$D/cambio" ] || echo "192.0.2.12 STREAM github.com"; else echo "2001:db8::1 STREAM github.com"; echo "::ffff:192.0.2.10 STREAM"; fi');
 // GitHub de mentira: contesta mientras el bloqueo no esté puesto (o siempre, si el bloqueo "no tiene efecto").
 const bloqueado='[ -e "$D/iptables.puesto" ] && [ -z "${GITHUB_IGUAL:-}" ]';
 programa('git',`case "$*" in *rev-parse*) cat "$D/head";; *ls-remote*) echo ls-remote >> "$D/sondas"; ! { ${bloqueado}; };; *) exit 1;; esac`);
 programa('curl',`! { ${bloqueado}; }`);
 // La espera de un minuto no espera (o lo que diga ESPERA_PASO); la del respaldo, de tres cifras o más, lo que diga ESPERA_RESPALDO.
 programa('sleep',`case "$1" in [0-9][0-9][0-9]*) exec ${DORMIR} "\${ESPERA_RESPALDO:-20}";; *) exec ${DORMIR} "\${ESPERA_PASO:-0}";; esac`);
 programa('systemctl',`echo "$*" >> "$D/systemctl"
case "$1" in
 show) case "$2 $4" in
   "vintage-version.service Result") if ${bloqueado}; then echo exit-code; else echo success; fi;;
   "vintage-vigia.service Result") echo "\${VIGIA_DOBLE:-success}";;
   *Result) echo success;; *ActiveState) echo active;; *) echo 0;; esac;;
 is-enabled) grep -qx "$2" "$D/habilitados" && echo enabled || { echo disabled; exit 1; };;
 is-active) grep -qx "$2" "$D/habilitados" && echo active || { echo inactive; exit 3; };;
esac`);
 programa('journalctl',`case "$*" in *"-b -u "*) echo corrió;; *vintage-sbs.service*) cat "$D/diario-sbs" 2>/dev/null;; *vintage-version.service*) cat "$D/diario-version" 2>/dev/null;; esac; true`);
 programa('ufw','echo "Status: active"');
 fs.writeFileSync(p('head'),V+'\n');fs.writeFileSync(p('instalada'),V+'\n');
 for(const x of ['sbs','vigia','librerias'])fs.writeFileSync(p('etc',x+'-encendido'),'');
 fs.writeFileSync(p('habilitados'),['vintage-version.timer','vintage-estreno.timer','vintage-medidas.timer','vintage-vigia.timer','vintage-sbs.timer','vintage-sbs-fechas.timer','vintage-librerias.service'].join('\n')+'\n');
 fs.writeFileSync(p('diario-sbs'),'No se pudo leer lo publicado por Hermes: no se publica nada en esta corrida. Sólo se cuida el token.\n{"estado":"token_vigente","error":null}\n');
 const env=extra=>({PATH:p('bin')+':'+process.env.PATH,HOME:d,VINTAGE_ETC:p('etc'),VINTAGE_VERSION_MARCA:p('instalada'),VINTAGE_REPO_SERVIDOR:p('repo'),VINTAGE_BASE:p('base'),...extra});
 const correr=(args,extra={})=>{const r=spawnSync('bash',[GUION,...args],{encoding:'utf8',env:env(extra),timeout:60000});return {rc:r.status,salida:r.stdout+r.stderr};};
 // En marcha, para interrumpirlo. matar(señal) le llega sólo al guion, como un "kill" desde otra sesión.
 const empezar=(args,extra={})=>{const h=spawn('bash',[GUION,...args],{env:env(extra),stdio:['ignore','pipe','pipe']});let salida='';h.stdout.on('data',x=>{salida+=x;});h.stderr.on('data',x=>{salida+=x;});
  const fin=new Promise(r=>h.on('close',(rc,senal)=>r({rc,senal,salida})));return {fin,matar:s=>{h.kill(s);return fin;}};};
 return {p,correr,empezar,cortafuegos:()=>lineas(p('cortafuegos')),systemctl:()=>lineas(p('systemctl')),
  bloqueado:()=>['iptables','ip6tables'].some(n=>fs.existsSync(p(n+'.puesto'))||fs.existsSync(p(n+'.cadena')))};
}
const cambios=l=>l.filter(x=>!/ -w -(S|C) /.test(x));

test('el ensayo no está instalado en ningún lado: ni servicio, ni horario, ni lo llama otro guion o workflow',()=>{
 const nombra=f=>/prueba-autonomia/.test(fs.readFileSync(f,'utf8'));
 const archivos=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?archivos(path.join(d,e.name)):[path.join(d,e.name)]);
 const quienes=[...archivos(SERVIDOR),...archivos(path.join(RAIZ,'.github/workflows'))].filter(f=>f!==GUION&&nombra(f)).map(f=>path.relative(RAIZ,f));
 assert.deepEqual(quienes,[],'nadie más nombra al guion del ensayo');
 assert.doesNotMatch(leer('servidor/instalar.sh'),/install [^\n]*\*\.sh/,'instalar.sh copia sus guiones uno por uno, y éste no');
 assert.ok(!(fs.statSync(GUION).mode&0o111),'no es ejecutable: se corre escribiendo "bash" delante');
});

test('el guion sólo mira y bloquea: no reinicia, no enciende ni apaga nada, no lee claves, no toca otras reglas del cortafuegos',()=>{
 const codigo=leer('servidor/prueba-autonomia.sh').split('\n').filter(l=>!/^\s*#/.test(l)).join('\n');
 assert.doesNotMatch(codigo,/\b(reboot|shutdown|poweroff|halt)\b/);
 assert.doesNotMatch(codigo,/systemctl (start|stop|restart|try-restart|reload|enable|disable|mask|kill|daemon-reload|reset-failed|isolate)\b/);
 assert.deepEqual([...new Set([...codigo.matchAll(/systemctl ([a-z-]+)/g)].map(m=>m[1]))].sort(),['is-active','is-enabled','list-timers','list-units','show']);
 // De la carpeta de las claves sólo mira si existen los archivos "-encendido": nunca abre un archivo de claves.
 assert.deepEqual([...new Set([...codigo.matchAll(/\$ETC\/[^\s\]]*/g)].map(m=>m[0]))],['$ETC/$1-encendido"']);
 assert.doesNotMatch(codigo,/\/etc\/vintage\/|TOKEN|PASSWORD|EnvironmentFile|\bsource\b|^\s*\. /m);
 assert.doesNotMatch(codigo,/ufw (allow|deny|reject|delete|disable|enable|reset|reload)|iptables-save|netfilter-persistent|\/etc\/hosts/,'no cambia el cortafuegos del servidor ni deja nada guardado en el disco');
 // Toda orden al cortafuegos nombra la cadena propia (o "$2" en el proceso de respaldo, que la recibe por argumento).
 for(const l of codigo.split('\n').filter(l=>/ip6?tables -w -|"\$t" -w -/.test(l)))assert.match(l,/"\$CADENA"|"\$2"/,l.trim());
 assert.doesNotMatch(codigo,/node |npm |wrangler|mercadolibre|d1\b/i,'no corre programas del repositorio ni habla con la base o Mercado Libre');
 assert.match(codigo,/^  trap al_salir EXIT$/m);assert.match(codigo,/^  trap '[^']*exit 130' INT TERM HUP$/m);
});

test('sin la frase de confirmación, con datos raros, sin ser root o lanzado por systemd: no hace nada',t=>{
 const m=mundo(t);
 for(const [args,rc,dice,extra] of [
  [[],2,/SE CORRE A MANO/],[['cualquiera',FRASE],2,/SE CORRE A MANO/],
  [['bloquear','30'],2,/Falta la frase de confirmación/],[['bloquear','30','--confirmo'],2,/Falta la frase/],[['tras-reinicio'],2,/Falta la frase/],
  [['bloquear',FRASE],2,/de 5 a 180/],[['bloquear','4',FRASE],2,/de 5 a 180/],[['bloquear','181',FRASE],2,/de 5 a 180/],[['bloquear','media-hora',FRASE],2,/de 5 a 180/],
  [['bloquear','30','romper',FRASE],2,/Modo desconocido/],[['bloquear','30','rechazar','y-algo-mas',FRASE],2,/Sobran argumentos/],
  [['bloquear','30',FRASE],1,/Correr como root/,{ID_DOBLE:'1000'}],
  [['bloquear','30',FRASE],1,/no corre como servicio ni con un horario/,{INVOCATION_ID:'abc123'}],
 ]){const r=m.correr(args,extra);assert.equal(r.rc,rc,args.join(' ')+': '+r.salida);assert.match(r.salida,dice);}
 assert.deepEqual(m.cortafuegos(),[],'el cortafuegos no recibió ni una orden');assert.deepEqual(m.systemctl(),[]);
});

test('ensayo completo: bloquea sólo a GitHub, comprueba que el bloqueo anda, evalúa y deja todo como estaba',t=>{
 const m=mundo(t),r=m.correr(['bloquear','5',FRASE]);
 assert.equal(r.rc,0,r.salida);assert.equal(m.bloqueado(),false,'no queda cadena ni regla');
 const o=cambios(m.cortafuegos());
 assert.deepEqual(o.slice(0,7),['iptables -w -N PRUEBA_AUTONOMIA','ip6tables -w -N PRUEBA_AUTONOMIA',
  'iptables -w -A PRUEBA_AUTONOMIA -d 192.0.2.10 -p tcp -j REJECT --reject-with tcp-reset','iptables -w -A PRUEBA_AUTONOMIA -d 192.0.2.11 -p tcp -j REJECT --reject-with tcp-reset',
  'ip6tables -w -A PRUEBA_AUTONOMIA -d 2001:db8::1 -p tcp -j REJECT --reject-with tcp-reset','iptables -w -I OUTPUT 1 -j PRUEBA_AUTONOMIA','ip6tables -w -I OUTPUT 1 -j PRUEBA_AUTONOMIA']);
 assert.ok(o.every(x=>x.includes('PRUEBA_AUTONOMIA')),'ninguna orden toca otra cadena');
 for(const dice of [/GitHub bloqueado/,/BIEN +la versión anotada no cambió/,/BIEN +el código instalado no cambió/,/BIEN +seguir-version no instaló ni volvió atrás/,/BIEN +la revisión de versión falla, como se espera sin GitHub/,
  /BIEN +las medidas siguen/,/BIEN +el lector de librerías sigue corriendo/,/BIEN +el vigía de denuncias sigue vigilando/,/BIEN +SBS no publicó sin la lista de Hermes/,/BIEN +SBS cuidó el token/,/BIEN +GitHub vuelve a contestar/,/BIEN +la revisión de versión volvió a andar sola/,/Ensayo sin fallas/,/Bloqueo retirado/])assert.match(r.salida,dice);
 assert.ok(m.systemctl().every(x=>/^show /.test(x)),'a systemd sólo le pregunta');
 // Con "colgar" la regla descarta en vez de rechazar; y si GitHub cambia de dirección a mitad del ensayo, la suma.
 const n=mundo(t);fs.writeFileSync(n.p('cambio'),'');const c=n.correr(['bloquear','5','colgar',FRASE]);assert.equal(c.rc,0,c.salida);
 assert.ok(cambios(n.cortafuegos()).includes('iptables -w -A PRUEBA_AUTONOMIA -d 192.0.2.12 -p tcp -j DROP'));assert.equal(n.bloqueado(),false);
});

test('el ensayo dice las fallas con todas las letras y sale con error, pero igual retira el bloqueo',t=>{
 // Lo que hoy pasaría en el servidor de verdad: el vigía no corre sin api.github.com y el publicador no cuida el token.
 const m=mundo(t);fs.writeFileSync(m.p('diario-sbs'),'No se pudo leer lo publicado por Hermes: no se publica nada en esta corrida. Sólo se cuida el token.\n');
 fs.writeFileSync(m.p('diario-version'),'Versión aprobada nueva: abc1234. Se instala.\n');
 const r=m.correr(['bloquear','5',FRASE],{VIGIA_DOBLE:'exit-code'});
 assert.equal(r.rc,1);assert.match(r.salida,/FALLA +el vigía de denuncias NO corre sin GitHub/);assert.match(r.salida,/FALLA +SBS no cuidó el token sin GitHub/);assert.match(r.salida,/FALLA +seguir-version intentó instalar o volver atrás/);
 assert.match(r.salida,/Ensayo con 3 falla\(s\)/);assert.equal(m.bloqueado(),false);
});

test('si el bloqueo no tiene efecto, ya había uno puesto, o GitHub ya estaba caído, el ensayo se suspende sin dejar nada',t=>{
 const sinEfecto=mundo(t),r=sinEfecto.correr(['bloquear','5',FRASE],{GITHUB_IGUAL:'1'});
 assert.equal(r.rc,1);assert.match(r.salida,/El bloqueo no tuvo efecto/);assert.equal(sinEfecto.bloqueado(),false);
 const yaHabia=mundo(t);fs.writeFileSync(yaHabia.p('iptables.cadena'),'');
 const y=yaHabia.correr(['bloquear','5',FRASE]);assert.equal(y.rc,1);assert.match(y.salida,/Ya hay un bloqueo puesto/);assert.deepEqual(cambios(yaHabia.cortafuegos()),[],'no toca el que estaba');
 // "desbloquear" lo saca, sin pedir confirmación, y se puede repetir.
 fs.writeFileSync(yaHabia.p('iptables.puesto'),'');
 for(let i=0;i<2;i++){const d=yaHabia.correr(['desbloquear']);assert.equal(d.rc,0,d.salida);assert.match(d.salida,/Sin bloqueo de GitHub/);assert.equal(yaHabia.bloqueado(),false);}
 const caido=mundo(t);fs.writeFileSync(caido.p('iptables.puesto'),'');// GitHub no contesta de entrada
 const k=caido.correr(['bloquear','5',FRASE]);assert.equal(k.rc,1);assert.match(k.salida,/GitHub ya no contesta desde acá antes de empezar/);assert.deepEqual(cambios(caido.cortafuegos()),[]);
});

test('interrumpido (Ctrl+C, kill, conexión caída) retira el bloqueo enseguida',async t=>{
 for(const senal of ['SIGINT','SIGTERM','SIGHUP']){
  const m=mundo(t),c=m.empezar(['bloquear','30',FRASE],{ESPERA_PASO:'30'});
  await hasta(()=>fs.existsSync(m.p('iptables.puesto'))&&lineas(m.p('sondas')).length>=2);assert.equal(m.bloqueado(),true);
  const t0=Date.now(),r=await c.matar(senal);
  assert.equal(r.rc,130,senal+': '+r.salida);assert.ok(Date.now()-t0<5000,senal+': no espera a que termine el minuto');
  assert.match(r.salida,/Interrumpido: se retira el bloqueo/);assert.equal(m.bloqueado(),false,senal+': sin cadena ni regla');
 }
});

test('aunque maten al guion sin aviso (SIGKILL), el proceso de respaldo retira el bloqueo al vencer el plazo',async t=>{
 const m=mundo(t),c=m.empezar(['bloquear','30',FRASE],{ESPERA_PASO:'30',ESPERA_RESPALDO:'1'});
 await hasta(()=>fs.existsSync(m.p('iptables.puesto')));
 const r=await c.matar('SIGKILL');assert.equal(r.senal,'SIGKILL');assert.doesNotMatch(r.salida,/Bloqueo retirado/,'la limpieza del guion no llegó a correr');
 await hasta(()=>!m.bloqueado(),10000);
 // El plazo del respaldo en el servidor: los minutos pedidos más dos.
 assert.match(leer('servidor/prueba-autonomia.sh'),/"\$\(\(minutos \* 60 \+ 120\)\)" "\$CADENA"/);
});

test('tras-reinicio sólo mira: da por bueno un servidor que volvió entero y marca lo que no volvió',t=>{
 const m=mundo(t),r=m.correr(['tras-reinicio',FRASE]);
 assert.equal(r.rc,0,r.salida);assert.match(r.salida,/Sin fallas/);
 for(const reloj of ['vintage-version','vintage-estreno','vintage-medidas','vintage-vigia','vintage-sbs'])assert.match(r.salida,new RegExp(`BIEN +${reloj}: habilitado, y ya corrió bien desde el arranque`));
 assert.match(r.salida,/BIEN +vintage-sbs-fechas: habilitado y esperando/);assert.match(r.salida,/BIEN +habilitado y corriendo/);assert.match(r.salida,/BIEN +el código instalado es la versión anotada/);
 assert.deepEqual(cambios(m.cortafuegos()),[],'no toca el cortafuegos');assert.ok(m.systemctl().every(x=>/^(show|is-enabled|is-active|list-units|list-timers) /.test(x)),'a systemd sólo le pregunta');
 // Un horario que no quedó habilitado, una instalación a medias y un bloqueo olvidado: los tres salen como falla.
 const roto=mundo(t);fs.writeFileSync(roto.p('habilitados'),fs.readFileSync(roto.p('habilitados'),'utf8').replace('vintage-vigia.timer\n',''));
 fs.writeFileSync(roto.p('instalada'),'b'.repeat(40)+'\n');fs.writeFileSync(roto.p('iptables.cadena'),'');
 const f=roto.correr(['tras-reinicio',FRASE]);assert.equal(f.rc,1);
 assert.match(f.salida,/FALLA +vintage-vigia: el horario NO está habilitado/);assert.match(f.salida,/FALLA +el código instalado \(aaaaaaa\) no es la versión anotada \(bbbbbbb\)/);assert.match(f.salida,/FALLA +quedó puesto el bloqueo de GitHub/);assert.match(f.salida,/3 falla\(s\)/);
 // Apagado a propósito no es falla; habilitado sin su archivo de encendido, sí.
 const apagado=mundo(t);fs.rmSync(apagado.p('etc/sbs-encendido'));const a=apagado.correr(['tras-reinicio',FRASE]);assert.equal(a.rc,1);assert.match(a.salida,/FALLA +vintage-sbs: el horario está habilitado pero falta el archivo sbs-encendido/);
});
