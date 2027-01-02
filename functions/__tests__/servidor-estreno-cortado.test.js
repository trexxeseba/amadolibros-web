// El primer encendido de SBS y del vigía (servidor/estrenar-sbs.sh) cortado por un reinicio, y cruzado con una instalación que
// se corta y vuelve atrás. El corte es un SIGKILL al grupo entero: no corre ninguna limpieza, como en un corte de luz.
// Todo ficticio: carpetas temporales, repositorio de mentira, systemctl y systemd-run que sólo anotan. Ningún servicio real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {SERVIDOR,git,hasta,lanzar,lineas,mundoVersion} from './helpers/servidor-autonomia.js';
import {spawnSync} from 'node:child_process';

const GUION=path.join(SERVIDOR,'estrenar-sbs.sh');
const V0={'servidor/encendidos':'sbs\nvigia\n','servidor/correr-sbs.sh':'echo v0\n'};
for(const u of ['vintage-sbs','vintage-sbs-fechas','vintage-vigia'])V0[`servidor/systemd/${u}.timer`]='[Timer]\nOnCalendar=daily\n';

// Un servidor con la versión 0 instalada por seguir-version.sh y nada encendido. Los horarios existen pero, como en el servidor
// de verdad, instalar no los habilita: eso lo hace el estreno.
function mundo(t){
 const m=mundoVersion(t),bin=m.p('bin-estreno');fs.mkdirSync(bin);
 const programa=(n,x)=>fs.writeFileSync(path.join(bin,n),'#!/usr/bin/env bash\n'+x,{mode:0o755});
 const sinHabilitar=fs.readFileSync(path.join(m.origen,'servidor/instalar.sh'),'utf8').replace(/^  for u in .*\n/m,'');assert.doesNotMatch(sinHabilitar,/enable/);
 const v0=m.aprobar({...V0,'servidor/instalar.sh':sinHabilitar});assert.equal(m.correr().rc,0);assert.equal(m.instalada(),v0);assert.deepEqual(m.instalado().habilitados,[]);
 // CORTE=<paso>: ese paso anota que empezó y se queda. RC_<paso>: con qué código termina.
 programa('systemd-run',`while [[ "$1" == -* ]]; do if [ "$1" = -p ]; then shift 2; else shift; fi; done
if [[ "$1" == */node ]]; then echo "$4=$5" >> "$ESTADOS"; [ "\${CORTE:-}" != "anota:$4=$5" ] || sleep 600
elif [[ "$1" == */env ]]; then echo vigia >> "$PASOS"; [ "\${CORTE:-}" != vigia ] || sleep 600; exit "\${RC_vigia:-0}"
else "$@"; fi`);
 programa('correr',`echo "$1" >> "$PASOS"; [ "\${CORTE:-}" != "$1" ] || sleep 600
espera=ESPERAR_EN_$1; while [ -n "\${!espera:-}" ] && [ -e "\${!espera}" ]; do sleep 0.02; done
rc=RC_$1; [ -z "\${!rc:-}" ] || exit "\${!rc}"
[ "$1" = keepalive ] && e=token_vigente || e=prueba_lista; echo '{"estado":"'$e'","error":null}'`);
 const env=extra=>m.env({PATH:bin+':'+m.prog.PATH,PASOS:m.p('p'),ESTADOS:m.p('e'),VINTAGE_ESTRENO:m.p('var/estreno'),VINTAGE_CORRER:path.join(bin,'correr'),...extra});
 const olvidar=()=>{for(const f of ['p','e'])fs.rmSync(m.p(f),{force:true});};fs.mkdirSync(m.p('etc-vintage'),{recursive:true});
 const estrenar=(extra={})=>{olvidar();const r=spawnSync('bash',[GUION],{encoding:'utf8',env:env(extra)});return {rc:r.status,salida:r.stdout+r.stderr,pasos:lineas(m.p('p')),estados:lineas(m.p('e'))};};
 const empezar=(extra={})=>{olvidar();return lanzar([GUION],env(extra));};
 // Encendido de verdad son las dos cosas: el permiso (sin él la unidad no arranca) y el horario habilitado (sin él nadie la llama).
 const andando=()=>{const h=m.instalado().habilitados,si=(f,...u)=>[fs.existsSync(m.p('etc-vintage',f+'-encendido')),...u.map(x=>h.includes(x+'.timer'))];
  return {vigia:si('vigia','vintage-vigia'),sbs:si('sbs','vintage-sbs','vintage-sbs-fechas')};};
 return {...m,v0,estrenar,empezar,andando,pasos:()=>lineas(m.p('p')),estados:()=>lineas(m.p('e'))};
}
const TODO={vigia:[true,true],sbs:[true,true,true]};

