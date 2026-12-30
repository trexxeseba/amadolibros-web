// Respaldo de la versión aprobada fuera de GitHub (servidor/respaldar-version.sh y restaurar-version.sh).
// Corre los scripts reales contra un repositorio de mentira, con systemd, Cloudflare y el instalador de mentira.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {anotar} from '../../scripts/vintage-cloud/servidor-estado.mjs';

const SERVIDOR=new URL('../../servidor/',import.meta.url).pathname,leer=f=>fs.readFileSync(path.join(SERVIDOR,f),'utf8');
const TOKEN='token-que-no-se-ve',CLAVE='CLAVE-QUE-NO-VIAJA';
const git=(cwd,...a)=>{const r=spawnSync('git',['-c','user.name=t','-c','user.email=t@example.invalid','-c','commit.gpgsign=false',...a],{cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
const suma=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// Todos los archivos de una carpeta (sin .git) con su contenido y si son ejecutables.
function arbol(dir,rel=''){
 const out={};
 for(const e of fs.readdirSync(path.join(dir,rel),{withFileTypes:true})){
  if(e.name==='.git')continue;const r=path.join(rel,e.name);
  if(e.isDirectory())Object.assign(out,arbol(dir,r));else out[r]=suma(path.join(dir,r))+(fs.statSync(path.join(dir,r)).mode&0o100?' x':'');
 }
 return out;
}
function mundo(t,{cuantas=5}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'respaldo-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=(...x)=>path.join(dir,...x),lineas=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8').trim().split('\n').filter(Boolean):[];
 const origen=p('origen'),repo=p('repo'),respaldos=p('respaldos'),marca=p('estado','instalada');
 const escribir=(f,x,mode)=>{fs.mkdirSync(path.dirname(path.join(origen,f)),{recursive:true});fs.writeFileSync(path.join(origen,f),x,mode?{mode}:undefined);};
 fs.mkdirSync(p('bin'));fs.mkdirSync(origen);git(origen,'init','-q','-b','servidor-aprobado');
 const programa=(f,x)=>fs.writeFileSync(p('bin',f),'#!/bin/bash\n'+x,{mode:0o755});
 programa('systemctl',`echo "$*" >> "${p('systemctl')}"`);
 // systemd-run de mentira: saltea las opciones. Anotar un estado queda en un archivo; lo demás corre con las claves cargadas.
 programa('systemd-run',`while [[ "$1" == -* ]]; do if [ "$1" = -p ]; then shift 2; else shift; fi; done
if [[ "$1" == */node ]]; then [ ! -e "${p('d1-caido')}" ] || exit 1; echo "$4=$5|$6" >> "${p('estados')}"; exit 0; fi
CLOUDFLARE_ACCOUNT_ID=cuenta CLOUDFLARE_ADMIN_API_TOKEN=${TOKEN} "$@"`);
 // Cloudflare R2 de mentira: guarda y devuelve objetos en una carpeta. La credencial tiene que llegar en el archivo de cabecera.
 programa('curl',`echo "$*" >> "${p('curl')}"
sube=; sale=/dev/null; cab=; url=
while [ $# -gt 0 ]; do case "$1" in
 -T) sube=$2; shift 2;; -o) sale=$2; shift 2;; -H) [[ "$2" != @* ]] || cab=\${2#@}; shift 2;; -w|--max-time|-X) shift 2;; -*) shift;; *) url=$1; shift;; esac; done
grep -q "Bearer ${TOKEN}" "$cab" 2>/dev/null || { printf 401; exit 0; }
[[ "$url" == https://api.cloudflare.com/client/v4/accounts/cuenta/r2/buckets/*/objects/servidor-version/* ]] || { printf 400; exit 0; }
codigo=$(cat "${p('http')}" 2>/dev/null || echo 200)
[ "$codigo" = 200 ] || [ "$codigo" = dañar ] || { printf "$codigo"; exit 0; }
obj="${p('r2')}/\${url#*/buckets/}"
if [ -n "$sube" ]; then mkdir -p "$(dirname "$obj")"; cp "$sube" "$obj"; [ "$codigo" != dañar ] || echo x >> "$obj"
elif [ -f "$obj" ]; then cp "$obj" "$sale"; else printf 404; exit 0; fi
printf 200`);
 // Un instalador de mentira: anota que corrió y falla si existe el archivo "romper".
 escribir('servidor/instalar.sh',`echo instala >> "${p('instalar')}"\n[ ! -e "${p('romper')}" ] || exit 7\n`);
 for(const f of ['respaldar-version.sh','restaurar-version.sh','respaldo-externo','publicadores.secret.example'])escribir('servidor/'+f,leer(f),0o755);
 escribir('scripts/vintage-cloud/run.mjs','// el publicador\n');escribir('datos/tapa.bin',crypto.randomBytes(4096));
 escribir('.gitignore','.env\n.dev.vars\n*.secret\ncredenciales/\n');
 const publicar=(nota,cambios={})=>{for(const [f,x] of Object.entries(cambios))escribir(f,x);escribir('version.txt',nota);git(origen,'add','-A');git(origen,'commit','-q','-m',nota);return git(origen,'rev-parse','HEAD');};
 const v1=publicar('v1');
 git(dir,'clone','-q','--branch','servidor-aprobado','file://'+origen,repo);
 const entorno=extra=>({PATH:p('bin')+':'+process.env.PATH,HOME:dir,VINTAGE_REPO_SERVIDOR:repo,VINTAGE_VERSION_ARCHIVO:p('no-existe'),VINTAGE_VERSION_LOCK:p('candado'),VINTAGE_VERSION_MARCA:marca,
  VINTAGE_RESPALDO_DIR:respaldos,VINTAGE_RESPALDO_CUANTAS:String(cuantas),VINTAGE_RESPALDO_LIBRE_MIN_MB:'1',VINTAGE_ETC:p('etc'),...extra});
 const correr=(script,args=[],extra={})=>{const r=spawnSync('bash',[script,...args],{encoding:'utf8',env:entorno(extra)});return {rc:r.status,salida:r.stdout+r.stderr};};
 // Lo que hace el servidor cada 5 minutos, con el seguir-version.sh real de este repositorio.
 const seguir=(extra={})=>correr(path.join(SERVIDOR,'seguir-version.sh'),[],extra);
 const restaurar=(args,extra={})=>correr(path.join(respaldos,'restaurar-version.sh'),args,extra);
 return {dir,p,origen,repo,respaldos,marca,v1,publicar,seguir,restaurar,correr,escribir,
  instalada:()=>fs.existsSync(marca)?fs.readFileSync(marca,'utf8').trim():null,
  estados:()=>lineas(p('estados')),instalaciones:()=>lineas(p('instalar')).length,paquetes:()=>fs.existsSync(respaldos)?fs.readdirSync(respaldos).filter(f=>f.endsWith('.bundle')).sort():[],
  paquete:v=>path.join(respaldos,v+'.bundle')};
}

test('tras instalar queda un paquete verificable, y restaurarlo en otra carpeta da exactamente el mismo árbol',async t=>{
 const m=mundo(t),original=arbol(m.origen);
 const r=m.seguir();assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),m.v1);
 assert.deepEqual(m.paquetes(),[m.v1+'.bundle']);
 // La suma guardada al lado es la del paquete, en el formato de sha256sum.
 assert.equal(fs.readFileSync(m.paquete(m.v1)+'.sha256','utf8'),`${suma(m.paquete(m.v1))}  ${m.v1}.bundle\n`);
 assert.equal(spawnSync('sha256sum',['-c',m.v1+'.bundle.sha256'],{cwd:m.respaldos}).status,0);
 assert.match(fs.readFileSync(path.join(m.respaldos,'versiones'),'utf8'),new RegExp(`^${m.v1} \\d{4}-\\d\\d-\\d\\dT[\\d:]+Z ${suma(m.paquete(m.v1))}\\n$`));
 // Queda anotado en servidor_estado con un valor que el anotador real acepta.
 assert.deepEqual(m.estados(),[`respaldo_version=bien local externo_apagado|${m.v1.slice(0,7)}`]);
 const [clave,resto]=m.estados()[0].split('='),[valor,version]=resto.split('|');await anotar(async()=>[],clave,valor,version);
 // Revisión siguiente, sin cambios: no rehace el paquete ni vuelve a anotar.
 const antes=fs.statSync(m.paquete(m.v1)).mtimeMs;
 const otra=m.seguir();assert.equal(otra.rc,0);assert.equal(otra.salida,'');assert.equal(fs.statSync(m.paquete(m.v1)).mtimeMs,antes);assert.equal(m.estados().length,1);assert.equal(m.instalaciones(),1);
 // Restaurar sin GitHub ni el repositorio: con la copia del restaurador que queda al lado de los paquetes.
 const destino=m.p('restaurado'),x=m.restaurar([m.v1.slice(0,10),'--destino',destino]);
 assert.equal(x.rc,0,x.salida);assert.match(x.salida,/suma del paquete comprobada/);assert.match(x.salida,/No se instaló ni se encendió nada/);
 assert.deepEqual(arbol(destino),original);
 assert.equal(git(destino,'rev-parse','HEAD'),m.v1);assert.equal(git(destino,'status','--porcelain'),'');
 assert.equal(git(destino,'rev-parse','HEAD^{tree}'),git(m.origen,'rev-parse',m.v1+'^{tree}'));
 // El paquete trae esa versión y ninguna otra, y la copia restaurada puede volver a seguir la rama aprobada.
 assert.equal(git(destino,'rev-list','--count','HEAD'),'1');
 assert.equal(m.instalada(),m.v1,'restaurar no cambia la versión anotada');assert.equal(m.instalaciones(),1,'ni instala');
});

