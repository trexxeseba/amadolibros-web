import test from 'node:test';
import assert from 'node:assert/strict';
import {PENDIENTE_MS,MAX_INTENTOS,sinAtender,watch,watchSignals,isSerious,brakeOn,releaseBrake,isIp,similarTo,makeReact,blockedIds,blockedIsbns} from '../../scripts/vintage-cloud/vigia-pi.mjs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {cargarListasFicticias} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
cargarListasFicticias();

function d1(t){const db=openDatabase(':memory:');t.after(()=>db.close());return async(sql,params=[])=>{const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};}
const inf=(id,sub,reason='',item='MLU1')=>({id,filter_subgroup:sub,reason,element_id:item,date_created:'2026-11-09T10:00:00-0400'});
const pages=list=>async offset=>list.slice(offset,offset+10);

test('IP infractions are recognised by subgroup or reason; photo ones are not',()=>{
 assert.ok(isIp(inf('1','COPIAS_REPLICAS')));assert.ok(isIp(inf('2','PI_FAKES')));
 assert.ok(isIp(inf('3','OTRO','Afectamos tu publicación porque al parecer incumple con nuestras políticas de propiedad intelectual.')));
 assert.ok(isIp(inf('4','X','Detectamos que el producto no era original.')));
 assert.equal(isIp(inf('5','FOTOS','La portada tiene logos y/o textos.')),false);
});

test('the first run only learns the existing infractions; a new IP one later brakes and sends ONE alarm',async t=>{
 const query=d1(t),mails=[];const send=async m=>{mails.push(m);return 'enviado';};
 const existing=Array.from({length:25},(_,i)=>inf('old'+i,i%2?'FOTOS':'COPIAS_REPLICAS'));
 const first=await watch({query,getInfractions:pages(existing),send});
 assert.equal(first.baseline,true);assert.equal(mails.length,0);assert.equal(await brakeOn(query),null);
 // Aparece una de fotos: nada.
 await watch({query,getInfractions:pages([inf('new1','FOTOS','fondo blanco'),...existing]),send});
 assert.equal(mails.length,0);assert.equal(await brakeOn(query),null);
 // Aparece una de propiedad intelectual: freno y alarma.
 const r=await watch({query,getInfractions:pages([inf('new2','COPIAS_REPLICAS','propiedad intelectual','MLU999'),inf('new1','FOTOS'),...existing]),getItemTitle:async()=>'Libro X',send});
 assert.equal(r.nuevas_pi,1);assert.equal(mails.length,1);assert.match(mails[0].asunto,/ALARMA.*FRENADO/);assert.match(mails[0].texto,/Libro X \(MLU999\)/);
 assert.ok(await brakeOn(query));
 // La misma no vuelve a avisar.
 await watch({query,getInfractions:pages([inf('new2','COPIAS_REPLICAS'),...existing]),send});
 assert.equal(mails.length,1);assert.ok(await brakeOn(query),'the brake stays on until released');
 await releaseBrake(query);assert.equal(await brakeOn(query),null);
});

test('image-rights reports (PPPI6) count as IP, and a new open BPP case brakes with its due date',async t=>{
 assert.ok(isIp(inf('6','PPPI6','La publicación usa imágenes protegidas')));
 assert.ok(isIp(inf('7','X','Infringe derechos de autor')));
 const query=d1(t),mails=[];const send=async m=>{mails.push(m);return 'enviado';};
 const existing=[inf('old1','FOTOS')];
 await watch({query,getInfractions:pages(existing),getCases:async()=>[{id:'c1',current_status:'closed'}],send});
 assert.equal(mails.length,0);
 const r=await watch({query,getInfractions:pages(existing),getCases:async()=>[{id:'c1',current_status:'closed'},{id:'c2',current_status:'pending_seller_response',item_id:'MLU77',due_date:'2026-11-11'}],send});
 assert.equal(r.nuevas_pi,1);assert.equal(r.denuncias_abiertas,1);assert.equal(mails.length,1);
 assert.match(mails[0].texto,/Brand Protection Program/);assert.match(mails[0].texto,/2026-11-11/);assert.match(mails[0].texto,/CÓMO RESPONDER LA DENUNCIA \(antes de 72 horas\)/);
 assert.ok(await brakeOn(query));
 // 18/12/2026 (Seba): si la consulta de denuncias falla, avisa a la 3.ª falla seguida y no frena antes de 2 horas.
 await releaseBrake(query);mails.length=0;
 for(let i=0;i<3;i++)await assert.rejects(()=>watch({query,getInfractions:pages(existing),getCases:async()=>{throw new Error('x');},send}),{code:'x'});
 assert.equal(await brakeOn(query),null,'una lectura fallida no frena antes de 2 horas');
 const aviso=mails.find(m=>/falló 3 veces/.test(m.asunto));
 assert.ok(aviso,'avisa por mail');assert.match(aviso.asunto,/Se sigue publicando/);
 assert.match(aviso.texto,/^APP: /);assert.match(aviso.texto,/PROYECTO: /);assert.match(aviso.texto,/COMETIDO: /);assert.match(aviso.texto,/Cómo desactivarlo o modificarlo/);
});

