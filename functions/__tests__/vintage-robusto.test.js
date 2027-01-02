// Motor robusto de Amado Vintage (Seba, 23/12/2026): un límite, un corte o un error pasajero no tira abajo la subida.
import {markReadOk,watch,ultimaLectura} from '../../scripts/vintage-cloud/vigia-pi.mjs';
import {anotar} from '../../scripts/vintage-cloud/servidor-estado.mjs';
import {cargarListasFicticias} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
cargarListasFicticias();
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {run as motor} from '../../scripts/vintage-local/engine.mjs';
import {cloudRun} from '../../scripts/vintage-cloud/run.mjs';
import {crearRitmo,conRitmo,esperaPedida,TABLA as RITMO} from '../../scripts/vintage-cloud/ritmo.mjs';
import {guardarCola,restaurarCola,resumenCola} from '../../scripts/vintage-cloud/cola.mjs';
import {esquema,tomarCandado,soltarCandado,CANDADO_MS,quienSoy} from '../../scripts/vintage-cloud/corridas.mjs';
import {esPasajero} from '../../scripts/vintage-cloud/pasajeros.mjs';
import {evaluar,vigilar} from '../../scripts/vintage-cloud/vigilancia.mjs';
import {motivoParaSoltar as motivoParaSoltarPG} from '../../precio-ganador/src/turno.mjs';
import {motivosDelDia,diasSeguidos,leerSubida,lineasSubida} from '../../scripts/partes/vintage-subida.mjs';
import {BULK_RUN} from '../_shared/meli-vintage-bulk.js';
import {policyHash} from '../../worker-sync/publication-policy.js';
import {MercadoLibreError} from '../../worker-sync/publication-meli.js';

const temporales=[];after(()=>Promise.all(temporales.map(d=>fs.rm(d,{recursive:true,force:true}))));
const carpeta=async()=>{const d=await fs.mkdtemp(path.join(os.tmpdir(),'vintage-robusto-'));temporales.push(d);return d;};
const H=3600000,SELLER='2341378249';
const policy={supplierDiscount:.25,arsPerUyu:40,usdPerUyu:42,freightUsdKg:15,laborUyu:0,margin:.23,mlFee:.17,deliveryUyu:270,minimumContributionUyu:200,minimumSaleUyu:1600,roundUyu:10,availabilityDays:18,additionalPricePct:0,listingTypeId:'gold_special',catalogListing:'required_only'};
const isbnN=i=>{const b='978987'+String(i).padStart(6,'0');let s=0;for(let k=0;k<12;k++)s+=Number(b[k])*(k%2?3:1);return b+((10-s%10)%10);};

function d1(t){
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const query=async(sql,params=[])=>/^\s*SELECT|RETURNING/i.test(sql)?(await db.prepare(sql).bind(...params).all()).results:(await db.prepare(sql).bind(...params).run(),[]);
 return {db,query};
}
// Mercado Libre, el servidor (reservas y recibos) y el reloj, simulados. `crear` decide qué contesta cada alta.
async function mundo(t,{libros=3,crear=()=>null,cuenta=()=>null}={}){
 const dir=await carpeta(),source=new Date().toISOString(),connection=path.join(dir,'connection.json');
 const conexion={version:1,seller_id:SELLER,app_id:'4741021817925208',run_id:BULK_RUN,endpoint:'https://www.amadolibros.com/operations/vintage-local',key:'a'.repeat(64),expires_at:Date.now()+86400000,policy,policy_hash:await policyHash(policy),feed_id:crypto.randomUUID(),source_date:source,source_sha256:'e'.repeat(64)};
 const recibos=new Map(),items=new Map(),esperas=[],intentos=[];let n=0;
 const guardarConexion=()=>fs.writeFile(connection,JSON.stringify({...conexion,receipts:[...recibos.values()]}));
 await guardarConexion();
 const rows=Array.from({length:libros},(_,i)=>({isbn:isbnN(300+i),title:'Libro '+i,listArs:40000,weightKg:.5,stock:'2'}));
 const broker=async(action,args)=>{
  if(action==='status')return {daily_created:recibos.size,daily_cap:10000,published_total:5+[...recibos.values()].filter(r=>r.state==='published').length};
  if(action==='token')return {access_token:'t',expires_at:Date.now()+600000};
  if(action==='reserve'){const r=recibos.get(args.isbn);if(r)return {reserved:false,receipt:{...r}};recibos.set(args.isbn,{seller_id:SELLER,isbn:args.isbn,state:'creating',item_id:null,run_id:BULK_RUN,created_at:Date.now(),updated_at:Date.now()});return {reserved:true};}
  if(action==='report'){const r=recibos.get(args.isbn);r.state=args.state;if(args.item_id)r.item_id=args.item_id;return {recorded:true};}
  return {};
 };
 const api={
  async account(){const e=cuenta();if(e)throw e;return {id:SELLER,site_id:'MLU'};},
  async call(e,url){if(url.startsWith('/users/')){const sku=decodeURIComponent(url).match(/seller_sku=([^&]+)/)?.[1];return {results:[...items.values()].filter(x=>x.seller_custom_field===sku).map(x=>x.id)};}const it=items.get(url.slice(7));assert.ok(it,'no existe '+url);return {...it};},
  async skuItems(e,isbn){return [...items.values()].filter(x=>x.seller_custom_field==='AMADO-AR-'+isbn).map(x=>x.id);},
  async competitorPrice(){return null;},
  async prepare(e,row,p,price){return {title:row.title,price,currency_id:'UYU',condition:'new',catalog_listing:false,seller_custom_field:'AMADO-AR-'+row.isbn};},
  async create(e,p){const isbn=p.seller_custom_field.replace(/^VZV-/,'');intentos.push(isbn);const que=crear(isbn,intentos.filter(x=>x===isbn).length);
   if(que instanceof Error)throw que;
   const it={...p,id:'MLU'+(++n),seller_id:SELLER,title:p.title,attributes:[{id:'BOOK_PUBLISHER',value_name:'Impedimenta'}],available_quantity:1,status:'active',sale_terms:[{id:'MANUFACTURING_TIME',value_name:'18 días'}],...(que?.item??{})};
   items.set(it.id,it);if(que?.cortar)throw que.cortar;return it;},
 };
 const opciones=(extra={})=>({excel:'x',connection,directory:dir,target:80000,raiseTargetTo:80000,limitNew:libros,robusto:true,maxMs:20000,readWorkbook:async()=>({rows,source_date:source,source_sha256:'e'.repeat(64)}),apiFactory:()=>api,brokerFactory:()=>broker,onStatus:()=>{},waitFor:async ms=>{esperas.push(ms);await new Promise(r=>setTimeout(r,1));},...extra});
 const skus=()=>[...items.values()].map(x=>x.seller_custom_field);
 return {dir,rows,recibos,items,esperas,intentos,guardarConexion,opciones,skus,sinDuplicados:()=>assert.equal(new Set(skus()).size,items.size,'hay un libro publicado dos veces')};
}
const deLaBase=(dir,sql,...p)=>{const db=openDatabase(path.join(dir,'publisher.sqlite'));return db.prepare(sql).bind(...p).all().then(r=>{db.close();return r.results;});};