test('con la suma alterada, o sin suma, la restauración se niega y no toca nada',t=>{
 const m=mundo(t);assert.equal(m.seguir().rc,0);
 const destino=m.p('restaurado'),paquete=m.paquete(m.v1),buena=suma(paquete);
 // Un byte cambiado en el paquete.
 const bytes=fs.readFileSync(paquete);bytes[bytes.length-5]^=0xff;fs.writeFileSync(paquete,bytes);
 let r=m.restaurar([paquete,'--destino',destino]);assert.equal(r.rc,3);assert.match(r.salida,/no coincide.*No se tocó nada/);assert.ok(!fs.existsSync(destino));
 bytes[bytes.length-5]^=0xff;fs.writeFileSync(paquete,bytes);
 // La suma cambiada (paquete sano).
 fs.writeFileSync(paquete+'.sha256','0'.repeat(64)+`  ${m.v1}.bundle\n`);
 r=m.restaurar([m.v1,'--destino',destino]);assert.equal(r.rc,3);assert.ok(!fs.existsSync(destino));
 r=m.restaurar([paquete,'--destino',destino,'--sha256','f'.repeat(64)]);assert.equal(r.rc,3);assert.ok(!fs.existsSync(destino));
 // Sin nada con qué comparar.
 fs.rmSync(paquete+'.sha256');
 r=m.restaurar([paquete,'--destino',destino]);assert.equal(r.rc,3);assert.match(r.salida,/No hay con qué comprobar/);assert.ok(!fs.existsSync(destino));
 // Un archivo cualquiera con su suma correcta no es un paquete de versión.
 const falso=m.p('falso.bundle');fs.writeFileSync(falso,'no soy un paquete');
 r=m.restaurar([falso,'--destino',destino,'--sha256',suma(falso)]);assert.equal(r.rc,3);assert.ok(!fs.existsSync(destino));
 assert.deepEqual(fs.readdirSync(m.dir).filter(f=>f.startsWith('.restaurando')),[],'no quedan carpetas a medias');
 // Con la suma buena, dada a mano, sí.
 r=m.restaurar([paquete,'--destino',destino,'--sha256',buena]);assert.equal(r.rc,0,r.salida);assert.equal(git(destino,'rev-parse','HEAD'),m.v1);
});