test('similar listings = same publisher or same IP pattern, only active ones, never the denounced itself',()=>{
 const den={id:'MLU1',title:'Curso Uno - Libro + Ebook',publisher:'Abc Edizioni'};
 const cands=[{id:'MLU1',status:'active',title:'x',publisher:'Abc Edizioni'},{id:'MLU2',status:'active',title:'Curso Dos',publisher:'Abc Edizioni'},{id:'MLU3',status:'active',title:'Otro Curso + Ebook',publisher:'Otra'},{id:'MLU4',status:'paused',title:'Curso Tres',publisher:'Abc Edizioni'},{id:'MLU5',status:'active',title:'Cien años de soledad',publisher:'Sudamericana'}];
 assert.deepEqual(similarTo(den,cands).map(c=>c.id),['MLU2','MLU3']);
});

test('13/12/2026: on a new IP report the watcher DELETES the denounced listing (never reactivated), pauses the similar ones, blocks all and says so in the mail',async t=>{
 const query=d1(t),mails=[],puts=[];const send=async m=>{mails.push(m);return 'enviado';};
 const items={MLU1:{id:'MLU1',title:'Curso Uno - Libro + Ebook',status:'active',seller_id:2341378249,seller_custom_field:'AMADO-AR-9788861826885',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]},
  MLU2:{id:'MLU2',title:'Curso Dos',status:'active',seller_id:2341378249,seller_custom_field:'AMADO-AR-9788861826892',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]},
  MLU3:{id:'MLU3',title:'Rayuela',status:'active',seller_id:2341378249,seller_custom_field:'AMADO-AR-9789500000000',attributes:[{id:'BOOK_PUBLISHER',value_name:'Sudamericana'}]}};
 const ml={get:async p=>{if(p.includes('/items/search'))return {results:Object.keys(items)};const one=p.match(/^\/items\/(MLU\d+)/);if(one)return items[one[1]];const ids=new URL('https://x'+p).searchParams.get('ids').split(',');return ids.map(id=>({code:200,body:items[id]}));},put:async(p,b)=>{puts.push([p.match(/MLU\d+/)[0],b]);}};
 await watch({query,getInfractions:async()=>[],send});// baseline
 const r=await watch({query,getInfractions:async o=>o?[]:[inf('n1','COPIAS_REPLICAS','propiedad intelectual','MLU1')],getItemTitle:async()=>'Curso Uno - Libro + Ebook',react:makeReact(ml,query),send});
 assert.equal(r.reaccion.eliminadas.length,1);assert.equal(r.reaccion.eliminadas[0].id,'MLU1');
 assert.equal(r.reaccion.pausadas.length,1);assert.equal(r.reaccion.pausadas[0].id,'MLU2');
 // La marcada: se cierra y se borra (en ese orden). La parecida: sólo se pausa.
 assert.deepEqual(puts.filter(x=>x[0]==='MLU1').map(x=>x[1]),[{status:'closed'},{deleted:'true'}]);
 assert.deepEqual(puts.filter(x=>x[0]==='MLU2').map(x=>x[1]),[{status:'paused'}]);
 assert.ok(!puts.some(x=>x[1].status==='active'),'nada se reactiva');
 assert.deepEqual([...await blockedIds(query)].sort(),['MLU1','MLU2']);
 assert.deepEqual([...await blockedIsbns(query)].sort(),['9788861826885','9788861826892']);
 assert.match(mails[0].texto,/Se eliminaron 1 publicaciones marcadas por Mercado Libre \(sin reactivarlas\) y se pausaron 1 parecidas/);assert.ok(!/Responder desde la publicación/.test(mails[0].texto));
 assert.ok(await brakeOn(query));
});

