// Vigía de Vintage en Cloudflare, modo comparación (worker-vintage-vigia/): mira, anota y no actúa.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {watch,watchSignals,releaseBrake,blockItems,SELLER} from '../../scripts/vintage-cloud/vigia-pi.mjs';
import {ESQUEMA as RITMO} from '../../scripts/vintage-cloud/ritmo.mjs';
import {D1_DATABASE_ID} from '../../scripts/vintage-cloud/d1.mjs';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {ejecutar,haySilencio} from '../../worker-vintage-vigia/index.js';
import {crearConsultas,REAL,SOMBRA} from '../../worker-vintage-vigia/consultas.js';
import {soloLectura,crearLecturas,TOPE_PEDIDOS} from '../../worker-vintage-vigia/lecturas.js';

const T0=Date.now(),MIN=60000;
const inf=(id,sub='COPIAS_REPLICAS',item='MLU1')=>({id,filter_subgroup:sub,reason:'',element_id:item,date_created:'2026-12-20T10:00:00-0400'});
const viejas=Array.from({length:25},(_,i)=>inf('vieja'+i,'FOTOS'));

async function armar(t,{ml={}}={}){
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const q=async(sql,params=[])=>(await db.prepare(sql).bind(...params).all()).results;
 // Nada del Worker puede salir por el fetch global (por ahí irían un mail o una pausa que se escapara).
 const original=globalThis.fetch;globalThis.fetch=async url=>{throw new Error('salida_no_prevista '+url);};t.after(()=>{globalThis.fetch=original;});
 const estado={infracciones:[...viejas],casos:[],avisos:[{id:'a0',title:'viejo'}],yo:{id:Number(SELLER),email:'x@y.z',status:{sell:{allow:true},list:{allow:true}},seller_reputation:{level_id:'5_green',metrics:{}}},falla:{},...ml};
 const pedidos=[];
 const fetcher=async(url,o={})=>{
  const u=new URL(url);pedidos.push({metodo:o.method??'GET',ruta:u.pathname,host:u.host,token:o.headers?.Authorization});
  const f=estado.falla[u.pathname];if(f)return new Response('{}',{status:f});
  const off=Number(u.searchParams.get('offset'));
  const cuerpo={'/users/me':estado.yo,[`/moderations/infractions/${SELLER}`]:{infractions:estado.infracciones.slice(off,off+10)},'/moderations/pppi/cases':{results:estado.casos},'/communications/notices':{results:estado.avisos}}[u.pathname];
  return cuerpo?new Response(JSON.stringify(cuerpo),{status:200}):new Response('{}',{status:404});
 };
 await q('CREATE TABLE ml_oauth_sellers (app_id TEXT,seller_id TEXT,access_token TEXT,access_expires_at INTEGER,refresh_token TEXT)');
 await q('INSERT INTO ml_oauth_sellers VALUES(?,?,?,?,?)',[CUENTAS.vintage.token.appId,SELLER,'vigente',T0+6*3600000,'no-tocar']);
 // El vigía real, con la lógica real sobre las tablas reales.
 const mails=[];
 const real=async min=>{const c={query:q,send:async m=>{mails.push(m.asunto);return 'enviado';},now:T0+min*MIN};
  await watch({...c,getInfractions:async o=>estado.infracciones.slice(o,o+10),getCases:async()=>estado.casos,react:async items=>{await blockItems(q,items.map(i=>({item_id:i.item,motivo:'reaccion_denuncia_eliminada'})),c.now);return {eliminadas:[],pausadas:[],errores:[]};}});
  await watchSignals({...c,getNotices:async()=>estado.avisos,getReputation:async()=>estado.yo.seller_reputation,getAccountStatus:async()=>({vender:true,publicar:true,codigos:[]})});};
 const sombra=min=>ejecutar({db,fetcher,reloj:()=>T0+min*MIN,sleep:async()=>{}});
 // Todo lo que hay en la base fuera de las tablas propias y del reloj de pedidos.
 const foto=async()=>{const out={};for(const {name,sql} of await q("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name"))if(!name.startsWith('vintage_vigia_sombra_')&&!/^(vintage_ritmo|sqlite_)/.test(name))out[name]=[sql,await q(`SELECT * FROM ${name}`)];return JSON.stringify(out);};
 return {db,q,estado,pedidos,mails,real,sombra,foto,acciones:()=>q(`SELECT tipo,ref FROM ${SOMBRA.acciones} ORDER BY id`)};
}