test('no pisa la versión en uso ni una carpeta con contenido sin --pisar, y con --pisar guarda lo anterior',t=>{
 const m=mundo(t);assert.equal(m.seguir().rc,0);
 const v2=m.publicar('v2');assert.equal(m.seguir().rc,0);assert.equal(m.instalada(),v2);
 // Sobre la carpeta del servidor (la versión en uso), que es el destino por defecto.
 let r=m.restaurar([m.v1]);assert.equal(r.rc,4);assert.match(r.salida,/tiene la versión en uso.*No se tocó nada.*--pisar/);
 assert.equal(git(m.repo,'rev-parse','HEAD'),v2);assert.equal(fs.readFileSync(path.join(m.repo,'version.txt'),'utf8'),'v2');
 // Sobre otra carpeta con algo adentro.
 const otra=m.p('otra');fs.mkdirSync(otra);fs.writeFileSync(path.join(otra,'nota'),'mía');
 r=m.restaurar([m.v1,'--destino',otra]);assert.equal(r.rc,4);assert.deepEqual(fs.readdirSync(otra),['nota']);
 // Con el pedido expreso reemplaza, y lo que había queda al lado.
 r=m.restaurar([m.v1,'--pisar']);assert.equal(r.rc,0,r.salida);
 assert.equal(git(m.repo,'rev-parse','HEAD'),m.v1);assert.equal(fs.readFileSync(path.join(m.repo,'version.txt'),'utf8'),'v1');
 const [anterior]=fs.readdirSync(m.dir).filter(f=>f.startsWith('repo.anterior-'));assert.ok(anterior,'lo anterior no se borra');
 assert.equal(git(m.p(anterior),'rev-parse','HEAD'),v2);
 assert.equal(m.instalada(),v2,'la versión anotada la cambia una persona, no el restaurador');
 // La copia restaurada sigue la rama aprobada como cualquier otra: en la próxima revisión vuelve a la versión aprobada.
 git(m.repo,'remote','set-url','origin','file://'+m.origen);fs.writeFileSync(m.marca,m.v1+'\n');
 assert.equal(m.seguir().rc,0);assert.equal(git(m.repo,'rev-parse','HEAD'),v2);assert.equal(m.instalada(),v2);
});

