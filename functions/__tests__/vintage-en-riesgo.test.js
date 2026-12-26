// 13/12/2026: lista "en riesgo" (libro digital o no confirmado como papel): no se publica, queda anotado y llega un mail por libro.
import test from 'node:test';
// Los workflows apagan estos mails con variables de entorno; los tests miden el comportamiento con los mails prendidos.
delete process.env.EN_RIESGO_MAILS;delete process.env.VINTAGE_CIERRE_MAIL;
import assert from 'node:assert/strict';
import {registrarEnRiesgo,resumenEnRiesgo,listarEnRiesgo,esEnRiesgo,reiniciarCorrida,MAX_MAILS_CORRIDA} from '../../scripts/vintage-cloud/en-riesgo.mjs';
import {cargarListasFicticias} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';

function d1(t){const db=openDatabase(':memory:');t.after(()=>db.close());return async(sql,params=[])=>{const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};}
const mailer=()=>{const mails=[];return {mails,send:async m=>{mails.push(m);return 'enviado';}};};
const libro=(n,over={})=>({isbn:'978000000'+String(1000+n),title:'Libro '+n,publisher:'Editorial '+n,motivo:'digital',origen:'sbs',...over});

test('sólo los motivos de formato van a la lista; marcas y editoriales retienen pero no entran',()=>{
 for(const m of ['digital','ebook','formato_archivo','acceso','ip_risk_digital','ficha_pi_ebook','ficha_formato_no_fisico','ficha_formato_ausente','ficha_ilegible','item_ilegible'])assert.equal(esEnRiesgo(m),true,m);
 for(const m of ['marca','editorial_educativa','arroba','sin_titulo','ficha_isbn_distinto',null,undefined])assert.equal(esEnRiesgo(m),false,String(m));
});

test('un libro digital se anota y llega UN mail con APP / PROYECTO / COMETIDO arriba y cómo desactivarlo abajo',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 const r=await registrarEnRiesgo(query,libro(1),{send});
 assert.equal(r.registrado,true);assert.equal(r.nuevo,true);assert.equal(mails.length,1);
 const m=mails[0];
 assert.match(m.asunto,/^EN RIESGO: Libro 1/);
 assert.match(m.texto,/^APP: /);assert.match(m.texto,/\nPROYECTO: /);assert.match(m.texto,/\nCOMETIDO: /);
 assert.match(m.texto,/Cómo desactivarlo o modificarlo/);assert.match(m.texto,/Título: Libro 1/);assert.match(m.texto,/ISBN: 9780000001001/);
 assert.match(m.html,/<b>APP: /,'en el html la cabecera va en negrita');
 const lista=await listarEnRiesgo(query);
 assert.equal(lista.length,1);assert.equal(lista[0].titulo,'Libro 1');
});

test('el mismo libro no repite el mail: sólo suma una vez más al contador',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 await registrarEnRiesgo(query,libro(1),{send});
 const r=await registrarEnRiesgo(query,libro(1),{send});
 assert.equal(r.nuevo,false);assert.equal(mails.length,1);
 assert.equal((await listarEnRiesgo(query))[0].veces,2);
});

test('un motivo que no es de formato no entra a la lista ni manda mail',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 const r=await registrarEnRiesgo(query,libro(1,{motivo:'marca'}),{send});
 assert.equal(r.registrado,false);assert.equal(mails.length,0);
});

test('tope por corrida: pasado el tope los libros quedan anotados y salen en UN solo mail resumen',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 for(let i=0;i<MAX_MAILS_CORRIDA+5;i++)await registrarEnRiesgo(query,libro(i),{send});
 assert.equal(mails.length,MAX_MAILS_CORRIDA);
 const r=await resumenEnRiesgo(query,{send});
 assert.equal(r.enviado,true);assert.equal(r.pendientes,5);assert.equal(mails.length,MAX_MAILS_CORRIDA+1);
 assert.match(mails.at(-1).asunto,/5 libros más/);
 assert.deepEqual(await resumenEnRiesgo(query,{send}),{enviado:false,pendientes:0},'ya no queda nada pendiente');
 assert.equal((await listarEnRiesgo(query)).length,MAX_MAILS_CORRIDA+5);
});