test('a pagination block from Mercado Libre (total 0) is not an open case',async t=>{
 const query=d1(t);
 const r=await watch({query,getInfractions:pages([]),getCases:async()=>[{total:0,offset:0,limit:50}],send:async()=>'enviado'});
 assert.equal(r.denuncias_abiertas,0);
 const real=await watch({query,getInfractions:pages([]),getCases:async()=>[{id:'c1',current_status:'open',item_id:'MLU9',due_date:'2026-12-01'}],send:async()=>'enviado'});
 assert.equal(real.denuncias_abiertas,1,'un caso con id sigue contando');
});

test('an old BPP case seen for the first time is recorded without alarm; a recent one brakes',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';},now=Date.parse('2026-11-10T12:00:00Z');
 await watch({query,getInfractions:pages([]),send,now});
 const old={case_id:1,item_id:'MLU1',current_status:'DOCUMENTATION_NOT_PRESENTED',date_created:'2026-10-01T10:00:00Z'};
 const r=await watch({query,getInfractions:pages([]),getCases:async()=>[old,{total:1,offset:0,limit:50}],send,now});
 assert.equal(r.nuevas_pi,0);assert.equal(mails.length,0);assert.equal(await brakeOn(query,{now}),null);
 const recent={case_id:2,item_id:'MLU2',current_status:'WAITING_DOCUMENTATION',date_created:'2026-11-10T09:00:00Z',due_date:'2026-11-17T09:00:00Z'};
 const r2=await watch({query,getInfractions:pages([]),getCases:async()=>[old,recent],send,now});
 assert.equal(r2.nuevas_pi,1);assert.equal(mails.length,1);assert.ok(await brakeOn(query,{now}));
});

test('BPP cases that were rejected, discarded or approved are not open cases',async t=>{
 const query=d1(t),now=Date.parse('2026-11-10T12:00:00Z'),mk=(i,s)=>({case_id:i,item_id:'MLU'+i,current_status:s,date_created:'2026-11-10T09:00:00Z'});
 await watch({query,getInfractions:pages([]),send:async()=>'enviado',now});
 const r=await watch({query,getInfractions:pages([]),getCases:async()=>[mk(1,'REJECTED'),mk(2,'DISCARDED'),mk(3,'DOCUMENTATION_APPROVED'),mk(4,'MEMBER_NOT_RESPOND'),mk(5,'WAITING_DOCUMENTATION')],send:async()=>'enviado',now});
 assert.equal(r.denuncias_abiertas,1);
});

const notice=(id,title,description='')=>({id,title,description,category:'ALERT'});
test('panel notices: the first read only learns; a new IP notice brakes with one alarm; another kind only mails',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';},now=Date.parse('2026-11-10T12:00:00Z');
 const old=[notice('1','Retiramos algunas publicaciones porque incumplen la política de propiedad intelectual')];
 const first=await watchSignals({query,getNotices:async()=>old,send,now});
 assert.equal(first.avisos_nuevos,0);assert.equal(mails.length,0);assert.equal(await brakeOn(query),null);
 const again=await watchSignals({query,getNotices:async()=>old,send,now});
 assert.equal(again.avisos_nuevos,0);
 const other=await watchSignals({query,getNotices:async()=>[notice('2','Actualizamos nuestros términos'),...old],send,now});
 assert.equal(other.avisos_nuevos,1);assert.equal(mails.length,1);assert.equal(await brakeOn(query),null);
 const ip=await watchSignals({query,getNotices:async()=>[notice('3','Aviso','<p>Réplicas, falsificaciones y copias no autorizadas</p>'),notice('2','Actualizamos nuestros términos'),...old],send,now});
 assert.equal(ip.avisos_pi,1);assert.ok(await brakeOn(query));assert.match(mails.at(-1).asunto,/FRENADO/);
 await watchSignals({query,getNotices:async()=>[notice('3','Aviso','<p>Réplicas, falsificaciones y copias no autorizadas</p>'),notice('2','x'),...old],send,now});
 assert.equal(mails.length,2,'no repite el aviso');
});