test('un fallo del respaldo no hace fallar la instalación ni dispara la vuelta atrás, queda anotado y se reintenta solo',t=>{
 const m=mundo(t);
 // Sin lugar en el disco: instala igual.
 let r=m.seguir({VINTAGE_RESPALDO_LIBRE_MIN_MB:'999999999'});
 assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),m.v1);assert.equal(git(m.repo,'rev-parse','HEAD'),m.v1);
 assert.match(r.salida,/Versión instalada/);assert.deepEqual(m.paquetes(),[]);
 assert.deepEqual(m.estados(),[`respaldo_version=fallo poco_disco|${m.v1.slice(0,7)}`]);
 assert.deepEqual(fs.readFileSync(m.p('systemctl'),'utf8').trim().split('\n'),['try-restart vintage-librerias.service']);
 // En las revisiones siguientes no insiste cada 5 minutos...
 assert.equal(m.seguir().rc,0);assert.deepEqual(m.paquetes(),[]);
 // ...y pasada la espera lo hace solo, sin reinstalar.
 assert.equal(m.seguir({VINTAGE_RESPALDO_REINTENTO_SEG:'0'}).rc,0);assert.deepEqual(m.paquetes(),[m.v1+'.bundle']);
 assert.equal(m.estados().at(-1),`respaldo_version=bien local externo_apagado|${m.v1.slice(0,7)}`);assert.equal(m.instalaciones(),1);
 // La carpeta de respaldos no se puede crear (hay un archivo en ese lugar).
 fs.writeFileSync(m.p('tapado'),'');
 const v2=m.publicar('v2');r=m.seguir({VINTAGE_RESPALDO_DIR:m.p('tapado','respaldos')});
 assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),v2);assert.equal(m.estados().at(-1),`respaldo_version=fallo sin_carpeta|${v2.slice(0,7)}`);
 // El respaldo se rompe del todo (el script revienta), o D1 no contesta para anotar: tampoco.
 const v3=m.publicar('v3',{'servidor/respaldar-version.sh':'echo reviento; kill -9 $$\n'});
 r=m.seguir();assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),v3);
 fs.writeFileSync(m.p('d1-caido'),'');
 const v4=m.publicar('v4',{'servidor/respaldar-version.sh':leer('respaldar-version.sh')});
 r=m.seguir();assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),v4);assert.ok(m.paquetes().includes(v4+'.bundle'),'sin D1 el paquete se hace igual');
 // Cuando D1 vuelve, el estado pendiente se anota.
 fs.rmSync(m.p('d1-caido'));assert.equal(m.seguir({VINTAGE_RESPALDO_REINTENTO_SEG:'0'}).rc,0);
 assert.equal(m.estados().at(-1),`respaldo_version=bien local externo_apagado|${v4.slice(0,7)}`);
});

