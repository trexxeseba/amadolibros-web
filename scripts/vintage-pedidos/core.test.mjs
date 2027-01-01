import test from 'node:test';
import assert from 'node:assert/strict';
import {F,SELLER,buildSummary,selectNote,syncSales,noteTarget,unpackNotes,validateOrder,saleTitle,CHANNEL,shouldCancel,CANCELLED,HORA_MS} from './core.mjs';
import {atrasada,clients} from './run.mjs';
const oid='2000000000000001';
const order=()=>({id:oid,seller:{id:SELLER},currency_id:'UYU',status:'paid',date_created:'2026-11-22T16:00:00Z',total_amount:2400,buyer:{first_name:'Test'},order_items:[{item:{id:'MLU0000001',title:'Libro de prueba'},quantity:2,unit_price:1200}],shipping:{id:'1234'},pack_id:'9876'});
function fixture({rows=[],orders=[order()],searchIds=orders.map(o=>o.id),notes=[],postTimeout=false}={}){
 const records=structuredClone(rows),listNotes=structuredClone(notes),writes=[];
 const at={
  list:async()=>structuredClone(records),get:async rid=>structuredClone(records.find(r=>r.id===rid)),
  patch:async(rid,fields)=>{writes.push(['at',fields]);const r=records.find(r=>r.id===rid);Object.assign(r.fields,fields);return structuredClone(r);},
  create:async fields=>{const r={id:'recTest'+(records.length||''),fields:{...fields}};records.push(r);writes.push(['create',fields]);return structuredClone(r);}
 };
 const ml={
  search:async()=>searchIds,
  get:async path=>{
   if(path==='/users/me')return {id:SELLER,site_id:'MLU'};
   if(path.endsWith('/notes'))return [{results:structuredClone(listNotes)}];
   if(path.startsWith('/items/'))return {id:path.split('/').pop().split('?')[0],seller_id:SELLER,domain_id:'MLU-BOOKS',seller_custom_field:'AMADO-AR-9788466657662',attributes:[{id:'GTIN',value_name:'9788466657662'}],sale_terms:[{id:'MANUFACTURING_TIME',value_name:'18 días'}]};
   if(path.startsWith('/shipments/'))return {status:'ready_to_ship',substatus:'printed'};
   const o=orders.find(x=>'/orders/'+x.id===path);if(!o)throw Object.assign(new Error(),{code:'ml_http_404'});return structuredClone(o);
  },
  write:async(method,path,b)=>{
   writes.push([method,path,b]);
   if(method==='POST'){listNotes.push({id:'noteOwned',note:b.note});if(postTimeout)throw Object.assign(new Error(),{code:'ml_transporte'});}
   else listNotes.find(n=>path.endsWith('/'+n.id)).note=b.note;
  }
 };
 return {ml,at,records,listNotes,writes};
}
test('paid sale imports once; rerun does not duplicate notes or records',async()=>{
 const t=fixture();const a=await syncSales({...t,real:true});assert.equal(a.created,1);assert.equal(a.notesWritten,1);
 const b=await syncSales({...t,real:true});assert.equal(b.created,0);assert.equal(b.notesWritten,0);
 assert.equal(t.records.length,1);assert.equal(t.listNotes.length,1);
 assert.equal(t.records[0].fields[F.price],2400);
 assert.equal(t.records[0].fields[F.state],'pago_total');
 assert.equal(t.records[0].fields[F.title],'Libro de prueba (x2) * 9788466657662 * AMADO-AR-9788466657662 * Test');
 assert.equal(t.records[0].fields[F.channel],CHANNEL);
});
test('dry run never mutates either service',async()=>{
 const t=fixture();await syncSales(t);assert.equal(t.writes.length,0);assert.equal(t.records.length,0);
});
test('wrong seller blocks writes',async()=>{
 const o=order();o.seller.id='440298103';const t=fixture({orders:[o]});
 await assert.rejects(syncSales({...t,real:true}),/venta_cuenta_incorrecta/);assert.equal(t.writes.length,0);
});
test('foreign token stops before Airtable',async()=>{
 const t=fixture();t.ml.get=async()=>({id:'440298103',site_id:'MLU'});
 await assert.rejects(syncSales({...t,real:true}),/token_no_es_vintage/);assert.equal(t.writes.length,0);
});
test('cancelled new order is not a paid new order',async()=>{
 const o=order();o.status='cancelled';const t=fixture({orders:[o]});
 await syncSales({...t,real:true});assert.equal(t.records.length,0);
});
test('operator progress and notes survive cancellation update',async()=>{
 const o=order();o.status='cancelled';
 const t=fixture({orders:[o],rows:[{id:'recTest',fields:{[F.id]:oid,[F.state]:'comprado',[F.notes]:'Nota privada',[F.follow]:'Revisar devolución',[F.responsible]:'Gaby'}}]});
 await syncSales({...t,real:true});
 assert.equal(t.records[0].fields[F.state],'comprado');assert.equal(t.records[0].fields[F.notes],'Nota privada');
 assert.equal(t.records[0].fields[F.sale],'cancelled');assert.match(t.listNotes[0].note,/cancelled/);
 assert.doesNotMatch(t.listNotes[0].note,/Nota privada/);
});
test('manual notes are preserved while owned note is added',async()=>{
 const t=fixture({notes:[{id:'manual',note:'Llamar al cliente'}]});
 await syncSales({...t,real:true});assert.equal(t.listNotes[0].note,'Llamar al cliente');assert.equal(t.listNotes.length,2);
});
test('manual edits of owned note are detected, never overwritten',async()=>{
 const t=fixture();await syncSales({...t,real:true});t.listNotes[0].note+=' humano';
 const before=t.writes.length;const s=await syncSales({...t,real:true});assert.equal(s.errors,1);
 assert.equal(t.writes.slice(before).filter(w=>w[0]==='PUT').length,0);
 assert.match(t.records[0].fields[F.sync],/nota_editada_manualmente/);
});
test('POST accepted but timed out is recovered without a duplicate',async()=>{
 const t=fixture({postTimeout:true});const a=await syncSales({...t,real:true});assert.equal(a.errors,1);
 const b=await syncSales({...t,real:true});assert.equal(b.errors,0);assert.equal(t.listNotes.length,1);
});
test('operator change updates the same owned note',async()=>{
 const t=fixture();await syncSales({...t,real:true});t.records[0].fields[F.follow]='Recibido, preparar paquete';
 await syncSales({...t,real:true});assert.equal(t.listNotes.length,1);assert.match(t.listNotes[0].note,/preparar paquete/);
});
test('duplicate Airtable IDs fail before writes',async()=>{
 const t=fixture({rows:[{id:'a',fields:{[F.id]:oid}},{id:'b',fields:{[F.id]:oid}}]});
 await assert.rejects(syncSales({...t,real:true}),/airtable_venta_duplicada/);assert.equal(t.writes.length,0);
});
test('300-character limit, stable summary, and no private internal notes',()=>{
 const f={[F.state]:'comprado',[F.follow]:'á😀'.repeat(500),[F.notes]:'PRIVATE'};
 const s=buildSummary(f,oid);assert.ok([...s].length<=300);assert.equal(s,buildSummary(f,oid));assert.ok(!s.includes('PRIVATE'));
});
test('unrecognized note response fails closed',()=>{
 assert.throws(()=>unpackNotes({unexpected:[]}),/notas_respuesta_invalida/);
 assert.throws(()=>selectNote([{id:'x',note:'[AMADO '+oid+'] manual'}],{},oid),/nota_sin_recibo/);
});
test('pack target is used when present; legacy order otherwise',()=>{
 assert.equal(noteTarget(order()),'/packs/9876/notes');const o=order();delete o.pack_id;assert.equal(noteTarget(o),'/orders/'+oid+'/notes');
});
test('orders still tracked after leaving discovery are refreshed',async()=>{
 const t=fixture({searchIds:[],rows:[{id:'recTest',fields:{[F.id]:oid,[F.state]:'comprado'}}]});
 const s=await syncSales({...t,real:true});assert.equal(s.read,1);assert.equal(s.errors,0);
});
test('unsafe numerical order IDs are rejected',()=>{
 const o=order();o.id=10000000000000000;assert.throws(()=>validateOrder(o,o.id),/id_inseguro/);
});