test('1. "demasiados pedidos" al crear: espera lo que pide Mercado Libre, repite y publica una sola vez',async t=>{
 const m=await mundo(t,{crear:(isbn,vez)=>vez===1?new MercadoLibreError('ml_http_429',429,7):null});
 await motor(m.opciones());
 assert.equal(m.items.size,3);m.sinDuplicados();
 assert.ok(m.esperas.includes(8000),'respeta los 7 segundos pedidos');
 assert.ok([...m.recibos.values()].every(r=>r.state==='published'));
});

test('2. arranque con la pausa ya puesta: el motor espera y sigue; si es larga, la corrida queda reprogramada sin fallar',async t=>{
 let veces=0;const m=await mundo(t,{cuenta:()=>++veces<=2?new MercadoLibreError('vintage_rate_cooldown',429,90):null});
 await motor(m.opciones());
 assert.equal(m.items.size,3);assert.deepEqual(m.esperas.slice(0,2),[91000,91000]);
 const larga=await mundo(t,{cuenta:()=>new MercadoLibreError('vintage_rate_cooldown',429,3000)});
 await assert.rejects(motor(larga.opciones()),e=>esPasajero(e)&&e.code==='vintage_rate_cooldown');
 assert.equal(larga.intentos.length,0);
});

test('3. corte a mitad de corrida: retoma donde quedó, confirma el alta que quedó en el aire y no duplica',async t=>{
 const roto=isbnN(301);let cortado=false;
 const m=await mundo(t,{libros:4,crear:isbn=>isbn===roto&&!cortado?(cortado=true,{cortar:Object.assign(new Error('se murió la máquina'),{code:'corte'})}):null});
 await motor(m.opciones({limitNew:2})).catch(()=>{});
 // La máquina nueva arranca sin la base local: sólo queda lo que guardó el servidor.
 await fs.rm(path.join(m.dir,'publisher.sqlite'),{force:true});await fs.rm(path.join(m.dir,'publisher.sqlite-wal'),{force:true});await fs.rm(path.join(m.dir,'publisher.sqlite-shm'),{force:true});
 await m.guardarConexion();await motor(m.opciones());
 assert.equal(m.items.size,4);m.sinDuplicados();
 assert.equal(m.intentos.filter(x=>x===roto).length,1,'el alta que ya existía no se manda de nuevo');
 assert.equal(m.recibos.get(roto).state,'published');
});

test('4 y 5. credencial vencida y Mercado Libre caído: se reintenta en la misma corrida y termina bien',async t=>{
 const {query}=d1(t);await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 const fallas=[new MercadoLibreError('local_access_expired_or_revoked',401),new MercadoLibreError('ml_http_503',503),Object.assign(new Error('x'),{name:'TimeoutError',code:23})],esperas=[];
 const h=await nube(t,query,{motor:async()=>{const e=fallas.shift();if(e)throw e;return {state:'time_slice_done',published_total:9};},sleep:async ms=>{esperas.push(ms);}});
 const r=await h.correr();
 assert.equal(r.estado,'time_slice_done');assert.equal(r.intentos,4);assert.deepEqual(esperas,[20000,60000,180000]);
 assert.equal(h.renovaciones(),4,'cada intento pide una credencial nueva');
 const [c]=await query('SELECT * FROM vintage_corridas');assert.equal(c.estado,'time_slice_done');assert.ok(c.fin);
});

test('5b. si no se pasa, queda reprogramada (sin fallar) y una falla de verdad sí falla',async t=>{
 const {query}=d1(t);await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 let n=0;const h=await nube(t,query,{motor:async()=>{n++;throw new MercadoLibreError('ml_http_502',502);},sleep:async()=>{}});
 const r=await h.correr();assert.equal(r.estado,'reprogramado');assert.equal(r.motivo,'ml_http_502');assert.equal(n,4);
 const larga=await nube(t,query,{motor:async()=>{throw new MercadoLibreError('vintage_rate_cooldown',429,3000);},sleep:async()=>assert.fail('no tiene que quedarse 50 minutos esperando')},'c2');
 assert.equal((await larga.correr()).estado,'reprogramado');
 const mala=await nube(t,query,{motor:async()=>{throw new Error('seller_mismatch');},sleep:async()=>{}},'c3');
 await assert.rejects(mala.correr(),/seller_mismatch/);
 assert.deepEqual((await query('SELECT estado FROM vintage_corridas ORDER BY id')).map(x=>x.estado),['reprogramado','reprogramado','fallo']);
});

