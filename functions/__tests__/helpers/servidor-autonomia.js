// Dobles para las pruebas de autonomía del servidor (reinicio y caída de GitHub). Todo ficticio y local: repositorios de
// mentira en una carpeta temporal, un git que se puede hacer fallar o colgar, y un systemctl que sólo anota.
// No contacta ningún servicio.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';

export const RAIZ=new URL('../../../',import.meta.url).pathname;
export const SERVIDOR=path.join(RAIZ,'servidor');
export const leer=f=>fs.readFileSync(path.join(RAIZ,f),'utf8');
export const CLAVE='clave-que-no-se-ve';
const GIT_REAL=spawnSync('bash',['-c','command -v git'],{encoding:'utf8'}).stdout.trim();
export const git=(cwd,...a)=>{const r=spawnSync(GIT_REAL,['-c','user.name=t','-c','user.email=t@t','-c','commit.gpgsign=false',...a],{cwd,encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout.trim();};
export const lineas=f=>fs.existsSync(f)?fs.readFileSync(f,'utf8').trim().split('\n').filter(Boolean):[];
export const esperar=ms=>new Promise(r=>setTimeout(r,ms));
export async function hasta(cond,ms=15000){const t=Date.now();while(!cond()){if(Date.now()-t>ms)throw new Error('no pasó a tiempo');await esperar(25);}}

// Carpeta con programas de mentira que van primero en el PATH.
//  git: con GIT_DOBLE=falla todo pedido de red termina con error enseguida (GitHub rechaza o no resuelve); con
//       GIT_DOBLE=cuelga se queda esperando (GitHub no contesta). Lo que no usa la red pasa al git de verdad.
//  systemctl: anota y sale bien.
export function programas(t){
 const bin=fs.mkdtempSync(path.join(os.tmpdir(),'autonomia-bin-'));t.after(()=>fs.rmSync(bin,{recursive:true,force:true}));
 const pedidos=path.join(bin,'pedidos-git'),systemctl=path.join(bin,'llamadas-systemctl');
 fs.writeFileSync(path.join(bin,'git'),`#!/usr/bin/env bash
orden=;saltar=
for a in "$@"; do
  if [ -n "$saltar" ]; then saltar=; continue; fi
  case "$a" in -c|-C) saltar=1;; -*) ;; *) orden=$a; break;; esac
done
case "$orden" in fetch|clone|ls-remote|pull|push)
  echo "$orden" >> "${pedidos}"
  case "\${GIT_DOBLE:-}" in
    falla) echo "fatal: unable to access 'https://github.com/': Could not resolve host: github.com" >&2; exit 128;;
    cuelga) exec sleep 600;;
  esac;;
esac
exec "${GIT_REAL}" "$@"
`,{mode:0o755});
 fs.writeFileSync(path.join(bin,'systemctl'),`#!/usr/bin/env bash\necho "$*" >> "${systemctl}"\n`,{mode:0o755});
 return {bin,PATH:bin+':'+process.env.PATH,pedidos:()=>lineas(pedidos),systemctl:()=>lineas(systemctl),olvidar:()=>{fs.rmSync(pedidos,{force:true});fs.rmSync(systemctl,{force:true});}};
}

// Corre un guion como lo corre systemd: en su propio grupo de procesos, para poder cortarlo entero (guion e hijos) como
// hace systemd al vencer TimeoutStartSec, o como pasa en un reinicio. cortar() es un SIGKILL: no corre ninguna limpieza.
export function lanzar(args,env){
 const h=spawn('bash',args,{env,detached:true,stdio:['ignore','pipe','pipe']});let salida='';
 h.stdout.on('data',d=>{salida+=d;});h.stderr.on('data',d=>{salida+=d;});
 const fin=new Promise(r=>h.on('close',(rc,senal)=>r({rc,senal,salida})));
 return {fin,cortar:()=>{try{process.kill(-h.pid,'SIGKILL');}catch{}return fin;}};
}

// seguir-version.sh contra un "GitHub" local: la rama servidor-aprobado de un repositorio de mentira, y el servidor como
// lo deja arranque.yml (un clon de esa rama). servidor/instalar.sh es un doble: anota, puede fallar o quedarse a mitad.
export function mundoVersion(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autonomia-version-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=(...x)=>path.join(dir,...x),origen=p('origen'),repo=p('opt'),marca=p('var/instalada'),anotar=p('pasos'),prog=programas(t);
 fs.mkdirSync(path.join(origen,'servidor'),{recursive:true});git(origen,'init','-q','-b','servidor-aprobado');
 fs.writeFileSync(path.join(origen,'servidor/instalar.sh'),'echo "instalar $(git rev-parse HEAD)" >> "$ANOTAR"\n[ -z "${INSTALAR_CUELGA:-}" ] || sleep 600\nexit "${INSTALAR_RC:-0}"\n');
 fs.writeFileSync(path.join(origen,'n'),'0');git(origen,'add','-A');git(origen,'commit','-q','-m','v0');
 git(dir,'clone','-q','--depth=1','--branch','servidor-aprobado','file://'+origen,repo);
 let n=0;
 const aprobar=()=>{fs.writeFileSync(path.join(origen,'n'),String(++n));git(origen,'commit','-q','-am','v'+n);return git(origen,'rev-parse','HEAD');};
 const env=extra=>({PATH:prog.PATH,HOME:dir,ANOTAR:anotar,VINTAGE_REPO_SERVIDOR:repo,VINTAGE_VERSION_ARCHIVO:p('no-existe'),VINTAGE_VERSION_LOCK:p('version.lock'),VINTAGE_VERSION_MARCA:marca,...extra});
 const SCRIPT=path.join(SERVIDOR,'seguir-version.sh');
 const correr=(extra={})=>{const r=spawnSync('bash',[SCRIPT],{encoding:'utf8',env:env(extra)});return {rc:r.status,salida:r.stdout+r.stderr};};
 // Muchas revisiones seguidas en un solo proceso: devuelve el código de salida de cada una.
 const ciclos=(veces,extra={})=>spawnSync('bash',['-c','for i in $(seq "$1"); do bash "$2" >/dev/null 2>&1; echo $?; done','-',String(veces),SCRIPT],{encoding:'utf8',env:env(extra)}).stdout.trim().split('\n').map(Number);
 return {dir,p,origen,repo,marca,prog,aprobar,correr,ciclos,env,SCRIPT,
  empezar:(extra={})=>lanzar([SCRIPT],env(extra)),
  cabeza:()=>git(repo,'rev-parse','HEAD'),instalada:()=>fs.existsSync(marca)?fs.readFileSync(marca,'utf8').trim():null,
  pasos:()=>lineas(anotar),limpio:()=>git(repo,'status','--porcelain')===''};
}

// correr-sbs.sh contra un repositorio de mentira, como servidor-sbs.test.js: publicador, base, aviso y estado son dobles
// que sólo anotan. Con RUN_CUELGA el publicador se queda a mitad (para cortarlo).
export function mundoSbs(t,{hermes=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'autonomia-sbs-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const repo=path.join(dir,'origen'),prog=programas(t),escribir=(f,x)=>{fs.mkdirSync(path.dirname(path.join(repo,f)),{recursive:true});fs.writeFileSync(path.join(repo,f),x);};
 fs.mkdirSync(repo);git(repo,'init','-q','-b','main');
 escribir('scripts/vintage-local/campaign.json',JSON.stringify({ejecutor:'nube',nube:{modo:'real'}}));
 escribir('scripts/vintage-cloud/ritmo-auto.mjs','');
 escribir('scripts/vintage-cloud/key.mjs',`import fs from 'node:fs';if(process.argv[2]==='crear'){fs.appendFileSync(process.env.GITHUB_ENV,'VINTAGE_RENEW_SECRET=${CLAVE}\\n');}else fs.appendFileSync(process.env.ANOTAR,'borrar\\n');`);
 escribir('scripts/vintage-cloud/run.mjs',`import fs from 'node:fs';const a=process.argv,d=a[a.indexOf('--dir')+1];if(process.env.LISTA_VISTA&&process.env.VINTAGE_HERMES_PUBLICADAS)fs.copyFileSync(process.env.VINTAGE_HERMES_PUBLICADAS,process.env.LISTA_VISTA);fs.appendFileSync(process.env.ANOTAR,'run '+a[a.indexOf('--accion')+1]+' '+fs.existsSync(process.env.VINTAGE_HERMES_PUBLICADAS??'')+'\\n');fs.writeFileSync(d+'/connection.json','x');fs.writeFileSync(d+'/publisher.sqlite','x');if(process.env.RUN_CUELGA)await new Promise(r=>setTimeout(r,600000));`);
 escribir('scripts/vintage-cloud/d1.mjs','export const d1Client=()=>async()=>[];');
 escribir('scripts/vintage-cloud/aviso.mjs',`import fs from 'node:fs';fs.appendFileSync(process.env.ANOTAR,'aviso '+process.argv.includes('--fallo')+'\\n');`);
 escribir('scripts/vintage-cloud/servidor-estado.mjs',`import fs from 'node:fs';fs.appendFileSync(process.env.ANOTAR,'estado '+process.argv.slice(3,5).join(' ')+'\\n');`);
 git(repo,'add','-A');git(repo,'commit','-q','-m','x');
 if(hermes){git(repo,'checkout','-q','-b','hermes-datos');escribir('publicadas-vintage.json','{"lista":1}');git(repo,'add','-A');git(repo,'commit','-q','-m','d');git(repo,'checkout','-q','main');}
 const marca=path.join(dir,'instalada');fs.writeFileSync(marca,git(repo,'rev-parse','main')+'\n');
 const anotar=path.join(dir,'pasos'),base=path.join(dir,'base'),SCRIPT=path.join(SERVIDOR,'correr-sbs.sh');
 const env=extra=>({PATH:prog.PATH,HOME:dir,ANOTAR:anotar,VINTAGE_BASE:base,VINTAGE_VERSION_MARCA:marca,VINTAGE_REPO_SERVIDOR:path.join(dir,'sin-ayuda'),VINTAGE_REPO_URL:'file://'+repo,CLOUDFLARE_ACCOUNT_ID:'a',CLOUDFLARE_ADMIN_API_TOKEN:'b',IP_RISK_LISTS_TOKEN:'c',SBS_EMAIL:'d',SBS_PASSWORD:'e',...extra});
 const correr=(accion='publicar',extra={})=>{const antes=lineas(anotar).length,t0=Date.now(),r=spawnSync('bash',[SCRIPT,accion],{encoding:'utf8',env:env(extra)});
  return {rc:r.status,salida:r.stdout+r.stderr,pasos:lineas(anotar).slice(antes),ms:Date.now()-t0};};
 const enHermes=x=>{git(repo,'checkout','-q','hermes-datos');escribir('publicadas-vintage.json',x);git(repo,'add','-A');git(repo,'commit','-q','-m','lista');git(repo,'checkout','-q','main');};
 return {dir,base,marca,prog,correr,enHermes,env,SCRIPT,pasos:()=>lineas(anotar),empezar:(accion='publicar',extra={})=>lanzar([SCRIPT,accion],env(extra)),
  sobras:()=>fs.existsSync(base)?fs.readdirSync(base).filter(f=>f.startsWith('tmp.')):[]};
}

// Cierre de importaciones de un programa de Node: todos los archivos del repositorio que carga, directa o indirectamente.
export function cierre(entrada){
 const vistos=new Set();
 const ir=f=>{if(vistos.has(f)||!fs.existsSync(f))return;vistos.add(f);
  for(const m of fs.readFileSync(f,'utf8').matchAll(/(?:import|export)\s[^'"]*?from\s*['"](\.[^'"]+)['"]|import\s*['"](\.[^'"]+)['"]|import\(\s*['"](\.[^'"]+)['"]\s*\)/g))ir(path.resolve(path.dirname(f),m[1]??m[2]??m[3]));};
 ir(path.join(RAIZ,entrada));return [...vistos].map(f=>path.relative(RAIZ,f)).sort();
}
// De esos archivos, los que le piden algo a GitHub (por la web o con git).
export const pidenAGitHub=entrada=>cierre(entrada).filter(f=>fs.readFileSync(path.join(RAIZ,f),'utf8').split('\n').some(l=>!/^\s*\/\//.test(l)&&/https:\/\/(api\.|raw\.)?github(usercontent)?\.com|execFile\w*\(\s*['"]git['"]|spawn\w*\(\s*['"]git['"]/.test(l)));