test('uncertain PUT with desired content is reconciled',()=>{
 const f={[F.id]:oid,[F.state]:'comprado',[F.noteId]:'noteOwned',[F.noteText]:'old', [F.follow]:'Actualizar'};
 assert.equal(selectNote([{id:'noteOwned',note:buildSummary(f,oid)}],f,oid).id,'noteOwned');
});

test('email pack alias resolves to canonical order without a duplicate',async()=>{
 const t=fixture({rows:[{id:'recTest',fields:{[F.id]:'9876',[F.state]:'comprado',[F.notes]:'Preservar'}}]});
 const dry=await syncSales(t);assert.equal(dry.aliases,1);assert.equal(dry.created,0);assert.equal(t.writes.length,0);
 const real=await syncSales({...t,real:true});assert.equal(real.aliases,1);assert.equal(real.errors,0);
 assert.equal(t.records.length,1);assert.equal(t.records[0].fields[F.id],oid);
 assert.equal(t.records[0].fields[F.state],'comprado');assert.equal(t.records[0].fields[F.notes],'Preservar');
});
test('ambiguous email pack fails before any mutation',async()=>{
 const second={...order(),id:'2000000000000002'};
 const t=fixture({orders:[order(),second],rows:[{id:'recTest',fields:{[F.id]:'9876'}}]});
 await assert.rejects(syncSales({...t,real:true}),/pack_email_con_varias_ordenes_revisar/);assert.equal(t.writes.length,0);
});