test('6. un artículo con datos malos se aparta con su motivo y el resto se publica; tres seguidos frenan',async t=>{
 const malo=isbnN(300),rechazado=isbnN(301);
 const m=await mundo(t,{libros:5,crear:isbn=>isbn===malo?{item:{status:'under_review'}}:isbn===rechazado?new MercadoLibreError('ml_http_400',400):null});
 await motor(m.opciones({limitNew:5}));
 const estado=Object.fromEntries((await deLaBase(m.dir,'SELECT isbn,state,error_code FROM ml_vintage_pub_jobs')).map(r=>[r.isbn,r]));
 assert.equal(estado[malo].state,'review');assert.equal(estado[malo].error_code,'created_item_check_failed');
 assert.equal([302,303,304].filter(i=>estado[isbnN(i)].state==='published').length,3);
 // El rechazo por datos, buscado dos veces sin aparecer, pasa a apartado y nunca se vuelve a mandar.
 const db=openDatabase(path.join(m.dir,'publisher.sqlite'));await db.prepare('UPDATE ml_vintage_pub_jobs SET attempts=3 WHERE isbn=?').bind(rechazado).run();db.close();
 await motor(m.opciones({limitNew:5}));
 assert.deepEqual((await deLaBase(m.dir,'SELECT state,error_code FROM ml_vintage_pub_jobs WHERE isbn=?',rechazado)).map(r=>[r.state,r.error_code]),[['review','ml_http_400']]);
 assert.equal(m.intentos.filter(x=>x===rechazado).length,1);
 const todos=await mundo(t,{libros:5,crear:()=>({item:{status:'under_review'}})});
 assert.equal((await motor(todos.opciones())).state,'stopped_item_readback_failed');assert.equal(todos.items.size,3);
});

test('7. dos corridas a la vez: la segunda no publica; si la primera muere, el candado vence solo',async t=>{
 const {query}=d1(t);await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 let publicando=0,maximo=0,soltar;const espera=new Promise(r=>{soltar=r;});
 const lento=async()=>{publicando++;maximo=Math.max(maximo,publicando);await espera;publicando--;return {state:'time_slice_done',published_total:9};};
 const a=await nube(t,query,{motor:lento},'a'),b=await nube(t,query,{motor:lento},'b');
 const primera=a.correr();while(!publicando)await new Promise(r=>setTimeout(r,2));
 assert.equal((await b.correr()).estado,'otra_corrida_en_curso');soltar();
 assert.equal((await primera).estado,'time_slice_done');assert.equal(maximo,1);
 await esquema(query);const t0=Date.now();
 assert.equal(await tomarCandado(query,'x',t0),true);assert.equal(await tomarCandado(query,'y',t0+1000),false);
 assert.equal(await tomarCandado(query,'x',t0+2000),true,'la misma corrida lo renueva');
 assert.equal(await tomarCandado(query,'y',t0+2000+CANDADO_MS),true);await soltarCandado(query,'x');assert.equal(await tomarCandado(query,'z',t0+3000+CANDADO_MS),false);
});

// Corrida de la nube con los pasos de afuera simulados.
async function nube(t,query,{motor,sleep,latidoMs,accion='publicar',extra={}},id='c1'){
 const dir=await carpeta();let renov=0;
 const conexion={version:1,endpoint:'https://www.amadolibros.com/operations/vintage-local',key:'b'.repeat(64),expires_at:Date.now()+86400000,seller_id:SELLER,app_id:'4741021817925208',run_id:BULK_RUN,policy,policy_hash:await policyHash(policy),receipts:[]};
 const deps={vigia:async()=>({nuevas_pi:0}),renewClient:()=>async()=>({}),renew:async({connection})=>{renov++;await fs.writeFile(connection,JSON.stringify(conexion));return {state:'renewed'};},inspect:async()=>({rows:[]}),sync:async()=>({state:'synced'}),cargarFechas:async()=>({}),engine:motor,broker:()=>async()=>({daily_created:0}),quienSoy:{id,manual:false},...(sleep?{sleep}:{}),...(latidoMs?{latidoMs}:{}),...extra};
 const campaign={ejecutor:'nube',nube:{modo:'real',robusto:true,tanda:5,tope_diario:800,minutos:50}};
 return {renovaciones:()=>renov,correr:()=>cloudRun({action:accion,directory:dir,campaign,env:{VINTAGE_RENEW_SECRET:'r'.repeat(40),SBS_EMAIL:'a@b.c',SBS_PASSWORD:'x'},query,deps})};
}

test('la prueba también aguanta un corte pasajero, no toma el candado y dice en qué paso de la lista fue',async t=>{
 const {query}=d1(t);let n=0;const lento=()=>Object.assign(new Error('x'),{name:'TimeoutError',code:23});
 const caida=hasta=>({renew:async({connection,log})=>{log({step:'login'});log({step:'descarga'});if(++n<=hasta)throw lento();await fs.writeFile(connection,JSON.stringify({version:1,endpoint:'https://www.amadolibros.com/operations/vintage-local',key:'b'.repeat(64),expires_at:Date.now()+86400000,seller_id:SELLER,app_id:'4741021817925208',run_id:BULK_RUN,policy,policy_hash:await policyHash(policy),receipts:[]}));return {state:'renewed'};}});
 const opciones=hasta=>({accion:'prueba',motor:async()=>({state:'validated'}),sleep:async()=>{},extra:caida(hasta)});
 const r=await (await nube(t,query,opciones(1))).correr();
 assert.equal(r.estado,'prueba_lista');assert.deepEqual(r.fallas_pasajeras,[{motivo:'tiempo_agotado',fase:'lista',paso:'descarga'}]);
 n=0;const mal=await (await nube(t,query,opciones(9))).correr();
 assert.deepEqual([mal.estado,mal.motivo,mal.fase,mal.paso,n],['reprogramado','tiempo_agotado','lista','descarga',4]);
 assert.deepEqual(await query("SELECT name FROM sqlite_master WHERE name='vintage_candado'"),[]);
});

test('altas rechazadas por exceso de pedidos que habían quedado sin confirmar vuelven a la cola y se publican una vez',async t=>{
 const isbn=isbnN(300);const m=await mundo(t,{libros:2,crear:(i,vez)=>i===isbn&&vez===1?new MercadoLibreError('ml_http_429',429,500):null});
 await motor(m.opciones());assert.equal(m.recibos.get(isbn).state,'uncertain');
 const db=openDatabase(path.join(m.dir,'publisher.sqlite'));await db.prepare('UPDATE ml_vintage_pub_jobs SET attempts=4 WHERE isbn=?').bind(isbn).run();await db.prepare('UPDATE ml_vintage_pub_runs SET backoff_until=0').run();db.close();
 await m.guardarConexion();await motor(m.opciones());
 assert.equal(m.recibos.get(isbn).state,'published');assert.equal(m.items.size,2);m.sinDuplicados();
});