for(const paso of ['vigia','keepalive','prueba'])test(`un reinicio durante "${paso}" del primer encendido no lo deja apagado: la vuelta siguiente lo repite`,async t=>{
 const m=mundo(t),c=m.empezar({CORTE:paso});await hasta(()=>m.pasos().includes(paso));await c.cortar();
 const r=m.estrenar();assert.equal(r.rc,0,r.salida);assert.equal(r.pasos[0],paso,'se retoma en el paso cortado, sin repetir los que ya terminaron');
 assert.deepEqual(m.andando(),TODO);assert.deepEqual(m.estrenar().pasos,[],'y después no repite nada');
});

test('un corte justo al encender (horario pedido, sin terminar) tampoco deja un encendido a medias',async t=>{
 const m=mundo(t);let habilitaba=0;
 // La primera orden "enable" es la del vigía. Se cumple y no vuelve: el corte llega ahí.
 const c=m.empezar({SYSTEMCTL_CUELGA:'enable'});await hasta(()=>(habilitaba=m.prog.systemctl().filter(x=>x.startsWith('enable')).length)>0);await c.cortar();assert.equal(habilitaba,1);
 assert.equal(m.estrenar().rc,0);assert.deepEqual(m.andando(),TODO);
 // Lo mismo con los dos horarios de SBS.
 const s=mundo(t);let r=s.estrenar({RC_prueba:'75'});assert.deepEqual(s.andando().vigia,[true,true]);s.prog.olvidar();
 const d=s.empezar({SYSTEMCTL_CUELGA:'enable'});await hasta(()=>s.prog.systemctl().some(x=>x.startsWith('enable')));await d.cortar();
 r=s.estrenar();assert.equal(r.rc,0,r.salida);assert.deepEqual(s.andando(),TODO);
});

test('un corte antes de que systemd llegue a habilitar el horario tampoco: el permiso solo no alcanza',async t=>{
 for(const horario of ['vintage-vigia.timer','vintage-sbs.timer']){
  const m=mundo(t),bin=m.p('bin-corte'),llego=m.p('llego');fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin,'systemctl'),`#!/usr/bin/env bash\ncase "$*" in enable*${horario}*) : > "${llego}"; exec sleep 600;; esac\nexec "${m.prog.bin}/systemctl" "$@"\n`,{mode:0o755});
  const c=m.empezar({PATH:bin+':'+m.p('bin-estreno')+':'+m.prog.PATH});await hasta(()=>fs.existsSync(llego));await c.cortar();
  const r=m.estrenar();assert.equal(r.rc,0,r.salida);assert.deepEqual(m.andando(),TODO,horario);
 }
});

test('un corte después de una prueba buena, antes de encender, no pierde el encendido',async t=>{
 const m=mundo(t),c=m.empezar({CORTE:'anota:sbs_prueba=bien'});await hasta(()=>m.estados().includes('sbs_prueba=bien'));await c.cortar();
 assert.equal(m.andando().sbs[0],false);assert.equal(m.estrenar().rc,0);assert.deepEqual(m.andando(),TODO);
});

