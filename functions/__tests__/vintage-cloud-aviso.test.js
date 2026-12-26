import test from 'node:test';
import assert from 'node:assert/strict';
import {decide,run,uyDate} from '../../scripts/vintage-cloud/aviso.mjs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';

const noon=Date.parse('2026-11-06T15:00:00Z'),justAfterMidnight=Date.parse('2026-11-07T03:20:00Z');
const ok={accion:'publicar',estado:'time_slice_done',publicacion:{estado:'time_slice_done',altas_de_esta_corrida:300,publicados_total:17000},freno:{altas_hoy:2000,tope_diario:8000}};

const roto={accion:'publicar',estado:'fallo',error:'seller_mismatch',fase:'motor'};

test('una corrida normal, reprogramada o sin altas no manda mail; una falla que no se pasa sola, sí (23/12/2026)',()=>{
 assert.deepEqual(decide({report:ok,failed:false,now:noon}),[]);
 assert.equal(decide({report:roto,failed:true,now:noon})[0].id,'fallo');
 assert.deepEqual(decide({report:{accion:'publicar',estado:'reprogramado',motivo:'vintage_rate_cooldown'},failed:false,now:noon}),[]);
 // Sin reporte (falló GitHub, no el publicador): de eso se ocupa la vigilancia.
 assert.deepEqual(decide({report:null,failed:true,now:noon}),[]);
 const stuck={...ok,publicacion:{...ok.publicacion,altas_de_esta_corrida:0}};
 assert.deepEqual(decide({report:stuck,failed:false,now:noon}),[]);
 // 0 altas por haber llegado al tope: no es una traba.
 assert.deepEqual(decide({report:{...stuck,freno:{altas_hoy:8000,tope_diario:8000}},failed:false,now:noon}),[]);
 assert.deepEqual(decide({report:{...stuck,estado:'tope_diario_alcanzado'},failed:false,now:noon}),[]);
 // keepalive (Precio Ganador corriendo, por ejemplo) no avisa.
 assert.deepEqual(decide({report:{accion:'keepalive',estado:'token_vigente'},failed:false,now:noon}),[]);
});

test('after midnight in Montevideo the previous day closes once',()=>{
 const d=decide({report:ok,failed:false,now:justAfterMidnight});
 assert.deepEqual(d.map(x=>x.id),['cierre-2026-11-06']);
 assert.equal(uyDate(justAfterMidnight),'2026-11-07');
});

async function fixture(t){
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const query=async(sql,params=[])=>{const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 return {query};
}

test('the daily close counts the day in Montevideo and is sent only once',async t=>{
 const f=await fixture(t),mails=[];
 const day=Date.parse('2026-11-06T03:00:00Z');
 for(let i=0;i<7;i++)await f.query("INSERT INTO ml_vintage_pub_receipts VALUES('2341378249',?,'published','MLU1','r',?,0)",[String(i),day+i*3600000]);
 await f.query("INSERT INTO ml_vintage_pub_receipts VALUES('2341378249','old','published','MLU1','r',?,0)",[day-1000]);
 await f.query("INSERT INTO ml_vintage_pub_receipts VALUES('2341378249','u','uncertain',NULL,'r',?,0)",[day+5000]);
 const send=async m=>{mails.push(m);return 'enviado';};
 await run({report:ok,failed:false,query:f.query,now:justAfterMidnight,send,env:{}});
 await run({report:ok,failed:false,query:f.query,now:justAfterMidnight+3600000,send,env:{}});
 assert.equal(mails.length,1);
 assert.match(mails[0].asunto,/^7 altas el 06\/11$/);
 assert.match(mails[0].texto,/Total publicado por la campaña: 13/);
});

test('una falla de verdad avisa como mucho una vez por día',async t=>{
 const f=await fixture(t),mails=[];const send=async m=>{mails.push(m);return 'enviado';};
 await run({report:roto,failed:true,query:f.query,now:noon,send});
 await run({report:roto,failed:true,query:f.query,now:noon+3600000,send});
 await run({report:roto,failed:true,query:f.query,now:noon+24*3600000+1,send});
 assert.equal(mails.length,2);
 assert.ok(mails.every(m=>!/token|secret/i.test(m.texto)));
});

test('los avisos de fallo y las alarmas salen inmediatos, no en el lote de las 20:00 (22/12/2026)',async t=>{
 const f=await fixture(t),vistos=[];
 await run({report:roto,failed:true,query:f.query,now:noon,send:async m=>{vistos.push(m);return 'enviado';},env:{}});
 assert.equal(vistos[0].inmediato,true);
 const cuerpos=[];
 const fetcher=async(url,opt)=>{cuerpos.push(JSON.parse(opt.body));return {ok:true};};
 const {sendMail}=await import('../../scripts/vintage-cloud/aviso.mjs');
 const env={RESEND_API_KEY:'k',VINTAGE_EMAIL_TO:'a@b.c'};
 await sendMail({asunto:'ALARMA: no se pudo cerrar MLU1',texto:'x',fetcher,env});
 await sendMail({asunto:'el publicador falló',texto:'x',fetcher,env});
 await sendMail({asunto:'resumen del día',texto:'x',fetcher,env});
 assert.equal('scheduled_at' in cuerpos[0],false);
 assert.equal('scheduled_at' in cuerpos[1],false);
 assert.equal('scheduled_at' in cuerpos[2],true);
});