test('un alta que volvió a la cola cuenta para el tope del día en que se publicó, y el reporte trae la cola',async t=>{
 const {query}=d1(t);await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 // 798 publicadas hoy con recibo de otro día: el servidor informa 0, pero al tope de 800 le quedan 2.
 for(let i=0;i<798;i++)await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'i'+i,'published','MLU'+i,'r',1,Date.now()]);
 let pedido=null;const h=await nube(t,query,{motor:async o=>{pedido=o.limitNew;return {state:'time_slice_done',published_total:9};}});
 const r=await h.correr();assert.equal(pedido,2);assert.equal(r.freno.altas_hoy,798);
 assert.ok(r.cola,'el reporte dice qué quedó guardado de la cola');
});

test('ritmo: el 429 de un proceso frena a todos, respeta Retry-After y no hay más pedidos hasta que vence',async t=>{
 const {query}=d1(t);let ahora=1e12;const now=()=>ahora,sleep=async ms=>{ahora+=ms;};
 const enviados=[];let responder=()=>new Response('{}');
 const de=(tipo,quien)=>conRitmo(async u=>{enviados.push([quien,ahora]);return responder();},crearRitmo({query,tipo,quien,now,sleep}));
 const hermes=de('resto','hermes'),pg=de('resto','pg'),sube=de('subida','sube'),vigia=de('seguridad','vigia');
 responder=()=>new Response('{}',{status:429,headers:{'retry-after':'120'}});await hermes('https://api.mercadolibre.com/items');
 responder=()=>new Response('{}');const t0=ahora;
 const r=await sube('https://api.mercadolibre.com/items');assert.equal(r.status,429);assert.equal(enviados.length,1,'la subida recibe la pausa sin mandar el pedido');
 assert.ok(Number(r.headers.get('retry-after'))>=119);
 await vigia('https://api.mercadolibre.com/x');assert.equal(enviados.length,2,'el vigía no queda frenado por una pausa larga');
 await pg('https://api.mercadolibre.com/items');assert.ok(ahora-t0>=119000&&ahora-t0<130000);
 await hermes('https://api.resend.com/emails');assert.equal(enviados.at(-1)[1],ahora,'lo que no es Mercado Libre pasa sin esperar');
 assert.equal(esperaPedida('3'),3000);assert.equal(esperaPedida(null),0);
});

test('ritmo: con la subida activa el resto usa lo que sobra; sin ella no se lo demora; sin D1 nadie se cae',async t=>{
 const {query}=d1(t);let ahora=2e12;const now=()=>ahora;
 const quieto=crearRitmo({query,tipo:'resto',now,sleep:async ms=>{ahora+=ms;}});
 const t0=ahora;for(let i=0;i<50;i++)await quieto.turno();assert.equal(ahora,t0,'sin subida no espera turnos');
 const sube=crearRitmo({query,tipo:'subida',now,sleep:async ms=>{ahora+=ms;}}),marcas=[];
 for(let i=0;i<20;i++){await sube.turno();marcas.push(ahora);}
 assert.ok(marcas.at(-1)-marcas[0]>=19*500-1);
 const [f]=await query(`SELECT next_at,prioridad_hasta FROM ${RITMO}`);assert.ok(f.prioridad_hasta>ahora);
 const caido=crearRitmo({query:async()=>{throw new Error('D1 caído');},tipo:'subida',now,sleep:async ms=>{ahora+=ms;}});
 for(let i=0;i<12;i++)assert.equal(await caido.turno(),0);
});

test('la cola sube sólo cambios, guarda el motivo, y una base nueva recupera los apartados',async t=>{
 const {query}=d1(t),local=openDatabase(':memory:'),nueva=openDatabase(':memory:');t.after(()=>{local.close();nueva.close();});
 const T='CREATE TABLE ml_vintage_pub_jobs (run_id TEXT,isbn TEXT,state TEXT,attempts INTEGER DEFAULT 0,next_at INTEGER DEFAULT 0,payload_json TEXT,item_id TEXT,error_code TEXT,PRIMARY KEY(run_id,isbn))';
 await local.prepare(T).run();await nueva.prepare(T).run();
 for(const [i,s,e,a] of [['1','pending',null,0],['2','skipped_ip_risk','ip_risk_x',0],['3','uncertain','ml_transport',9],['4','retry','ml_http_503',1],['5','published',null,1]])await local.prepare('INSERT INTO ml_vintage_pub_jobs(run_id,isbn,state,error_code,attempts) VALUES(?,?,?,?,?)').bind('r',i,s,e,a).run();
 assert.equal(await guardarCola(query,local,'r',{ahora:1000}),3);assert.equal(await guardarCola(query,local,'r'),0);
 await local.prepare("UPDATE ml_vintage_pub_jobs SET state='published',error_code=NULL,item_id='MLU1' WHERE isbn='4'").run();assert.equal(await guardarCola(query,local,'r',{ahora:2000}),1);
 assert.deepEqual((await query('SELECT isbn,estado,motivo FROM vintage_cola ORDER BY isbn')).map(r=>[r.isbn,r.estado,r.motivo]),[['2','apartado','ip_risk_x'],['3','apartado','alta_sin_confirmar'],['4','publicado',null]]);
 for(const i of ['1','2','3','4'])await nueva.prepare("INSERT INTO ml_vintage_pub_jobs(run_id,isbn,state) VALUES('r',?,'pending')").bind(i).run();
 assert.equal(await restaurarCola(query,nueva,'r'),1);
 assert.deepEqual((await nueva.prepare("SELECT isbn,error_code FROM ml_vintage_pub_jobs WHERE state='skipped_ip_risk'").all()).results.map(r=>({...r})),[{isbn:'2',error_code:'ip_risk_x'}]);
 assert.equal((await resumenCola(query)).apartados,2);
});

