// 30/12/2026, segunda ronda (revisión de GPT): con la copia local de las listas el servidor sólo vigila y cuida el token.
//  - 72 horas como configuración explícita de las unidades del servidor, sin encender nada.
//  - Con la copia, a Mercado Libre sólo se le puede cerrar, borrar o pausar una publicación. Nunca reactivar, crear ni cambiar.
//  - Límite de antigüedad inclusivo: a las 72 horas exactas vale; un instante después, no.
//  - Un mail al entrar en contingencia, uno al quedarse sin listas (copia vencida) y uno al recuperarse. No uno por corrida.
// Todo con dobles: nada sale de la máquina, las listas son inventadas y no hay direcciones ni claves de verdad.
import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import * as carga from '../../scripts/lib/ip-risk-auto.mjs';
import * as copiaLocal from '../../scripts/lib/ip-risk-copia.mjs';
import {cloudRun} from '../../scripts/vintage-cloud/run.mjs';
import {watch,mlReaders,blockedIds,brakeOn,SELLER} from '../../scripts/vintage-cloud/vigia-pi.mjs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {LISTAS_FICTICIAS} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import {ipRiskListsLoaded,setIpRiskLists} from '../../worker-sync/ip-risk.js';
import {clearIpRiskLists} from '../../worker-sync/ip-risk-lists.js';

const {arrancar}=carga,{configCopia,leerCopia,guardarCopia,listasDeCopia,marcarListasDeCopia,soloRetirar,decidirAviso,leerMarca,avisarCambio,ARCHIVO,MARCA_AVISO,INTENTOS_AVISO}=copiaLocal;
const RAIZ=fileURLToPath(new URL('../../',import.meta.url));
const leer=f=>fs.readFileSync(path.join(RAIZ,f),'utf8');
const HORA=3600000,LLAVE='llave-de-prueba-que-no-debe-quedar-en-ningun-lado',T0=Date.UTC(2026,11,30,12);
const TEXTO=JSON.stringify(LISTAS_FICTICIAS),GRUPOS=LISTAS_FICTICIAS.patrones.length;
const VIGIA=['/usr/bin/node','/opt/amadolibros-web/scripts/vintage-cloud/vigia.mjs'];
const env={IP_RISK_LISTS_TOKEN:LLAVE};

afterEach(()=>{clearIpRiskLists();marcarListasDeCopia(null);});
const carpeta=t=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'copia-contingencia-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));return path.join(d,'listas-pi');};
const responde=(texto=TEXTO,status=200)=>async()=>new Response(texto,{status});
const caido=async()=>{throw new TypeError('fetch failed');};
// Una vuelta del programa (vigía o SBS): carga, anota y avisa. Devuelve lo que pasó sin lanzar.
function servidor(dir,{maxHoras=72,uso='vigia'}={}){
 const mails=[],anotado=[];let falla=null,baseCaida=false;
 const vuelta=async(fetcher,ahora)=>{
  clearIpRiskLists();marcarListasDeCopia(null);
  const copia={uso,dir,maxMs:maxHoras*HORA,resultado:null};
  try{
   const r=await arrancar({copia,env,fetcher,ahora,anotar:async(c,v)=>{if(baseCaida)throw new Error('cloudflare_transporte');anotado.push(c+'='+v);},enviar:async m=>{mails.push(m);if(falla)throw falla;return 'enviado';}});
   return {arranco:true,origen:r?.origen??'descarga',listas:ipRiskListsLoaded(),soloVigila:Boolean(listasDeCopia())};
  }catch(error){return {arranco:false,error:error.message,listas:ipRiskListsLoaded()};}
 };
 return {mails,anotado,vuelta,fallaAlAvisar:e=>{falla=e;},baseCaida:x=>{baseCaida=x;}};
}

// ───────────── 72 horas, explícitas y sin encender nada ─────────────

test('las dos unidades del servidor traen 72 horas a la vista y no encienden la copia',()=>{
 for(const unidad of ['servidor/systemd/vintage-vigia.service','servidor/systemd/vintage-sbs.service']){
  const s=leer(unidad);
  assert.match(s,/^Environment=IP_RISK_COPIA_LOCAL_MAX_HORAS=72$/m,unidad);
  assert.doesNotMatch(s,/IP_RISK_COPIA_LOCAL=/,unidad+' no la enciende');assert.doesNotMatch(s,/IP_RISK_COPIA_LOCAL_DIR/,unidad);
 }
 // Lo único que prende la copia es IP_RISK_COPIA_LOCAL=1, y no está en ningún archivo del servidor.
 for(const f of ['servidor/correr-sbs.sh','servidor/estrenar-sbs.sh','servidor/instalar.sh','servidor/recibir-claves.sh','servidor/publicadores.secret.example','servidor/systemd/vintage-sbs-fechas.service','servidor/systemd/vintage-estreno.service'])
  assert.doesNotMatch(leer(f),/IP_RISK_COPIA_LOCAL/,f);
 // Con las 72 horas puestas y sin la variable de encendido, no hay copia.
 assert.equal(configCopia({IP_RISK_COPIA_LOCAL_MAX_HORAS:'72'},VIGIA),null);
 assert.equal(configCopia({IP_RISK_COPIA_LOCAL_MAX_HORAS:'72',IP_RISK_COPIA_LOCAL:'0'},VIGIA),null);
 assert.equal(configCopia({IP_RISK_COPIA_LOCAL_MAX_HORAS:'72',IP_RISK_COPIA_LOCAL:'1'},VIGIA).maxMs,72*HORA);
});

