// Endurecimiento del filtro de Amado Vintage (12/12/2026). Todo con respuestas simuladas: no hay red, ni D1 real, ni publicaciones reales.
// Casos pedidos: «Digitalización en las empresas: distintas perspectivas» (antecedente de la suspensión de 48 h), cursos con ebook,
// un libro físico limpio, formato ausente, cierre rechazado y vigía sin datos.
import {cargarListasFicticias} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
cargarListasFicticias();
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fichaRisk} from '../../worker-sync/ficha-gate.js';
import {itemPostRisk,closeAndVerify,postCreateControl} from '../../worker-sync/post-control.js';
import {watch,watchSignals,brakeOn,releaseBrake,markReadOk,registrarCierreFallido,blockedIds,FLAG_AVISO_LECTURA} from '../../scripts/vintage-cloud/vigia-pi.mjs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';

const A=(id,value_name)=>({id,value_name});
const ficha=(attrs,extra={})=>({id:'MLU1',status:'active',domain_id:'MLU-BOOKS',name:'Un libro',attributes:attrs,...extra});
function d1(t){const db=openDatabase(':memory:');t.after(()=>db.close());return async(sql,params=[])=>{const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};}
const pages=list=>async offset=>list.slice(offset,offset+10);
const inf=(id,sub,reason='',item='MLU1')=>({id,filter_subgroup:sub,reason,element_id:item,date_created:'2026-11-09T10:00:00-0400'});
const nuevaPI=(id='n1')=>inf(id,'COPIAS_REPLICAS','propiedad intelectual','MLU999');

// ---------- 1. Retener antes del alta ----------
test('1. un caso de "digitalización" queda retenido aun siendo de papel (las palabras reales están en el repositorio privado)',()=>{
 const f=ficha([A('GTIN','9780000000011'),A('BOOK_TITLE','Digitalización en las empresas: distintas perspectivas'),A('BOOK_PUBLISHER','Ediciones Ficticias'),A('BOOK_FORMAT','Físico'),A('BOOK_COVER','Tapa blanda')],{name:'Digitalización en las empresas: distintas perspectivas'});
 const motivo=fichaRisk(f,{isbn:'9780000000011',publisher:'Ediciones Ficticias'});
 assert.match(motivo,/^ficha_pi_/,'se retiene por la palabra, sin excepción por formato físico');
});

test('1. curso con ebook o editorial corta siguen retenidos',()=>{
 assert.ok(fichaRisk(ficha([A('BOOK_TITLE','Curso Uno - Libro + Ebook'),A('BOOK_FORMAT','Físico'),A('BOOK_PUBLISHER','Abc'),A('GTIN','9780000000028')],{name:'Curso Uno'}),{isbn:'9780000000028'}));
 assert.ok(fichaRisk(ficha([A('BOOK_TITLE','CURSO DOS'),A('BOOK_FORMAT','Físico'),A('BOOK_PUBLISHER','Otra'),A('BOOK_GENRE','Escuela y educación'),A('GTIN','9780000000035')],{name:'Curso Dos'}),{isbn:'9780000000035'}));
});

test('1. un libro físico limpio pasa; con tapa reconocida y sin BOOK_FORMAT también',()=>{
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_GENRE','Literatura y ficción'),A('BOOK_FORMAT','Físico')]),{isbn:'9788497592208'}),null);
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_COVER','Tapa blanda')]),{isbn:'9788497592208'}),null);
});

test('1. formato ausente (ni BOOK_FORMAT ni una tapa reconocida) retiene; una tapa que no confirma tampoco alcanza',()=>{
 const base=[A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_GENRE','Literatura y ficción')];
 assert.equal(fichaRisk(ficha(base),{isbn:'9788497592208'}),'ficha_formato_ausente');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_FORMAT','')]),{isbn:'9788497592208'}),'ficha_formato_ausente');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_COVER','Otra cosa')]),{isbn:'9788497592208'}),'ficha_formato_ausente');
});