test('vigilancia: distingue no arrancó, no terminó y no publicó; con freno, tope o todo bien se calla',()=>{
 const ahora=Date.parse('2026-12-24T20:00:00Z'),base={tope:800,altasHoy:100,ultimaAlta:ahora-H,ahora};
 const ids=x=>evaluar({...base,...x}).problemas.map(p=>p.id);
 assert.deepEqual(ids({corridas:[{inicio:ahora-H,fin:ahora-H/2,estado:'time_slice_done'}]}),[]);
 assert.deepEqual(ids({corridas:[{inicio:ahora-4*H,fin:ahora-3*H}]}),['no_arranco']);
 assert.deepEqual(ids({corridas:[{inicio:ahora-2.5*H,fin:null}]}),['no_termino']);
 assert.deepEqual(ids({corridas:[{inicio:ahora-H,fin:ahora,estado:'reprogramado',motivo:'x'}],ultimaAlta:ahora-5*H}),['sin_altas']);
 assert.deepEqual(ids({corridas:[{inicio:ahora-H,fin:ahora}],ultimaAlta:ahora-9*H,altasHoy:800}),[]);
 assert.deepEqual(ids({corridas:[],ultimaAlta:0,freno:{tipo:'denuncia'}}),[]);
});

test('vigilancia: relanza y avisa en el momento, y no repite el mail',async t=>{
 const {query}=d1(t),mails=[];let lanzadas=0,ahora=Date.parse('2026-12-24T20:00:00Z');
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'1','published','MLU1','r',0,ahora-H]);
 await esquema(query);await query("INSERT INTO vintage_corridas(id,inicio,fin,estado) VALUES('a',?,?,'time_slice_done')",[ahora-4*H,ahora-3.5*H]);
 const ir=()=>vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},ahora,relanzar:async()=>{lanzadas++;return 'lanzada';},enviar:async m=>{mails.push(m);return 'enviado';}});
 await ir();await ir();assert.equal(lanzadas,1);assert.equal(mails.length,1);assert.match(mails[0].asunto,/^AVISO.*atrasada/);
 ahora+=2*H+1;await ir();assert.equal(lanzadas,2);assert.equal(mails.length,1);
 ahora+=2*H+1;await ir();assert.equal(mails.filter(m=>/atrasada/.test(m.asunto)).length,1);
});

test('vigilancia con la subida en el servidor: frena a Precio Ganador y avisa, sin relanzar nada',async t=>{
 const {query}=d1(t),mails=[],ahora=Date.parse('2026-12-24T20:00:00Z');
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await esquema(query);await query("INSERT INTO vintage_corridas(id,inicio,fin,estado) VALUES('a',?,?,'time_slice_done')",[ahora-4*H,ahora-3.5*H]);
 const r=await vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},ahora,enviar:async m=>{mails.push(m);return 'enviado';}});
 assert.ok(r.hecho.includes('precio_ganador_en_pausa'));assert.ok(!r.hecho.some(h=>/relanz/.test(h)));assert.match(mails[0].texto,/servidor de Hetzner/);
});

test('vigilancia: la subida que espera el candado del servidor no es atraso; si se rindió o quedó colgada, sí, con nombre propio',async t=>{
 const ahora=Date.parse('2026-12-24T20:00:00Z'),MIN=60000,vieja=[{inicio:ahora-4*H,fin:ahora-3.5*H}];
 const ver=x=>{const r=evaluar({tope:800,altasHoy:100,ultimaAlta:ahora-H,ahora,corridas:vieja,...x});return [r.estado,...r.problemas.map(p=>p.id)];};
 assert.deepEqual(ver({}),['con_problemas','no_arranco'],'sin anotación: igual que siempre');
 assert.deepEqual(ver({candado:{valor:'arranco',cuando:ahora-5*MIN}}),['con_problemas','no_arranco'],'consiguió el candado y no arrancó: atraso común');
 assert.deepEqual(ver({candado:{valor:'esperando',cuando:ahora-20*MIN}}),['esperando_candado']);
 assert.deepEqual(ver({candado:{valor:'esperando',cuando:ahora-50*MIN}}),['esperando_candado'],'45 minutos de espera más 5 de margen');
 assert.deepEqual(ver({candado:{valor:'esperando',cuando:ahora-51*MIN}}),['con_problemas','candado_espera_colgada']);
 assert.deepEqual(ver({candado:{valor:'espera_agotada',cuando:ahora-MIN}}),['con_problemas','candado_espera_agotada']);
 // Una anotación anterior a la última subida ya no cuenta: ni tapa un atraso ni queda sonando.
 assert.deepEqual(ver({candado:{valor:'esperando',cuando:ahora-4*H-MIN}}),['con_problemas','no_arranco']);
 const sana=[{inicio:ahora-H,fin:ahora-H/2,estado:'time_slice_done'}];
 assert.deepEqual(ver({corridas:sana,candado:{valor:'espera_agotada',cuando:ahora-2*H}}),['bien']);
 // Los demás avisos no cambian mientras espera: sin altas sigue avisando, y una subida en curso se mide como siempre.
 assert.deepEqual(ver({candado:{valor:'esperando',cuando:ahora-20*MIN},ultimaAlta:ahora-5*H}),['con_problemas','sin_altas']);
 assert.deepEqual(ver({corridas:[{inicio:ahora-2.5*H,fin:null}],candado:{valor:'esperando',cuando:ahora-10*MIN}}),['con_problemas','no_termino']);

 const {query}=d1(t),mails=[];
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'1','published','MLU1','r',0,ahora-H]);
 await esquema(query);await query("INSERT INTO vintage_corridas(id,inicio,fin,estado) VALUES('a',?,?,'time_slice_done')",[ahora-2*H,ahora-1.6*H]);
 let lanzadas=0;
 const ir=(cuando,extra={})=>vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},ahora:cuando,enviar:async m=>{mails.push(m);return 'enviado';},...extra});
 // 31 minutos de atraso, pero el servidor anotó hace 20 que espera el candado: no frena, no relanza, no manda mail.
 await anotar(query,'sbs_candado','esperando','abc1234',ahora-20*MIN);
 let r=await ir(ahora,{relanzar:async()=>{lanzadas++;return 'lanzada';}});
 assert.equal(r.estado,'esperando_candado');assert.deepEqual(r.problemas,[]);assert.deepEqual(r.hecho,[]);assert.match(r.nota,/espera su turno hace 20 minutos/);assert.equal(lanzadas,0);assert.equal(mails.length,0);
 assert.equal(await motivoParaSoltarPG(query,ahora+1),null,'Precio Ganador sigue');
 // Se agotó la espera: problema con id propio, pausa y un solo mail (el servidor no manda otro).
 await anotar(query,'sbs_candado','espera_agotada','abc1234',ahora+25*MIN);
 r=await ir(ahora+30*MIN);
 assert.deepEqual(r.problemas,['candado_espera_agotada']);assert.deepEqual(r.hecho,['precio_ganador_en_pausa','candado_espera_agotada:enviado']);
 assert.match(mails[0].texto,/esperó su turno 45 minutos.*se fue sin publicar.*servidor de Hetzner.*Precio Ganador quedó en pausa/s);
 assert.equal(await motivoParaSoltarPG(query,ahora+31*MIN),'pausado');
 r=await ir(ahora+45*MIN);assert.deepEqual(r.problemas,['candado_espera_agotada']);assert.equal(mails.length,1,'no repite el mail');
 // La subida siguiente arranca: la anotación vieja deja de contar.
 await query("INSERT INTO vintage_corridas(id,inicio) VALUES('b',?)",[ahora+50*MIN]);await query("INSERT INTO vintage_candado(id,dueno,hasta) VALUES(1,'b',?)",[ahora+2*H]);
 r=await ir(ahora+60*MIN);assert.deepEqual(r.problemas,[]);assert.equal(r.estado,'bien');
});