test('el vigía puede escribir sólo en la carpeta de la copia, y los horarios no cambian',()=>{
 const s=leer('servidor/systemd/vintage-vigia.service');
 assert.match(s,/^ReadWritePaths=-\/var\/lib\/vintage\/listas-pi$/m,'con guion: si la carpeta todavía no existe, el vigía arranca igual');
 assert.deepEqual(s.match(/^ReadWritePaths=.*$/mg),['ReadWritePaths=-/var/lib/vintage/listas-pi'],'ningún otro lugar');
 assert.match(s,/^ProtectSystem=strict$/m);assert.match(s,/^TimeoutStartSec=8min$/m);
 assert.match(leer('servidor/systemd/vintage-vigia.timer'),/^OnCalendar=\*:0\/10$/m);
});

test('72 horas exactas: la copia todavía vale (el límite es inclusivo); un milisegundo después está vencida y no arranca',async t=>{
 const dir=carpeta(t),s=servidor(dir);
 assert.equal((await s.vuelta(responde(),T0)).origen,'descarga');
 const justo=await s.vuelta(caido,T0+72*HORA);
 assert.deepEqual(justo,{arranco:true,origen:'copia_local',listas:true,soloVigila:true});
 assert.equal(s.anotado.at(-1),'listas_pi_vigia=copia_local edad_h:72 max_h:72');
 const despues=await s.vuelta(caido,T0+72*HORA+1);
 assert.deepEqual(despues,{arranco:false,error:'listas_pi_sin_red',listas:false});
 assert.equal(s.anotado.at(-1),'listas_pi_vigia=sin_listas copia_vencida edad_h:72 max_h:72');
 assert.equal(leerCopia(dir,{ahora:T0+72*HORA,maxMs:72*HORA}).ok,true);assert.equal(leerCopia(dir,{ahora:T0+72*HORA+1,maxMs:72*HORA}).estado,'copia_vencida');
 // Y un milisegundo antes, también vale.
 assert.equal((await s.vuelta(caido,T0+72*HORA-1)).origen,'copia_local');
});

test('con 72 horas: copia corrupta, truncada, vacía, con la suma mal o con fecha del futuro no se usa',async t=>{
 const base=carpeta(t),archivo=d=>path.join(d,ARCHIVO);
 const nueva=n=>{const d=path.join(base,n);guardarCopia(d,TEXTO,{grupos:GRUPOS,ahora:T0});return d;};
 const casos={
  corrupta:d=>{const x=fs.readFileSync(archivo(d),'utf8');fs.writeFileSync(archivo(d),x.replace('zorbex','zorbey'));},
  truncada:d=>{const x=fs.readFileSync(archivo(d),'utf8');fs.writeFileSync(archivo(d),x.slice(0,x.length-40));},
  vacia:d=>fs.writeFileSync(archivo(d),''),
  suma_mala:d=>{const c=JSON.parse(fs.readFileSync(archivo(d),'utf8'));c.sha256='0'.repeat(64);fs.writeFileSync(archivo(d),JSON.stringify(c));},
  fecha_futura:d=>{guardarCopia(d,TEXTO,{grupos:GRUPOS,ahora:T0+48*HORA});},
 };
 for(const [nombre,romper] of Object.entries(casos)){
  const dir=nueva(nombre);romper(dir);const s=servidor(dir);
  assert.deepEqual(await s.vuelta(caido,T0+HORA),{arranco:false,error:'listas_pi_sin_red',listas:false},nombre);
  assert.match(s.anotado.at(-1),/^listas_pi_vigia=sin_listas copia_invalida:(suma|cortada|reloj)$/,nombre);
 }
});

