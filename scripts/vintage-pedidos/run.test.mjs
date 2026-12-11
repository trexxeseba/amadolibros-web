import test from 'node:test';
import assert from 'node:assert/strict';
import {clients} from './run.mjs';
import {F} from './core.mjs';

// Airtable de mentira: rechaza con 422 toda fila que traiga Categoría, como pasa
// cuando alguien renombra la opción de la lista.
function airtableFalso({rechazaCategoria}){
 const llamadas=[];
 const fetcher=async(url,options)=>{
  const body=options.body?JSON.parse(options.body):null;
  llamadas.push({method:options.method,url,body});
  if(body?.performUpsert)return new Response(JSON.stringify({records:[{id:'recAAAAAAAAAAAAAA',fields:{[F.id]:'123'}}],createdRecords:['recAAAAAAAAAAAAAA']}),{status:200});
  if(rechazaCategoria&&body?.fields&&F.category in body.fields)return new Response('{}',{status:422});
  return new Response(JSON.stringify({id:'recAAAAAAAAAAAAAA',fields:body.fields}),{status:200});
 };
 return {fetcher,llamadas};
}
const campos={[F.id]:'123',[F.category]:'Por encargo',[F.detail]:'Mercado Libre | AMADO_VINTAGE | Venta 123',[F.title]:'Libro × 1'};
const opciones=fetcher=>({env:{AIRTABLE_TOKEN:'x'},fetcher,tokenSource:{getToken:async()=>'t'}});

test('si Airtable rechaza la categoría, la venta se carga igual sin ella',async()=>{
 const {fetcher,llamadas}=airtableFalso({rechazaCategoria:true});
 const fila=await clients(opciones(fetcher)).at.upsert(campos);
 assert.equal(fila.fields[F.detail],campos[F.detail]);
 assert.equal(F.category in fila.fields,false);
 assert.equal(llamadas.length,3);
});
test('si la categoría existe, se escribe en un solo intento',async()=>{
 const {fetcher,llamadas}=airtableFalso({rechazaCategoria:false});
 const fila=await clients(opciones(fetcher)).at.upsert(campos);
 assert.equal(fila.fields[F.category],'Por encargo');
 assert.equal(llamadas.length,2);
});