test('la vuelta atrás sigue igual: una instalación que falla no se anota, no se respalda y el código vuelve a la anterior',t=>{
 const m=mundo(t);assert.equal(m.seguir().rc,0);
 const v2=m.publicar('v2');fs.writeFileSync(m.p('romper'),'');
 const r=m.seguir();assert.equal(r.rc,1);assert.match(r.salida,/La instalación falló/);
 assert.equal(m.instalada(),m.v1);assert.equal(git(m.repo,'rev-parse','HEAD'),m.v1);
 assert.deepEqual(m.paquetes(),[m.v1+'.bundle'],'una versión que no se instaló no se respalda');assert.equal(m.estados().length,1);
 fs.rmSync(m.p('romper'));assert.equal(m.seguir().rc,0);assert.equal(m.instalada(),v2);
 assert.deepEqual(m.paquetes(),[m.v1,v2].map(v=>v+'.bundle').sort());
});

test('en el paquete no viajan claves: ni archivos sueltos de la carpeta, ni un árbol que traiga nombres de credenciales',t=>{
 const m=mundo(t);
 // Claves sueltas en la carpeta del servidor (fuera de git), como podría dejarlas alguien por error.
 const sueltos=['.env','.dev.vars','servidor/publicadores.secret','credenciales/llave','scripts/.env.local'];
 const dejar=()=>{for(const f of sueltos){fs.mkdirSync(path.dirname(path.join(m.repo,f)),{recursive:true});fs.writeFileSync(path.join(m.repo,f),'SBS_PASSWORD='+CLAVE+'\n');}};
 dejar();
 assert.equal(m.seguir().rc,0);assert.deepEqual(m.paquetes(),[m.v1+'.bundle']);
 const destino=m.p('restaurado');assert.equal(m.restaurar([m.v1,'--destino',destino]).rc,0);
 const archivos=Object.keys(arbol(destino));
 for(const f of sueltos)assert.ok(!archivos.includes(f),f+' no viaja');
 assert.deepEqual(archivos.filter(f=>/(^|\/)(\.env(\..*)?|\.dev\.vars|[^/]*\.secret)$|(^|\/)credenciales\//.test(f)),[]);
 assert.ok(archivos.includes('servidor/publicadores.secret.example'),'la plantilla sin valores sí va');
 // Ni en los archivos ni en ningún objeto de git del paquete.
 const objetos=spawnSync('git',['cat-file','--batch-all-objects','--batch'],{cwd:destino,maxBuffer:1<<28}).stdout;
 assert.ok(objetos.length>4096);assert.ok(!objetos.includes(CLAVE));
 assert.ok(!fs.readFileSync(m.paquete(m.v1)).includes(CLAVE));
 // Si una versión trae en git un archivo con nombre de credencial, se instala (eso no lo decide el respaldo) pero no se empaqueta.
 fs.mkdirSync(path.join(m.origen,'conf'));fs.writeFileSync(path.join(m.origen,'conf','.env'),'X='+CLAVE+'\n');git(m.origen,'add','-f','conf/.env');
 const v2=m.publicar('v2');const r=m.seguir();
 assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),v2);assert.deepEqual(m.paquetes(),[m.v1+'.bundle']);
 assert.equal(m.estados().at(-1),`respaldo_version=fallo nombre_de_credencial_en_el_arbol|${v2.slice(0,7)}`);
 for(const mal of ['datos/x.secret','credenciales/llave','.dev.vars']){
  const n=mundo(t);fs.mkdirSync(path.dirname(path.join(n.origen,mal)),{recursive:true});fs.writeFileSync(path.join(n.origen,mal),'x');git(n.origen,'add','-f',mal);n.publicar('con '+mal);
  assert.equal(n.seguir().rc,0);assert.deepEqual(n.paquetes(),[],mal);
 }
});