test('credencial rechazada (401 o 403): no se usa la copia aunque esté fresca, y no cuenta como contingencia',async t=>{
 const dir=carpeta(t),s=servidor(dir);await s.vuelta(responde(),T0);
 for(const status of [401,403]){
  assert.deepEqual(await s.vuelta(responde('Bad credentials',status),T0+HORA),{arranco:false,error:'listas_pi_http_'+status,listas:false});
  assert.equal(s.anotado.at(-1),'listas_pi_vigia=sin_listas descarga:http_'+status);
 }
 assert.equal(listasDeCopia(),null);
});

// ───────────── Recuperación ─────────────

test('recuperación: cuando la descarga vuelve se usan las listas recién bajadas, se renueva la copia y se sale de la contingencia',async t=>{
 const dir=carpeta(t),s=servidor(dir);
 await s.vuelta(responde(),T0);
 assert.equal((await s.vuelta(caido,T0+10*HORA)).soloVigila,true);
 const nuevas=JSON.stringify({...LISTAS_FICTICIAS,version:7,patrones:[...LISTAS_FICTICIAS.patrones,['recien_agregado','\\bnovedadinventada\\b']]});
 const vuelve=await s.vuelta(responde(nuevas),T0+11*HORA);
 assert.deepEqual(vuelve,{arranco:true,origen:'descarga',listas:true,soloVigila:false});
 assert.equal(s.anotado.at(-1),'listas_pi_vigia=al_dia copia_guardada');
 const copia=JSON.parse(fs.readFileSync(path.join(dir,ARCHIVO),'utf8'));
 assert.equal(copia.contenido,nuevas,'la copia es la de la descarga nueva');assert.equal(copia.descargado,T0+11*HORA);assert.equal(copia.grupos,GRUPOS+1);assert.equal(copia.version,7);
 // Si vuelve a caer, la antigüedad se cuenta desde la descarga nueva.
 assert.equal((await s.vuelta(caido,T0+11*HORA+72*HORA)).origen,'copia_local');
 assert.deepEqual(s.mails.map(m=>m.asunto.split(':')[0]),['AVISO','AVISO','AVISO'],'entrada, recuperación y nueva entrada');
});

// ───────────── Avisos ─────────────

test('un mail al entrar en contingencia, uno al vencer la copia y uno al recuperarse; ninguno por corrida',async t=>{
 const dir=carpeta(t),s=servidor(dir);
 for(let i=0;i<6;i++)await s.vuelta(responde(),T0+i*600000);
 assert.equal(s.mails.length,0,'todo al día: ningún mail');assert.equal(fs.existsSync(path.join(dir,MARCA_AVISO)),false,'ni se escribe nada de más');
 const desde=T0+50*60000;// última descarga buena
 // 71 horas caído, una vuelta cada 10 minutos: un solo mail.
 for(let m=10;m<=71*60;m+=10)assert.equal((await s.vuelta(caido,desde+m*60000)).arranco,true);
 assert.equal(s.mails.length,1);
 assert.match(s.mails[0].asunto,/^AVISO: el servidor vigila con la copia local de las listas del filtro$/);
 assert.match(s.mails[0].texto,/no contestó/);assert.match(s.mails[0].texto,/72 horas/);assert.match(s.mails[0].texto,/No se publica/);
 assert.equal(leerMarca(dir).situacion,'contingencia');
 // Pasa las 72 horas: no arranca más. Un solo mail de alarma, aunque siga cayendo cada 10 minutos.
 for(let m=72*60+10;m<=80*60;m+=10)assert.equal((await s.vuelta(caido,desde+m*60000)).arranco,false);
 assert.equal(s.mails.length,2);
 assert.match(s.mails[1].asunto,/^ALARMA: el vigía del servidor está DETENIDO: la copia de las listas del filtro venció$/);
 assert.match(s.mails[1].texto,/72 horas/);assert.equal(leerMarca(dir).situacion,'sin_listas');
 // Vuelve: un mail de recuperación y después silencio.
 for(let m=0;m<=60;m+=10)assert.equal((await s.vuelta(responde(),desde+81*HORA+m*60000)).origen,'descarga');
 assert.equal(s.mails.length,3);assert.match(s.mails[2].asunto,/^AVISO: el servidor volvió a bajar las listas del filtro$/);
 assert.equal(leerMarca(dir).situacion,'al_dia');
 for(const m of s.mails){assert.ok(!JSON.stringify(m).includes(LLAVE));assert.equal(m.inmediato,true,'no espera al lote de la noche');}
});

