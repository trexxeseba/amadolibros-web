import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {correr,skuNuevo,publicadasSbs} from '../../scripts/vintage-cloud/sku-viejas.mjs';
const E='9788400000001',V=2341378249;
const mundo=(items,{put}={})=>{
 const db=new DatabaseSync(':memory:'),puts=[];
 const ml={async get(u){if(u.startsWith('/users/me'))return {id:V,nickname:'x'};const ids=new URLSearchParams(u.split('?')[1]).get('ids').split(',');return ids.filter(i=>items[i]).map(i=>({status_code:200,body:structuredClone(items[i]),code:200}));},
  async put(u,b){puts.push([u,b]);const id=u.split('/').pop();if(put)put(items[id],b);else items[id].seller_custom_field=b.seller_custom_field;}};
 const query=async(s,p=[])=>/^\s*(SELECT)/.test(s)?db.prepare(s).all(...p):(db.prepare(s).run(...p),[]);
 return {puts,items,correr:(publicadas,x={})=>correr({publicadas,ml,query,real:true,pausa:async()=>{},log:()=>{},...x})};
};
const item=(id,sku,x={})=>({id,seller_id:V,status:'active',title:'T',price:100,available_quantity:1,seller_custom_field:sku,attributes:[],...x});

test('cada publicación vieja recibe el código que le toca',()=>{
 assert.equal(skuNuevo('ARNOIA-'+E,{fuente:'arnoia',ean:E}),'NOYHA-'+E);
 assert.equal(skuNuevo('HERMES-MLU5',{fuente:'celesa',ean:E}),'NOYHA-'+E);
 assert.equal(skuNuevo('HERMES-MLU5',{fuente:'librerias',ean:E}),'XNZTRYC-'+E);
 for(const fuente of ['glic','neimod','hermes',undefined])assert.equal(skuNuevo('HERMES-MLU5',{fuente}),'VJRO-MLU5');
 for(const s of ['NOYHA-'+E,'AMADO-AR-'+E,'VZV-'+E,null])assert.equal(skuNuevo(s,{fuente:'arnoia',ean:E}),null);
});
test('cambia solo el SKU, saltea cerradas y en revisión, y no repite lo hecho',async()=>{
 const m=mundo({MLU1:item('MLU1','ARNOIA-'+E),MLU2:item('MLU2','HERMES-MLU9',{status:'closed'}),MLU3:item('MLU3','HERMES-MLU9',{status:'under_review'}),MLU4:item('MLU4','HERMES-MLU9')});
 const p={a:{item_id:'MLU1',fuente:'arnoia',ean:E},b:{item_id:'MLU2',fuente:'glic'},c:{item_id:'MLU3',fuente:'glic'},d:{item_id:'MLU4',fuente:'glic'},e:{sin_catalogo:true}};
 assert.equal((await m.correr(p,{real:false})).resultado.se_cambiaria,2);assert.equal(m.puts.length,0);
 const r=await m.correr(p);
 assert.deepEqual(m.puts,[['/items/MLU1',{seller_custom_field:'NOYHA-'+E}],['/items/MLU4',{seller_custom_field:'VJRO-MLU9'}]]);
 assert.deepEqual(r.resultado,{cerrada:1,en_revision:1,cambiada:2});
 assert.equal((await m.correr(p)).pendientes,1);assert.equal(m.puts.length,2);
});
test('se frena si a tres les cambia otra cosa, o si Mercado Libre niega o pide esperar',async()=>{
 const muchas=Object.fromEntries(Array.from({length:45},(_,i)=>['MLU'+(i+1),item('MLU'+(i+1),'HERMES-MLU9')])),p=Object.fromEntries(Object.keys(muchas).map(k=>[k,{item_id:k,fuente:'glic'}]));
 const a=mundo(structuredClone(muchas),{put:(i,b)=>{i.seller_custom_field=b.seller_custom_field;i.price=1;}});
 assert.equal((await a.correr(p)).corte,'publicaciones_con_diferencias');assert.equal(a.puts.length,20);
 for(const s of [403,429]){const b=mundo(structuredClone(muchas),{put:()=>{throw Object.assign(new Error('x'),{code:'ml_http_'+s,status:s});}});assert.ok((await b.correr(p)).corte);assert.equal(b.puts.length,1);}
 const c=mundo(structuredClone(muchas));await c.correr(p,{max:10});assert.equal(c.puts.length,10);
});

test('SBS: AMADO-AR- pasa a VZV- solo si el ISBN es el del recibo',async()=>{
 assert.equal(skuNuevo('AMADO-AR-'+E,{fuente:'sbs',ean:E}),'VZV-'+E);
 for(const s of ['AMADO-AR-9780000000000','VZV-'+E,'HERMES-MLU1',null])assert.equal(skuNuevo(s,{fuente:'sbs',ean:E}),null);
 assert.equal(skuNuevo('AMADO-AR-'+E,{fuente:'glic'}),null);
 const pedidas=[],hoja=Array.from({length:5000},(_,i)=>({item_id:'MLU'+i,isbn:E}));
 const r=await publicadasSbs(async(q,p)=>{pedidas.push(p[1]);return pedidas.length===1?hoja:[{item_id:'MLU9',isbn:E}];});
 assert.equal(r.length,5001);assert.deepEqual(pedidas,['','MLU4999']);assert.deepEqual(r.at(-1),{item_id:'MLU9',ean:E,fuente:'sbs'});
 const m=mundo({MLU1:item('MLU1','AMADO-AR-'+E,{attributes:[{id:'SELLER_SKU',value_name:'AMADO-AR-'+E}]})});
 await m.correr([{item_id:'MLU1',fuente:'sbs',ean:E}]);
 assert.deepEqual(m.puts[0][1],{seller_custom_field:'VZV-'+E,attributes:[{id:'SELLER_SKU',value_name:'VZV-'+E}]});
});