test('reputation: one snapshot per day; mails only if the level changes or cancellations or claims pass the reference',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 const rep=(level,cancel,claims)=>({level_id:level,metrics:{sales:{completed:153},cancellations:{rate:cancel},claims:{rate:claims},delayed_handling_time:{rate:.007}}});
 const d1ms=Date.parse('2026-11-10T12:00:00Z'),d2=d1ms+86400000,d3=d2+86400000;
 let r=await watchSignals({query,getReputation:async()=>rep('5_green',.006,0),send,now:d1ms});
 assert.equal(r.reputacion.level,'5_green');assert.equal(mails.length,0);
 await watchSignals({query,getReputation:async()=>rep('5_green',.03,0),send,now:d1ms+3600000});
 assert.equal(mails.length,0,'el mismo día no se vuelve a evaluar');
 await watchSignals({query,getReputation:async()=>rep('5_green',.03,0),send,now:d2});
 assert.equal(mails.length,1);assert.match(mails[0].texto,/cancelaciones/);
 await watchSignals({query,getReputation:async()=>rep('4_light_green',.006,0),send,now:d3});
 assert.equal(mails.length,2);assert.match(mails[1].texto,/nivel pasó de 5_green a 4_light_green/);
});

test('catalog competition: one daily snapshot of a sample; it mails only when fewer listings carry the non-trusted-seller reason',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';},d1ms=Date.parse('2026-11-11T12:00:00Z'),d2=d1ms+86400000,d3=d2+86400000;
 const comp=(nt,otro)=>async()=>({total:nt+otro,por_razon:{'listed|non_trusted_seller':nt,...(otro?{'winning|sin_razon':otro}:{})}});
 const a=await watchSignals({query,getCompetencia:comp(20,0),send,now:d1ms});
 assert.equal(a.competencia.total,20);assert.equal(mails.length,0);
 await watchSignals({query,getCompetencia:comp(10,10),send,now:d1ms+3600000});
 assert.equal(mails.length,0,'el mismo día no se vuelve a evaluar');
 await watchSignals({query,getCompetencia:comp(20,0),send,now:d2});
 assert.equal(mails.length,0,'sin cambio no avisa');
 await watchSignals({query,getCompetencia:comp(12,8),send,now:d3});
 assert.equal(mails.length,1);assert.match(mails[0].texto,/60 %/);
});

test('real problems brake the publisher; photo, category, price and duplicate notices do not',async t=>{
 // Infracciones: las de calidad no frenan, las graves sí.
 for(const sub of ['PQT','FOTOS','DOMAIN','DESC','DUPLIS','DP','CATALOG'])assert.equal(isSerious(inf('x',sub)),false,sub);
 for(const sub of ['COPIAS_REPLICAS','PI_FAKES','BRAND_PROTECTION','DENYLIST','TABACO','ALIMENTOS'])assert.equal(isSerious(inf('x',sub)),true,sub);
 const query=d1(t);
 await watch({query,getInfractions:pages([]),send:async()=>'enviado'});
 const r=await watch({query,getInfractions:pages([inf('f1','PQT','La portada incumple tamaño'),inf('d1','DUPLIS','duplicada')]),send:async()=>'enviado'});
 assert.equal(r.nuevas_pi,0);assert.equal(await brakeOn(query),null);
 const r2=await watch({query,getInfractions:pages([inf('t1','TABACO','producto prohibido'),inf('f1','PQT')]),send:async()=>'enviado'});
 assert.equal(r2.nuevas_pi,1);assert.ok(await brakeOn(query));
});