test('una falla al avisar nunca impide vigilar, y se reintenta pocas veces: no un mail por vuelta',async t=>{
 const dir=carpeta(t),s=servidor(dir);await s.vuelta(responde(),T0);
 s.fallaAlAvisar(new Error('resend_caido'));
 for(let i=1;i<=30;i++)assert.deepEqual(await s.vuelta(caido,T0+i*600000),{arranco:true,origen:'copia_local',listas:true,soloVigila:true},'vuelta '+i);
 assert.equal(s.mails.length,INTENTOS_AVISO);assert.equal(INTENTOS_AVISO,3);
 assert.deepEqual({situacion:leerMarca(dir).situacion,enviado:leerMarca(dir).enviado,intentos:leerMarca(dir).intentos},{situacion:'contingencia',enviado:false,intentos:3});
 // Que el envío devuelva error sin lanzar (lo que hace sendMail) se trata igual.
 const dir2=path.join(path.dirname(dir),'otra'),s2=servidor(dir2);await s2.vuelta(responde(),T0);
 const copia={uso:'vigia',dir:dir2,maxMs:72*HORA,resultado:{estado:'copia_local',edadHoras:1,maxHoras:72}};let n=0;
 for(let i=0;i<10;i++)await avisarCambio(copia,{ahora:T0+i,enviar:async()=>{n++;return n<2?'error':'enviado';}});
 assert.equal(n,2,'el segundo intento salió: no se manda más');assert.equal(leerMarca(dir2).enviado,true);
 // Un envío colgado tampoco frena el arranque.
 const dir3=path.join(path.dirname(dir),'colgado');guardarCopia(dir3,TEXTO,{grupos:GRUPOS,ahora:T0});const t0=Date.now();
 assert.equal(await avisarCambio({uso:'vigia',dir:dir3,resultado:{estado:'copia_local',edadHoras:1,maxHoras:72}},{ahora:T0,esperaMs:50,enviar:()=>new Promise(()=>{})}),'sin_respuesta');
 assert.ok(Date.now()-t0<2000);
});

test('con la base caída tampoco hay un mail por vuelta: lo ya avisado se recuerda en el disco, no en D1',async t=>{
 const dir=carpeta(t),s=servidor(dir);await s.vuelta(responde(),T0);
 s.baseCaida(true);
 for(let i=1;i<=20;i++)assert.equal((await s.vuelta(caido,T0+i*600000)).arranco,true);
 assert.equal(s.mails.length,1);
 for(let i=1;i<=20;i++)assert.equal((await s.vuelta(caido,T0+72*HORA+i*600000)).arranco,false);
 assert.equal(s.mails.length,2);
});

test('si no se puede recordar que se avisó, no se avisa: sin carpeta o sin permiso no hay mail (y tampoco se rompe nada)',async t=>{
 const dir=carpeta(t),mails=[];guardarCopia(dir,TEXTO,{grupos:GRUPOS,ahora:T0});
 const enviar=async m=>{mails.push(m);return 'enviado';},resultado={estado:'copia_local',edadHoras:1,maxHoras:72};
 t.mock.method(fs,'openSync',()=>{throw Object.assign(new Error('EROFS'),{code:'EROFS'});});
 for(let i=0;i<5;i++)assert.equal(await avisarCambio({uso:'vigia',dir,resultado},{ahora:T0+i,enviar}),'sin_marca');
 t.mock.restoreAll();
 assert.equal(mails.length,0);
 // Sin copia y sin carpeta (máquina nueva): se intenta crear la carpeta; si no se puede, no hay mail.
 const ocupado=path.join(path.dirname(dir),'ocupado');fs.writeFileSync(ocupado,'x');
 assert.equal(await avisarCambio({uso:'vigia',dir:path.join(ocupado,'x'),resultado:{estado:'sin_copia'}},{ahora:T0,enviar}),'sin_marca');
 assert.equal(mails.length,0);
 // Una marca rota se toma como "no sé qué avisé": se reescribe y se avisa una vez.
 fs.writeFileSync(path.join(dir,MARCA_AVISO),'{rota');
 for(let i=0;i<4;i++)await avisarCambio({uso:'sbs',dir,resultado},{ahora:T0+i,enviar});
 assert.equal(mails.length,1);
 assert.equal(await avisarCambio(null,{enviar}),'nada');assert.equal(await avisarCambio({uso:'vigia',dir,resultado:null},{enviar}),'nada');
});

