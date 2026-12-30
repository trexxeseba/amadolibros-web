// Ensayo del conjunto (1251 + 1249 + 1259 + 1258): la copia local de las listas del filtro, encendida a mano, con el
// lanzador real de SBS (servidor/correr-sbs.sh) y los programas reales (run.mjs, vigia.mjs, key.mjs, aviso.mjs), con GitHub
// entero caído y con sólo api.github.com caído. Y la vuelta atrás de seguir-version.sh con las unidades reales que cambia
// la copia local. Todo con dobles: un git que se puede hacer fallar, y una red de mentira cargada en cada proceso de Node.
// Nada sale de la máquina; las listas son inventadas y no hay claves ni direcciones de verdad.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {RAIZ,leer,lineas,git,hasta,programas,cierre,mundoVersion} from './helpers/servidor-autonomia.js';
import {guardarCopia,ARCHIVO} from '../../scripts/lib/ip-risk-copia.mjs';
import {LISTAS_FICTICIAS} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';

const HORA=3600000,LLAVE='llave-de-listas-ficticia-que-no-se-ve',TEXTO=JSON.stringify(LISTAS_FICTICIAS);
const UNIDAD_VIGIA='servidor/systemd/vintage-vigia.service',UNIDAD_SBS='servidor/systemd/vintage-sbs.service';
// Las variables que la unidad le da al programa (sus líneas Environment=), tal como están en el repositorio.
const deLaUnidad=f=>Object.fromEntries([...leer(f).matchAll(/^Environment="?([A-Z_]+)=([^"\n]*)"?$/gm)].map(m=>[m[1],m[2]]));

// ───────────── a) Sigue apagada ─────────────

test('la copia local sigue apagada: nada en el repositorio la enciende, y las unidades sólo traen las 72 horas',()=>{
 const encendida=[];
 const mirar=d=>{for(const e of fs.readdirSync(path.join(RAIZ,d),{withFileTypes:true})){const r=d+'/'+e.name;
  if(e.isDirectory()){if(!/node_modules|__tests__|\/test$/.test(r))mirar(r);continue;}
  if(!/\.(sh|service|timer|yml|yaml|example|ps1|toml|json|mjs|js)$/.test(e.name))continue;
  for(const l of fs.readFileSync(path.join(RAIZ,r),'utf8').split('\n'))if(!/^\s*(#|\/\/|\*)/.test(l)&&/IP_RISK_COPIA_LOCAL["']?\s*[:=]\s*["']?1\b/.test(l.replace(/\/\/.*$/,'')))encendida.push(r+': '+l.trim());}};
 for(const d of ['servidor','.github','scripts','worker-sync','functions/_shared'])mirar(d);
 assert.deepEqual(encendida,[],'ningún guion, unidad, workflow ni programa pone IP_RISK_COPIA_LOCAL=1');
 for(const u of [UNIDAD_VIGIA,UNIDAD_SBS]){const v=deLaUnidad(u);assert.equal(v.IP_RISK_COPIA_LOCAL_MAX_HORAS,'72',u);assert.equal(v.IP_RISK_COPIA_LOCAL,undefined,u);}
 assert.doesNotMatch(leer('servidor/publicadores.secret.example')+leer('servidor/recibir-claves.sh')+leer('servidor/correr-sbs.sh')+leer('servidor/instalar.sh'),/IP_RISK_COPIA_LOCAL/);
});

// ───────────── b) Lanzador real y programas reales ─────────────

// El servidor de SBS: "GitHub" es un repositorio local con el código REAL que carga el publicador (lo que importan run.mjs,
// key.mjs, aviso.mjs, servidor-estado.mjs y ritmo-auto.mjs) y una campaña de prueba en modo real. Cada proceso de Node
// arranca con una red de mentira que anota cada pedido.
function servidorSbs(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'conjunto-listas-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const p=(...x)=>path.join(dir,...x),origen=p('origen'),prog=programas(t),red=p('red.mjs'),pedidos=p('pedidos'),copia=p('estado/listas-pi');
 fs.mkdirSync(origen);git(origen,'init','-q','-b','main');
 const archivos=new Set(['scripts/vintage-cloud/run.mjs','scripts/vintage-cloud/key.mjs','scripts/vintage-cloud/aviso.mjs','scripts/vintage-cloud/servidor-estado.mjs','scripts/vintage-cloud/ritmo-auto.mjs','scripts/vintage-cloud/d1.mjs','scripts/vintage-cloud/vigia.mjs'].flatMap(cierre));
 for(const f of archivos){fs.mkdirSync(path.dirname(path.join(origen,f)),{recursive:true});fs.copyFileSync(path.join(RAIZ,f),path.join(origen,f));}
 fs.writeFileSync(path.join(origen,'scripts/vintage-local/campaign.json'),JSON.stringify({target_total:80000,ejecutor:'nube',nube:{modo:'real',tanda:50,tope_diario:300,robusto:false}}));
 git(origen,'add','-A');git(origen,'commit','-q','-m','codigo');
 git(origen,'checkout','-q','-b','hermes-datos');fs.writeFileSync(path.join(origen,'publicadas-vintage.json'),'{"MLU1":{}}');git(origen,'add','-A');git(origen,'commit','-q','-m','lista');git(origen,'checkout','-q','main');
 fs.writeFileSync(p('instalada'),git(origen,'rev-parse','main')+'\n');
 // Red de mentira. api.github.com: según API_GITHUB (ok | caido | un código HTTP). La base contesta vacío. El servidor de
 // renovación sólo acepta cuidar el token. Mercado Libre, SBS y cualquier otro destino: 404, y queda anotado.
 fs.writeFileSync(red,`import fs from 'node:fs';
const programa=(process.argv[1]??'').split('/').pop()+(process.argv.includes('--accion')?':'+process.argv[process.argv.indexOf('--accion')+1]:'');
const anota=x=>fs.appendFileSync(${JSON.stringify(pedidos)},JSON.stringify({programa,...x})+'\\n');
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json'}});
globalThis.fetch=async(url,opts={})=>{
 const u=new URL(String(url?.url??url)),host=u.host,metodo=(opts.method??'GET').toUpperCase(),modo=process.env.API_GITHUB;
 if(host==='api.github.com'){anota({host});if(modo==='ok')return new Response(${JSON.stringify(TEXTO)},{status:200});if(modo==='caido')throw new TypeError('fetch failed');return new Response('no',{status:Number(modo)});}
 if(host==='api.cloudflare.com'){const c=JSON.parse(opts.body??'{}');if(/servidor_estado/.test(c.sql??'')&&/INSERT|REPLACE|UPDATE/i.test(c.sql))anota({host,estado:(c.params??[]).slice(0,2).join('=')});else anota({host});return json({success:true,result:[{results:[]}]});}
 if(u.pathname==='/operations/vintage-renew'){const c=JSON.parse(opts.body??'{}');anota({host,renovacion:c.action});return c.action==='keepalive'?json({refreshed:false,expires_at:Date.now()+5*3600000}):json({error:'no_esperado'},500);}
 if(host==='api.resend.com'){const c=JSON.parse(opts.body??'{}');anota({host,mail:c.subject});return json({id:'x'});}
 anota({host,metodo,ruta:u.pathname,otro:true});return json({},404);
};
`);
 // node de mentira: el de verdad, con la red de mentira cargada antes que nada.
 const bin=p('bin');fs.mkdirSync(bin);
 fs.writeFileSync(bin+'/node',`#!/usr/bin/env bash\nexec "${process.execPath}" --no-warnings --import "${red}" "$@"\n`,{mode:0o755});
 const base=p('sbs'),PATH=bin+':'+prog.PATH;
 const entorno=extra=>({PATH,HOME:dir,VINTAGE_BASE:base,VINTAGE_VERSION_MARCA:p('instalada'),VINTAGE_REPO_URL:'file://'+origen,VINTAGE_REPO_SERVIDOR:RAIZ.replace(/\/$/,''),VINTAGE_LLAVE_REPO:p('no-hay-llave'),
  CLOUDFLARE_ACCOUNT_ID:'cuenta-ficticia',CLOUDFLARE_ADMIN_API_TOKEN:'ficticio',IP_RISK_LISTS_TOKEN:LLAVE,SBS_EMAIL:'nadie@prueba.invalid',SBS_PASSWORD:'ficticia',
  RESEND_API_KEY:'clave-de-mail-ficticia',PRECIO_GANADOR_EMAIL_TO:'destino@prueba.invalid',EN_RIESGO_MAILS:'off',VINTAGE_CIERRE_MAIL:'off',VINTAGE_GIT_ESPERA:'20',
  // Lo que le da la unidad real al servicio (las 72 horas incluidas), y la carpeta de la copia en la carpeta de prueba.
  ...deLaUnidad(UNIDAD_SBS),IP_RISK_COPIA_LOCAL_DIR:copia,API_GITHUB:'ok',...extra});
 const leerPedidos=()=>lineas(pedidos).map(l=>JSON.parse(l));
 const resumen=(r,ps)=>({rc:r.status,salida:r.stdout+r.stderr,pedidos:ps,reporte:(()=>{const m=(r.stdout??'').match(/=== REPORTE ===\n(\{.*\})/);return m?JSON.parse(m[1]):null;})(),
  renovaciones:ps.filter(x=>x.renovacion).map(x=>x.renovacion),mails:ps.filter(x=>x.mail).map(x=>x.mail),estados:ps.filter(x=>x.estado).map(x=>x.estado),
  aGitHub:ps.filter(x=>x.host==='api.github.com').length,otros:ps.filter(x=>x.otro).map(x=>`${x.metodo} ${x.host}${x.ruta}`),deRun:ps.filter(x=>x.programa.startsWith('run.mjs'))});
 const correr=(accion,extra={})=>{fs.rmSync(pedidos,{force:true});prog.olvidar();const r=spawnSync('bash',[path.join(RAIZ,'servidor/correr-sbs.sh'),accion],{encoding:'utf8',env:entorno(extra),timeout:120000});return {...resumen(r,leerPedidos()),git:prog.pedidos()};};
 // El vigía como lo lanza su unidad: node scripts/vintage-cloud/vigia.mjs, en la copia del código, con las variables de la unidad.
 const vigia=(extra={})=>{fs.rmSync(pedidos,{force:true});const u=deLaUnidad(UNIDAD_VIGIA);delete u.NODE_OPTIONS;
  const r=spawnSync(bin+'/node',['--experimental-sqlite','scripts/vintage-cloud/vigia.mjs'],{cwd:base+'/repo',encoding:'utf8',env:{...entorno(extra),...u,IP_RISK_COPIA_LOCAL_DIR:copia,...extra},timeout:60000});return resumen(r,leerPedidos());};
 return {dir,p,base,copia,correr,vigia,ENCENDIDA:{IP_RISK_COPIA_LOCAL:'1'}};
}
const sinSecretos=(...rs)=>{for(const r of rs)for(const s of [LLAVE,'clave-de-mail-ficticia'])assert.ok(!r.salida.includes(s)&&!JSON.stringify(r.pedidos).includes(s),'no aparece ninguna clave');};
const SOLO_VIGILA=r=>{assert.deepEqual(r.renovaciones,['keepalive'],'al servidor de renovación sólo se le pide cuidar el token');
 assert.deepEqual(r.otros.filter(x=>!/^GET /.test(x)),[],'ninguna escritura en Mercado Libre, SBS ni otro lado: '+r.otros);assert.deepEqual(r.otros.filter(x=>/sbs|proveedor/i.test(x)),[],'no se le pide nada al proveedor');};

test('apagada (como va a quedar instalada): con api.github.com caído el lanzador real no cuida el token, igual que hoy, aunque haya una copia en el disco',t=>{
 const s=servidorSbs(t);
 const antes=s.correr('keepalive');assert.equal(antes.rc,0,antes.salida);assert.equal(antes.reporte.estado,'token_vigente');assert.deepEqual(antes.renovaciones,['keepalive']);
 assert.equal(fs.existsSync(s.copia),false,'apagada no guarda ninguna copia');assert.deepEqual(antes.estados.filter(x=>/listas_pi/.test(x)),[],'ni anota nada nuevo');assert.deepEqual(antes.mails,[]);
 // Una copia buena puesta a mano no cambia nada mientras esté apagada.
 assert.equal(guardarCopia(s.copia,TEXTO,{grupos:LISTAS_FICTICIAS.patrones.length}).guardada,true);
 const r=s.correr('keepalive',{API_GITHUB:'caido'});
 assert.notEqual(r.rc,0);assert.match(r.salida,/listas_pi_sin_red/);assert.deepEqual(r.renovaciones,[]);assert.equal(r.reporte,null,'run.mjs no llegó a arrancar');
 assert.deepEqual(r.deRun.map(x=>x.host),['api.github.com'],'un solo pedido, a GitHub, y nada más: lo de hoy');
 const v=s.vigia({API_GITHUB:'caido'});assert.notEqual(v.rc,0);assert.match(v.salida,/listas_pi_sin_red/);assert.deepEqual(v.pedidos.map(x=>x.host),['api.github.com']);
 sinSecretos(antes,r,v);
});

test('encendida, 72 horas, GitHub ENTERO caído: el lanzador real no publica (sin lista de Hermes) y cuida el token con la copia; el vigía arranca',t=>{
 const s=servidorSbs(t),E=s.ENCENDIDA;
 // Con todo andando, una corrida que cuida el token deja la copia sembrada y lo anota.
 const siembra=s.correr('keepalive',E);assert.equal(siembra.rc,0,siembra.salida);assert.deepEqual(siembra.estados,['listas_pi_sbs=al_dia copia_guardada']);assert.deepEqual(siembra.mails,[]);
 assert.ok(fs.existsSync(path.join(s.copia,ARCHIVO)));
 // Cae GitHub entero: ni git (lista de Hermes) ni api.github.com (listas del filtro).
 const caido={...E,API_GITHUB:'caido',GIT_DOBLE:'falla'};
 const r=s.correr('publicar',caido);
 assert.equal(r.rc,1,r.salida);assert.match(r.salida,/No se pudo leer lo publicado por Hermes: no se publica nada en esta corrida\. Sólo se cuida el token\./);
 assert.match(r.salida,/Versión aprobada ya instalada en esta máquina/);assert.deepEqual(r.git,['fetch'],'un solo pedido de git, el de la lista, que falla');
 assert.equal(r.reporte.accion,'keepalive','el lanzador bajó la corrida a cuidar el token');assert.equal(r.reporte.estado,'token_vigente');
 assert.deepEqual([r.reporte.listas_pi.origen,r.reporte.listas_pi.max_horas],['copia_local',72]);
 SOLO_VIGILA(r);assert.ok(r.estados.includes('listas_pi_sbs=copia_local edad_h:0 max_h:72'),r.estados.join(' | '));assert.ok(r.estados.includes('sbs_lista_hermes=no_se_pudo_leer'));
 assert.equal(r.mails.filter(m=>/vigila con la copia local/.test(m)).length,1,'un aviso al entrar en contingencia: '+r.mails);
 // La corrida que sólo cuida la sesión: bien, con la copia, y sin repetir el aviso de contingencia.
 const k=s.correr('keepalive',caido);assert.equal(k.rc,0,k.salida);assert.equal(k.reporte.estado,'token_vigente');SOLO_VIGILA(k);assert.deepEqual(k.git,[]);assert.deepEqual(k.mails.filter(m=>/copia local/.test(m)),[]);
 // El vigía, como lo lanza su unidad: arranca con la copia y llega a la base. No muere al cargar.
 const v=s.vigia(caido);assert.doesNotMatch(v.salida,/listas_pi_sin_red|listas_pi_http/,v.salida);assert.ok(v.pedidos.some(x=>x.host==='api.cloudflare.com'&&x.programa==='vigia.mjs'),'el vigía llega a leer la base');
 assert.ok(v.estados.includes('listas_pi_vigia=copia_local edad_h:0 max_h:72'),v.estados.join(' | '));assert.deepEqual(v.otros.filter(x=>!/^GET /.test(x)),[],'y no escribe en Mercado Libre');
 assert.match(v.salida,/"listas_pi":"copia_local"/);
 sinSecretos(siembra,r,k,v);
});

test('encendida, 72 horas, sólo api.github.com caído: lee la lista de Hermes, cuida el token y se corta antes de preparar o publicar; el vigía arranca',t=>{
 const s=servidorSbs(t),E=s.ENCENDIDA;assert.equal(s.correr('keepalive',E).rc,0);
 const caido={...E,API_GITHUB:'caido'};
 const r=s.correr('publicar',caido);
 assert.notEqual(r.rc,0,r.salida);assert.doesNotMatch(r.salida,/No se pudo leer lo publicado por Hermes/);assert.deepEqual(r.git,['fetch'],'la lista de Hermes se leyó por git');
 assert.deepEqual([r.reporte.accion,r.reporte.estado,r.reporte.error],['publicar','fallo','listas_pi_copia_local_no_publica']);
 SOLO_VIGILA(r);assert.ok(r.estados.includes('listas_pi_sbs=copia_local edad_h:0 max_h:72'));assert.ok(r.estados.includes('sbs_lista_hermes=leida'));
 assert.deepEqual(fs.readdirSync(s.base+'/motor'),[],'no quedó nada preparado: ni planilla, ni conexión, ni cola');
 const v=s.vigia(caido);assert.doesNotMatch(v.salida,/listas_pi_sin_red/);assert.ok(v.pedidos.some(x=>x.host==='api.cloudflare.com'&&x.programa==='vigia.mjs'));
 // Copia vencida (72 horas y un minuto): no arranca, no cuida el token, y avisa una vez que se quedó sin listas.
 const f=path.join(s.copia,ARCHIVO),c=JSON.parse(fs.readFileSync(f,'utf8'));
 fs.rmSync(f);assert.equal(guardarCopia(s.copia,c.contenido,{grupos:c.grupos,ahora:Date.now()-72*HORA-60000}).guardada,true);
 const vencida=s.correr('keepalive',caido);assert.notEqual(vencida.rc,0);assert.match(vencida.salida,/listas_pi_sin_red/);assert.deepEqual(vencida.renovaciones,[]);
 assert.ok(vencida.estados.includes('listas_pi_sbs=sin_listas copia_vencida edad_h:72 max_h:72'),vencida.estados.join(' | '));assert.equal(vencida.mails.filter(m=>/venció/.test(m)).length,1,'un aviso al vencer: '+vencida.mails);
 assert.deepEqual(s.correr('keepalive',caido).mails.filter(m=>/venció|copia local/.test(m)),[],'y no lo repite en la vuelta siguiente');
 // Credencial rechazada: no se tapa con la copia, aunque esté fresca. Tampoco se cuida el token.
 fs.rmSync(f);assert.equal(guardarCopia(s.copia,c.contenido,{grupos:c.grupos}).guardada,true);
 const rechazada=s.correr('keepalive',{...E,API_GITHUB:'401'});assert.notEqual(rechazada.rc,0);assert.match(rechazada.salida,/listas_pi_http_401/);assert.deepEqual(rechazada.renovaciones,[]);
 assert.ok(rechazada.estados.some(x=>/^listas_pi_sbs=sin_listas descarga:http_401$/.test(x)),rechazada.estados.join(' | '));
 // Vuelve la descarga: listas recién bajadas, copia renovada, aviso de recuperación.
 const vuelve=s.correr('keepalive',E);assert.equal(vuelve.rc,0,vuelve.salida);assert.ok(vuelve.estados.includes('listas_pi_sbs=al_dia copia_guardada'));assert.equal(vuelve.reporte.listas_pi,undefined);
 assert.equal(vuelve.mails.filter(m=>/volvió a bajar las listas/.test(m)).length,1,vuelve.mails.join(' | '));
 sinSecretos(r,v,rechazada,vencida,vuelve);
});

// ───────────── c) Vuelta atrás con las unidades reales ─────────────

// La versión anterior de cada unidad: la de hoy sin lo que agrega la copia local (las 72 horas y la carpeta que puede escribir el vigía).
const sinCopiaLocal=f=>{const l=leer(f).split('\n'),fuera=new Set();
 l.forEach((x,i)=>{if(/^Environment=IP_RISK_COPIA_LOCAL_MAX_HORAS=|^ReadWritePaths=-\/var\/lib\/vintage\/listas-pi$/.test(x)){fuera.add(i);for(let j=i-1;j>=0&&/^#/.test(l[j]);j--)fuera.add(j);}});
 return l.filter((_,i)=>!fuera.has(i)).join('\n');};
const TIMERS={'servidor/systemd/vintage-vigia.timer':leer('servidor/systemd/vintage-vigia.timer'),'servidor/systemd/vintage-sbs.timer':leer('servidor/systemd/vintage-sbs.timer')};
const ANTERIOR={...TIMERS,[UNIDAD_VIGIA]:sinCopiaLocal(UNIDAD_VIGIA),[UNIDAD_SBS]:sinCopiaLocal(UNIDAD_SBS)};
const NUEVA={[UNIDAD_VIGIA]:leer(UNIDAD_VIGIA),[UNIDAD_SBS]:leer(UNIDAD_SBS)};
const RESPALDO='var/antes-de-instalar';

test('vuelta atrás con las unidades reales del vigía y de SBS: si la versión con la copia local falla al instalar, quedan las unidades anteriores, enteras',async t=>{
 for(const u of [UNIDAD_VIGIA,UNIDAD_SBS]){assert.notEqual(ANTERIOR[u],NUEVA[u]);assert.doesNotMatch(ANTERIOR[u],/IP_RISK_COPIA_LOCAL|listas-pi/);assert.match(ANTERIOR[u],/^ExecStart=/m);}
 const m=mundoVersion(t);m.aprobar(ANTERIOR);assert.equal(m.correr().rc,0);
 const antes=m.instalado(),v0=m.cabeza();
 assert.deepEqual(antes.habilitados,['vintage-sbs.timer','vintage-vigia.timer']);
 assert.equal(antes.unidades['vintage-vigia.service'],ANTERIOR[UNIDAD_VIGIA]);assert.equal(antes.unidades['vintage-sbs.service'],ANTERIOR[UNIDAD_SBS]);
 const v1=m.aprobar(NUEVA);
 // 1. La instalación falla después de copiar las unidades nuevas: se reponen las anteriores y se recarga systemd.
 m.prog.olvidar();const falla=m.correr({INSTALAR_RC:'1'});
 assert.equal(falla.rc,1);assert.match(falla.salida,/con sus guiones y unidades repuestos/);
 assert.deepEqual(m.instalado(),antes,'unidades, horarios habilitados y activos, como antes');assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);
 assert.doesNotMatch(m.instalado().unidades['vintage-vigia.service'],/IP_RISK_COPIA_LOCAL|ReadWritePaths/);assert.doesNotMatch(m.instalado().unidades['vintage-sbs.service'],/IP_RISK_COPIA_LOCAL/);
 assert.ok(m.prog.systemctl().filter(x=>x==='daemon-reload').length>=2,'systemd se recarga también al reponer');
 assert.deepEqual(m.prog.estados(),[`version_instalacion=fallo vuelta_atras_completa ${v1.slice(0,7)}`]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
 // 2. La instalación se corta (SIGKILL) con las unidades nuevas ya copiadas, y GitHub está caído: la revisión siguiente repone igual.
 const c=m.empezar({INSTALAR_CUELGA:'1'});await hasta(()=>m.instalado().unidades['vintage-vigia.service']===NUEVA[UNIDAD_VIGIA]&&m.pasos().length>=3);
 assert.equal((await c.cortar()).senal,'SIGKILL');
 assert.equal(m.instalado().unidades['vintage-sbs.service'],NUEVA[UNIDAD_SBS],'así queda tras el corte: unidades nuevas con la versión anterior anotada');assert.equal(m.instalada(),v0);
 m.prog.olvidar();assert.notEqual(m.correr({GIT_DOBLE:'falla'}).rc,0);
 assert.deepEqual(m.instalado(),antes);assert.deepEqual([m.instalada(),m.cabeza()],[v0,v0]);assert.equal(fs.existsSync(m.p(RESPALDO)),false);
 // 3. Y cuando instala bien, quedan las nuevas, con las 72 horas y sin la variable de encendido.
 const ok=m.correr();assert.equal(ok.rc,0,ok.salida);assert.deepEqual([m.instalada(),m.cabeza()],[v1,v1]);
 const ahora=m.instalado();assert.equal(ahora.unidades['vintage-vigia.service'],NUEVA[UNIDAD_VIGIA]);assert.equal(ahora.unidades['vintage-sbs.service'],NUEVA[UNIDAD_SBS]);
 assert.deepEqual(ahora.habilitados,antes.habilitados,'los horarios no cambian');
});
