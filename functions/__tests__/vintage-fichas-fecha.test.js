// Orden de la cola de SBS por novedad (Seba, 14/12/2026): fecha de creación de la ficha de catálogo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pendientesDeMedir,fechaDeFicha,medirFechas,cargarFechasLocal,FECHAS_TABLE} from '../../scripts/vintage-cloud/fichas-fecha.mjs';
import {FICHA_FECHAS_LOCAL} from '../../scripts/vintage-local/engine.mjs';
import {ACTIONS} from '../../scripts/vintage-cloud/run.mjs';

const A='9788400000001',B='9788400000002',C='9788400000003',D='9788400000004';

test('se mide lo que no está publicado ni medido; lo que no tenía ficha se vuelve a mirar a los 14 días',()=>{
 const now=Date.parse('2026-12-14T00:00:00Z'),dia=86400000;
 const medidos=new Map([[B,{creada:'2026-11-01T00:00:00.000Z',checked_at:now}],[C,{creada:null,checked_at:now-3*dia}],[D,{creada:null,checked_at:now-20*dia}]]);
 assert.deepEqual(pendientesDeMedir([A,A,B,C,D,'9788400000005','no-es-isbn'],new Set(['9788400000005']),medidos,now),[A,D]);
});

test('fechaDeFicha: con ficha, sin ficha, y una falla de Mercado Libre no se anota como "sin ficha"',async()=>{
 const ml=r=>({get:async p=>{if(r instanceof Error)throw r;return typeof r==='function'?r(p):r;}});
 assert.deepEqual(await fechaDeFicha(ml({results:[{id:'MLU123',date_created:'2026-11-20T10:00:00Z'}],paging:{total:1}}),A),{product_id:'MLU123',creada:'2026-11-20T10:00:00.000Z'});
 assert.deepEqual(await fechaDeFicha(ml(p=>p.startsWith('/products/search')?{results:[{id:'MLU9'}],paging:{total:1}}:{date_created:'2026-09-21T00:00:00Z'}),A),{product_id:'MLU9',creada:'2026-09-21T00:00:00.000Z'});
 assert.deepEqual(await fechaDeFicha(ml({results:[],paging:{total:0}}),A),{product_id:null,creada:null});
 assert.equal(await fechaDeFicha(ml(new Error('http_500')),A),null);
 assert.equal(await fechaDeFicha(ml({message:'error'}),A),null);
 assert.equal(await fechaDeFicha(ml({results:[],paging:{total:3}}),A),null);
});

test('medirFechas guarda en D1 lo leído, cuenta lo que falló y corta si Mercado Libre falla seguido',async()=>{
 const sql=[];const query=async(q,p=[])=>{sql.push([q,p]);return [];};
 const leer=async(_,isbn)=>isbn===A?{product_id:'MLU1',creada:'2026-12-01T00:00:00.000Z'}:isbn===B?{product_id:null,creada:null}:null;
 const r=await medirFechas({query,ml:{},isbns:[A,B,C],lectores:1,pausaMs:0,leer,pausa:async()=>{}});
 assert.deepEqual({m:r.medidos,c:r.con_ficha,s:r.sin_ficha,n:r.no_leidos,f:r.faltan},{m:2,c:1,s:1,n:1,f:0});
 const insert=sql.find(([q])=>q.startsWith(`INSERT INTO ${FECHAS_TABLE}`));
 assert.equal(insert[1].length,8);assert.equal(insert[1][0],A);assert.equal(insert[1][2],'2026-12-01T00:00:00.000Z');
 const todas=Array.from({length:60},(_,i)=>String(9788400001000+i));
 const corte=await medirFechas({query,ml:{},isbns:todas,lectores:1,pausaMs:0,leer:async()=>null,pausa:async()=>{}});
 assert.equal(corte.cortado_por_fallas,true);assert.equal(corte.no_leidos,30);
});

test('la cola del motor de Vintage publica primero la ficha más nueva; sin fecha, el orden de la planilla',async()=>{
 const {openDatabase}=await import('../../scripts/vintage-local/db.mjs');
 const db=openDatabase(':memory:');
 for(const s of ['CREATE TABLE ml_pub_runs (id TEXT PRIMARY KEY,feed_id TEXT)','CREATE TABLE ml_pub_stock (feed_id TEXT,isbn TEXT,data_json TEXT)','CREATE TABLE ml_pub_jobs (run_id TEXT,isbn TEXT,state TEXT,next_at INTEGER DEFAULT 0)',FICHA_FECHAS_LOCAL])await db.prepare(s).run();
 await db.prepare("INSERT INTO ml_pub_runs VALUES('r','f')").run();
 for(const isbn of [A,B,C,D]){await db.prepare("INSERT INTO ml_pub_stock VALUES('f',?,'{}')").bind(isbn).run();await db.prepare("INSERT INTO ml_pub_jobs VALUES('r',?,'pending',0)").bind(isbn).run();}
 // D1 de mentira: C es la ficha más nueva, B la más vieja; A y D sin medir.
 const query=async q=>q.startsWith('SELECT')?[{isbn:B,creada:'2026-06-01T00:00:00.000Z',checked_at:5},{isbn:C,creada:'2026-12-01T00:00:00.000Z',checked_at:6}]:[];
 assert.deepEqual(await cargarFechasLocal({query,db}),{nuevas:2,total:2});
 const src=fs.readFileSync(new URL('../../scripts/vintage-local/engine.mjs',import.meta.url),'utf8');
 const abiertos=/async openJobs\(id,now,limit=50,offset=0\)\{return \(await this\.stmt\("([^"]+)"/.exec(src)[1];
 const orden=(await db.prepare(abiertos).bind('r',1,50,0).all()).results.map(r=>r.isbn);
 assert.deepEqual(orden,[C,B,A,D]);
 const siguiente=/async nextJob\(id,now,publishing=true\)\{\s*const rows=\(await this\.stmt\("([^"]+)"/.exec(src)[1];
 assert.equal((await db.prepare(siguiente).bind('r',1,1,1).all()).results[0].isbn,C);
 // un validado sigue yendo antes que un pendiente, aunque su ficha sea más vieja
 await db.prepare("UPDATE ml_pub_jobs SET state='validated' WHERE isbn=?").bind(B).run();
 assert.equal((await db.prepare(siguiente).bind('r',1,1,1).all()).results[0].isbn,B);
 db.close();
});

test('la acción fechas existe y la corrida de madrugada la usa',()=>{
 assert.ok(ACTIONS.includes('fechas'));
 const wf=fs.readFileSync(new URL('../../.github/workflows/vintage-nube.yml',import.meta.url),'utf8');
 assert.doesNotMatch(wf,/^\s*- cron:/m,'la subida y las fechas corren en el servidor');assert.match(fs.readFileSync(new URL('../../servidor/systemd/vintage-sbs-fechas.timer',import.meta.url),'utf8'),/04\.\.10:07:00 UTC/);
 assert.match(wf,/if \[ "\$CRON" = "7 4-10 \* \* \*" \]; then ACCION=fechas; fi/);
});