test('1b. 14/12/2026: si el proveedor lo vende en papel, la ficha sin formato pasa; lo digital sigue retenido',()=>{
 const base=[A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_GENRE','Literatura y ficción')];
 assert.equal(fichaRisk(ficha(base),{isbn:'9788497592208',supplierPaper:true}),null);
 assert.equal(fichaRisk(ficha([...base,A('BOOK_FORMAT','Digital')]),{isbn:'9788497592208',supplierPaper:true}),'ficha_formato_no_fisico');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_COVER','Ebook')]),{isbn:'9788497592208',supplierPaper:true}),'ficha_formato_no_fisico');
});

test('1c. SBS confirma papel con el peso de su lista (campo weightKg) no con row.weight, que no existe',async()=>{
 const fs=await import('node:fs');
 const src=fs.readFileSync(new URL('../../worker-sync/publication-meli.js',import.meta.url),'utf8');
 assert.match(src,/const supplierPaper=Number\.isFinite\(row\.weightKg\)&&row\.weightKg>0/);
 assert.doesNotMatch(src,/row\.weight\b(?!Kg)/);
});

test('1. contradicciones: formato digital, tapa digital, -HB con tapa blanda, ISBN distinto o doble retienen',()=>{
 const base=[A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_GENRE','Literatura y ficción')];
 assert.equal(fichaRisk(ficha([...base,A('BOOK_FORMAT','Digital')]),{isbn:'9788497592208'}),'ficha_formato_no_fisico');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_COVER','Digital')]),{isbn:'9788497592208'}),'ficha_formato_no_fisico');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_COVER','Tapa blanda')]),{isbn:'9788497592208',title:'Un libro - HB'}),'ficha_formato_contradictorio');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_COVER','Tapa dura')]),{isbn:'9788497592208',title:'Un libro - PB'}),'ficha_formato_contradictorio');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_COVER','Tapa dura')]),{isbn:'9788497592208',title:'Un libro - HB'}),null);
 assert.equal(fichaRisk(ficha([...base,A('BOOK_FORMAT','Físico')]),{isbn:'9780000000002'}),'ficha_isbn_distinto');
 assert.equal(fichaRisk(ficha([...base,A('BOOK_FORMAT','Físico')]),{searchResult:{attributes:[A('GTIN','9780000000002')]}}),'ficha_isbn_multiple');
});

test('1. los dos motores pasan el título del proveedor y el control sigue antes de crear',()=>{
 const hermes=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 const sbs=fs.readFileSync(new URL('../../worker-sync/publication-meli.js',import.meta.url),'utf8');
 assert.match(hermes,/fichaRisk\(prod,[^)]*title: ctx\.titulo/);
 assert.match(sbs,/fichaRisk\(product,[^)]*title:row\.title/);
 assert.ok(hermes.indexOf('fichaRisk(prod')<hermes.indexOf("ml.post('/items'"));
});