test('infracción nueva: anota lo que haría y no toca Mercado Libre, el mail ni una sola fila real', async t=>{
 const s=await armar(t);await s.real(-10);assert.equal((await s.sombra(0)).estado,'ok');
 s.estado.infracciones.unshift(inf('nueva','COPIAS_REPLICAS','MLU999'));
 s.estado.casos=[{id:'c1',current_status:'pending_seller_response',item_id:'MLU888'}];
 s.estado.avisos=[{id:'a1',title:'Aviso por propiedad intelectual'},...s.estado.avisos];
 s.estado.yo.status.sell.allow=false;
 const antes=await s.foto();s.pedidos.length=0;
 const r=await s.sombra(10);
 assert.equal(r.estado,'ok');assert.equal(r.detalle.nuevas,2);assert.equal(r.detalle.avisos,1);
 assert.equal(await s.foto(),antes,'las tablas reales quedan idénticas');
 assert.ok(s.pedidos.every(p=>p.metodo==='GET'&&p.host==='api.mercadolibre.com'&&p.token==='Bearer vigente'));
 const a=await s.acciones();
 assert.deepEqual(a.filter(x=>x.tipo==='eliminar').map(x=>x.ref),['MLU999','MLU888']);
 assert.equal(a.filter(x=>x.tipo==='mail').length,3);assert.deepEqual({...a.at(-1)},{tipo:'frenar',ref:'cuenta_restringida'});
 // Y el real, que corre después, la sigue viendo como nueva y actúa.
 await s.real(12);
 assert.equal(s.mails.filter(m=>/^ALARMA: 2 infracci/.test(m)).length,1);
 assert.ok((await s.q(`SELECT 1 FROM ${REAL.frenos} WHERE key='freno_pi'`)).length);
});

test('si el real corre antes y la marca como vista, la sombra igual la detecta y coinciden', async t=>{
 const s=await armar(t);await s.real(-10);await s.sombra(0);
 s.estado.infracciones.unshift(inf('nueva','COPIAS_REPLICAS','MLU999'));
 await s.real(5);
 const r=await s.sombra(10);
 assert.equal(r.detalle.nuevas,1);
 assert.deepEqual(r.detalle.comparacion.diferencias,{});assert.equal(r.detalle.comparacion.en_espera,0);
 assert.equal(r.detalle.comparacion.coinciden,1);assert.equal(r.detalle.comparacion.sombra_vs_real_min,5);
 assert.equal((await s.sombra(20)).detalle.nuevas,0,'no se repite');
});

test('una diferencia cuenta recién a los 90 minutos y se cierra sola si el otro la ve', async t=>{
 const s=await armar(t);await s.real(-10);await s.sombra(0);
 s.estado.infracciones.unshift(inf('nueva','COPIAS_REPLICAS','MLU999'));
 assert.ok((await s.sombra(10)).detalle.comparacion.en_espera>0);
 const r=await s.sombra(101);
 assert.deepEqual(r.detalle.comparacion.diferencias,{solo_sombra:1,reaccion_solo_sombra:1,freno:1});
 await s.real(105);
 assert.deepEqual((await s.sombra(110)).detalle.comparacion.diferencias,{});
});

test('lo que ve sólo el real también sale en la comparación', async t=>{
 const s=await armar(t);await s.real(-10);await s.sombra(0);
 s.estado.infracciones.splice(15,0,inf('perdida','COPIAS_REPLICAS','MLU5')); // fuera de la primera página
 await s.real(5);await s.sombra(10);
 assert.deepEqual((await s.sombra(101)).detalle.comparacion.diferencias,{solo_real:1,reaccion_solo_real:1,freno:1});
});

