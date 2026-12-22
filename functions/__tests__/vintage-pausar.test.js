import {cargarListasFicticias} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
cargarListasFicticias();
import test from 'node:test';
import assert from 'node:assert/strict';
import {processOne,run,readList,eliminarUna} from '../../scripts/vintage-cloud/pausar.mjs';

function fakeMl(items,{stubborn=[]}={}){
 const puts=[];
 return {puts,get:async p=>{const id=p.match(/MLU\d+/)[0];if(!items[id])throw Object.assign(new Error('x'),{code:'http_404'});return {...items[id]};},
  put:async(p,body)=>{const id=p.match(/MLU\d+/)[0];puts.push([id,body]);if(!stubborn.includes(id))items[id]={...items[id],...body};return {};}};
}
const vintage=(id,extra={})=>({id,seller_id:2341378249,status:'active',title:'Libro X',seller_custom_field:'AMADO-AR-9789502323060',price:1990,available_quantity:1,sale_terms:[{id:'MANUFACTURING_TIME'}],...extra});

test('sin --real no se escribe nada y otra cuenta nunca se toca',async()=>{
 const ml=fakeMl({MLU1:vintage('MLU1'),MLU2:vintage('MLU2',{seller_id:440298103})});
 const s=await run({ids:['MLU1','MLU2'],ml,real:false,log:()=>{}});
 assert.deepEqual(s.resultados,{se_pausaria:1,otra_cuenta_no_se_toca:1});assert.equal(ml.puts.length,0);
});

test('con --real: respalda completo, pausa sin cerrar ni borrar y verifica el estado final',async()=>{
 const ml=fakeMl({MLU1:vintage('MLU1',{catalog_listing:true,description_x:'dato'}),MLU3:vintage('MLU3',{status:'closed'}),MLU4:vintage('MLU4',{seller_id:440298103}),MLU5:vintage('MLU5',{status:'paused'})});
 const saved=[];
 const s=await run({ids:['MLU1','MLU3','MLU4','MLU5','MLU9'],ml,real:true,respaldo:async i=>saved.push(i),log:()=>{}});
 assert.deepEqual(ml.puts,[['MLU1',{status:'paused'}]]);
 assert.ok(!ml.puts.some(([,b])=>b.deleted||b.status==='closed'),'nunca cierra ni borra');
 assert.deepEqual(s.resultados,{pausada:2,ya_inactiva:1,otra_cuenta_no_se_toca:1,no_se_pudo_leer:1});
 assert.equal(saved.find(i=>i.id==='MLU1').description_x,'dato');
 assert.ok(!saved.some(i=>i.id==='MLU4'),'no respalda ni toca otra cuenta');
});

test('si ML acepta pero la publicación sigue activa, queda marcada sin resolver',async()=>{
 const ml=fakeMl({MLU1:vintage('MLU1')},{stubborn:['MLU1']});
 const s=await run({ids:['MLU1'],ml,real:true,log:()=>{}});
 assert.equal(s.resultados.sigue_activa,1);assert.deepEqual(s.sin_resolver,['MLU1']);
});

test('la lista aprobada tiene exactamente las 2725 publicaciones y sólo números MLU',async()=>{
 const ids=await readList(new URL('../../scripts/vintage-cloud/pausar-2026-11-09.txt',import.meta.url));
 assert.equal(ids.length,2725);assert.ok(ids.every(i=>/^MLU\d+$/.test(i)));
});

test('la sincronización de stock de Vintage no puede reactivar una publicación de la lista pausada',async()=>{
 const {pausadasIpSet}=await import('../../scripts/vintage-local/stock-sync.mjs');
 const set=await pausadasIpSet();
 assert.equal(set.size,2725);
 const src=await (await import('node:fs/promises')).readFile(new URL('../../scripts/vintage-local/stock-sync.mjs',import.meta.url),'utf8');
 // Acepta el conjunto del archivo solo o ampliado con las bloqueadas en D1 (pausadasIpSet(blockedIds)).
 assert.match(src,/desired_status==='active'&&\(await pausadasIpSet\([^)]*\)\)\.has\(String\(row\.item_id\)\)/);
});