// ---------- 2. Control posterior: cierre verificado por relectura ----------
const creada=(over={})=>({id:'MLU500',status:'active',title:'Un libro',attributes:[A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_FORMAT','Físico')],...over});

test('2. el título final con digitalización se detecta aun con formato físico; el limpio no',()=>{
 assert.equal(itemPostRisk(creada({title:'Digitalización en las empresas: distintas perspectivas'}),{publisher:'Ediciones Ficticias'}).length>0,true);
 assert.ok(itemPostRisk(creada({title:'Curso Uno - Libro + Ebook'})));
 assert.ok(itemPostRisk(creada({attributes:[A('BOOK_VERSION','Libro estudiante + libro digital + app'),A('BOOK_PUBLISHER','X')]})));
 assert.ok(itemPostRisk(creada({attributes:[A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_FORMAT','Digital')]})),'formato digital se cierra');
 assert.equal(itemPostRisk(creada({attributes:[A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_COVER','Digital')]})),'digital');
 assert.equal(itemPostRisk(creada()),null);
 assert.equal(itemPostRisk(null),'item_ilegible');
});

function mlSimulado({cierraBien=true,putFalla=false,relecturaFalla=false}={}){
 const calls=[],estado={status:'active'};
 return {calls,
  put:async(id,body)=>{calls.push('PUT '+id+' '+JSON.stringify(body));if(putFalla)throw Object.assign(new Error('x'),{code:'ml_http_500'});if(cierraBien)estado.status=body.status;},
  get:async id=>{calls.push('GET '+id);if(relecturaFalla)throw Object.assign(new Error('x'),{code:'ml_timeout'});return {id,status:estado.status};}};
}

test('2. cierre aceptado: se cierra y se relee; queda confirmado',async()=>{
 const ml=mlSimulado(),alertas=[],cerradas=[];
 const r=await postCreateControl({item:creada({title:'Digitalización en las empresas: distintas perspectivas'}),itemId:'MLU500',isbn:'9780000000011',put:ml.put,get:ml.get,onCloseFailed:x=>alertas.push(x),onClosed:x=>cerradas.push(x)});
 assert.equal(r.cerrada,true);assert.deepEqual(alertas,[]);assert.equal(cerradas.length,1);
 assert.deepEqual(ml.calls,['PUT MLU500 {"status":"closed"}','GET MLU500']);
});

test('2. cierre rechazado: el PUT "funciona" pero la relectura sigue activa -> se registra, se avisa y se frena',async()=>{
 const ml=mlSimulado({cierraBien:false}),alertas=[];
 const r=await postCreateControl({item:creada({title:'Curso Uno - Libro + Ebook'}),itemId:'MLU501',isbn:'9780000000028',put:ml.put,get:ml.get,onCloseFailed:x=>alertas.push(x)});
 assert.equal(r.cerrada,false);
 assert.equal(alertas.length,1);assert.equal(alertas[0].itemId,'MLU501');assert.equal(alertas[0].estado,'active');
 assert.equal(ml.calls.filter(c=>c.startsWith('PUT')).length,3,'reintenta el cierre');
});

test('2. el PUT falla y la relectura falla: tampoco se da por cerrada; al reintentar vuelve a avisar',async()=>{
 const alertas=[];
 for(const vuelta of [1,2]){
  const ml=mlSimulado({putFalla:true,relecturaFalla:true});
  const r=await postCreateControl({item:creada({title:'Curso Dos libro digital'}),itemId:'MLU502',put:ml.put,get:ml.get,onCloseFailed:x=>alertas.push({vuelta,...x})});
  assert.equal(r.cerrada,false);
 }
 assert.deepEqual(alertas.map(a=>a.vuelta),[1,2],'cada intento sin cierre comprobado avisa');
});

test('2. un libro físico limpio no toca nada',async()=>{
 const ml=mlSimulado();
 const r=await postCreateControl({item:creada(),itemId:'MLU503',put:ml.put,get:ml.get});
 assert.equal(r.riesgo,null);assert.deepEqual(ml.calls,[]);
});

test('2. closeAndVerify: un PUT con error pero relectura cerrada cuenta como cerrado',async()=>{
 const calls=[];let estado='active';
 const r=await closeAndVerify({itemId:'MLU9',put:async()=>{calls.push('put');estado='closed';throw Object.assign(new Error('x'),{code:'ml_http_502'});},get:async()=>({status:estado})});
 assert.equal(r.closed,true);assert.equal(calls.length,1);
});

test('2. registrarCierreFallido: registra el MLU, bloquea, frena con freno de DENUNCIA y avisa (también al reintentar)',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 await registrarCierreFallido(query,{itemId:'MLU501',isbn:'9780000000028',motivo:'ebook',estado:'active',send,now:1e12});
 assert.ok((await blockedIds(query)).has('MLU501'));
 const freno=await brakeOn(query,{now:1e12});
 assert.equal(freno.tipo,'denuncia');assert.equal(freno.motivo,'cierre_no_comprobado');
 assert.equal(mails.length,1);assert.match(mails[0].asunto,/MLU501/);assert.match(mails[0].texto,/Cerrar publicación/);
 await registrarCierreFallido(query,{itemId:'MLU501',isbn:'9780000000028',motivo:'ebook',estado:'active',send,now:1e12+1});
 assert.equal(mails.length,2,'el reintento avisa de nuevo');
 // Una lectura limpia del vigía NO levanta este freno.
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12+2});
 assert.equal((await brakeOn(query,{now:1e12+2})).tipo,'denuncia');
 await releaseBrake(query);
});

test('2. Hermes y SBS usan el control posterior compartido y reintentan lo no cerrado',()=>{
 const hermes=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 const engine=fs.readFileSync(new URL('../../scripts/vintage-local/engine.mjs',import.meta.url),'utf8');
 assert.match(hermes,/postCreateControl\(/);assert.match(hermes,/registrarCierreFallido/);assert.match(hermes,/sin_cerrar/);
 assert.ok(hermes.indexOf('reg?.sin_cerrar')<hermes.indexOf('const freno = await brakeOn'),'el reintento de cierres va antes de mirar el freno');
 assert.match(engine,/postCreateControl\(/);assert.match(engine,/stopped_close_failed/);
});

// ---------- 3. Vigía: sin lectura válida SE AVISA, pero no se frena (13/12/2026, pedido de Seba) ----------
const aviso=async q=>(await q(`SELECT value FROM ml_vintage_cloud_flags WHERE key='${FLAG_AVISO_LECTURA}'`))[0];
test('3. el vigía no puede leer: mail a la 3.ª falla seguida, sin freno antes de 2 horas, y el aviso se borra solo con una lectura válida',async t=>{
 const query=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12});
 await assert.rejects(()=>watch({query,getInfractions:async()=>{throw Object.assign(new Error('x'),{code:'ml_http_500'});},send,now:1e12+1000}),{code:'ml_http_500'});
 assert.equal(await brakeOn(query,{now:1e12+1000}),null,'sin freno');
 assert.ok(await aviso(query));
 assert.equal(mails.length,0,'una falla suelta no avisa');
 await assert.rejects(()=>watch({query,getInfractions:async()=>{throw new Error('otra');},send,now:1e12+1500}));
 await assert.rejects(()=>watch({query,getInfractions:async()=>{throw new Error('otra');},send,now:1e12+1800}));
 assert.equal(mails.length,1);assert.match(mails[0].asunto,/Se sigue publicando/);
 await assert.rejects(()=>watch({query,getInfractions:async()=>{throw new Error('otra');},send,now:1e12+2000}));
 assert.equal(mails.length,1,'un solo mail mientras dure la falla');
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12+3000});
 assert.equal(await aviso(query),undefined,'una lectura válida borra el aviso');
 assert.equal(await brakeOn(query,{now:1e12+3000}),null);
});

test('3. datos incompletos (respuesta que no es una lista, infracción sin id, denuncias ilegibles) avisan pero no frenan',async t=>{
 const send=async()=>'enviado';
 for(const [nombre,opts,code] of [
  ['no es lista',{getInfractions:async()=>({})},'respuesta_invalida'],
  ['sin id',{getInfractions:pages([{filter_subgroup:'FOTOS'}])},'infracciones_incompletas'],
  ['denuncias no válidas',{getInfractions:pages([]),getCases:async()=>({total:0})},'respuesta_invalida'],
  ['denuncias fallan',{getInfractions:pages([]),getCases:async()=>{throw Object.assign(new Error('x'),{code:'ml_http_503'});}},'ml_http_503'],
 ]){
  const query=d1(t);
  await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12});
  await assert.rejects(()=>watch({query,send,now:1e12+1,...opts}),{code},nombre);
  assert.equal(await brakeOn(query,{now:1e12+1}),null,nombre);
  assert.ok(await aviso(query),nombre);
 }
});

test('3. si falla el registro de una denuncia: igual se reacciona a la denuncia leída (freno de denuncia) y además queda el aviso de lectura',async t=>{
 const real=d1(t),mails=[],send=async m=>{mails.push(m);return 'enviado';};
 await watch({query:real,getInfractions:pages([]),getCases:async()=>[],send,now:1e12});
 let rompe=true;
 const query=async(sql,params)=>{if(rompe&&/INSERT OR IGNORE INTO ml_vintage_cloud_infractions_seen/.test(sql))throw new Error('d1 caída');return real(sql,params);};
 await assert.rejects(()=>watch({query,getInfractions:pages([nuevaPI()]),getCases:async()=>[],getItemTitle:async()=>'Libro X',send,now:1e12+1}),{code:'registro_fallido'});
 const denuncia=(await real("SELECT value FROM ml_vintage_cloud_flags WHERE key='freno_pi'"))[0];
 assert.ok(denuncia,'el freno por denuncia se puso igual');
 assert.equal(JSON.parse(denuncia.value).motivo,'infraccion_pi');
 assert.ok(await aviso(real),'y también el aviso de lectura');
 rompe=false;
 await watch({query:real,getInfractions:pages([nuevaPI()]),getCases:async()=>[],send,now:1e12+2});
 const f=await brakeOn(real,{now:1e12+2});
 assert.equal(f.tipo,'denuncia','la lectura válida borró SOLO el aviso; el freno de denuncia sigue');
 assert.equal(await aviso(real),undefined);
});

test('3. avisos y estado de cuenta: si no se leen sólo se avisa; una lectura de señales válida limpia el aviso',async t=>{
 const query=d1(t),send=async()=>'enviado',now=1e12;
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now});
 await watchSignals({query,getNotices:async()=>[],getAccountStatus:async()=>({vender:true,publicar:true,codigos:[]}),send,now:now+1});
 await watchSignals({query,getNotices:async()=>{throw new Error('caída');},getAccountStatus:async()=>({vender:true,publicar:true,codigos:[]}),send,now:now+2});
 assert.equal(await brakeOn(query,{now:now+2}),null);assert.ok(await aviso(query));
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:now+3});
 assert.ok(await aviso(query),'la lectura de denuncias no borra el aviso de señales');
 await watchSignals({query,getNotices:async()=>[],getAccountStatus:async()=>({vender:true,publicar:true,codigos:[]}),send,now:now+4});
 assert.equal(await aviso(query),undefined);
});

test('3. un vigía que dejó de correr hace horas ya no frena las altas (se sacó el freno "desactualizado")',async t=>{
 const query=d1(t),send=async()=>'enviado';
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12});
 assert.equal(await brakeOn(query,{now:1e12+48*3600000}),null);
 await markReadOk(query,1e12+48*3600000);
 assert.equal(await brakeOn(query,{now:1e12+48*3600000+1}),null);
});