test('stock books and non-books do not create orders or notes',async()=>{
 for(const [domain,terms,counter] of [['MLU-BOOKS',[],'skippedStock'],['MLU-BRACELETS',[{id:'MANUFACTURING_TIME',value_name:'18 días'}],'skippedNotBook']]){
  const t=fixture(),get=t.ml.get;
  t.ml.get=async p=>p.startsWith('/items/')?{id:p.split('/').pop().split('?')[0],seller_id:SELLER,domain_id:domain,sale_terms:terms}:get(p);
  const s=await syncSales({...t,real:true});assert.equal(s[counter],1);assert.equal(t.writes.length,0);
 }
});
test('unknown item identity fails before writes',async()=>{
 const t=fixture(),get=t.ml.get;t.ml.get=async p=>p.startsWith('/items/')?{id:p.split('/').pop().split('?')[0],seller_id:'other'}:get(p);
 const s=await syncSales({...t,real:true});assert.equal(s.errors,1);assert.equal(t.writes.length,0);
});
test('historical delivered orders are not reopened as pending',async()=>{
 const t=fixture(),get=t.ml.get;t.ml.get=async p=>p.startsWith('/shipments/')?{status:'delivered'}:get(p);
 await syncSales({...t,real:true});assert.equal(t.records[0].fields[F.state],'entregado');
 assert.equal(t.records[0].fields[F.category],undefined); // 'Por encargo' ya no existe en Airtable
});
test('delayed note visibility retries reads without another POST',async()=>{
 const t=fixture(),get=t.ml.get;let hidden=2,waits=0;
 t.ml.get=async p=>{if(p.endsWith('/notes')&&t.listNotes.length&&hidden-->0)return [];return get(p);};
 const s=await syncSales({...t,real:true,wait:async()=>{waits++;}});
 assert.equal(s.errors,0);assert.equal(waits,2);assert.equal(t.writes.filter(w=>w[0]==='POST').length,1);
});