test('el barrido previo encuentra riesgosas activas fuera de la lista (p. ej. la gemela de catálogo) y no cuenta las de la lista ni las inactivas',async()=>{
 const {sweepActive}=await import('../../scripts/vintage-cloud/pausar.mjs');
 const items={
  MLU1:{id:'MLU1',status:'active',title:'Curso Uno - Libro + Ebook',catalog_listing:true,catalog_product_id:'MLU555',seller_custom_field:'AMADO-AR-9788861826885',attributes:[]},
  MLU2:{id:'MLU2',status:'active',title:'Curso Uno - Libro + Ebook',catalog_listing:false,seller_custom_field:'AMADO-AR-9788861826885',attributes:[]},
  MLU3:{id:'MLU3',status:'active',title:'Rayuela',catalog_listing:true,seller_custom_field:'AMADO-AR-9789500000000',attributes:[{id:'BOOK_PUBLISHER',value_name:'Acantilado'}]},
  MLU4:{id:'MLU4',status:'paused',title:'Libro Digital X',catalog_listing:false,seller_custom_field:'',attributes:[]},
  MLU5:{id:'MLU5',status:'active',title:'Curso Cinco',catalog_listing:true,seller_custom_field:'AMADO-AR-9788853600000',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]},
 };
 const ml={get:async p=>{if(p.includes('/items/search'))return {results:Object.keys(items)};const ids=new URL('https://x'+p).searchParams.get('ids').split(',');return ids.map(id=>({code:200,body:items[id]}));}};
 const lines=[];
 const r=await sweepActive(ml,new Set(['MLU2']),{log:l=>lines.push(l)});
 assert.equal(r.activas_revisadas,5);
 assert.deepEqual(r.riesgosas_fuera_de_lista.map(x=>x.id).sort(),['MLU1','MLU5']);
 assert.ok(lines.some(l=>l.startsWith('FUERA_DE_LISTA\tMLU1\tebook\tcatalogo\tMLU555')));
});

test('eliminar una de las "infectadas": respalda, pausa, cierra, borra y nunca toca otra cuenta',async()=>{
 const ml=fakeMl({MLU1:vintage('MLU1',{catalog_listing:true}),MLU2:vintage('MLU2',{seller_id:440298103})});
 const saved=[];
 const r=await eliminarUna(ml,'MLU1',{respaldo:async i=>saved.push(i)});
 assert.equal(r.resultado,'eliminada');
 assert.deepEqual(ml.puts.map(([,b])=>b),[{status:'paused'},{status:'closed'},{deleted:'true'}]);
 assert.equal(saved.length,1);assert.equal(saved[0].id,'MLU1');
 const o=await eliminarUna(ml,'MLU2',{respaldo:async i=>saved.push(i)});
 assert.equal(o.resultado,'otra_cuenta_no_se_toca');assert.equal(saved.length,1);
 assert.ok(!ml.puts.some(([id])=>id==='MLU2'));
});

test('eliminar: si no se deja pausar y sigue activa, queda marcada y no se cierra ni se borra',async()=>{
 const ml=fakeMl({MLU1:vintage('MLU1')},{stubborn:['MLU1']});
 const r=await eliminarUna(ml,'MLU1');
 assert.equal(r.resultado,'sigue_activa');
 assert.deepEqual(ml.puts.map(([,b])=>b),[{status:'paused'}]);
});

test('la lista de eliminación tiene las 719 infectadas, sólo números MLU, sin repetidas y ninguna de la lista de pausa',async()=>{
 const ids=await readList('scripts/vintage-cloud/eliminar-2026-11-09.txt'),pausa=new Set(await readList('scripts/vintage-cloud/pausar-2026-11-09.txt'));
 assert.equal(ids.length,719);assert.equal(new Set(ids).size,719);
 assert.ok(ids.every(id=>/^MLU\d+$/.test(id)));
 assert.ok(!ids.some(id=>pausa.has(id)));
});