test('si systemd no habilita el horario, no queda el permiso puesto: lo dice con su nombre y reintenta sólo eso, sin tope',t=>{
 const m=mundo(t);let r=m.estrenar({SYSTEMCTL_FALLA:'enable'});assert.deepEqual(r.pasos,['vigia','keepalive','prueba']);
 for(let i=0;i<4;i++){
  assert.deepEqual(m.andando(),{vigia:[false,false],sbs:[false,false,false]});
  assert.ok(r.estados.includes('vigia=fallo horario_no_habilitado')&&r.estados.includes('sbs=fallo horario_no_habilitado'),r.estados.join());
  assert.ok(!r.estados.some(x=>/cortado/.test(x)),'no es un corte');
  r=m.estrenar({SYSTEMCTL_FALLA:'enable'});assert.deepEqual(r.pasos,[],'las pruebas ya salieron bien: no se repiten');
 }
 assert.deepEqual(m.estrenar().pasos,[]);assert.deepEqual(m.andando(),TODO);
});

// Un corte de luz puede dejar vacío un archivo recién escrito, o llevarse uno y no otro.
test('un corte de luz que deja vacía cualquiera de las anotaciones no deja nada apagado',t=>{
 const base=mundo(t);base.estrenar({SYSTEMCTL_FALLA:'enable'});// todo probado y nada encendido: están todas las anotaciones
 const nombres=fs.readdirSync(base.p('var/estreno'));assert.ok(nombres.length>=3,nombres.join());
 for(const vacio of [...nombres,'vigia','keepalive','prueba','keepalive-bien','vigia.en-curso','prueba.en-curso','prueba.nueva'])for(const como of ['vacio','falta']){
  const m=mundo(t);m.estrenar({SYSTEMCTL_FALLA:'enable'});const f=m.p('var/estreno',vacio);
  if(como==='vacio')fs.writeFileSync(f,'');else fs.rmSync(f,{force:true});
  assert.equal(m.estrenar().rc,0);assert.deepEqual(m.andando(),TODO,`${vacio}: ${como}`);
 }
});

test('cada resultado baja al disco antes de tomar su nombre, y el cambio de nombre también',t=>{
 const m=mundo(t),bin=m.p('bin-disco'),disco=m.p('disco');fs.mkdirSync(bin);
 for(const c of ['sync','mv'])fs.writeFileSync(path.join(bin,c),`#!/usr/bin/env bash\necho "${c} $*" >> "${disco}"\nPATH=/usr/bin:/bin exec ${c} "$@"\n`,{mode:0o755});
 m.estrenar({PATH:bin+':'+m.p('bin-estreno')+':'+m.prog.PATH});assert.deepEqual(m.andando(),TODO);
 const d=m.p('var/estreno'),hecho=lineas(disco);
 for(const x of ['vigia','keepalive','prueba']){
  const i=hecho.lastIndexOf(`mv -f ${d}/${x}.nueva ${d}/${x}`);assert.ok(i>0,x+': '+hecho.join('\n'));
  assert.equal(hecho[i-1],`sync ${d}/${x}.nueva`);assert.equal(hecho[i+1],`sync ${d}`);
 }
});

test('apagado por una versión y vuelta a aprobar la misma versión de antes: se prueba de nuevo y se enciende',t=>{
 const m=mundo(t);m.estrenar();assert.deepEqual(m.andando(),TODO);
 // Otra versión que no pide ninguno; después, el servidor vuelve exactamente al commit anterior.
 const v1=m.aprobar({'servidor/encendidos':'# ninguno\n'});assert.equal(m.correr().rc,0);assert.equal(m.instalada(),v1);m.estrenar();
 assert.deepEqual([m.andando().vigia[0],m.andando().sbs[0]],[false,false]);
 git(m.origen,'reset','-q','--hard',m.v0);assert.equal(m.correr().rc,0);assert.equal(m.instalada(),m.v0);
 assert.deepEqual(m.estrenar().pasos,['vigia','keepalive','prueba']);assert.deepEqual(m.andando(),TODO);
});

test('una falla de verdad sigue igual: no enciende y no insiste con la misma versión',t=>{
 for(const [falla,vigia,sbs] of [['vigia',false,true],['keepalive',true,false],['prueba',true,false]]){
  const m=mundo(t);m.estrenar({['RC_'+falla]:'1'});
  assert.deepEqual([m.andando().vigia[0],m.andando().sbs[0]],[vigia,sbs],falla);
  assert.deepEqual(m.estrenar().pasos,[],falla+': no se repite');assert.deepEqual([m.andando().vigia[0],m.andando().sbs[0]],[vigia,sbs]);
 }
});

