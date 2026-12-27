// Puerta de administración del servidor: sólo entra el workflow de claves corriendo en main, las claves se
// escriben sin mostrarse y nadie de afuera elige de dónde baja el código el publicador.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ESPERADO,EMISOR,FIJAS,Rechazo,armarArchivo,crearPuerta,llavesDeGitHub,verificarPase} from '../../servidor/recibidor.mjs';

const RAIZ=new URL('../../',import.meta.url);
const leer=f=>fs.readFileSync(new URL(f,RAIZ),'utf8');
const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const JWK={...publicKey.export({format:'jwk'}),kid:'k1'};
const llaves=async kid=>kid==='k1'?JWK:null;
const AHORA=Date.parse('2026-12-27T12:00:00Z');
const u=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
function pase(cambios={},{llave=privateKey,kid='k1',alg='RS256'}={}){
 const datos={iss:EMISOR,exp:AHORA/1000+300,nbf:AHORA/1000-10,...ESPERADO,...cambios};
 const cuerpo=u({alg,kid,typ:'JWT'})+'.'+u(datos);
 return cuerpo+'.'+crypto.sign('RSA-SHA256',Buffer.from(cuerpo),llave).toString('base64url');
}
const rechaza=(p,motivo)=>assert.rejects(()=>verificarPase(p,{llaves,ahora:AHORA}),e=>e instanceof Rechazo&&e.message===motivo,motivo);
const CLAVES='CLOUDFLARE_ACCOUNT_ID=cuenta\nCLOUDFLARE_ADMIN_API_TOKEN=adm-1\nIP_RISK_LISTS_TOKEN=tok\nSBS_EMAIL=a@b.c\nSBS_PASSWORD=Clave $con espacios#y=signos"\n';

test('entra el pase del workflow de claves en main; cualquier otro queda afuera',async()=>{
 assert.equal((await verificarPase(pase(),{llaves,ahora:AHORA})).repository,'trexxeseba/amadolibros-web');
 await rechaza(pase({repository:'otro/amadolibros-web'}),'pase_repository');
 await rechaza(pase({repository_id:'1'}),'pase_repository_id');
 await rechaza(pase({repository_owner_id:'1'}),'pase_repository_owner_id');
 await rechaza(pase({ref:'refs/heads/rama-de-alguien'}),'pase_ref');
 await rechaza(pase({event_name:'pull_request'}),'pase_event_name');
 await rechaza(pase({job_workflow_ref:'trexxeseba/amadolibros-web/.github/workflows/otro.yml@refs/heads/main'}),'pase_job_workflow_ref');
 await rechaza(pase({aud:'otra-cosa'}),'pase_aud');
 await rechaza(pase({iss:'https://otro.emisor'}),'pase_emisor');
 await rechaza(pase({exp:AHORA/1000-1}),'pase_vencido');
});
test('un pase firmado por otro, sin firma o con otra forma de firma no entra',async()=>{
 const otra=crypto.generateKeyPairSync('rsa',{modulusLength:2048}).privateKey;
 await rechaza(pase({}, {llave:otra}),'pase_firma_invalida');
 await rechaza(pase({}, {kid:'desconocida'}),'pase_llave_desconocida');
 await rechaza(u({alg:'none',kid:'k1'})+'.'+u({iss:EMISOR,exp:AHORA/1000+300,...ESPERADO})+'.','pase_firma_no_admitida');
 await rechaza(pase({}, {alg:'HS256'}),'pase_firma_no_admitida');
 await rechaza('','pase_mal_formado');await rechaza(undefined,'pase_mal_formado');await rechaza('a.b.c','pase_mal_formado');
});
test('las llaves de GitHub se piden con memoria: un pase falso no hace salir a buscarlas cada vez',async()=>{
 let pedidos=0;const l=llavesDeGitHub({traer:async()=>{pedidos++;return {keys:[JWK]};}});
 assert.equal((await l('k1')).kid,'k1');assert.equal(await l('falsa'),null);assert.equal(await l('falsa'),null);assert.equal((await l('k1')).kid,'k1');
 assert.equal(pedidos,1);
});

test('arma el archivo para systemd: valores tal cual, lo fijo lo pone el servidor',()=>{
 const {contenido,cargadas}=armarArchivo(CLAVES+'RESEND_API_KEY=\n');
 assert.deepEqual(cargadas,['CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_ADMIN_API_TOKEN','IP_RISK_LISTS_TOKEN','SBS_EMAIL','SBS_PASSWORD']);
 assert.ok(contenido.includes(`SBS_PASSWORD='Clave $con espacios#y=signos"'\n`));
 assert.ok(contenido.includes(`VINTAGE_REPO_URL=${FIJAS.VINTAGE_REPO_URL}\n`));
 assert.ok(contenido.includes('EN_RIESGO_MAILS=off\n')&&contenido.includes('VINTAGE_CIERRE_MAIL=off\n'));
 assert.ok(!contenido.includes('RESEND_API_KEY'));
});
test('rechaza lo que no corresponde y el motivo nombra la variable, nunca el valor',()=>{
 const falla=(texto,motivo)=>assert.throws(()=>armarArchivo(texto),e=>e instanceof Rechazo&&e.status===400&&e.message===motivo&&!e.message.includes('secreto'),motivo);
 falla(CLAVES+'VINTAGE_REPO_URL=https://github.com/otro/repo.git\n','variable_no_admitida:VINTAGE_REPO_URL');
 falla(CLAVES+'EN_RIESGO_MAILS=on\n','variable_no_admitida:EN_RIESGO_MAILS');
 falla(CLAVES+'LD_PRELOAD=/tmp/x.so\n','variable_no_admitida:LD_PRELOAD');
 falla(CLAVES.replace('SBS_PASSWORD=Clave',"SBS_PASSWORD=secreto'"),'valor_no_admitido:SBS_PASSWORD');
 falla(CLAVES.replace('SBS_EMAIL=a@b.c','SBS_EMAIL=secreto\\n'),'valor_no_admitido:SBS_EMAIL');
 falla(CLAVES+'SBS_EMAIL=secreto\n','variable_repetida:SBS_EMAIL');
 falla(CLAVES.replace(/SBS_PASSWORD=.*\n/,''),'faltan:SBS_PASSWORD');
 falla('SBS_EMAIL=a\nSBS_PASSWORD=\n','faltan:CLOUDFLARE_ACCOUNT_ID,CLOUDFLARE_ADMIN_API_TOKEN,IP_RISK_LISTS_TOKEN,SBS_PASSWORD');
 falla('esto no es una variable\n','linea_mal_formada');
});

