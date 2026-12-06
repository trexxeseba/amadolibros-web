import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motivoParaNoReactivar,reactivar,MAX_POR_CORRIDA} from '../vintage-cloud/reactivar.mjs';
import {readList} from '../vintage-cloud/pausar.mjs';

const A=(id,value_name)=>({id,value_name});
const libro=(title,extra={})=>({id:'MLU1',seller_id:2341378249,status:'paused',sub_status:[],category_id:'MLU1196',catalog_listing:true,available_quantity:1,title,attributes:[A('GTIN','9789878000000'),A('BOOK_PUBLISHER','Ovni Press')],...extra});

test('un libro oficial con licencia, puro, en catálogo y con stock se reactiva',()=>{
 assert.equal(motivoParaNoReactivar(libro('All Star Batman, De Scott Snyder')),null);
 assert.equal(motivoParaNoReactivar(libro('Las Aventuras De Batman Vol. 3')),null);
 assert.equal(motivoParaNoReactivar(libro('Frozen 2 La Novela Gráfica Disney')),null);
});

test('sets, kits y libros con juguete o materiales quedan pausados',()=>{
 for(const t of ['Set Acuarelas - Marvel','Stitch Cuento Y 500 Stickers','Peppa Pig. Libro Juguete','Disfraces Peppa Pig - 3 Rompecabezas','Los Avengers Libro Para Colorear Funko Pop','Cuentos Para Armar Peppa Pig','Los Vengadores. Caja Metálica 2'])
  assert.equal(motivoParaNoReactivar(libro(t)),'set_o_juguete',t);
});

test('el resto del filtro sigue frenando: digital, copia, editoriales reclamadas',()=>{
 assert.equal(motivoParaNoReactivar(libro('Marvel Reader + ebook')),'filtro_ebook');
 assert.match(motivoParaNoReactivar(libro('Batman Digital Edition')),/^filtro_digital/);
 assert.match(motivoParaNoReactivar(libro('Batman',{attributes:[A('GTIN','9789878000000'),A('BOOK_PUBLISHER','Aranzadi')]})),/^filtro_/);
});

test('fuera de catálogo, sin ISBN, sin stock, moderada, de otra cuenta o no pausada: no se toca',()=>{
 assert.equal(motivoParaNoReactivar(libro('Batman',{catalog_listing:false})),'fuera_de_catalogo');
 assert.equal(motivoParaNoReactivar(libro('Batman',{attributes:[]})),'sin_isbn');
 assert.equal(motivoParaNoReactivar(libro('Batman',{available_quantity:0})),'sin_stock');
 assert.equal(motivoParaNoReactivar(libro('Batman',{sub_status:['forbidden']})),'moderada_por_ml');
 assert.equal(motivoParaNoReactivar(libro('Batman',{seller_id:440298103})),'otra_cuenta_no_se_toca');
 assert.equal(motivoParaNoReactivar(libro('Batman',{status:'active'})),'no_esta_pausada_active');
 assert.equal(motivoParaNoReactivar(libro('Batman',{category_id:'MLU1166'})),'no_es_libro');
 assert.equal(motivoParaNoReactivar(null),'no_se_pudo_leer');
});

test('como mucho 10 por corrida y nada con el freno puesto',async()=>{
 const ids=Array.from({length:25},(_,i)=>'MLU'+(100+i));const puestos=[];
 const ml={get:async id=>libro('All Star Batman',{id,status:puestos.includes(id)?'active':'paused'}),put:async id=>{puestos.push(id);}};
 const r=await reactivar({ids,ml,real:true});
 assert.equal(r.hechas,MAX_POR_CORRIDA);assert.equal(puestos.length,10);
 const f=await reactivar({ids,ml,real:true,frenoPuesto:async()=>({motivo:'pi'})});
 assert.equal(f.estado,'freno_puesto_no_se_reactiva');
 const sin=[];const v=await reactivar({ids,ml:{get:ml.get,put:async id=>sin.push(id)},real:false});
 assert.equal(sin.length,0);assert.equal(v.hechas,10);
});

test('las listas del 06/12: 66 libros para reactivar y 19 sets para eliminar, sin cruces',async()=>{
 const re=await readList('scripts/vintage-cloud/reactivar-licencias.txt'),el=await readList('scripts/vintage-cloud/eliminar-2026-12-06-sets.txt');
 assert.equal(re.length,66);assert.equal(el.length,19);
 assert.equal(re.filter(id=>el.includes(id)).length,0);
});