test('vigilancia: al conseguir el candado SBS puede preparar la corrida sin pausar Precio Ganador',async t=>{
 const ahora=Date.parse('2026-12-31T08:03:00Z'),MIN=60000,{query}=d1(t),mails=[];
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await esquema(query);
 await query("INSERT INTO vintage_corridas(id,inicio,fin,estado) VALUES('anterior',?,?,'time_slice_done')",[ahora-95*MIN,ahora-60*MIN]);
 let lanzadas=0;
 const ir=ms=>vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},
  ahora:ahora+ms,enviar:async m=>{mails.push(m);return 'enviado';},relanzar:async()=>{lanzadas++;return 'lanzada';}});
 await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'1','published','MLU1','r',0,ahora-H]);
 await anotar(query,'sbs_candado','arranco','abc1234',ahora);
 for(const ms of [0,1000,5*MIN-1]){
  const r=await ir(ms);
  assert.deepEqual(r.problemas,[]);assert.deepEqual(r.hecho,[]);assert.equal(r.estado,'iniciando_subida');
  assert.equal(await motivoParaSoltarPG(query,ahora+ms),null);
 }
 assert.equal(mails.length,0);assert.equal(lanzadas,0);
 const caso={ahora,corridas:[{inicio:ahora-95*MIN,fin:ahora-H}],candado:{valor:'arranco',cuando:ahora-1000}};
 const ids=x=>evaluar({...caso,...x}).problemas.map(p=>p.id);
 assert.deepEqual(ids({ahora:ahora+5*MIN-1000}),['no_arranco'],'sin inicio registrado se vence a los 5 minutos');
 assert.deepEqual(ids({tope:400,ultimaAlta:ahora-5*H}),['sin_altas']);
 assert.deepEqual(ids({corridas:[{inicio:ahora-3*H,fin:null}]}),['no_termino']);
 assert.deepEqual(ids({candado:{valor:'arranco',cuando:ahora-2*H}}),['no_arranco']);
 assert.deepEqual(ids({candado:{valor:'arranco',cuando:ahora+H}}),['no_arranco']);
 await query("INSERT INTO vintage_corridas(id,inicio) VALUES('nueva',?)",[ahora+5*MIN-1]);
 await query("INSERT INTO vintage_candado(id,dueno,hasta) VALUES(1,'nueva',?)",[ahora+H]);
 assert.equal((await ir(5*MIN-1)).estado,'bien');
 assert.equal((await ir(5*MIN)).estado,'bien');
});

test('vigilancia: si SBS no registra el inicio, al vencer el margen vuelve el aviso de atraso sin duplicarlo',async t=>{
 const {query}=d1(t),mails=[],toma=Date.parse('2026-12-31T08:03:00Z'),MIN=60000;
 await esquema(query);
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'1','published','MLU1','r',0,toma-H]);
 await query("INSERT INTO vintage_corridas(id,inicio,fin) VALUES('anterior',?,?)",[toma-2*H,toma-H]);
 await anotar(query,'sbs_candado','arranco','abc1234',toma);
 const ir=ms=>vigilar({query,ahora:toma+ms,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},
  enviar:async m=>{mails.push(m);return 'enviado';}});
 assert.deepEqual((await ir(5*MIN-1)).hecho,[]);
 const atraso=await ir(5*MIN);
 assert.deepEqual(atraso.problemas,['no_arranco']);
 assert.deepEqual(atraso.hecho,['precio_ganador_en_pausa','no_arranco:enviado']);
 assert.equal(await motivoParaSoltarPG(query,toma+5*MIN),'pausado');
 assert.deepEqual((await ir(20*MIN)).problemas,['no_arranco']);
 assert.equal(mails.length,1);
});