import {motivoPorFicha,motivoPorDescripcion,buscar} from '../../scripts/vintage-cloud/pausar-ebook.mjs';
test('pausa preventiva: editoriales del campo, y ebook, acceso digital o "digital" sola (regla más dura)',()=>{
 assert.equal(motivoPorFicha({title:'Curso Dos',publisher:'ABC EDIZIONI'}),'editorial');
 assert.equal(motivoPorFicha({title:'Curso Tres!',publisher:'Xyz'}),'editorial');
 assert.equal(motivoPorFicha({title:'Digital Society',publisher:'Hodderx Education'}),'editorial');
 assert.equal(motivoPorFicha({title:'Libro + Ebook Interactivo',publisher:'X'}),'ebook_en_titulo');
 assert.equal(motivoPorFicha({title:'Curso con e-book incluido',publisher:''}),'ebook_en_titulo');
 assert.equal(motivoPorFicha({title:'Libro electrónico de cocina',publisher:''}),'ebook_en_titulo');
 assert.equal(motivoPorFicha({title:'Fotografía digital para todos',publisher:'Anaya'}),'ebook_en_titulo');
 assert.equal(motivoPorFicha({title:'Abc Mater',publisher:'Abc Books'}),null);
 assert.equal(motivoPorFicha({title:'Xyz y el mar',publisher:'Anagrama'}),null);
 assert.equal(motivoPorDescripcion('Incluye acceso digital por 12 meses'),'ebook_en_descripcion');
 assert.equal(motivoPorDescripcion('Libro en papel, tapa blanda'),null);
});
test('pausa preventiva: busca en activas, cuenta una sola vez y lee la descripción sólo de las que no coincidieron',async()=>{
 const items={MLU1:{id:'MLU1',title:'Curso Uno Ebook',status:'active',attributes:[{id:'BOOK_PUBLISHER',value_name:'Abc Edizioni'}]},MLU2:{id:'MLU2',title:'Novela',status:'active',attributes:[]},MLU3:{id:'MLU3',title:'Otra',status:'active',attributes:[]}};
 const desc={MLU2:{plain_text:'Con acceso digital'},MLU3:{plain_text:'Papel'}};
 const readDescriptions=[];
 const ml={get:async p=>{
  if(p.includes('/items/search'))return p.includes('scroll_id')?{results:[]}:{results:Object.keys(items),scroll_id:'s'};
  if(p.startsWith('/items/bulk?ids='))return p.split('ids=')[1].split('&')[0].split(',').map(id=>({code:200,body:items[id]}));
  const m=p.match(/\/items\/(MLU\d+)\/description/);if(m){readDescriptions.push(m[1]);return desc[m[1]];}
  throw Error('x');}};
 const r=await buscar(ml,{log:()=>{},espera:async()=>{}});
 assert.deepEqual(r.coincidencias.map(h=>[h.id,h.motivo]).sort(),[['MLU1','editorial'],['MLU2','ebook_en_descripcion']]);
 assert.deepEqual(readDescriptions.sort(),['MLU2','MLU3'],'no lee la descripción de la que ya coincidió');
});

test('el barrido reintenta una lectura rechazada y cuenta aparte lo que no pudo leer (15/12/2026: un 403 dejaba el conteo en cero)',async()=>{
 const items={MLU1:{id:'MLU1',title:'Curso Uno Ebook',status:'active',attributes:[]},MLU2:{id:'MLU2',title:'Novela',status:'active',attributes:[]}};
 const e403=Object.assign(new Error('http_403'),{code:'http_403'});
 let lecturas=0;const esperas=[];
 const ml={get:async p=>{
  if(p.includes('/items/search'))return p.includes('scroll_id')?{results:[]}:{results:Object.keys(items),scroll_id:'s'};
  if(p.startsWith('/items/bulk?ids=')){if(++lecturas<3)throw e403;return Object.keys(items).map(id=>({code:200,body:items[id]}));}
  throw Error('x');}};
 const r=await buscar(ml,{conDescripciones:false,log:()=>{},espera:async ms=>{esperas.push(ms);}});
 assert.equal(lecturas,3);assert.equal(r.no_leidas,0);assert.equal(r.abortado,null);
 assert.deepEqual(r.coincidencias.map(h=>h.id),['MLU1']);
 const siempre={get:async p=>{if(p.includes('/items/search'))return p.includes('scroll_id')?{results:[]}:{results:['MLU1','MLU2'],scroll_id:'s'};throw e403;}};
 const f=await buscar(siempre,{conDescripciones:false,log:()=>{},espera:async()=>{}});
 assert.equal(f.no_leidas,2);assert.equal(f.coincidencias.length,0);
});

test('la lista de eliminación del 11/11 tiene las 5 que quedan de propiedad intelectual y ninguna de las 719 ya borradas',async()=>{
 const ids=await readList('scripts/vintage-cloud/eliminar-2026-11-11.txt'),viejas=new Set(await readList('scripts/vintage-cloud/eliminar-2026-11-09.txt'));
 assert.equal(ids.length,5);assert.ok(ids.every(id=>/^MLU\d+$/.test(id)));assert.ok(!ids.some(id=>viejas.has(id)));
});