test('la versión real de este repositorio pasa el control de nombres (si no, el servidor se quedaría sin respaldo)',()=>{
 const patron=leer('respaldar-version.sh').match(/^PROHIBIDOS='(.+)'$/m)[1];
 const raiz=path.join(SERVIDOR,'..'),r=spawnSync('git',['ls-files'],{cwd:raiz,encoding:'utf8',maxBuffer:1<<26});
 assert.equal(r.status,0);
 const malos=r.stdout.split('\n').filter(f=>new RegExp(patron).test(f)&&!f.endsWith('.example'));
 assert.deepEqual(malos,[]);
});

test('conserva las últimas N versiones buenas y borra las más viejas',t=>{
 const m=mundo(t,{cuantas:3}),versiones=[m.v1];
 assert.equal(m.seguir().rc,0);
 for(let i=2;i<=5;i++){versiones.push(m.publicar('v'+i));assert.equal(m.seguir().rc,0);}
 const ultimas=versiones.slice(-3);
 assert.deepEqual(m.paquetes(),ultimas.map(v=>v+'.bundle').sort());
 assert.deepEqual(fs.readdirSync(m.respaldos).filter(f=>f.endsWith('.sha256')).sort(),ultimas.map(v=>v+'.bundle.sha256').sort());
 assert.deepEqual(fs.readFileSync(path.join(m.respaldos,'versiones'),'utf8').trim().split('\n').map(l=>l.split(' ')[0]),ultimas,'de la más vieja a la más nueva');
 // Cada una de las que quedan se puede restaurar y es la que dice ser.
 for(const v of ultimas){const d=m.p('r-'+v.slice(0,7));assert.equal(m.restaurar([v,'--destino',d]).rc,0);assert.equal(git(d,'rev-parse','HEAD'),v);}
 assert.equal(fs.readFileSync(m.p('r-'+ultimas[0].slice(0,7),'version.txt'),'utf8'),'v3');
 assert.deepEqual(fs.readdirSync(m.respaldos).filter(f=>f.startsWith('.armando')),[],'no quedan carpetas de paso');
});