test('vigilancia: avisa si el vigía dejó de dar señales; encendido en el servidor cuenta sólo su señal, aunque GitHub siga leyendo',async t=>{
 const {query}=d1(t),mails=[];let ahora=Date.parse('2026-12-24T20:00:00Z');const t0=ahora;
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await esquema(query);
 const ir=async()=>{await query("INSERT OR REPLACE INTO vintage_corridas(id,inicio,fin,estado) VALUES('a',?,?,'time_slice_done')",[ahora-H/2,ahora]);await query("DELETE FROM ml_vintage_pub_receipts");await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'1','published','MLU1','r',0,ahora]);
  return (await vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},ahora,enviar:async m=>{mails.push(m);return 'enviado';}})).problemas;};
 const leeServidor=async()=>{process.env.VIGIA_EJECUTOR='servidor';try{await markReadOk(query,ahora);}finally{delete process.env.VIGIA_EJECUTOR;}};
 assert.deepEqual(await ir(),[],'sin vigía en el servidor y sin ninguna lectura no hay referencia: no se avisa');
 await markReadOk(query,t0);ahora=t0+40*60000;assert.deepEqual(await ir(),[]);
 ahora=t0+46*60000;assert.deepEqual(await ir(),['vigia_callado']);await ir();assert.equal(mails.length,1);assert.match(mails[0].asunto,/vigía de denuncias no da señales/);
 // Se enciende en el servidor y NUNCA llega a leer: se cuenta desde el encendido, aunque GitHub siga actualizando la señal general.
 await query('DELETE FROM ml_vintage_cloud_alerts');
 await anotar(query,'vigia','encendido','',ahora);const encendido=ahora;
 ahora=encendido+40*60000;await markReadOk(query,ahora);assert.deepEqual(await ir(),[]);
 ahora=encendido+46*60000;await markReadOk(query,ahora);assert.deepEqual(await ir(),['vigia_callado'],'la lectura de GitHub no tapa al servidor');
 assert.match(mails.at(-1).texto,/hecha por el servidor de Hetzner/);
 await leeServidor();assert.deepEqual(await ir(),[]);
 ahora+=46*60000;await markReadOk(query,ahora);assert.deepEqual(await ir(),['vigia_callado']);
});
test('vigilancia: una denuncia que el vigía no terminó de atender dispara una alarma propia; con el freno puesto el vigía sigue leyendo',async t=>{
 const {query}=d1(t),mails=[];let ahora=Date.parse('2026-12-24T20:00:00Z');const send=async()=>'enviado';
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await esquema(query);
 const getInfractions=async o=>o?[]:[{id:'n1',filter_subgroup:'COPIAS_REPLICAS',reason:'propiedad intelectual',element_id:'MLU1',date_created:'2026-12-24T10:00:00-0400'}];
 await watch({query,getInfractions:async()=>[],send,now:ahora});
 const r=await watch({query,getInfractions,send,now:ahora,react:async()=>({eliminadas:[],pausadas:[],errores:[{id:'MLU1',error:'x'}]})});
 assert.equal(r.freno.motivo,'infraccion_pi');
 // Con el freno de denuncia puesto, el vigía sigue leyendo y dando señal.
 ahora+=20*60000;await watch({query,getInfractions,send,now:ahora});assert.equal(await ultimaLectura(query),ahora);
 ahora+=65*60000;await markReadOk(query,ahora);
 const v=await vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},ahora,enviar:async m=>{mails.push(m);return 'enviado';}});
 assert.ok(v.problemas.includes('denuncia_sin_atender'));assert.match(mails.find(m=>/sin terminar de atender/.test(m.asunto)).texto,/MLU1/);
});

test('la cuenta de 7 días: un día con falla, reinicio a mano, trabados o duplicados la vuelve a cero',async t=>{
 const bien={corridas:[{fin:1,estado:'time_slice_done'}],trabados:0,duplicados:0};
 assert.deepEqual(motivosDelDia(bien),[]);assert.equal(motivosDelDia({...bien,corridas:[]}).length,1);
 assert.equal(motivosDelDia({corridas:[{fin:1,estado:'fallo'},{fin:null},{fin:1,manual:1}],trabados:2,duplicados:1}).length,5);
 const f=(d,ok)=>({dia:'2026-12-'+d,ok});
 assert.equal(diasSeguidos([f(24,1),f(25,1),f(26,1)],'2026-12-26'),3);assert.equal(diasSeguidos([f(24,1),f(25,0),f(26,1)],'2026-12-26'),1);assert.equal(diasSeguidos([f(24,1),f(26,1)],'2026-12-26'),1);
 const {query}=d1(t);await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 const desde=Date.parse('2026-12-24T03:00:00Z'),dia={desde,hasta:desde+24*H,iso:'2026-12-24',fecha:'24/12/2026'};
 await query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,'9','published','MLU1','r',0,desde+5]);
 await esquema(query);await query("INSERT INTO vintage_corridas(id,inicio,fin,estado,pendientes) VALUES('a',?,?,'time_slice_done',44000)",[desde+1,desde+9]);
 assert.match(lineasSubida(await leerSubida({query,dia})).join('\n'),/1 publicados, 44\.000 pendientes[\s\S]*día 1 de 7/);
 assert.match(lineasSubida(await leerSubida({query,dia,deHermes:['9']})).join('\n'),/vuelve a cero \(1 duplicados\)/);
 assert.deepEqual(quienSoy({GITHUB_RUN_ID:'5',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR:'github-actions[bot]'}),{id:'5.1',manual:false});
 assert.equal(quienSoy({GITHUB_RUN_ID:'5',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_ACTOR:'alguien'}).manual,true);
});

test('los workflows de Vintage que consultan a Mercado Libre cargan el ritmo, y la subida no corre pruebas',async()=>{
 const wf=f=>fs.readFile(new URL('../../.github/workflows/'+f,import.meta.url),'utf8');
 for(const [f,tipo] of [['vintage-nube.yml','subida'],['hermes-publicar.yml','resto'],['vintage-ventas.yml','resto'],['vintage-web.yml','resto'],['vintage-vigia.yml','seguridad']]){const s=await wf(f);assert.match(s,new RegExp(`VINTAGE_RITMO: ${tipo}\\n\\s+NODE_OPTIONS: --import=.*ritmo-auto\\.mjs`),f);}
 assert.doesNotMatch(await wf('vintage-nube.yml'),/--test /);
 assert.match(await wf('precio-ganador-vintage.yml'),/VINTAGE_RITMO: \$\{\{ .*'precio' \|\| 'resto' \}\}\n\s+NODE_OPTIONS: --import=.*ritmo-auto\.mjs/);
 assert.doesNotMatch(await wf('precio-ganador.yml'),/VINTAGE_RITMO/);
});