test('cuando una persona libera el freno real se libera el de la sombra', async t=>{
 const s=await armar(t);await s.real(-10);await s.sombra(0);
 s.estado.infracciones.unshift(inf('nueva'));await s.real(5);await s.sombra(10);
 await releaseBrake(s.q);await s.sombra(20);
 assert.deepEqual((await s.sombra(120)).detalle.comparacion.diferencias,{});
});

test('pedidos por corrida: 4; hasta 6 sólo si una página entera es nueva; ninguno con la cuenta en pausa', async t=>{
 const s=await armar(t);await s.real(-10);
 for(const min of [0,10]){const rutas=['/communications/notices','/moderations/infractions/'+SELLER,'/moderations/pppi/cases','/users/me'];
  s.pedidos.length=0;const r=await s.sombra(min);
  assert.equal(r.pedidos,4);assert.deepEqual(s.pedidos.map(p=>p.ruta).sort(),rutas);
 }
 s.estado.infracciones.unshift(...Array.from({length:45},(_,i)=>inf('lote'+i,'FOTOS')));
 s.pedidos.length=0;assert.equal((await s.sombra(20)).pedidos,TOPE_PEDIDOS);assert.equal(s.pedidos.length,6);
 await s.q(RITMO);
 await s.q('INSERT INTO vintage_ritmo(id,pausa_hasta) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET pausa_hasta=excluded.pausa_hasta',[T0+35*MIN]);
 s.pedidos.length=0;const r=await s.sombra(30);
 assert.equal(r.estado,'saltada_por_pausa');assert.equal(s.pedidos.length,0);
});

test('un 429 no se repite y pone la pausa común; un error queda en el latido', async t=>{
 const s=await armar(t);await s.real(-10);
 s.estado.falla['/moderations/pppi/cases']=429;
 const r=await s.sombra(0);
 assert.deepEqual([r.estado,r.detalle.error],['error','http_429']);
 assert.equal(s.pedidos.filter(p=>p.ruta==='/moderations/pppi/cases').length,1);
 assert.ok((await s.q('SELECT pausa_hasta FROM vintage_ritmo'))[0].pausa_hasta>Date.now());
});

test('avisos ilegibles: la corrida no figura como buena', async t=>{
 const s=await armar(t);await s.real(-10);s.estado.falla['/communications/notices']=500;
 const r=await s.sombra(0);assert.deepEqual([r.estado,r.detalle.error],['error','senales_sin_leer']);
});

test('un token de otra cuenta corta antes de leer nada, y la fila del token no cambia', async t=>{
 const s=await armar(t);await s.real(-10);const antes=await s.foto();
 s.estado.yo={...s.estado.yo,id:1};
 const r=await s.sombra(0);
 assert.equal(r.estado,'error');assert.match(r.detalle.error,/^token_de_otra_cuenta/);
 assert.deepEqual([...new Set(s.pedidos.map(p=>p.ruta))],['/users/me']);assert.equal(await s.foto(),antes);
});

test('sin un vigía real armado no compara ni pide nada', async t=>{
 const s=await armar(t);const r=await s.sombra(0);
 assert.deepEqual([r.estado,r.detalle.error,s.pedidos.length],['error','vigia_real_sin_base',0]);
});

