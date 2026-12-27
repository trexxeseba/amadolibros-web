#!/usr/bin/env node
// Puerta de administración del servidor de los publicadores. No hay SSH con llave cargada: lo único que puede
// hablarle es el workflow .github/workflows/servidor-claves.yml corriendo en main, que se identifica con el
// pase firmado por GitHub (OIDC). Por acá entran las claves (del cofre de GitHub al archivo del servidor, sin
// pasar por ninguna persona ni por el repositorio) y se pide la corrida de prueba, que no publica.
// Sólo está abierta mientras servidor/deseado.conf diga RECIBIDOR=abierto.
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import {spawn} from 'node:child_process';

export const EMISOR='https://token.actions.githubusercontent.com';
export const ESPERADO=Object.freeze({
 aud:'vintage-publicadores',
 repository:'trexxeseba/amadolibros-web',
 repository_id:'1129825598',
 repository_owner_id:'214743208',
 ref:'refs/heads/main',
 event_name:'workflow_dispatch',
 job_workflow_ref:'trexxeseba/amadolibros-web/.github/workflows/servidor-claves.yml@refs/heads/main',
});
// Las que el publicador necesita sí o sí, y las que pueden venir vacías.
export const OBLIGATORIAS=Object.freeze(['CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_ADMIN_API_TOKEN','IP_RISK_LISTS_TOKEN','SBS_EMAIL','SBS_PASSWORD']);
export const OPCIONALES=Object.freeze(['CLOUDFLARE_API_TOKEN','RESEND_API_KEY','PRECIO_GANADOR_EMAIL_TO']);
// Esto lo fija el servidor: quien manda las claves no elige de dónde se baja el código ni prende mails.
export const FIJAS=Object.freeze({VINTAGE_REPO_URL:'https://github.com/trexxeseba/amadolibros-web.git',EN_RIESGO_MAILS:'off',VINTAGE_CIERRE_MAIL:'off'});

const b64=s=>Buffer.from(s,'base64url');
export class Rechazo extends Error{constructor(motivo,status=401){super(motivo);this.status=status;}}

// Comprueba la firma de GitHub y que el pase sea de ESTE repositorio, en main, lanzado a mano desde ESE workflow.
export async function verificarPase(token,{llaves,ahora=Date.now(),esperado=ESPERADO}={}){
 const partes=String(token??'').split('.');
 if(partes.length!==3)throw new Rechazo('pase_mal_formado');
 let cabeza,datos;
 try{cabeza=JSON.parse(b64(partes[0]));datos=JSON.parse(b64(partes[1]));}catch{throw new Rechazo('pase_mal_formado');}
 if(cabeza.alg!=='RS256'||typeof cabeza.kid!=='string')throw new Rechazo('pase_firma_no_admitida');
 const jwk=(await llaves(cabeza.kid))??null;
 if(!jwk||jwk.kty!=='RSA')throw new Rechazo('pase_llave_desconocida');
 const ok=crypto.verify('RSA-SHA256',Buffer.from(partes[0]+'.'+partes[1]),crypto.createPublicKey({key:jwk,format:'jwk'}),b64(partes[2]));
 if(!ok)throw new Rechazo('pase_firma_invalida');
 const seg=Math.floor(ahora/1000);
 if(datos.iss!==EMISOR)throw new Rechazo('pase_emisor');
 if(!(Number(datos.exp)>seg)||Number(datos.nbf??0)>seg+60)throw new Rechazo('pase_vencido');
 for(const [k,v] of Object.entries(esperado))if(String(datos[k]??'')!==v)throw new Rechazo('pase_'+k,403);
 return datos;
}