test('16/12/2026: si Mercado Libre rechaza grupo tras grupo el barrido corta pronto y avisa que está incompleto (no 3 horas de espera)',async()=>{
 const e403=Object.assign(new Error('http_403'),{code:'http_403',detalle:{message:'blocked',error:'forbidden'}});
 const ids=Array.from({length:400},(_,i)=>'MLU'+i);let lecturas=0;const logs=[];
 const ml={get:async p=>{if(p.includes('/items/search'))return p.includes('scroll_id')?{results:[]}:{results:ids,scroll_id:'s'};lecturas++;throw e403;}};
 const r=await buscar(ml,{conDescripciones:false,log:x=>logs.push(x),espera:async()=>{}});
 assert.equal(r.abortado,'lecturas_rechazadas');assert.equal(lecturas,6*3,'6 grupos seguidos, 3 intentos cada uno');
 assert.ok(logs.some(l=>l.includes('forbidden')),'el motivo que da Mercado Libre queda en el registro');
});

test('16/12/2026: el barrido respeta el presupuesto de tiempo y se puede partir en tandas con desde/hasta',async()=>{
 const items=Object.fromEntries(Array.from({length:60},(_,i)=>['MLU'+i,{id:'MLU'+i,title:i===45?'Curso Ebook':'Novela '+i,status:'active',attributes:[]}]));
 const vistos=[];const ml={get:async p=>{if(p.includes('/items/search'))return p.includes('scroll_id')?{results:[]}:{results:Object.keys(items),scroll_id:'s'};const ids=new URL('http://x'+p).searchParams.get('ids').split(',');vistos.push(...ids);return ids.map(id=>({code:200,body:items[id]}));}};
 const t1=await buscar(ml,{conDescripciones:false,log:()=>{},espera:async()=>{},desde:40,hasta:60});
 assert.equal(t1.revisadas,20);assert.equal(vistos[0],'MLU40');assert.deepEqual(t1.coincidencias.map(h=>h.id),['MLU45']);
 let reloj=0;const t2=await buscar(ml,{conDescripciones:false,log:()=>{},espera:async()=>{},presupuestoMs:10,ahora:()=>(reloj+=6)});
 assert.equal(t2.abortado,'presupuesto_de_tiempo');assert.ok(t2.revisadas<60);
});

test('16/12/2026: ningún script de la nube usa /items?ids= (Mercado Libre lo dio de baja: 403 ResourceDeprecated); se lee con /items/bulk',async()=>{
 const fs=await import('node:fs/promises');const dir=new URL('../../scripts/vintage-cloud/',import.meta.url);
 for(const f of await fs.readdir(dir)){if(!/\.mjs$/.test(f)||f==='auditoria-libros.mjs')continue;
  const s=await fs.readFile(new URL(f,dir),'utf8');
  const uso=s.split('\n').filter(l=>/items\?ids=/.test(l)&&!/dado_de_baja|\/\/ /.test(l)&&!/ml\.get\(`\/items\?ids=\$\{ids\.join/.test(l));
  assert.deepEqual(uso,[],f+' usa el multiget dado de baja');}
});

test('la sincronización de stock no reactiva una pausada que el filtro de hoy frena (22/12/2026)',async()=>{
 const {frenadaPorFiltro,ITEM_FIELDS}=await import('../../scripts/vintage-local/stock-sync.mjs');
 assert.ok(/title/.test(ITEM_FIELDS)&&/attributes/.test(ITEM_FIELDS));
 const ev=(t,...eds)=>eds.some(e=>/^macmillan/i.test(e))?'editorial_educativa':null;
 assert.equal(frenadaPorFiltro({title:"Mimi's Wheel 1 Sb Pk",attributes:[{id:'BOOK_PUBLISHER',value_name:'Macmillan Castellano'}]},ev),'editorial_educativa');
 assert.equal(frenadaPorFiltro({title:'La casa',attributes:[{id:'BOOK_PUBLISHER',value_name:'Sudamericana'}]},ev),null);
 assert.equal(frenadaPorFiltro({title:'La casa'},()=> 'lista_no_cargada'),null);
 const src=await (await import('node:fs/promises')).readFile(new URL('../../scripts/vintage-local/stock-sync.mjs',import.meta.url),'utf8');
 assert.ok(src.indexOf("frenada_por_filtro")<src.indexOf("const body=row.desired_status==='paused'"));
});
