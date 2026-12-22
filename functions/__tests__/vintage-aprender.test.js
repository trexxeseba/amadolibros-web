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