test('si el mismo paso se corta tres veces (por ejemplo, porque voltea la máquina), deja de insistir y lo dice',async t=>{
 const m=mundo(t);
 for(let i=0;i<3;i++){const c=m.empezar({CORTE:'prueba'});await hasta(()=>m.pasos().includes('prueba'));await c.cortar();}
 const r=m.estrenar();assert.deepEqual([r.pasos,r.estados],[[],['sbs_prueba=fallo cortado_3_veces']]);
 assert.deepEqual(m.andando(),{vigia:[true,true],sbs:[false,false,false]},'el vigía no depende de eso');
 assert.deepEqual(m.estrenar(),{rc:0,salida:'',pasos:[],estados:[]});
 // Estar ocupado no es un corte: no gasta intentos.
 const o=mundo(t);for(let i=0;i<5;i++)assert.equal(o.estrenar({RC_prueba:'75'}).estados.at(-1),'sbs_prueba=esperando_turno');
 o.estrenar();assert.deepEqual(o.andando(),TODO);
});

test('si hay una instalación en curso al momento de encender, no se cruza con ella, no gasta intentos ni repite las pruebas',async t=>{
 const m=mundo(t),c=lanzar(['-c','exec 9>"$1"; flock 9; echo si > "$2"; sleep 600','-',m.p('version.lock'),m.p('tomado')],{PATH:process.env.PATH});t.after(()=>c.cortar());
 await hasta(()=>fs.existsSync(m.p('tomado')));
 for(let i=0;i<4;i++){const r=m.estrenar({VINTAGE_ESPERA_INSTALACION:'0'});assert.equal(r.rc,0,r.salida);assert.deepEqual(r.pasos,i?[]:['vigia','keepalive','prueba'],'la prueba buena se recuerda: no se repite en cada vuelta');}
 assert.deepEqual(m.andando(),{vigia:[false,false],sbs:[false,false,false]});
 await c.cortar();m.estrenar();assert.deepEqual(m.andando(),TODO);
});

test('una instalación que se corta mientras SBS termina su prueba no enciende nada hasta que se complete',async t=>{
 const m=mundo(t),espera=m.p('espera');fs.writeFileSync(espera,'');
 const e=m.empezar({ESPERAR_EN_prueba:espera});await hasta(()=>m.pasos().includes('prueba'));
 const v1=m.aprobar({'servidor/correr-sbs.sh':'echo v1\n'});
 const i=lanzar([m.SCRIPT],m.env({INSTALAR_CUELGA:'1'}));await hasta(()=>lineas(m.p('pasos')).length===2);await i.cortar();
 fs.rmSync(espera);const r=await e.fin;assert.equal(r.rc,0,r.salida);assert.equal(m.andando().sbs[0],false);
 assert.deepEqual(m.estrenar().pasos,[],'a medio instalar, espera');
 assert.equal(m.correr().rc,0);assert.equal(m.instalada(),v1);assert.deepEqual(m.estrenar().pasos,['keepalive','prueba']);assert.deepEqual(m.andando(),TODO);
});

// Un freno a mano: sacar el permiso y apagar el horario. El resultado recordado no puede deshacerlo.
const HORARIOS=['vintage-sbs','vintage-sbs-fechas','vintage-vigia'];
const frenar=m=>{for(const q of ['sbs','vigia'])fs.rmSync(m.p('etc-vintage',q+'-encendido'));for(const u of HORARIOS)spawnSync('systemctl',['disable','--now',u+'.timer'],{env:m.env({PATH:m.prog.PATH})});};
const NADA={vigia:[false,false],sbs:[false,false,false]};
test('un freno a mano aguanta con la misma versión, también si entre medio pasó otra',t=>{
 const m=mundo(t);m.estrenar();frenar(m);assert.deepEqual(m.estrenar().pasos,[]);assert.deepEqual(m.andando(),NADA);
 const n=mundo(t);n.estrenar();n.aprobar({'otra.txt':'x\n'});assert.equal(n.correr().rc,0);n.estrenar();assert.deepEqual(n.andando(),TODO);
 frenar(n);for(let i=0;i<3;i++)assert.deepEqual(n.estrenar().pasos,[]);assert.deepEqual(n.andando(),NADA);
});