test('la fila nace completa en una sola escritura',async()=>{
 const t=fixture();delete t.ml.write;await syncSales({...t,real:true});
 const alta=t.writes.find(w=>w[0]==='create')[1];
 for(const k of [F.id,F.title,F.date,F.state,F.price,F.channel,F.detail,F.buyer])assert.ok(alta[k],k);
});
test('el título viejo se completa y el que tocó una persona se respeta',async()=>{
 const base={[F.id]:oid,[F.state]:'comprado',[F.price]:2400,[F.date]:'2026-11-22T16:00:00Z'};
 const viejo=fixture({rows:[{id:'recTest',fields:{...base,[F.title]:'Libro de prueba × 2.'}}]});
 const s=await syncSales({...viejo,real:true});assert.equal(s.repaired,1);
 assert.match(viejo.records[0].fields[F.title],/ \* 9788466657662 \* AMADO-AR-9788466657662 \* Test$/);
 assert.equal(viejo.records[0].fields[F.state],'comprado');
 const humano=fixture({rows:[{id:'recTest',fields:{...base,[F.title]:'Nota de Gaby'}}]});
 await syncSales({...humano,real:true});assert.equal(humano.records[0].fields[F.title],'Nota de Gaby');
});
test('una fila con una consulta adentro nunca se rellena',async()=>{
 const t=fixture({rows:[{id:'recTest',fields:{[F.id]:oid,[F.title]:'El gran libro del ron',[F.message]:'Hola, tienen el libro?'}}]});
 await syncSales({...t,real:true});
 assert.equal(t.records[0].fields[F.title],'El gran libro del ron');
 for(const k of [F.date,F.state,F.price])assert.equal(t.records[0].fields[k],undefined);
});
test('sin cambios no se vuelven a escribir los datos de la venta',async()=>{
 const t=fixture();delete t.ml.write;await syncSales({...t,real:true});const n=t.writes.length;
 await syncSales({...t,real:true});
 for(const [,f] of t.writes.slice(n))assert.ok(!(F.title in f)&&!(F.state in f)&&!(F.sale in f));
});
test('sin ISBN ni SKU el título lo dice y mantiene las posiciones',()=>{
 const o=order();assert.equal(saleTitle(o,new Map([['MLU0000001',{}]])),'Libro de prueba (x2) * sin ISBN * sin SKU * Test');
});

test('una venta cancelada pasa sola a CANCELADO si nadie compró el libro',()=>{
 const o={status:'cancelled'},base={[F.state]:'pago_total'};
 assert.equal(shouldCancel(base,o),true);
 assert.equal(shouldCancel(base,{status:'paid'}),false);
 assert.equal(shouldCancel({[F.state]:'comprado'},o),false);
 assert.equal(shouldCancel({...base,'Pedido en':'SBS'},o),false);
 assert.equal(shouldCancel({...base,'Fecha compra':'2026-12-16'},o),false);
});

test('la cancelación llega a la planilla en la corrida real',async()=>{
 const t=fixture();delete t.ml.write;await syncSales({...t,real:true});
 const get=t.ml.get;t.ml.get=async p=>{const r=await get(p);return /^\/orders\/\d+$/.test(p)?{...r,status:'cancelled'}:r;};
 const s=await syncSales({...t,real:true});
 assert.equal(s.cancelled,1);assert.equal(t.records[0].fields[F.state],CANCELLED);
});

