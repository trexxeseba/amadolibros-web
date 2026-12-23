import test from 'node:test';
import assert from 'node:assert/strict';
import {aprender,motivoAprendido,run} from '../../scripts/vintage-cloud/aprender.mjs';

test('aprende de las infracciones de la campaña: bloquea el ISBN una vez y deja las de propiedad intelectual al vigía',()=>{
 const recibos=new Map([['MLU1','9780000000001'],['MLU2','9780000000002'],['MLU3','9780000000003']]);
 const filas=[{item_id:'MLU1',subgroup:'DUPLIS',ip:0},{item_id:'MLU1',subgroup:'FOTOS',ip:0},{item_id:'MLU2',subgroup:'PI_FAKES',ip:1},{item_id:'MLU3',subgroup:'CATALOG',ip:0},{item_id:'MLU9',subgroup:'FOTOS',ip:0},{item_id:null,subgroup:'X',ip:0}];
 const {nuevas,resumen}=aprender(filas,recibos,new Set(['MLU3']));
 assert.deepEqual(nuevas,[{item_id:'MLU1',isbn:'9780000000001',motivo:'aprendido_duplis'}]);
 assert.equal(resumen.sin_recibo,1);assert.equal(resumen.ya_bloqueadas,1);assert.equal(resumen.de_la_campaña,3);
 assert.equal(motivoAprendido(''),null);
});

test('sin --real solo cuenta; con --real escribe los bloqueos',async()=>{
 const escritos=[];
 const query=async(sql,params=[])=>{
  if(/FROM ml_vintage_cloud_infractions_seen/.test(sql))return [{item_id:'MLU1',subgroup:'DUPLIS',ip:0}];
  if(/FROM ml_vintage_pub_receipts/.test(sql))return [{item_id:'MLU1',isbn:'9780000000001'}];
  if(/pragma_table_info/.test(sql))return [{name:'catalog_id'}];
  if(/^INSERT INTO ml_vintage_cloud_ip_blocked/.test(sql)){escritos.push(params);return [];}
  return [];
 };
 const a=await run({query,real:false,log(){}});assert.equal(a.isbn_nuevos_bloqueados,1);assert.equal(escritos.length,0);
 const b=await run({query,real:true,log(){}});assert.equal(b.aprender,'aplicado');assert.equal(escritos.length,1);assert.equal(escritos[0][2],'aprendido_duplis');
});

test('aprende también de lo publicado por Hermes, Celesa y Arnoia, y mide las duplicadas entre fuentes (23/12/2026)',async()=>{
 const {leerHermes}=await import('../../scripts/vintage-cloud/aprender.mjs');
 const hermes=leerHermes({'arnoia:9780000000007':{item_id:'MLU7',fuente:'arnoia'},'MLU555':{item_id:'MLU8',fuente:'celesa'},'celesa:9780000000001':{item_id:'MLU10',ean:'9780000000001',fuente:'celesa'},'x':{omitido:'y'}});
 assert.equal(hermes.size,3);
 const recibos=new Map([['MLU1','9780000000001']]);
 const filas=[{item_id:'MLU7',subgroup:'FOTOS',ip:0},{item_id:'MLU8',subgroup:'CATALOG',ip:0},{item_id:'MLU10',subgroup:'DUPLIS',ip:0},{item_id:'MLU99',subgroup:'FOTOS',ip:0}];
 const {nuevas,resumen}=aprender(filas,recibos,new Set(),hermes);
 assert.deepEqual(nuevas,[{item_id:'MLU7',isbn:'9780000000007',motivo:'aprendido_fotos'},{item_id:'MLU8',isbn:null,motivo:'aprendido_catalog',catalog_id:'MLU555'},{item_id:'MLU10',isbn:'9780000000001',motivo:'aprendido_duplis'}]);
 assert.deepEqual(resumen.por_fuente,{arnoia:1,celesa:2});assert.equal(resumen.sin_recibo,1);
 assert.equal(resumen.duplicadas.mismo_libro_en_sbs_y_otra_fuente,1);
});

test('ranking por editorial: alerta por tasa y no por total (23/12/2026)',async()=>{
 const {ranking,claveEditorial}=await import('../../scripts/vintage-cloud/editoriales-infracciones.mjs');
 const inf=[...Array(5).fill({editorial:'Chica Ed.',subgroup:'FOTOS'}),...Array(5).fill({editorial:'GRANDE',subgroup:'CATALOG'}),{editorial:'Una',subgroup:'DP'}];
 const r=ranking(inf,new Map([[claveEditorial('chica ed'),15],['grande',2000],['una',0]]));
 assert.equal(r[0].editorial,'Chica Ed.');assert.equal(r[0].alerta,true);assert.equal(r[0].tasa,0.25);
 assert.equal(r.find(x=>x.editorial==='GRANDE').alerta,false);assert.equal(r.find(x=>x.editorial==='Una').alerta,false);
});