function puerta(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'recibidor-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const archivo=path.join(dir,'publicadores'),lanzadas=[];let terminar;
 const atender=crearPuerta({archivo,llaves,ahora:()=>AHORA,lanzar:()=>{lanzadas.push(1);return new Promise(r=>{terminar=r;});}});
 return {archivo,lanzadas,terminar:x=>terminar(x),pedir:(metodo,ruta,cuerpo='',p=pase())=>atender({metodo,ruta,pase:p,cuerpo})};
}
test('sin pase válido no se escribe nada ni se ve el estado',async t=>{
 const p=puerta(t);
 for(const [m,r] of [['GET','/estado'],['POST','/claves'],['POST','/prueba']])
  await assert.rejects(()=>p.pedir(m,r,CLAVES,pase({ref:'refs/heads/otra'})),e=>e.status===403);
 await assert.rejects(()=>p.pedir('POST','/claves',CLAVES,'sin-pase'),e=>e.status===401);
 assert.ok(!fs.existsSync(p.archivo));assert.equal(p.lanzadas.length,0);
});
test('carga las claves, lanza una sola prueba y el estado cuenta cómo terminó sin mostrar claves',async t=>{
 const p=puerta(t);
 await assert.rejects(()=>p.pedir('POST','/prueba'),e=>e.status===409&&e.message==='faltan_las_claves');
 const r=await p.pedir('POST','/claves',CLAVES);
 assert.equal(r.status,200);assert.equal(r.json.prueba_lanzada,true);
 assert.ok(!JSON.stringify(r.json).includes('Clave $con'),'la respuesta nombra variables, no valores');
 assert.equal(fs.statSync(p.archivo).mode&0o777,0o640);
 assert.match(fs.readFileSync(p.archivo,'utf8'),/^SBS_PASSWORD='Clave \$con espacios#y=signos"'$/m);
 assert.equal((await p.pedir('GET','/estado')).json.prueba.estado,'corriendo');
 assert.equal((await p.pedir('POST','/prueba')).status,409,'no se pisa una prueba en curso');
 p.terminar({rc:0,memoria_pico_mb:512,salida:['Código: abc1234']});await new Promise(r=>setImmediate(r));
 const e=(await p.pedir('GET','/estado')).json;
 assert.equal(e.claves,'cargadas');assert.equal(e.prueba.estado,'terminada');assert.equal(e.prueba.rc,0);assert.equal(e.prueba.memoria_pico_mb,512);
 assert.ok(!JSON.stringify(e).includes('Clave $con'));
 assert.equal((await p.pedir('POST','/prueba')).status,202);assert.equal(p.lanzadas.length,2);
 await assert.rejects(()=>p.pedir('GET','/otra'),e=>e.status===404);
});

test('el servidor arranca con todo apagado y el instalador no enciende nada por su cuenta',()=>{
 const deseado=leer('servidor/deseado.conf');
 assert.match(deseado,/^SBS=apagado$/m,'SBS se enciende en el PR del corte, no antes');
 assert.doesNotMatch(leer('servidor/instalar.sh'),/systemctl (enable|start)[^\n]*vintage|touch [^\n]*encendido/);
 const aplicar=leer('servidor/aplicar-deseado.sh');
 assert.match(aplicar,/SBS_PASSWORD[^\n]*publicadores\.secret[^\n]*touch \/etc\/vintage\/sbs-encendido/,'sin claves no se enciende');
 assert.match(aplicar,/ufw delete allow 8443\/tcp/,'al cerrar el recibidor se cierra el puerto');
});
test('el workflow de claves exige la huella del servidor y no deja claves a la vista',()=>{
 const w=leer('.github/workflows/servidor-claves.yml');
 assert.match(w,/^on:\n  workflow_dispatch:/m);assert.doesNotMatch(w,/schedule:|pull_request|push:/);
 assert.match(w,/id-token: write/);assert.match(w,/audience=vintage-publicadores/);
 assert.ok(w.split('\n').filter(l=>/curl /.test(l)&&/BASE/.test(l)).every(l=>l.includes('--pinnedpubkey "sha256//$HUELLA"')),'todo pedido al servidor exige la huella');
 assert.doesNotMatch(w,/set -x|echo "?\$\{?(SBS_|CLOUDFLARE_|RESEND_|IP_RISK)/);
 assert.equal(ESPERADO.job_workflow_ref,'trexxeseba/amadolibros-web/.github/workflows/servidor-claves.yml@refs/heads/main');
});