// ───── Pedir poco a Mercado Libre ─────
const AHORA=Date.parse('2026-12-31T13:22:00Z'),iso=h=>new Date(AHORA-h*HORA_MS).toISOString();
const fila=(n,extra={})=>({id:'rec'+n,fields:{[F.id]:String(3000+n),[F.title]:'T',[F.date]:iso(500),[F.state]:'comprado',[F.price]:10,[F.sale]:'paid',[F.shipping]:'delivered',[F.sync]:'Solo lectura ML',[F.synced]:iso(n/10+1),...extra}});
const resumen=(n,extra={})=>({id:String(3000+n),status:'paid',date:iso(500),pack:null,shipping:String(7000+n),...extra});
// Cuenta cada pedido. envio(id) contesta el estado del envío; corte=n: a partir del pedido n, Mercado Libre contesta 429.
function cuenta({rows,ventas,envio=()=>({status:'delivered'}),corte=Infinity,notas}){
 const pedidos=[],base=fixture({rows,orders:ventas.map(v=>({...order(),id:v.id,status:v.status,date_created:v.date,pack_id:null,shipping:{id:v.shipping}}))});
 const get=base.ml.get;delete base.ml.write;
 const pedir=(p,f)=>{pedidos.push(p);if(pedidos.length>corte)throw Object.assign(new Error(),{code:'ml_http_429'});return f();};
 base.ml.get=async p=>pedir(p,()=>p.startsWith('/shipments/')?envio(p.split('/').pop()):p.endsWith('/notes')&&notas?notas(p):get(p));
 base.ml.search=async()=>pedir('/orders/search',()=>structuredClone(ventas));
 return {...base,pedidos,correr:(extra={})=>syncSales({...base,real:true,now:()=>new Date(AHORA).toISOString(),...extra})};
}
test('con todo al día casi no pide: 60 ventas cerradas y 10 en camino',async()=>{
 const rows=[...Array(70).keys()].map(n=>fila(n,n<10?{[F.shipping]:'shipped',[F.synced]:iso(1)}:{}));
 const t=cuenta({rows,ventas:rows.map((_,n)=>resumen(n)),envio:x=>({status:Number(x)<7010?'shipped':'delivered'})});
 const s=await t.correr();assert.equal(s.errors,0);assert.equal(s.unchanged,10);assert.equal(s.salteadas,57);
 assert.ok(t.pedidos.length<=25,String(t.pedidos.length));// antes: más de 200
});
test('todas las cerradas se vuelven a mirar en menos de un día',async()=>{
 const rows=[...Array(63).keys()].map(n=>fila(n)),t=cuenta({rows,ventas:rows.map((_,n)=>resumen(n))});
 for(let h=1;h<=21;h++)await t.correr({now:()=>new Date(AHORA+h*HORA_MS).toISOString()});
 assert.ok(t.records.every(r=>Date.parse(r.fields[F.synced])>AHORA));
});
test('una venta nueva entra en la misma corrida y va primero',async()=>{
 const rows=[fila(1,{[F.sync]:'Error: x'})],t=cuenta({rows,ventas:[resumen(1),resumen(2,{date:iso(1)})]});
 const s=await t.correr();assert.equal(s.created,1);assert.equal(t.pedidos.filter(p=>/^.orders.\d+$/.test(p))[0],'/orders/3002');
});
test('un cambio se nota en la misma corrida: cancelación, envío o error anterior',async()=>{
 const cancelada=cuenta({rows:[fila(1,{[F.state]:'pago_total'})],ventas:[resumen(1,{status:'cancelled'})]});
 assert.equal((await cancelada.correr()).cancelled,1);assert.equal(cancelada.records[0].fields[F.state],CANCELLED);
 const entregada=cuenta({rows:[fila(1,{[F.shipping]:'shipped'})],ventas:[resumen(1)]});
 await entregada.correr();assert.equal(entregada.records[0].fields[F.shipping],'delivered');
 const error=cuenta({rows:[...Array(30).keys()].map(n=>fila(n,n===1?{[F.sync]:'Solo lectura ML: lectura parcial'}:{})),ventas:[...Array(30).keys()].map(n=>resumen(n))});
 await error.correr();assert.equal(error.records[1].fields[F.sync],'Solo lectura ML');
});
test('las de stock viejas se miran una vez por día, y todas',async()=>{
 const ventas=[...Array(48).keys()].map(n=>resumen(n)),vistas=new Set();
 for(let h=0;h<24;h++){
  const t=cuenta({rows:[],ventas}),get=t.ml.get;t.ml.get=async p=>p.startsWith('/items/')?{id:'MLU0000001',seller_id:SELLER,domain_id:'MLU-BOOKS'}:get(p);
  const s=await t.correr({now:()=>new Date(AHORA+h*HORA_MS).toISOString()});assert.equal(s.skippedStock,2);
  for(const p of t.pedidos)if(/^.orders.\d+$/.test(p))vistas.add(p);
 }
 assert.equal(vistas.size,48);
});
test('si Mercado Libre pide parar, no insiste ni una vez más, no marca errores y la próxima corrida retoma',async()=>{
 const rows=[...Array(8).keys()].map(n=>fila(n,{[F.sync]:'Error: x'})),ventas=rows.map((_,n)=>resumen(n));
 for(const corte of [0,1,4,9]){
  const t=cuenta({rows,ventas,corte}),s=await t.correr();
  assert.equal(t.pedidos.length,corte+1,'el rechazado es el último');assert.equal(s.pausa,true);assert.equal(s.errors,0);
  assert.ok(!t.writes.some(([,f])=>/429/.test(f[F.sync]||'')));
 }
 const t=cuenta({rows,ventas,corte:9});await t.correr();
 const d=cuenta({rows:t.records,ventas}),s=await d.correr();assert.equal(s.pausa,false);assert.ok(d.records.every(r=>r.fields[F.sync]==='Solo lectura ML'));
});
test('también frena si el rechazo llega leyendo notas; otra falla de notas dice su código',async()=>{
 const falla=code=>()=>{throw Object.assign(new Error(),{code});},rows=[fila(1,{[F.sync]:'Error: x'})],ventas=[resumen(1)];
 const p=cuenta({rows,ventas,notas:falla('ml_http_429')}),s=await p.correr();assert.deepEqual([s.pausa,s.errors],[true,0]);
 const dicho=[],o=cuenta({rows,ventas,notas:falla('ml_http_500')});o.ml.reportError=c=>dicho.push(c);
 assert.equal((await o.correr()).errors,1);assert.deepEqual(dicho,['notas_ml_http_500']);
});
test('pasado el tiempo cierra bien y deja el resto para la próxima',async()=>{
 const rows=[...Array(5).keys()].map(n=>fila(n,{[F.sync]:'Error: x'})),t=cuenta({rows,ventas:rows.map((_,n)=>resumen(n))});
 let r=0;const s=await t.correr({reloj:()=>r+=60000,tiempoMs:150000});assert.equal(s.errors,0);assert.equal(s.postergadas,3);
});
test('posponer no es falla; seis horas sin leer ninguna venta, sí',()=>{
 const a=(x)=>atrasada({pausa:false,postergadas:0,ultima:iso(2),...x},AHORA);
 assert.equal(a({pausa:true}),false);assert.equal(a({postergadas:3}),false);assert.equal(a({ultima:iso(50)}),false);
 assert.equal(a({pausa:true,ultima:iso(7)}),true);assert.equal(a({postergadas:1,ultima:null}),true);
});
test('la búsqueda usa lo que ya contestó Mercado Libre y rechaza otra cuenta',async()=>{
 const con=seller=>clients({env:{AIRTABLE_TOKEN:'x'},tokenSource:{getToken:async()=>'x'},fetcher:async()=>new Response(JSON.stringify({results:[{id:1,status:'paid',date_created:'d',pack_id:null,shipping:{id:9},seller:{id:seller}},{id:2,status:'paid',date_created:'d',seller:{id:seller}}],paging:{total:2}}))}).ml.search('2026-11-09T03:00:00.000Z');
 assert.deepEqual(await con(Number(SELLER)),[{id:'1',status:'paid',date:'d',pack:null,shipping:9},{id:'2',status:'paid',date:'d',pack:undefined,shipping:undefined}]);
 await assert.rejects(con(1),/venta_cuenta_incorrecta/);
});