test('día completo: con 797 de 800 y el motor cerrado por el tope no avisa ni pausa Precio Ganador; si falta mucho, sí',()=>{
 const H=3600000,ahora=Date.parse('2026-12-24T20:00:00Z'),tope={inicio:ahora-H/2,fin:ahora-H/2+300000,estado:'tope_diario_alcanzado'},base={ultimaAlta:ahora-7*H,tope:800,ahora};
 const ids=x=>evaluar({...base,...x}).problemas.map(p=>p.id);
 assert.deepEqual(ids({corridas:[tope],altasHoy:797}),[]);
 assert.deepEqual(ids({corridas:[{inicio:ahora-60000,fin:null,estado:null},tope],altasHoy:797}),[],'tampoco mientras corre la siguiente');
 assert.deepEqual(ids({corridas:[tope],altasHoy:500}),['sin_altas'],'muchos intentos sin publicar: se avisa');
 assert.deepEqual(ids({corridas:[{...tope,estado:'auth_error'}],altasHoy:797}),['sin_altas']);
 const manana=Date.parse('2026-12-25T08:00:00Z');
 assert.deepEqual(evaluar({...base,ahora:manana,altasHoy:0,corridas:[{inicio:Date.parse('2026-12-25T02:50:00Z'),fin:manana-H/4,estado:'tope_diario_alcanzado'}]}).problemas.map(p=>p.id),['sin_altas'],'el tope de ayer no tapa un problema de hoy');
});

test('sin candado confirmado no se publica: si la base no contesta, la corrida termina sin subir nada',async t=>{
 let llamadas=0,esperas=0;
 const h=await nube(t,async()=>{throw new Error('la base no contesta');},{motor:async()=>{llamadas++;return {state:'time_slice_done'};},sleep:async()=>{esperas++;}});
 const r=await h.correr();
 assert.deepEqual([r.estado,r.motivo,llamadas,esperas],['sin_candado','d1_no_contesta',0,2]);
 const yml=await fs.readFile(new URL('../../.github/workflows/vintage-nube.yml',import.meta.url),'utf8');
 assert.match(yml,/No se pudo leer lo que ya publicó Hermes\. No se publica nada en esta corrida\."; exit 1/);
});

test('si otra corrida se queda con el candado, la que lo perdió deja de publicar',async t=>{
 const {query}=d1(t);await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 let frenos=[];
 const motor=async o=>{frenos.push(await o.shouldStop());await query('UPDATE vintage_candado SET dueno=?',['otra']);
  for(let i=0;i<200&&!(await o.shouldStop());i++)await new Promise(r=>setTimeout(r,5));
  frenos.push(await o.shouldStop());return {state:'stopped_brake',published_total:9};};
 const h=await nube(t,query,{motor,latidoMs:10});const r=await h.correr();
 assert.deepEqual(frenos,[false,true]);assert.equal(r.candado_perdido,true);
 assert.deepEqual((await query('SELECT dueno FROM vintage_candado')).map(x=>x.dueno),['otra'],'no le saca el candado a la otra corrida');
});

// Registro compartido con Hermes (26/12/2026).
import {esquema as abrirPublicados,reservar as reservarLibro,importar,registroSbs,PUBLICADOS} from '../../scripts/vintage-cloud/publicados.mjs';
test('registro compartido: SBS no crea lo que Hermes publicó o tiene reservado, y sigue con el resto de la tanda',async t=>{
 const {query}=d1(t);await abrirPublicados(query);const m=await mundo(t,{libros:4});
 await importar(query,{isbn:isbnN(300),origen:'hermes',itemId:'MLU900'});
 await reservarLibro(query,{isbn:isbnN(301),origen:'hermes',dueno:'h1'});
 await motor(m.opciones({registro:registroSbs(query,'sbs-1')}));
 assert.deepEqual(m.intentos.sort(),[isbnN(302),isbnN(303)]);m.sinDuplicados();
 const filas=await query(`SELECT isbn,estado,origen FROM ${PUBLICADOS} ORDER BY isbn`);
 assert.deepEqual(filas.map(r=>[r.estado,r.origen]),[['publicado','hermes'],['reservado','hermes'],['publicado','sbs'],['publicado','sbs']]);
 assert.equal((await reservarLibro(query,{isbn:isbnN(302),origen:'hermes',dueno:'h1'})).reservado,false,'lo de SBS queda cerrado para Hermes en el acto');
});
test('registro compartido sin respuesta: no se crea nada',async t=>{
 const m=await mundo(t),falla=async()=>{throw new Error('d1');};
 await motor(m.opciones({registro:{abrir:async()=>{},reservar:falla,publicado:falla,soltar:falla}})).catch(()=>{});
 assert.equal(m.intentos.length,0);
 const n=await mundo(t);await assert.rejects(motor(n.opciones({registro:{abrir:falla}})));assert.equal(n.intentos.length,0);
});
test('registro compartido: un alta cortada queda reservada por SBS y la corrida siguiente la confirma sin repetirla',async t=>{
 const {query}=d1(t);await abrirPublicados(query);const roto=isbnN(300);let cortado=false;
 const m=await mundo(t,{libros:1,crear:()=>!cortado?(cortado=true,{cortar:Object.assign(new Error('corte'),{code:'corte'})}):null});
 await motor(m.opciones({registro:registroSbs(query,'sbs-1')})).catch(()=>{});
 assert.equal((await reservarLibro(query,{isbn:roto,origen:'hermes',dueno:'h1'})).reservado,false);
 await fs.rm(path.join(m.dir,'publisher.sqlite'),{force:true});await fs.rm(path.join(m.dir,'publisher.sqlite-wal'),{force:true});await fs.rm(path.join(m.dir,'publisher.sqlite-shm'),{force:true});
 await m.guardarConexion();await motor(m.opciones({registro:registroSbs(query,'sbs-2')}));
 assert.equal(m.intentos.length,1);m.sinDuplicados();
 assert.deepEqual((await query(`SELECT estado,item_id FROM ${PUBLICADOS}`)).map(r=>[r.estado,r.item_id]),[['publicado','MLU1']]);
});
