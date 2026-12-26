// Registro único de lo publicado en Vintage con reserva por cuenta + libro (infraestructura, paso 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {esquema,reservar,confirmar,soltar,importar,isbnsPublicados,enDuda,RESERVA_MS,PUBLICADOS} from '../../scripts/vintage-cloud/publicados.mjs';

const T0=Date.parse('2026-12-26T15:00:00Z'),A='9788400000011',B='9788400000028';
async function base(t){
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const query=async(sql,params=[])=>/^\s*SELECT|RETURNING/i.test(sql)?(await db.prepare(sql).bind(...params).all()).results:(await db.prepare(sql).bind(...params).run(),[]);
 await esquema(query);return query;
}

test('el primero que reserva un libro es el único que lo puede crear', async t=>{
 const q=await base(t);
 assert.equal((await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-1',ahora:T0})).reservado,true);
 const otro=await reservar(q,{isbn:A,origen:'hermes',dueno:'hermes-1',ahora:T0+1000});
 assert.equal(otro.reservado,false);assert.equal(otro.por.dueno,'sbs-1');
 assert.equal((await reservar(q,{isbn:B,origen:'hermes',dueno:'hermes-1',ahora:T0})).reservado,true,'otro libro no se cruza');
 assert.equal((await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-1',ahora:T0+2000})).reservado,true,'el mismo dueño la renueva');
});

test('dos corridas a la vez: pasa una sola', async t=>{
 const q=await base(t);
 const r=await Promise.all(['sbs-1','sbs-2','sbs-3'].map(d=>reservar(q,{isbn:A,origen:'sbs',dueno:d,ahora:T0})));
 assert.equal(r.filter(x=>x.reservado).length,1);
});

test('una reserva vencida queda en duda: sólo la retoma su origen y si lo pide', async t=>{
 const q=await base(t),tarde=T0+RESERVA_MS+1;
 await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-1',ahora:T0});
 assert.deepEqual((await enDuda(q,tarde)).map(r=>r.isbn),[A]);
 assert.equal((await reservar(q,{isbn:A,origen:'hermes',dueno:'hermes-9',ahora:tarde,retomar:true})).reservado,false,'el otro publicador no la toma: pudo haberse creado');
 assert.equal((await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-2',ahora:tarde})).reservado,false,'sin pedirlo no se retoma');
 assert.equal((await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-2',ahora:tarde,retomar:true})).reservado,true);
});

test('lo publicado no se vuelve a reservar ni se pisa', async t=>{
 const q=await base(t);
 await reservar(q,{isbn:A,origen:'hermes',dueno:'h-1',ahora:T0});
 assert.equal(await confirmar(q,{isbn:A,dueno:'otro',itemId:'MLU9',ahora:T0}),false,'sin la reserva no confirma');
 assert.equal(await confirmar(q,{isbn:A,dueno:'h-1',itemId:'MLU1',ahora:T0}),true);
 for(const [origen,dueno] of [['sbs','s-1'],['hermes','h-1'],['hermes','h-2']])assert.equal((await reservar(q,{isbn:A,origen,dueno,ahora:T0+10*RESERVA_MS})).reservado,false);
 await soltar(q,{isbn:A,dueno:'h-1'});
 assert.deepEqual([...await isbnsPublicados(q)],[A],'soltar no borra una publicada');
 assert.equal((await q(`SELECT item_id FROM ${PUBLICADOS}`))[0].item_id,'MLU1');
});

test('soltar libera sólo la reserva propia sin publicación', async t=>{
 const q=await base(t);
 await reservar(q,{isbn:A,origen:'sbs',dueno:'s-1',ahora:T0});
 await soltar(q,{isbn:A,dueno:'s-2'});
 assert.equal((await reservar(q,{isbn:A,origen:'hermes',dueno:'h-1',ahora:T0})).reservado,false);
 await soltar(q,{isbn:A,dueno:'s-1'});
 assert.equal((await reservar(q,{isbn:A,origen:'hermes',dueno:'h-1',ahora:T0})).reservado,true);
});

test('la carga inicial no pisa y un ISBN mal formado corta', async t=>{
 const q=await base(t);
 await importar(q,{isbn:A,origen:'sbs',itemId:'MLU1',ahora:T0});await importar(q,{isbn:A,origen:'hermes',itemId:'MLU2',ahora:T0});
 assert.equal((await q(`SELECT origen,item_id FROM ${PUBLICADOS}`))[0].item_id,'MLU1');
 await assert.rejects(reservar(q,{isbn:'123',origen:'sbs',dueno:'s'}),{code:'isbn_invalido'});
 await assert.rejects(reservar(q,{isbn:A,origen:'',dueno:'s'}),{code:'falta_origen'});
 assert.equal((await reservar(q,{isbn:'978-84-0000002-8',origen:'sbs',dueno:'s',ahora:T0})).por.estado,'reservado','acepta guiones');
});

test('carga inicial: SBS primero, Hermes sin ISBN se cuenta aparte, y repetirla no cambia nada', async t=>{
 const {cargar,filasDeHermes}=await import('../../scripts/vintage-cloud/publicados-carga.mjs');
 const q=await base(t);
 await q('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 for(const [isbn,state,item] of [[A,'published','MLU1'],[B,'uncertain',null]])await q('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',['2341378249',isbn,state,item,'r',T0,T0]);
 const C='9788400000035',publicadas={[A]:{item_id:'MLU7',ean:A},MLU123:{item_id:'MLU8',ean:C},P9:{item_id:'MLU9'},[B]:{omitido:'x'},mal:null};
 assert.deepEqual(filasDeHermes(publicadas),{filas:[{isbn:A,origen:'hermes',itemId:'MLU7'},{isbn:C,origen:'hermes',itemId:'MLU8'}],sinIsbn:1});
 const r=await cargar({query:q,publicadas,ahora:T0});
 assert.deepEqual([r.sbs.enviadas,r.hermes.enviadas,r.hermes.sin_isbn,r.total_en_registro],[1,2,1,2]);
 assert.deepEqual((await q(`SELECT isbn,origen,item_id FROM ${PUBLICADOS} ORDER BY isbn`)).map(r=>[r.isbn,r.origen,r.item_id]),[[A,'sbs','MLU1'],[C,'hermes','MLU8']]);
 assert.equal((await cargar({query:q,publicadas,ahora:T0+1})).total_en_registro,2);
 assert.equal((await reservar(q,{isbn:B,origen:'hermes',dueno:'h',ahora:T0})).reservado,true,'un intento sin confirmar de SBS no entra en la carga');
});

test('Hermes reserva antes de crear y sólo libera ante un rechazo seguro', async()=>{
 const fs=await import('node:fs');
 const src=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 const reserva=src.indexOf("reservar(query, {isbn, origen: 'hermes', dueno: DUENO})"),alta=src.indexOf("ml.post('/items',");
 assert.ok(reserva>0&&reserva<alta,'la reserva va antes del alta');
 assert.equal(src.split("ml.post('/items',").length,2,'un solo lugar crea publicaciones');
 assert.match(src.slice(reserva,alta),/catch \(e\) \{[^\n]+process\.exitCode = 1; break; \}\n\s+if \(!reserva\.reservado\) \{[^\n]+continue; \}/,'sin reserva no se publica');
 assert.match(src,/e\.status >= 400 && e\.status < 500\) await soltar\(/);
 assert.match(src,/if \(real\) await esquemaPublicados\(query\)\.catch\(e => \{[^\n]+process\.exit\(1\); \}\);/);
});

test('un alta con la conexión cortada o un 5xx no se repite; el resto de los pedidos sí', async()=>{
 const {crearCliente}=await import('../../precio-ganador/src/ml.mjs');
 const fs=await import('node:fs');
 const correr=async(respuestas,op)=>{let n=0;const ml=crearCliente({getToken:async()=>'t',invalidate(){}},{sleep:async()=>{},fetcher:async()=>{const r=respuestas[Math.min(n++,respuestas.length-1)];if(r===0)throw new Error('corte');return new Response('{"id":"MLU1"}',{status:r});}});
  const res=await op(ml).catch(e=>e.code);return [n,res?.id??res];};
 const alta=ml=>ml.post('/items',{},{unaVez:true});
 assert.deepEqual(await correr([0,201],alta),[1,'transporte']);
 assert.deepEqual(await correr([503,201],alta),[1,'http_503']);
 assert.deepEqual(await correr([429,201],alta),[2,'MLU1'],'demasiados pedidos: no se creó, se repite');
 assert.deepEqual(await correr([503,200],ml=>ml.get('/x')),[2,'MLU1'],'las lecturas siguen igual');
 assert.deepEqual(await correr([0,200],ml=>ml.post('/x',{})),[2,'MLU1'],'los demás POST siguen igual');
 assert.match(fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8'),/ml\.post\('\/items', [^\n]+\{unaVez: true\}\)/);
});