test('apagar sólo el horario y dejar el permiso también frena, aunque llegue otra versión',t=>{
 const m=mundo(t);m.estrenar();for(const u of HORARIOS)spawnSync('systemctl',['disable','--now',u+'.timer'],{env:m.env({PATH:m.prog.PATH})});
 const frenado={vigia:[true,false],sbs:[true,false,false]};m.estrenar();assert.deepEqual(m.andando(),frenado);
 m.aprobar({'otra.txt':'x\n'});assert.equal(m.correr().rc,0);m.estrenar();assert.deepEqual(m.andando(),frenado);
});

// Como está hoy el servidor: todo encendido por el guion anterior, con las anotaciones en el formato viejo.
test('al llegar a un servidor ya encendido no apaga, no prueba SBS de nuevo y respeta un freno posterior',t=>{
 const m=mundo(t);m.estrenar();const d=m.p('var/estreno');fs.rmSync(d,{recursive:true});fs.mkdirSync(d);
 for(const x of ['vigia','keepalive','keepalive-bien','prueba'])fs.writeFileSync(path.join(d,x),m.v0+'\n');
 m.aprobar({'otra.txt':'x\n'});assert.equal(m.correr().rc,0);assert.deepEqual(m.estrenar().pasos,['keepalive']);assert.deepEqual(m.andando(),TODO);
 assert.deepEqual(m.estrenar().pasos,[]);frenar(m);m.estrenar();assert.deepEqual(m.andando(),NADA);
});

// La prueba usa el código que hay en la máquina. Si en ese rato se instala otra versión y vuelve atrás, lo probado no es esto.
for(const paso of ['vigia','keepalive','prueba'])for(const rc of ['0','1'])test(`"${paso}" cruzado con una instalación que vuelve atrás no vale, haya salido ${rc==='0'?'bien':'mal'}: se repite`,async t=>{
 const m=mundo(t),espera=m.p('espera'),bin=m.p('bin-estreno');fs.writeFileSync(espera,'');
 // El vigía de mentira también tiene que poder esperar.
 const f=path.join(bin,'systemd-run');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('exit "${RC_vigia:-0}"','while [ -n "${ESPERAR_EN_vigia:-}" ] && [ -e "$ESPERAR_EN_vigia" ]; do sleep 0.02; done; exit "${RC_vigia:-0}"'));
 const e=m.empezar({['ESPERAR_EN_'+paso]:espera,['RC_'+paso]:rc});await hasta(()=>m.pasos().includes(paso));
 // Entera: se instala, falla y vuelve atrás antes de que el paso termine. Al final, versión y código son los mismos de antes.
 m.aprobar({'servidor/correr-sbs.sh':'echo v1\n'});assert.notEqual(m.correr({INSTALAR_RC:'1'}).rc,0);assert.equal(m.cabeza(),m.v0);
 fs.rmSync(espera);const r=await e.fin;assert.equal(r.rc,0,r.salida);
 const que=paso==='vigia'?'vigia':'sbs';assert.equal(m.andando()[que][0],false,'no se enciende con lo que probó otra versión');
 const d=m.estrenar();assert.equal(d.pasos[0],paso,'se repite');assert.deepEqual(m.andando(),TODO);
});

test('si no se puede anotar que empezó (disco lleno), no corre la prueba',t=>{
 const m=mundo(t),bin=m.p('bin-lleno');fs.mkdirSync(bin);fs.writeFileSync(path.join(bin,'sync'),'#!/usr/bin/env bash\nexit 1\n',{mode:0o755});
 for(let i=0;i<3;i++)assert.deepEqual(m.estrenar({PATH:bin+':'+m.p('bin-estreno')+':'+m.prog.PATH}).pasos,[]);
 assert.deepEqual(m.andando(),NADA);m.estrenar();assert.deepEqual(m.andando(),TODO);
});