test('a warning notice (possible sanction) brakes even if it is not about intellectual property; an informative one does not',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';},now=Date.parse('2026-11-13T12:00:00Z');
 await watchSignals({query,getNotices:async()=>[notice('1','Novedad de envíos','Ya podés buscar por el identificador')],send,now});
 const info=await watchSignals({query,getNotices:async()=>[notice('2','Cambió el identificador de envío','Ahora las etiquetas muestran otro número'),notice('1','Novedad de envíos','x')],send,now});
 assert.equal(info.avisos_nuevos,1);assert.equal(await brakeOn(query),null);
 const grave=await watchSignals({query,getNotices:async()=>[notice('3','Recibiste compras de cuentas con las que te vinculas','Este comportamiento no está permitido y podríamos sancionar o suspender tu cuenta'),notice('2','x'),notice('1','x')],send,now});
 assert.equal(grave.avisos_graves,1);assert.ok(await brakeOn(query));assert.match(mails.at(-1).asunto,/FRENADO/);
});

test('a worse reputation level, or cancellations or claims over the reference, brake; a better level does not',async t=>{
 const mails=[],send=async m=>{mails.push(m);return 'enviado';};
 const rep=(level,cancel,claims,nCancel=1,ventas=150)=>({level_id:level,metrics:{sales:{completed:ventas},cancellations:{rate:cancel,value:nCancel},claims:{rate:claims,value:0},delayed_handling_time:{rate:.007}}});
 const d=Date.parse('2026-11-13T12:00:00Z'),day=86400000;
 const q1=d1(t);
 await watchSignals({query:q1,getReputation:async()=>rep('4_light_green',.006,0),send,now:d});
 await watchSignals({query:q1,getReputation:async()=>rep('5_green',.006,0),send,now:d+day});
 assert.equal(await brakeOn(q1),null,'subir de nivel no frena');
 await watchSignals({query:q1,getReputation:async()=>rep('3_yellow',.006,0),send,now:d+2*day});
 assert.ok(await brakeOn(q1),'bajar de nivel frena');
 const q2=d1(t);
 await watchSignals({query:q2,getReputation:async()=>rep('5_green',.006,0),send,now:d});
 await watchSignals({query:q2,getReputation:async()=>rep('5_green',.03,0,2),send,now:d+day});
 assert.ok(await brakeOn(q2),'una cancelación nueva con la tasa sobre 1,5 % frena');
 // 07/12/2026: ML achicó el período (365 a 120 días) y la misma cancelación vieja pasó de 0,6 % a 2,2 %: no frena.
 const q3=d1(t);
 await watchSignals({query:q3,getReputation:async()=>rep('5_green',.0063,0,1,151),send,now:d});
 await watchSignals({query:q3,getReputation:async()=>rep('5_green',.0222,0,1,44),send,now:d+day});
 assert.equal(await brakeOn(q3),null,'la misma cancelación con un período más corto no frena');
 await watchSignals({query:q3,getReputation:async()=>rep('5_green',.044,0,2,45),send,now:d+2*day});
 assert.ok(await brakeOn(q3),'una cancelación nueva sí frena');
});

test('las demoras de despacho sobre 10 % frenan si además hay una demora nueva; por debajo, o sin demora nueva, no',async t=>{
 const mails=[],send=async m=>{mails.push(m);return 'enviado';};
 const rep=(demora,n)=>({level_id:'5_green',metrics:{sales:{completed:150},cancellations:{rate:0,value:0},claims:{rate:0,value:0},delayed_handling_time:{rate:demora,value:n}}});
 const d=Date.parse('2026-12-15T12:00:00Z'),day=86400000;
 const q1=d1(t);
 await watchSignals({query:q1,getReputation:async()=>rep(.05,7),send,now:d});
 await watchSignals({query:q1,getReputation:async()=>rep(.08,12),send,now:d+day});
 assert.equal(await brakeOn(q1),null,'8 % no frena');
 await watchSignals({query:q1,getReputation:async()=>rep(.12,12),send,now:d+2*day});
 assert.equal(await brakeOn(q1),null,'la tasa sube sin demoras nuevas (período más corto): avisa, no frena');
 assert.match(mails.at(-1).asunto,/demoras de despacho/);
 await watchSignals({query:q1,getReputation:async()=>rep(.13,14),send,now:d+3*day});
 assert.ok(await brakeOn(q1),'demora nueva con la tasa sobre 10 % frena');
 assert.match(mails.at(-1).asunto,/FRENADO/);
});

