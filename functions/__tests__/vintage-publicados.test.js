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

test('una reserva vencida la retoma sólo su mismo origen', async t=>{
 const q=await base(t),tarde=T0+RESERVA_MS+1;
 await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-1',ahora:T0});
 assert.deepEqual((await enDuda(q,tarde)).map(r=>r.isbn),[A]);
 assert.equal((await reservar(q,{isbn:A,origen:'hermes',dueno:'hermes-9',ahora:tarde})).reservado,false,'el otro publicador no la toma: pudo haberse creado');
 assert.equal((await reservar(q,{isbn:A,origen:'sbs',dueno:'sbs-2',ahora:tarde})).reservado,true);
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
