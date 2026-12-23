import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {conLecturasGuardadas,NEGADAS_SEGUIDAS,MAX_GUARDADAS} from '../../scripts/vintage-local/lecturas.mjs';
import {createPublicationMeli} from '../../worker-sync/publication-meli.js';
import {reiniciar,marcarFase,resumen} from '../../scripts/vintage-cloud/medicion.mjs';

const ML='https://api.mercadolibre.com',ISBN='9788467083378';
const armar=responder=>{let ahora=1e12;const salidas=[];const f=conLecturasGuardadas(async(u,o)=>{salidas.push((o?.method??'GET')+' '+u.slice(ML.length));return responder(u,o);},{now:()=>ahora});return {f,salidas,pasar:ms=>{ahora+=ms;}};};

test('lecturas: la ficha y la comisión se piden una vez, y vencen',async t=>{
 reiniciar();t.after(reiniciar);marcarFase('motor');let n=0;
 const {f,salidas,pasar}=armar(()=>new Response(JSON.stringify({n:++n})));
 const busqueda=`${ML}/products/search?site_id=MLU&product_identifier=${ISBN}`;
 const a=await (await f(busqueda)).json(),b=await (await f(busqueda)).json();
 assert.deepEqual(a,b);assert.equal(salidas.length,1);
 await f(ML+'/products/MLU1');await f(ML+'/products/MLU1');await f(ML+'/products/MLU2');assert.equal(salidas.length,3,'otra ficha es otra consulta');
 await f(ML+'/sites/MLU/listing_prices?price=1');pasar(11*60000);
 await f(ML+'/sites/MLU/listing_prices?price=1');assert.equal(salidas.length,4,'la comisión dura una hora');
 await f(busqueda);assert.equal(salidas.length,5,'la ficha se vuelve a pedir a los 10 minutos');
 assert.deepEqual(resumen().evitadas,{publicar_buscar_ficha:1,publicar_leer_ficha:1,publicar_preparar:1});
});

test('lecturas: duplicados, cuenta, publicaciones, altas y errores nunca se guardan',async()=>{
 let estado=200;const {f,salidas}=armar(()=>new Response('{}',{status:estado}));
 const siempre=['/users/2341378249/items/search?sku=AMADO-AR-'+ISBN,'/users/me','/items/MLU9','/products/MLU1/items'];
 for(const r of siempre){await f(ML+r);await f(ML+r);}
 for(let i=0;i<2;i++)await f(ML+'/items',{method:'POST',body:'{}'});
 assert.equal(salidas.length,10);
 for(estado of [429,404,500]){const antes=salidas.length;await f(ML+'/products/MLU7');assert.equal((await f(ML+'/products/MLU7')).status,estado);assert.equal(salidas.length,antes+2);}
});

test('lecturas: las ofertas negadas se dejan de pedir; si alguna se ve, se siguen pidiendo',async()=>{
 const cerrado=armar(()=>new Response('{}',{status:403}));
 for(let i=0;i<10;i++)assert.equal((await cerrado.f(`${ML}/products/MLU${i}/items`)).status,403);
 assert.equal(cerrado.salidas.length,NEGADAS_SEGUIDAS);
 let n=0;const abierto=armar(()=>new Response('{}',{status:n++===0?200:403}));
 for(let i=0;i<10;i++)await abierto.f(`${ML}/products/MLU${i}/items`);
 assert.equal(abierto.salidas.length,10);
});

test('lecturas: el precio a vencer sale igual, y repetirlo no cuesta otra búsqueda',async()=>{
 const responder=u=>/search/.test(u)?new Response(JSON.stringify({results:[{id:'MLU5'}],paging:{total:1}})):/MLU5\/items/.test(u)?new Response('{}',{status:403}):/\/items\/MLU8/.test(u)?new Response(JSON.stringify({id:'MLU8',sale_terms:[{id:'MANUFACTURING_TIME',value_name:'20 días'}]})):new Response(JSON.stringify({id:'MLU5',buy_box_winner:{seller_id:1,price:2500,item_id:'MLU8',currency_id:'UYU'}}));
 const {f,salidas}=armar(responder);
 const api=fetcher=>createPublicationMeli({sellerId:'2341378249',tokenProvider:async()=>'t',fetcher});
 const directo=await api(async(u,o)=>responder(u,o)).competitorPrice({},ISBN),con=api(f);
 for(let i=0;i<2;i++){const r=await con.competitorPrice({},ISBN);assert.equal(r.price,2500);assert.deepEqual([r.price,r.days],[directo.price,directo.days]);}
 assert.equal(salidas.filter(s=>/search/.test(s)).length,1);
});

test('lecturas: el motor las usa sólo con el modo robusto, y la memoria tiene tope',async()=>{
 assert.match(fs.readFileSync(new URL('../../scripts/vintage-local/engine.mjs',import.meta.url),'utf8'),/robusto\?conLecturasGuardadas\(watched\):watched/);
 const {f,salidas}=armar(()=>new Response('{}'));
 for(let i=0;i<=MAX_GUARDADAS;i++)await f(`${ML}/products/MLU${i}`);
 await f(`${ML}/products/MLU0`);assert.equal(salidas.length,MAX_GUARDADAS+2,'la más vieja salió de la memoria');
});