test('an account without permission to sell or list brakes once and mails once',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 await watchSignals({query,getAccountStatus:async()=>({vender:true,publicar:true,codigos:[]}),send});
 assert.equal(await brakeOn(query),null);
 await watchSignals({query,getAccountStatus:async()=>({vender:false,publicar:true,codigos:['suspended']}),send});
 await watchSignals({query,getAccountStatus:async()=>({vender:false,publicar:true,codigos:['suspended']}),send});
 assert.ok(await brakeOn(query));assert.equal(mails.filter(m=>/restringió la cuenta/.test(m.asunto)).length,1);
});

test('18/12/2026: una lectura fallida del vigía (señales) avisa a la 3.ª y no frena antes de 2 horas; la denuncia sí frena y sólo Seba la libera',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 const caido=()=>watchSignals({query,getNotices:async()=>{throw Object.assign(new Error('caido'),{code:'caido'});},send});
 await caido();await caido();
 assert.equal(await brakeOn(query),null);
 assert.equal(mails.length,0,'1.ª y 2.ª falla: sin mail');
 await caido();
 assert.equal(mails.length,1);assert.match(mails[0].asunto,/Se sigue publicando/);
 const n=mails.length;
 await caido();
 assert.equal(mails.length,n,'el mismo fallo no repite el mail');
 await watch({query,getInfractions:pages([]),send});
 await watch({query,getInfractions:pages([inf('p1','COPIAS_REPLICAS','propiedad intelectual','MLU9')]),send});
 const b=await brakeOn(query);assert.ok(b);assert.equal(b.tipo,'denuncia');
 await watchSignals({query,getNotices:async()=>[],send});
 assert.ok(await brakeOn(query),'una lectura limpia no levanta el freno de denuncia');
});

test('18/12/2026: 2 horas sin lectura frenan las altas (freno de lectura) y la primera lectura válida lo levanta sola',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 const t0=1e12,falla=now=>assert.rejects(()=>watch({query,getInfractions:async()=>{throw Object.assign(new Error('x'),{code:'ml_http_500'});},getCases:async()=>[],send,now}));
 await falla(t0);
 assert.equal(await brakeOn(query,{now:t0+2*3600000-1}),null,'antes de 2 horas no frena');
 const f=await brakeOn(query,{now:t0+2*3600000});assert.equal(f.tipo,'lectura');assert.equal(f.motivo,'vigia_sin_lectura_2h');
 await falla(t0+2*3600000+1000);
 const alarma=mails.find(m=>/FRENADAS/.test(m.asunto));assert.ok(alarma,'manda la alarma de freno');
 assert.match(alarma.texto,/se levanta solo/);assert.match(alarma.texto,/^APP: /);assert.match(alarma.texto,/Cómo desactivarlo o modificarlo/);
 await falla(t0+3*3600000);
 assert.equal(mails.filter(m=>/FRENADAS/.test(m.asunto)).length,1,'la alarma no se repite');
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:t0+3*3600000+1});
 assert.equal(await brakeOn(query,{now:t0+3*3600000+2}),null,'la lectura válida levanta el freno de lectura');
});