test('qué se avisa en cada cambio (decisión pura)',()=>{
 const local={estado:'copia_local',edadHoras:5,maxHoras:72},vencida={estado:'copia_vencida',edadHoras:72,maxHoras:72},alDia={estado:'al_dia',guardada:true};
 const d=(marca,r)=>decidirAviso(marca,r,{ahora:T0,uso:'vigia'});
 assert.equal(d(null,alDia),null,'al día y sin marca: nada');assert.equal(d({situacion:'al_dia'},alDia),null);
 assert.deepEqual(d(null,local).marca,{situacion:'contingencia',desde:T0,intentos:1,enviado:false});assert.match(d(null,local).mail.texto,/quedan 67 horas/);
 assert.equal(d({situacion:'contingencia',desde:T0,intentos:1,enviado:true},local),null,'ya avisado');
 assert.equal(d({situacion:'contingencia',desde:T0,intentos:3,enviado:false},local),null,'sin más intentos');
 assert.equal(d({situacion:'contingencia',desde:T0,intentos:1,enviado:false},local).marca.intentos,2);
 assert.match(d({situacion:'contingencia',desde:T0,intentos:1,enviado:true},vencida).mail.asunto,/^ALARMA.*venció/);
 assert.match(d(null,{estado:'sin_copia'}).mail.asunto,/^ALARMA.*no hay copia/);
 assert.match(d(null,{estado:'copia_invalida',motivo:'suma'}).mail.asunto,/^ALARMA.*copia.*dañada/);
 assert.match(d(null,{estado:'descarga',motivo:'http_401'}).mail.asunto,/^ALARMA.*llave/);
 assert.match(d({situacion:'sin_listas',desde:T0,intentos:1,enviado:true},alDia).mail.asunto,/volvió a bajar/);
 assert.match(d({situacion:'sin_listas',desde:T0,intentos:1,enviado:true},local).mail.asunto,/vigila con la copia/);
 assert.equal(d(null,null),null);
});

test('los avisos no llevan direcciones ni claves en el código: salen por el envío de siempre',()=>{
 const codigo=leer('scripts/lib/ip-risk-copia.mjs').split('\n').filter(l=>!/^\s*\/\//.test(l)).join('\n');
 assert.doesNotMatch(codigo,/[\w.+-]+@[\w-]+\.\w+/,'ninguna dirección de mail');assert.doesNotMatch(codigo,/RESEND|API_KEY|Bearer|https?:\/\//);
 assert.match(codigo,/import\('\.\.\/vintage-cloud\/aviso\.mjs'\)/);
 assert.doesNotMatch(leer('scripts/vintage-cloud/vigilancia.mjs'),/listas_pi|ip-risk-copia/,'la vigilancia no se toca en este PR');
});

// ───────────── Con la copia, a Mercado Libre sólo se le retira ─────────────

function d1(t){const db=openDatabase(':memory:');t.after(()=>db.close());return async(sql,params=[])=>{const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};}
const SELLER_N=Number(SELLER);
// Mercado Libre de mentira: una cuenta con tres publicaciones activas. Registra CADA escritura que le llega.
function mercadoLibre({denunciada=null}={}){
 const escrituras=[],lecturas=[];
 const items={MLU1:{id:'MLU1',title:'Curso Uno - Libro + Ebook',status:'active',seller_id:SELLER_N,seller_custom_field:'AMADO-AR-9788861826885',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]},
  MLU2:{id:'MLU2',title:'Curso Dos',status:'active',seller_id:SELLER_N,seller_custom_field:'AMADO-AR-9788861826892',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]},
  MLU3:{id:'MLU3',title:'Rayuela',status:'active',seller_id:SELLER_N,seller_custom_field:'AMADO-AR-9789500000000',attributes:[{id:'BOOK_PUBLISHER',value_name:'Sudamericana'}]},
  MLU4:{id:'MLU4',title:'Curso Tres',status:'paused',seller_id:SELLER_N,seller_custom_field:'AMADO-AR-9788861826908',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]}};
 const cliente={
  get:async p=>{lecturas.push(p);
   if(p.startsWith('/moderations/infractions/'))return {infractions:denunciada&&/offset=0\b/.test(p)?[{id:'n1',filter_subgroup:'COPIAS_REPLICAS',reason:'propiedad intelectual',element_id:denunciada,date_created:'2026-12-30T10:00:00-0400'}]:[]};
   if(p.includes('/items/search'))return {results:Object.keys(items).filter(id=>items[id].status==='active')};
   const una=p.match(/^\/items\/(MLU\d+)/);if(una)return items[una[1]];
   if(p.startsWith('/items/bulk?'))return new URL('https://x'+p).searchParams.get('ids').split(',').map(id=>({code:200,body:items[id]}));
   return {results:[]};},
  put:async(p,cuerpo)=>{escrituras.push(['PUT',p,cuerpo]);const id=p.match(/MLU\d+/)?.[0];if(items[id]&&cuerpo?.status)items[id].status=cuerpo.status;return {};},
  post:async(p,cuerpo)=>{escrituras.push(['POST',p,cuerpo]);return {};},
  delete:async p=>{escrituras.push(['DELETE',p]);return {};},
 };
 return {cliente,escrituras,lecturas,items,denunciar:id=>{denunciada=id;}};
}
const RETIROS=[['PUT','/items/MLU1',{status:'closed'}],['PUT','/items/MLU1',{deleted:'true'}],['PUT','/items/MLU2',{status:'paused'}]];