test('3. una marca vieja de freno de lectura (de antes del 13/12) ya no frena y se borra con la primera lectura válida',async t=>{
 const query=d1(t),send=async()=>'enviado';
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12});
 await query("INSERT INTO ml_vintage_cloud_flags(key,value,at) VALUES('freno_lectura','{\"motivo\":\"vigia_sin_lectura\"}',1)");
 assert.equal(await brakeOn(query,{now:1e12+1}),null);
 await watch({query,getInfractions:pages([]),getCases:async()=>[],send,now:1e12+2});
 assert.equal((await query("SELECT value FROM ml_vintage_cloud_flags WHERE key='freno_lectura'"))[0],undefined);
});

test('3. Hermes mira el freno durante la tanda y también falla cerrado si no puede leerlo',()=>{
 const hermes=fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs',import.meta.url),'utf8');
 assert.match(hermes,/ultimoFreno/);assert.match(hermes,/freno_no_legible/);
});

// ---------- 4. Catálogo no es garantía: la ficha con denuncia o cierre queda bloqueada ella misma ----------
import {blockItems,blockedCatalogIds,blockedIsbns} from '../../scripts/vintage-cloud/vigia-pi.mjs';

test('4. una ficha de catálogo limpia pasa; la misma ficha ya denunciada o cerrada queda bloqueada aunque el libro se vea limpio',async t=>{
 const limpia=ficha([A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_GENRE','Literatura y ficción'),A('BOOK_FORMAT','Físico')],{id:'MLU11111111'});
 assert.equal(fichaRisk(limpia,{isbn:'9788497592208'}),null);
 const query=d1(t);
 await blockItems(query,[{item_id:'MLU2000000001',isbn:'9780000000011',catalog_id:'MLU11111111',motivo:'reaccion_denuncia'}],1e12);
 const bloqueados=await blockedCatalogIds(query);
 assert.ok(bloqueados.has('MLU11111111'));
 assert.equal(fichaRisk(limpia,{isbn:'9788497592208',blockedCatalogIds:bloqueados}),'ficha_bloqueada_por_denuncia');
 assert.equal(fichaRisk(ficha([A('GTIN','9788497592208'),A('BOOK_PUBLISHER','Impedimenta'),A('BOOK_FORMAT','Físico')],{id:'MLU99999999'}),{isbn:'9788497592208',blockedCatalogIds:bloqueados}),null,'otra ficha sigue pasando');
 // También si la ficha llega por el resultado de la búsqueda.
 assert.equal(fichaRisk(limpia,{isbn:'9788497592208',searchResult:{id:'MLU11111111'},blockedCatalogIds:new Set(['MLU11111111'])}),'ficha_bloqueada_por_denuncia');
});

test('4. un cierre por el control posterior bloquea el ISBN y la ficha de catálogo; una tabla vieja sin la columna se migra sola',async t=>{
 const query=d1(t);
 // Tabla de antes (sin catalog_id) con una fila vieja.
 await query('CREATE TABLE ml_vintage_cloud_ip_blocked (item_id TEXT PRIMARY KEY,isbn TEXT,motivo TEXT,at INTEGER NOT NULL)');
 await query("INSERT INTO ml_vintage_cloud_ip_blocked(item_id,isbn,motivo,at) VALUES('MLU1','9780000000001','viejo',1)");
 const ml=mlSimulado();
 await postCreateControl({item:creada({title:'Curso Uno - Libro + Ebook',catalog_product_id:'MLU555'}),itemId:'MLU600',isbn:'9780000000028',put:ml.put,get:ml.get,
  onClosed:x=>blockItems(query,[{item_id:x.itemId,isbn:x.isbn,catalog_id:x.catalogId,motivo:'post_control_'+x.motivo}])});
 assert.ok((await blockedCatalogIds(query)).has('MLU555'));
 assert.ok((await blockedIsbns(query)).has('9780000000028'));
 assert.ok((await blockedIsbns(query)).has('9780000000001'),'la fila vieja se conserva');
});

test('4. los dos motores reciben las fichas bloqueadas',()=>{
 const read=f=>fs.readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 assert.match(read('hermes-monitor/publicar.mjs'),/blockedCatalogIds: catalogosBloqueados/);
 assert.match(read('worker-sync/publication-meli.js'),/title:row\.title,blockedCatalogIds/);
 assert.match(read('scripts/vintage-cloud/run.mjs'),/blockedCatalogIds:await blockedCatalogIds\(q\)/);
 assert.match(read('scripts/vintage-local/engine.mjs'),/catalogOnly,blockedCatalogIds,onRetenido,tokenProvider/);
});