test('copia externa: apagada por defecto; encendida sube a R2, comprueba lo subido y se puede restaurar desde ahí',t=>{
 assert.equal(leer('respaldo-externo').split('\n').filter(l=>l.trim()&&!l.startsWith('#')).length,0,'en el repositorio va apagada');
 const m=mundo(t);assert.equal(m.seguir().rc,0);
 assert.ok(!fs.existsSync(m.p('curl')),'apagada no le habla a nadie');
 // Se enciende con una línea en servidor/respaldo-externo que llega a la versión aprobada. Cloudflare rechaza (credencial sin permiso de R2).
 const v2=m.publicar('v2',{'servidor/respaldo-externo':leer('respaldo-externo')+'respaldo-amado\n'});
 fs.writeFileSync(m.p('http'),'403');
 let r=m.seguir();assert.equal(r.rc,0,r.salida);assert.equal(m.instalada(),v2);
 assert.ok(m.paquetes().includes(v2+'.bundle'),'el paquete del disco se hace igual');
 assert.equal(m.estados().at(-1),`respaldo_version=fallo_externo http_403|${v2.slice(0,7)}`);
 // Lo subido vuelve distinto: no se da por bueno.
 fs.writeFileSync(m.p('http'),'dañar');
 assert.equal(m.seguir({VINTAGE_RESPALDO_REINTENTO_SEG:'0'}).rc,0);assert.equal(m.estados().at(-1),`respaldo_version=fallo_externo no_coincide|${v2.slice(0,7)}`);
 // Con Cloudflare aceptando, queda arriba y comprobado.
 fs.rmSync(m.p('http'));
 assert.equal(m.seguir({VINTAGE_RESPALDO_REINTENTO_SEG:'0'}).rc,0);assert.equal(m.estados().at(-1),`respaldo_version=bien local externo|${v2.slice(0,7)}`);
 const arriba=m.p('r2','respaldo-amado','objects','servidor-version');
 assert.deepEqual(fs.readdirSync(arriba).sort(),[v2+'.bundle',v2+'.bundle.sha256','restaurar-version.sh'].sort());
 assert.equal(suma(path.join(arriba,v2+'.bundle')),suma(m.paquete(v2)));
 const pedidos=fs.readFileSync(m.p('curl'),'utf8').length;
 assert.equal(m.seguir().rc,0);assert.equal(fs.readFileSync(m.p('curl'),'utf8').length,pedidos,'ya subido no se vuelve a subir');
 // La credencial nunca va en la línea del comando, ni en lo que queda en el disco.
 assert.ok(!fs.readFileSync(m.p('curl'),'utf8').includes(TOKEN));
 for(const f of fs.readdirSync(m.respaldos))if(fs.statSync(path.join(m.respaldos,f)).isFile())assert.ok(!fs.readFileSync(path.join(m.respaldos,f)).includes(TOKEN),f);
 // Restaurar desde la copia externa, en una máquina que no tiene ni el repositorio ni los paquetes.
 const destino=m.p('desde-afuera'),vacio=m.p('vacio');fs.mkdirSync(vacio);
 const copia=path.join(arriba,'restaurar-version.sh'),claves={CLOUDFLARE_ACCOUNT_ID:'cuenta',CLOUDFLARE_ADMIN_API_TOKEN:TOKEN,VINTAGE_RESPALDO_DIR:vacio};
 r=m.correr(copia,[v2,'--externo','respaldo-amado','--destino',destino],claves);
 assert.equal(r.rc,0,r.salida);assert.equal(git(destino,'rev-parse','HEAD'),v2);assert.ok(!r.salida.includes(TOKEN));
 // Lo de afuera dañado: se niega.
 fs.appendFileSync(path.join(arriba,v2+'.bundle'),'x');
 r=m.correr(copia,[v2,'--externo','respaldo-amado','--destino',m.p('otra')],claves);assert.equal(r.rc,3);assert.ok(!fs.existsSync(m.p('otra')));
 // Un nombre de bucket que no es un nombre de bucket no llega a Cloudflare.
 const n=mundo(t);n.publicar('v2',{'servidor/respaldo-externo':'../otra cosa\n'});assert.equal(n.seguir().rc,0);
 assert.equal(n.estados().at(-1).split('|')[0],'respaldo_version=fallo_externo bucket_invalido');assert.ok(!fs.existsSync(n.p('curl')));
});

test('el enganche es mínimo: va después de anotar la versión, no puede cambiar el resultado y no toca el instalador ni a SBS',()=>{
 const seguir=leer('seguir-version.sh');
 assert.match(seguir,/respaldar\(\) \{ \[ ! -f servidor\/respaldar-version\.sh \] \|\| timeout -k 10 600 nice bash servidor\/respaldar-version\.sh \|\| true; \}/);
 assert.ok(seguir.indexOf('echo "$NUEVA" > "$MARCA"')<seguir.lastIndexOf('\nrespaldar\n'),'recién con la versión anotada');
 assert.ok(seguir.indexOf('git checkout -q --force --detach "$ANTERIOR"')<seguir.lastIndexOf('\nrespaldar\n'));
 // El tiempo máximo del respaldo entra en el del servicio (15 minutos).
 assert.match(leer('systemd/vintage-version.service'),/TimeoutStartSec=15min/);
 assert.doesNotMatch(leer('instalar.sh')+leer('correr-sbs.sh')+leer('estrenar-sbs.sh'),/respald/i);
 // El respaldo no publica ni toca Mercado Libre, y las claves sólo las ve el usuario de los publicadores.
 const respaldar=leer('respaldar-version.sh');
 assert.doesNotMatch(respaldar+leer('restaurar-version.sh'),/mercadolibre|SBS_PASSWORD|440298103|systemctl/i);
 assert.match(respaldar,/-p User=vintage -p Group=vintage -p "EnvironmentFile=\$ETC\/publicadores\.secret"/);
 assert.doesNotMatch(respaldar+leer('restaurar-version.sh'),/Bearer \$\{?[A-Z_]+\}?"? *"?\$URL|-H "Authorization/,'la credencial no va como argumento');
});