test('con la copia, el cliente de Mercado Libre del vigía sólo deja cerrar, borrar o pausar una publicación',async()=>{
 const ml=mercadoLibre(),c=soloRetirar(ml.cliente);
 for(const cuerpo of [{status:'closed'},{deleted:'true'},{status:'paused'}])await c.put('/items/MLU9',cuerpo);
 assert.equal(ml.escrituras.length,3);
 const prohibidas=[
  ()=>c.put('/items/MLU9',{status:'active'}),()=>c.put('/items/MLU9',{status:'paused',price:100}),()=>c.put('/items/MLU9',{price:100}),()=>c.put('/items/MLU9',{available_quantity:3}),
  ()=>c.put('/items/MLU9',{title:'otro'}),()=>c.put('/items/MLU9',{deleted:'false'}),()=>c.put('/items/MLU9',{}),()=>c.put('/items/MLU9',null),()=>c.put('/items/MLU9/description',{plain_text:'x'}),
  ()=>c.put('/items/MLU9?x=1',{status:'paused'}),()=>c.put('/users/1',{status:'paused'}),()=>c.put('/items/otra-cosa',{status:'paused'}),
  ()=>c.post('/items',{title:'alta nueva'}),()=>c.post('/items/MLU9/relist',{}),()=>c.post('/items/validate',{}),()=>c.delete('/items/MLU9'),
 ];
 for(const intento of prohibidas)await assert.rejects(intento,e=>e.code==='listas_pi_copia_local_solo_retira');
 assert.equal(ml.escrituras.length,3,'ninguna de las prohibidas llegó a Mercado Libre');
 assert.deepEqual(await c.get('/items/MLU1'),ml.items.MLU1,'leer no cambia');
});