test('EN_RIESGO_MAILS=off apaga los mails pero la lista se sigue armando',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 const env={EN_RIESGO_MAILS:'off'};
 const r=await registrarEnRiesgo(query,libro(1),{send,env});
 assert.equal(r.registrado,true);assert.equal(mails.length,0);
 assert.deepEqual(await resumenEnRiesgo(query,{send,env}),{enviado:false,motivo:'apagado'});
 assert.equal((await listarEnRiesgo(query)).length,1);
});

test('un mail que falla queda pendiente y sale en el resumen; nunca lanza error',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 const r=await registrarEnRiesgo(query,libro(1),{send:async()=>'sin_clave'});
 assert.equal(r.registrado,true);
 const res=await resumenEnRiesgo(query,{send});
 assert.equal(res.enviado,true);assert.equal(mails.length,1);
 const roto=async()=>{throw new Error('d1 caída');};
 assert.deepEqual(await registrarEnRiesgo(roto,libro(2),{send}),{registrado:false,error:'en_riesgo_fallo'});
});

test('los dos motores y el vigía enganchan la lista; ninguno la usa para liberar nada',async()=>{
 const fs=await import('node:fs');
 const read=f=>fs.readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 assert.match(read('hermes-monitor/publicar.mjs'),/registrarEnRiesgo\(query/);
 assert.match(read('hermes-monitor/publicar.mjs'),/resumenEnRiesgo\(query/);
 assert.match(read('scripts/vintage-cloud/run.mjs'),/onRetenido:x=>registrarEnRiesgo\(dq,x\)/);
 assert.match(read('worker-sync/publication-engine.js'),/onRetenido/);
 assert.match(read('worker-sync/publication-meli.js'),/onRetenido/);
});

test('16/12/2026: un libro de una editorial bloqueada se retiene sin lista ni mail por título',async t=>{
 reiniciarCorrida();cargarListasFicticias();const query=d1(t),{mails,send}=mailer();
 const r=await registrarEnRiesgo(query,libro(1,{publisher:'Abc Edizioni',title:'Curso Uno - SB + Online Practice'}),{send});
 assert.deepEqual(r,{registrado:false,omitido:'editorial_bloqueada'});assert.equal(mails.length,0);
 assert.equal((await listarEnRiesgo(query)).length,0);
 const otro=await registrarEnRiesgo(query,libro(2,{publisher:'Editorial Neutra'}),{send});
 assert.equal(otro.nuevo,true);assert.equal(mails.length,1);
});

test('16/12/2026: un libro retenido por misterio avisa por mail como los de formato',async t=>{
 reiniciarCorrida();const query=d1(t),{mails,send}=mailer();
 assert.equal(esEnRiesgo('ip_risk_misterio'),true);
 const r=await registrarEnRiesgo(query,libro(7,{title:'El Misterio del Tarot',motivo:'ip_risk_misterio'}),{send});
 assert.equal(r.nuevo,true);assert.equal(mails.length,1);assert.match(mails[0].texto,/misterio/i);
});

test('17/12/2026: una editorial frenada por cualquier grupo que no sea de formato (curso, educativa) no manda mail; una común sí',async t=>{
 reiniciarCorrida();cargarListasFicticias();const query=d1(t),{mails,send}=mailer();
 const {editorialBloqueada}=await import('../../scripts/vintage-cloud/en-riesgo.mjs');
 assert.equal(editorialBloqueada('Abc Edizioni'),true);assert.equal(editorialBloqueada('Editorial Neutra'),false);assert.equal(editorialBloqueada(''),false);assert.equal(editorialBloqueada(null),false);
 await registrarEnRiesgo(query,libro(3,{publisher:'Abc Edizioni'}),{send});assert.equal(mails.length,0);
});