test('las puertas a D1 rechazan cualquier escritura fuera de lo suyo', async t=>{
 const s=await armar(t);await s.real(-10);const q=crearConsultas(s.db),antes=await s.foto();
 const malas=[...Object.values(REAL),'ml_oauth_sellers','ml_vintage_cloud_alerts'].flatMap(n=>[`DELETE FROM ${n}`,`UPDATE ${n} SET at=1`,`INSERT OR REPLACE INTO ${n} VALUES(1)`,`DROP TABLE ${n}`,`REPLACE INTO ${n} VALUES(1)`,`WITH x AS (SELECT 1) DELETE FROM ${n}`,`SELECT 1; DELETE FROM ${n}`,`/* x */ DELETE FROM ${n}`]);
 for(const sql of malas)for(const puerta of ['leer','propia','ritmo'])await assert.rejects(q[puerta](sql),/escritura_no_permitida|consulta_multiple/,`${puerta}: ${sql}`);
 for(const sql of ['DELETE FROM ml_oauth_sellers','UPDATE ml_oauth_sellers SET access_token=1'])await assert.rejects(q.sombra(sql),/escritura_no_permitida/);
 await assert.rejects(q.leer(`DELETE FROM ${SOMBRA.vistos}`),/escritura_no_permitida/);
 assert.equal(await s.foto(),antes);
});

test('la salida a la red rechaza escrituras y otras rutas, y las lecturas no ofrecen cómo escribir', async t=>{
 let salio=0;const f=soloLectura(async()=>{salio++;return new Response('{}');});
 const ml='https://api.mercadolibre.com';
 for(const [url,o] of [[ml+'/items/MLU1',{method:'PUT',body:'{"status":"paused"}'}],[ml+'/users/me',{method:'PUT'}],[ml+'/users/me',{method:'post'}],[ml+'/users/me',{body:'x'}],[ml+'/items/MLU1',{}],[ml+'/oauth/token',{method:'POST'}],['https://api.resend.com/emails',{method:'POST'}],['https://api.mercadolibre.com.otro.com/users/me',{}]])await assert.rejects(f(url,o),/ruta_no_permitida|escritura_no_permitida/);
 assert.equal(salio,0);
 const s=await armar(t);
 assert.deepEqual(Object.keys(crearLecturas({consultas:crearConsultas(s.db),fetcher:async()=>{throw new Error('no');}})).sort(),['cuenta','getAccountStatus','getCases','getInfractions','getNotices','getReputation']);
});

test('latido: avisa a los más de 90 minutos y no toma como latido una corrida que murió', async t=>{
 const s=await armar(t);const leer=crearConsultas(s.db).leer,ver=min=>haySilencio(leer,{ahora:T0+min*MIN});
 assert.deepEqual(await ver(0),{silencio:true,minutos:null,minutos_sin_ok:null});
 await s.real(-10);await s.sombra(0);
 assert.deepEqual(await ver(90),{silencio:false,minutos:90,minutos_sin_ok:90});
 assert.equal((await ver(91)).silencio,true);
 await s.q(`INSERT INTO ${SOMBRA.latidos}(inicio,estado) VALUES(?,'corriendo')`,[T0+91*MIN]);
 assert.equal((await ver(92)).silencio,true);
 s.estado.falla['/users/me']=500;await s.sombra(95);
 assert.deepEqual(await ver(100),{silencio:false,minutos:5,minutos_sin_ok:100});
 const f=(await s.q(`SELECT inicio,fin,estado,pedidos_ml FROM ${SOMBRA.latidos} WHERE id=1`))[0];
 assert.deepEqual({...f},{inicio:T0,fin:T0,estado:'ok',pedidos_ml:4});
});

test('la configuración apunta a la base correcta, sin secretos ni la otra cuenta', ()=>{
 const dir=new URL('../../worker-vintage-vigia/',import.meta.url);
 const textos=fs.readdirSync(dir).filter(f=>/\.(js|toml)$/.test(f)).map(f=>fs.readFileSync(new URL(f,dir),'utf8')).join('\n');
 for(const c of Object.values(CUENTAS))if(c.clave!=='vintage')assert.ok(!textos.includes(c.sellerId));
 const toml=fs.readFileSync(new URL('wrangler.toml',dir),'utf8');
 assert.ok(toml.includes(`database_id = "${D1_DATABASE_ID}"`));assert.match(toml,/crons = \["26 \* \* \* \*"\]/);assert.doesNotMatch(toml,/^\[vars\]/m);
 assert.doesNotMatch(textos,/sendMail|makeReact|process\.env/);
});