test('vigía con la copia ante una denuncia nueva: elimina la denunciada y pausa la parecida. Ninguna otra escritura, nada se reactiva',async t=>{
 setIpRiskLists(LISTAS_FICTICIAS);marcarListasDeCopia({edadHoras:20,maxHoras:72});
 const query=d1(t),ml=mercadoLibre(),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 const lectores=()=>mlReaders(query,{cliente:ml.cliente});
 await watch({query,...lectores(),send});// primera vuelta: toma lo que hay
 assert.deepEqual(ml.escrituras,[],'sin denuncia, el vigía no le escribe nada a Mercado Libre');
 ml.denunciar('MLU1');
 const r=await watch({query,...lectores(),send});
 assert.equal(r.nuevas_pi,1);assert.deepEqual(ml.escrituras,RETIROS);
 assert.ok(!ml.escrituras.some(e=>e[0]!=='PUT'||e[2]?.status==='active'),'ni altas ni reactivaciones');
 assert.equal(ml.items.MLU4.status,'paused','la que estaba pausada sigue pausada');assert.equal(ml.items.MLU3.status,'active','la que no se parece no se toca');
 assert.deepEqual([...await blockedIds(query)].sort(),['MLU1','MLU2']);assert.ok(await brakeOn(query),'el freno queda puesto');
 // Y lo mismo con listas recién bajadas: la copia no cambia lo que hace el vigía, sólo le pone el límite.
 marcarListasDeCopia(null);const query2=d1(t),ml2=mercadoLibre();
 await watch({query:query2,...mlReaders(query2,{cliente:ml2.cliente}),send});ml2.denunciar('MLU1');await watch({query:query2,...mlReaders(query2,{cliente:ml2.cliente}),send});
 assert.deepEqual(ml2.escrituras,RETIROS);
 assert.match(leer('scripts/vintage-cloud/vigia-pi.mjs'),/listasDeCopia\(\)\?soloRetirar\(/);
});

const campana=(modo,robusto=false)=>({target_total:80000,ejecutor:'nube',nube:{modo,tanda:50,tope_diario:300,robusto}});
test('SBS con la copia (keepalive y publicar): renueva el token, vigila y nada más. No pide la lista, no toca stock, cola ni publicaciones',async t=>{
 for(const [accion,robusto] of [['keepalive',false],['publicar',false],['publicar',true],['keepalive',true]]){
  setIpRiskLists(LISTAS_FICTICIAS);marcarListasDeCopia({edadHoras:20,maxHoras:72});
  const query=d1(t),ml=mercadoLibre({denunciada:null}),pasos=[],send=async()=>'enviado';
  await watch({query,...mlReaders(query,{cliente:ml.cliente}),send});ml.denunciar('MLU1');
  const deps={
   vigia:()=>watch({query,...mlReaders(query,{cliente:ml.cliente}),send}),
   renewClient:()=>async(a,args)=>{pasos.push('renovacion:'+a);return a==='keepalive'?{refreshed:false,expires_at:T0+5*HORA}:{};},
   renew:async()=>{pasos.push('lista_sbs');return {};},inspect:async()=>{pasos.push('planilla');return {rows:[]};},sync:async()=>{pasos.push('stock');return {};},
   engine:async()=>{pasos.push('motor');return {};},broker:()=>async()=>{pasos.push('broker');return {daily_created:0};},quienSoy:{id:'prueba-'+accion+robusto,manual:false},sleep:async()=>{},
  };
  const r=await cloudRun({action:accion,directory:path.join(os.tmpdir(),'no-se-usa-contingencia'),campaign:campana('real',robusto),env:{VINTAGE_RENEW_SECRET:'r'.repeat(40),SBS_EMAIL:'a@b.c',SBS_PASSWORD:'x'},query,deps}).catch(e=>({error:e.code}));
  // La denuncia deja el freno puesto: publicar se corta por el freno, antes incluso del corte por la copia (que está probado aparte, sin denuncia).
  if(accion==='keepalive')assert.equal(r.estado,'token_vigente');else assert.equal(r.estado,'frenado_por_infraccion_pi');
  assert.deepEqual(pasos,['renovacion:keepalive'],accion+': lo único que se le pide al servidor de renovación es cuidar el token');
  assert.deepEqual(ml.escrituras,RETIROS,accion+': a Mercado Libre sólo los retiros del vigía');
  // Nada quedó preparado: ni cola de altas ni estado de stock.
  const tablas=(await query("SELECT name FROM sqlite_master WHERE type='table'")).map(x=>x.name);
  assert.deepEqual(tablas.filter(n=>/pub_jobs|stock_sync|cola/.test(n)),[],accion+': '+tablas);
  clearIpRiskLists();marcarListasDeCopia(null);
 }
});

// ───────────── Los programas de verdad, con red de mentira y mail de mentira ─────────────

function mundo(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'copia-contingencia-red-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const doble=path.join(dir,'red.mjs'),pedidos=path.join(dir,'pedidos'),copia=path.join(dir,'estado','listas-pi');
 fs.writeFileSync(doble,`import fs from 'node:fs';
const anota=x=>fs.appendFileSync(${JSON.stringify(pedidos)},JSON.stringify(x)+'\\n');
globalThis.fetch=async(url,opts={})=>{
 const host=new URL(String(url?.url??url)).host,modo=process.env.DOBLE_LISTAS;
 if(host==='api.github.com'){
  anota({host});
  if(modo==='ok')return new Response(${JSON.stringify(TEXTO)},{status:200});
  if(modo==='caido')throw new TypeError('fetch failed');
  return new Response('no',{status:Number(modo)});
 }
 if(host==='api.resend.com'){const c=JSON.parse(opts.body??'{}');anota({host,mail:c.subject,para:c.to,cuerpo:c.text});if(process.env.DOBLE_MAIL==='caido')throw new TypeError('fetch failed');return new Response('{"id":"x"}',{status:200});}
 if(host==='api.cloudflare.com'){
  const cuerpo=JSON.parse(opts.body??'{}');
  if(/servidor_estado/.test(cuerpo.sql??'')){if(process.env.DOBLE_BASE==='caida')return new Response('{}',{status:400});anota({host,estado:cuerpo.params??null});return new Response(JSON.stringify({success:true,result:[{results:[]}]}),{status:200});}
 }
 anota({host,arranco:true});console.log('ARRANCO');process.exit(42);
};
`);
 const correr=(programa,listas,extra={})=>{
  fs.rmSync(pedidos,{force:true});
  const r=spawnSync(process.execPath,['--no-warnings','--experimental-sqlite','--import',doble,...programa],{cwd:RAIZ,encoding:'utf8',timeout:60000,
   env:{PATH:process.env.PATH,HOME:dir,CLOUDFLARE_ACCOUNT_ID:'cuenta-ficticia',CLOUDFLARE_ADMIN_API_TOKEN:'ficticio',IP_RISK_LISTS_TOKEN:LLAVE,RESEND_API_KEY:'clave-de-mail-ficticia',PRECIO_GANADOR_EMAIL_TO:'destino@prueba.invalid',EN_RIESGO_MAILS:'off',VINTAGE_CIERRE_MAIL:'off',VIGIA_EJECUTOR:'servidor',VINTAGE_RENEW_SECRET:'r'.repeat(40),DOBLE_LISTAS:listas,IP_RISK_COPIA_LOCAL_DIR:copia,IP_RISK_COPIA_LOCAL:'1',IP_RISK_COPIA_LOCAL_MAX_HORAS:'72',...extra}});
  const p=fs.existsSync(pedidos)?fs.readFileSync(pedidos,'utf8').trim().split('\n').filter(Boolean).map(l=>JSON.parse(l)):[];
  return {rc:r.status,salida:r.stdout+r.stderr,pedidos:p,mails:p.filter(x=>x.mail).map(x=>x.mail),cuerpos:p.filter(x=>x.mail),estado:p.filter(x=>x.estado?.length).map(x=>x.estado.slice(0,2).join('=')),arranco:p.some(x=>x.arranco)};
 };
 return {correr,copia,dir};
}
const P_VIGIA=['scripts/vintage-cloud/vigia.mjs'],P_SBS=accion=>['scripts/vintage-cloud/run.mjs','--accion',accion,'--dir','motor-que-no-se-usa'];

test('programas reales: el servidor manda UN mail al entrar en contingencia, UNO al vencer y UNO al recuperarse, entre el vigía y SBS',t=>{
 const m=mundo(t);
 assert.deepEqual(m.correr(P_VIGIA,'ok').mails,[]);assert.deepEqual(m.correr(P_SBS('publicar'),'ok').mails,[]);
 // Cae el repositorio privado. El primero que lo nota avisa; los demás (y las vueltas siguientes) no.
 const entra=m.correr(P_VIGIA,'caido');
 assert.equal(entra.rc,42,entra.salida);assert.deepEqual(entra.mails,['Vintage nube: AVISO: el servidor vigila con la copia local de las listas del filtro']);
 assert.deepEqual(entra.cuerpos[0].para,['destino@prueba.invalid'],'a la dirección de siempre, que sale del entorno');
 assert.deepEqual(entra.estado,['listas_pi_vigia=copia_local edad_h:0 max_h:72']);
 for(const programa of [P_VIGIA,P_SBS('keepalive'),P_SBS('publicar'),P_VIGIA]){const r=m.correr(programa,'caido');assert.equal(r.rc,42,r.salida);assert.deepEqual(r.mails,[],programa.join(' '));}
 // La copia vence (se envejece a mano 72 horas y un minuto): no arranca, y avisa una vez.
 const f=path.join(m.copia,ARCHIVO),vieja=JSON.parse(fs.readFileSync(f,'utf8'));
 fs.rmSync(f);assert.equal(guardarCopia(m.copia,vieja.contenido,{grupos:vieja.grupos,ahora:Date.now()-72*HORA-60000}).guardada,true);
 const vence=m.correr(P_SBS('keepalive'),'caido');
 assert.notEqual(vence.rc,42);assert.match(vence.salida,/listas_pi_sin_red/);assert.equal(vence.arranco,false);
 assert.deepEqual(vence.mails,['Vintage nube: ALARMA: el vigía del servidor está DETENIDO: la copia de las listas del filtro venció']);
 assert.deepEqual(vence.estado,['listas_pi_sbs=sin_listas copia_vencida edad_h:72 max_h:72']);
 for(const programa of [P_VIGIA,P_SBS('publicar'),P_VIGIA]){const r=m.correr(programa,'caido');assert.notEqual(r.rc,42);assert.deepEqual(r.mails,[],programa.join(' '));}
 // Vuelve: arranca con la descarga, renueva la copia y avisa una vez.
 const vuelve=m.correr(P_VIGIA,'ok');
 assert.equal(vuelve.rc,42,vuelve.salida);assert.deepEqual(vuelve.mails,['Vintage nube: AVISO: el servidor volvió a bajar las listas del filtro']);assert.deepEqual(vuelve.estado,['listas_pi_vigia=al_dia copia_guardada']);
 assert.ok(Date.now()-JSON.parse(fs.readFileSync(f,'utf8')).descargado<60000,'la copia es de recién');
 assert.deepEqual(m.correr(P_SBS('publicar'),'ok').mails,[]);
 for(const r of [entra,vence,vuelve])assert.ok(!JSON.stringify(r.pedidos).includes(LLAVE)&&!r.salida.includes(LLAVE)&&!r.salida.includes('clave-de-mail-ficticia'));
});

test('programas reales: con el mail caído o la base caída el vigía arranca igual con la copia, y no insiste en cada vuelta',t=>{
 const m=mundo(t);m.correr(P_VIGIA,'ok');
 const intentos=[];
 for(let i=0;i<6;i++){const r=m.correr(P_VIGIA,'caido',{DOBLE_MAIL:'caido',DOBLE_BASE:'caida'});assert.equal(r.rc,42,'vuelta '+i+': '+r.salida);intentos.push(r.mails.length);}
 assert.deepEqual(intentos,[1,1,1,0,0,0],'tres intentos y se termina');
});