// Llaves públicas de GitHub, con memoria: un pedido sin pase válido no nos hace salir a buscarlas todo el tiempo.
export function llavesDeGitHub({traer=async()=>(await fetch(EMISOR+'/.well-known/jwks',{signal:AbortSignal.timeout(10000)})).json(),cadaMs=60000}={}){
 let mapa=new Map(),ultima=0;
 return async kid=>{
  if(!mapa.has(kid)&&Date.now()-ultima>cadaMs){
   ultima=Date.now();
   try{const j=await traer();mapa=new Map((j.keys??[]).map(k=>[k.kid,k]));}catch{/* sin llaves no entra nadie */}
  }
  return mapa.get(kid)??null;
 };
}

// Del texto NOMBRE=valor arma el archivo que lee systemd. Nunca devuelve ni registra un valor: sólo nombres.
export function armarArchivo(texto){
 const vistos=new Map();
 for(const linea of String(texto??'').split('\n')){
  if(!linea.trim())continue;
  const m=/^([A-Z][A-Z0-9_]*)=(.*)$/.exec(linea);
  if(!m)throw new Rechazo('linea_mal_formada',400);
  const [,nombre,valor]=m;
  if(!OBLIGATORIAS.includes(nombre)&&!OPCIONALES.includes(nombre))throw new Rechazo('variable_no_admitida:'+nombre,400);
  if(vistos.has(nombre))throw new Rechazo('variable_repetida:'+nombre,400);
  // systemd lee el valor entre comillas simples tal cual; lo que rompería esa lectura se rechaza diciendo cuál es.
  if(valor.length>4096||/['\\\u0000-\u001f\u007f]/.test(valor))throw new Rechazo('valor_no_admitido:'+nombre,400);
  vistos.set(nombre,valor);
 }
 const faltan=OBLIGATORIAS.filter(n=>!vistos.get(n));
 if(faltan.length)throw new Rechazo('faltan:'+faltan.join(','),400);
 const lineas=['# Escrito por servidor/recibidor.mjs. No editar a mano: se pisa en la próxima carga.'];
 for(const [n,v] of Object.entries(FIJAS))lineas.push(`${n}=${v}`);
 for(const n of [...OBLIGATORIAS,...OPCIONALES])if(vistos.get(n))lineas.push(`${n}='${vistos.get(n)}'`);
 return {contenido:lineas.join('\n')+'\n',cargadas:[...OBLIGATORIAS,...OPCIONALES].filter(n=>vistos.get(n))};
}

const UNIDAD='vintage-sbs-prueba';
export function crearPuerta({archivo='/etc/vintage/publicadores.secret',grupo='vintage',llaves=llavesDeGitHub(),lanzar=lanzarPrueba,ahora=()=>Date.now()}={}){
 const estado={claves:fs.existsSync(archivo)&&/^SBS_PASSWORD='.+'$/m.test(fs.readFileSync(archivo,'utf8'))?'cargadas':'pendientes',cargadas_el:null,prueba:{estado:'sin_correr'}};
 const prueba=()=>{
  if(estado.prueba.estado==='corriendo')return false;
  const p=estado.prueba={estado:'corriendo',desde:new Date(ahora()).toISOString(),memoria_total_mb:Math.round(os.totalmem()/1048576)};
  lanzar().then(r=>Object.assign(p,r,{estado:'terminada',duracion_s:Math.round((ahora()-Date.parse(p.desde))/1000)}),e=>Object.assign(p,{estado:'terminada',rc:-1,salida:['no_arranco: '+e.message]}));
  return true;
 };
 return async function atender({metodo,ruta,pase,cuerpo}){
  await verificarPase(pase,{llaves,ahora:ahora()});
  if(metodo==='GET'&&ruta==='/estado')return {status:200,json:estado};
  if(metodo==='POST'&&ruta==='/claves'){
   const {contenido,cargadas}=armarArchivo(cuerpo);
   const tmp=archivo+'.nuevo';
   fs.writeFileSync(tmp,contenido,{mode:0o640});
   try{const gid=Number(spawnSyncGid(grupo));if(Number.isInteger(gid))fs.chownSync(tmp,0,gid);}catch{/* en pruebas no hay grupo */}
   fs.renameSync(tmp,archivo);
   estado.claves='cargadas';estado.cargadas_el=new Date(ahora()).toISOString();
   return {status:200,json:{claves:'cargadas',variables:cargadas,prueba_lanzada:prueba()}};
  }
  if(metodo==='POST'&&ruta==='/prueba'){
   if(estado.claves!=='cargadas')throw new Rechazo('faltan_las_claves',409);
   return {status:prueba()?202:409,json:{prueba:estado.prueba.estado}};
  }
  throw new Rechazo('no_existe',404);
 };
}
function spawnSyncGid(grupo){return fs.readFileSync('/etc/group','utf8').split('\n').map(l=>l.split(':')).find(c=>c[0]===grupo)?.[2];}

// La corrida de prueba corre como el publicador de verdad (mismo usuario, mismas claves, mismo tope de memoria)
// y se mide cuánta memoria llegó a usar: con eso se sabe si a SBS le alcanza este servidor.
export function lanzarPrueba({unidad=UNIDAD}={}){
 return new Promise((resolver,rechazar)=>{
  const h=spawn('systemd-run',['--wait','--pipe','--quiet','--collect','--unit',unidad,'-p','User=vintage','-p','Group=vintage',
   '-p','EnvironmentFile=/etc/vintage/publicadores.secret','-p','MemoryMax=80%','-p','NoNewPrivileges=yes','/usr/local/lib/vintage/correr-sbs.sh','prueba'],{stdio:['ignore','pipe','pipe']});
  const lineas=[];let resto='',pico=0;
  const juntar=d=>{resto+=d;const p=resto.split('\n');resto=p.pop();lineas.push(...p);if(lineas.length>400)lineas.splice(0,lineas.length-400);};
  h.stdout.on('data',juntar);h.stderr.on('data',juntar);
  const medir=setInterval(()=>{try{pico=Math.max(pico,Number(fs.readFileSync(`/sys/fs/cgroup/system.slice/${unidad}.service/memory.peak`,'utf8')));}catch{/* todavía no arrancó o ya terminó */}},1000);
  h.on('error',e=>{clearInterval(medir);rechazar(e);});
  h.on('close',rc=>{clearInterval(medir);if(resto)lineas.push(resto);resolver({rc,memoria_pico_mb:pico?Math.round(pico/1048576):null,salida:lineas.slice(-120)});});
 });
}

export function servir({puerto=8443,cert,llave,atender=crearPuerta()}={}){
 return https.createServer({cert,key:llave,minVersion:'TLSv1.2'},(req,res)=>{
  const trozos=[];let largo=0;
  req.on('data',d=>{largo+=d.length;if(largo>65536)req.destroy();else trozos.push(d);});
  req.on('end',async()=>{
   let r;
   try{r=await atender({metodo:req.method,ruta:(req.url??'').split('?')[0],pase:(/^Bearer (.+)$/.exec(req.headers.authorization??'')??[])[1],cuerpo:Buffer.concat(trozos).toString('utf8')});}
   catch(e){r={status:e instanceof Rechazo?e.status:500,json:{error:e instanceof Rechazo?e.message:'error_interno'}};if(!(e instanceof Rechazo))console.error('error_interno',e?.message);}
   console.log(`${req.method} ${(req.url??'').split('?')[0]} ${r.status}${r.json.error?' '+r.json.error:''}`);
   res.writeHead(r.status,{'content-type':'application/json'}).end(JSON.stringify(r.json));
  });
 }).listen(puerto);
}

if(import.meta.url===`file://${process.argv[1]}`){
 const dir=process.env.RECIBIDOR_DIR??'/etc/vintage/recibidor';
 servir({cert:fs.readFileSync(dir+'/recibidor.crt'),llave:fs.readFileSync(dir+'/recibidor.llave')});
 console.log('Recibidor escuchando en 8443.');
}