test('28/12/2026: una denuncia sobre un libro que no es de SBS lo bloquea por su ISBN, y se reconocen los bloqueos viejos con el SKU entero',async t=>{
 const query=d1(t),I=['9788861826885','9788861826892'];
 const items={MLU1:{id:'MLU1',title:'Uno',status:'active',seller_id:2341378249,seller_custom_field:'NOYHA-'+I[0],attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc'}]},
  MLU2:{id:'MLU2',title:'Dos',status:'active',seller_id:2341378249,seller_custom_field:'VJRO-MLU12345678',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc'}]}};
 const ml={get:async p=>{if(p.includes('/items/search'))return {results:Object.keys(items)};const one=p.match(/^\/items\/(MLU\d+)/);if(one)return items[one[1]];return new URL('https://x'+p).searchParams.get('ids').split(',').map(id=>({code:200,body:items[id]}));},put:async()=>{}};
 const r=await makeReact(ml,query)([{item:'MLU1'}]);
 assert.equal(r.eliminadas[0].isbn,I[0]);assert.equal(r.pausadas[0].isbn,'VJRO-MLU12345678','una ficha no se toma por ISBN');
 await query("INSERT INTO ml_vintage_cloud_ip_blocked(item_id,isbn,motivo,at) VALUES('MLU9',?,'x',1)",['XNZTRYC-'+I[1]]);
 const b=await blockedIsbns(query);assert.ok(b.has(I[0])&&b.has(I[1]));assert.ok(!b.has('12345678'));
});

test('28/12/2026: una denuncia anotada en una corrida que se cortó se atiende en la siguiente, una sola vez',async t=>{
 const query=d1(t),mails=[],reacciones=[];const send=async m=>{mails.push(m);return 'enviado';};let now=Date.parse('2026-12-28T12:00:00Z');
 const getInfractions=async o=>o?[]:[inf('n1','COPIAS_REPLICAS','propiedad intelectual','MLU1')],react=async items=>{reacciones.push(items.map(i=>i.item));return {eliminadas:[],pausadas:[],errores:[]};};
 await watch({query,getInfractions:async()=>[],send,now});// baseline
 // La corrida se corta después de anotar la denuncia y antes de reaccionar.
 await assert.rejects(watch({query,getInfractions,getItemTitle:async()=>{throw Object.assign(new Error('corte'),{code:'corte'});},react,send,now}));
 assert.equal(reacciones.length,0);assert.equal(await brakeOn(query,{now})?.tipo??null,null,'todavía sin freno de denuncia');
 // Otro vigía que corre enseguida no la toma: la primera podría seguir en curso.
 now+=5*60000;await watch({query,getInfractions,react,send,now});assert.equal(reacciones.length,0);
 // Pasado el margen, la siguiente corrida la atiende: reacciona, frena y avisa.
 now+=PENDIENTE_MS;const r=await watch({query,getInfractions,getItemTitle:async()=>'Libro Uno',react,send,now});
 assert.deepEqual(reacciones,[['MLU1']]);assert.equal(r.nuevas_pi,1);assert.equal(r.freno.motivo,'infraccion_pi');
 assert.equal(mails.filter(m=>/^ALARMA: 1 infracción/.test(m.asunto)).length,1);assert.match(mails.at(-1).texto,/sin atender en una corrida anterior/);
 // Y no se repite.
 now+=PENDIENTE_MS;await watch({query,getInfractions,react,send,now});assert.equal(reacciones.length,1);
});
test('28/12/2026: una tabla de vistas anterior al cambio no hace reaccionar a nada viejo',async t=>{
 const query=d1(t),reacciones=[],now=Date.parse('2026-12-28T12:00:00Z');
 await query('CREATE TABLE ml_vintage_cloud_infractions_seen (id TEXT PRIMARY KEY,item_id TEXT,subgroup TEXT,ip INTEGER NOT NULL,created TEXT,seen_at INTEGER NOT NULL)');
 await query('CREATE TABLE ml_vintage_cloud_flags (key TEXT PRIMARY KEY,value TEXT NOT NULL,at INTEGER NOT NULL)');
 await query("INSERT INTO ml_vintage_cloud_flags VALUES('vigia_armado','1',1)");
 await query("INSERT INTO ml_vintage_cloud_infractions_seen VALUES('v1','MLU9','COPIAS_REPLICAS',1,null,1)");
 const r=await watch({query,getInfractions:async()=>[],react:async i=>{reacciones.push(i);return {};},send:async()=>'enviado',now});
 assert.equal(r.nuevas_pi,0);assert.equal(reacciones.length,0);
});

test('28/12/2026: si la reacción falla (entera o en una publicación), la denuncia sigue pendiente y se reintenta hasta el máximo',async t=>{
 const query=d1(t),mails=[];const send=async m=>{mails.push(m);return 'enviado';};let now=Date.parse('2026-12-28T12:00:00Z'),llamadas=0;
 const getInfractions=async o=>o?[]:[inf('n1','COPIAS_REPLICAS','propiedad intelectual','MLU1')];
 await watch({query,getInfractions:async()=>[],send,now});
 // 1: la reacción revienta. 2: no pudo pausar una parecida. 3: sale bien.
 const react=async()=>{llamadas++;if(llamadas===1)throw Object.assign(new Error('ml_caido'),{code:'ml_caido'});if(llamadas===2)return {eliminadas:[{id:'MLU1'}],pausadas:[],errores:[{id:'MLU7',error:'timeout'}]};return {eliminadas:[],pausadas:[{id:'MLU7'}],errores:[]};};
 let r=await watch({query,getInfractions,react,send,now});assert.equal(r.sin_atender,1);assert.equal(r.freno.motivo,'infraccion_pi','el freno se pone aunque la reacción falle');
 now+=PENDIENTE_MS+1;r=await watch({query,getInfractions,react,send,now});assert.equal(r.sin_atender,1,'una pausa fallida no la da por atendida');
 assert.match(mails.at(-1).texto,/lo vuelve a intentar/);
 now+=PENDIENTE_MS+1;r=await watch({query,getInfractions,react,send,now});assert.equal(r.sin_atender,0);assert.equal(llamadas,3);
 now+=PENDIENTE_MS+1;await watch({query,getInfractions,react,send,now});assert.equal(llamadas,3,'atendida: no se repite');
 assert.deepEqual(await sinAtender(query,now),[]);
});
test('28/12/2026: una reacción que nunca sale bien se intenta 4 veces y queda a la vista como sin atender',async t=>{
 const query=d1(t);let now=Date.parse('2026-12-28T12:00:00Z'),llamadas=0;const send=async()=>'enviado';
 const getInfractions=async o=>o?[]:[inf('n1','COPIAS_REPLICAS','propiedad intelectual','MLU1')],react=async()=>{llamadas++;return {eliminadas:[],pausadas:[],errores:[{id:'MLU1',error:'x'}]};};
 await watch({query,getInfractions:async()=>[],send,now});
 for(let i=0;i<8;i++){await watch({query,getInfractions,react,send,now});now+=PENDIENTE_MS+1;}
 assert.equal(llamadas,MAX_INTENTOS);
 now+=4*PENDIENTE_MS;assert.deepEqual(await sinAtender(query,now),[{id:'n1',item:'MLU1',intentos:MAX_INTENTOS}]);
});
test('28/12/2026: GitHub, SBS y el servidor leen la misma denuncia a la vez: reacciona uno solo, también al retomarla',async t=>{
 const query=d1(t);let now=Date.parse('2026-12-28T12:00:00Z');const quien=[],send=async()=>'enviado';
 const getInfractions=async o=>o?[]:[inf('n1','COPIAS_REPLICAS','propiedad intelectual','MLU1')];
 const vigia=(nombre,falla)=>watch({query,getInfractions,send,now,corrida:nombre+'-'+now,react:async()=>{quien.push(nombre);if(falla)throw new Error('corte');return {eliminadas:[],pausadas:[],errores:[]};}});
 await watch({query,getInfractions:async()=>[],send,now});
 await Promise.all([vigia('github',true),vigia('sbs',true),vigia('servidor',true)]);
 assert.equal(quien.length,1,'la denuncia nueva la toma una sola corrida');
 now+=5*60000;await Promise.all([vigia('github'),vigia('sbs'),vigia('servidor')]);assert.equal(quien.length,1,'dentro del margen nadie se la saca al responsable');
 now+=PENDIENTE_MS;await Promise.all([vigia('github'),vigia('sbs'),vigia('servidor')]);
 assert.equal(quien.length,2,'pasado el margen la retoma una sola');
 now+=PENDIENTE_MS+1;await Promise.all([vigia('github'),vigia('sbs'),vigia('servidor')]);assert.equal(quien.length,2);
});
test('28/12/2026: la reacción real anota como error no poder leer la denunciada ni las parecidas; un 404 no es error',async()=>{
 const src=(await import('node:fs')).readFileSync(new URL('../../scripts/vintage-cloud/vigia-pi.mjs',import.meta.url),'utf8');
 const cuerpo=src.slice(src.indexOf('const eliminar=async it=>'),src.indexOf('return {eliminadas:borradas'));
 assert.doesNotMatch(cuerpo,/catch\{(continue|break);\}/,'ninguna falla de lectura se traga en silencio');
 assert.match(cuerpo,/e\?\.status!==404/);
});
