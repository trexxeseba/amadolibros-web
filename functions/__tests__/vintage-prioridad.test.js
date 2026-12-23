// La subida de libros a Amado Vintage va siempre primero y Precio Ganador le cede el turno (Seba, 23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {tomarCandado,soltarCandado,anotarInicio,anotarFin} from '../../scripts/vintage-cloud/corridas.mjs';
import {crearRitmo,conRitmo,TABLA as RITMO} from '../../scripts/vintage-cloud/ritmo.mjs';
import {evaluar,vigilar} from '../../scripts/vintage-cloud/vigilancia.mjs';
import * as turno from '../../precio-ganador/src/turno.mjs';
import {correrTanda,memoriaInicial,porQueNoVale,LISTA_MAX} from '../../precio-ganador/src/chico.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {contarChoques,leerPrecios,lineasPrecios} from '../../scripts/partes/vintage-precios.mjs';

const H=3600000,MIN=60000,SELLER='2341378249',T0=Date.parse('2026-12-24T18:07:00Z'); // 15:07 de Montevideo
async function base(t){
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const query=async(sql,params=[])=>/^\s*SELECT|RETURNING/i.test(sql)?(await db.prepare(sql).bind(...params).all()).results:(await db.prepare(sql).bind(...params).run(),[]);
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await turno.esquema(query);await query(`INSERT OR IGNORE INTO ${RITMO}(id) VALUES(1)`);
 return query;
}
const publicar=(query,id,at)=>query('INSERT INTO ml_vintage_pub_receipts VALUES(?,?,?,?,?,?,?)',[SELLER,id,'published',id,'r',at,at]);
const error=status=>Object.assign(new Error('http_'+status),{code:'http_'+status,status});

// Mercado Libre simulado. Cada libro: precio propio 2000, el que gana (a demanda) en `gana`.
function mundo(query,libros,{ahora=T0,antes=()=>{},vendidos=1,visitas=0}={}){
 const items=new Map(libros.map(l=>[l.id,{id:l.id,title:l.id,price:l.precio??2000,currency_id:'UYU',status:'active',catalog_listing:true,catalog_product_id:'P'+l.id,available_quantity:1,sold_quantity:l.vendidos??vendidos,seller_custom_field:'AMADO-AR-'+l.id,gana:l.gana??1900,estado:l.estado??'competing'}]));
 const m={items,puts:[],leidos:[],reloj:ahora,estado:{publicaciones:{},actualizado:new Date(ahora-24*H).toISOString()},mem:memoriaInicial(null,libros.map(l=>l.id)),guardados:0};
 const stats={llamadas:0,porStatus:{}};
 const pasar=async(path,body)=>{
  const e=await antes({path,body,n:stats.llamadas+1,m});
  stats.llamadas++;m.reloj+=500;
  if(e){stats.porStatus[e.status]=(stats.porStatus[e.status]??0)+1;throw e;}
 };
 m.ml={stats,
  async get(path){
   await pasar(path);
   if(path.startsWith('/items/bulk')){const ids=path.match(/ids=([^&]+)/)[1].split(',');m.leidos.push(...ids);return ids.filter(i=>items.has(i)).map(i=>({status_code:200,body:{...items.get(i)}}));}
   const id=path.match(/items\/([^/?]+)/)?.[1],it=items.get(id);
   if(path.includes('price_to_win'))return {status:it.estado==='competing'&&it.price<it.gana?'winning':it.estado,price_to_win:it.gana,winner:{item_id:'R'+id}};
   if(path.startsWith('/products/'))return {results:[{item_id:'R'+path.match(/products\/P([^/]+)/)[1],seller_id:9,price:1900}],paging:{total:1}};
   if(path.startsWith('/users/'))return {nickname:'OTRO'};
   if(path.includes('shipping_options'))return {options:[{estimated_delivery_time:{schedule:240,handling:240,shipping:24,type:'known',date:new Date(m.reloj+20*24*H).toISOString()}}]};
   if(path.includes('seller-promotions'))return [];
   if(path.includes('/visits/'))return {total_visits:visitas};
   throw error(404);
  },
  async put(path,body){await pasar(path,body);const id=path.slice(7);m.puts.push([id,body.price]);items.get(id).price=body.price;return {price:body.price};}};
 m.cotizar=()=>({sobre_costo:()=>30});
 m.correr=(extra={})=>correrTanda({ml:m.ml,query,estado:m.estado,guardarEstado:()=>{m.guardados++;m.estado.actualizado=new Date(m.reloj).toISOString();},mem:m.mem,guardarMem:()=>{},cotizar:m.cotizar,real:true,tanda:'t1',reloj:()=>m.reloj,inicio:m.reloj,sleep:async()=>{},...extra});
 return m;
}
const libros=n=>Array.from({length:n},(_,i)=>({id:'MLU'+(100+i)}));

test('la tanda normal: baja con las reglas de siempre, guarda el precio original y anota el cambio en D1',async t=>{
 const query=await base(t),m=mundo(query,libros(2)),r=await m.correr();
 assert.equal(r.estado,'terminada');assert.deepEqual(m.puts,[['MLU100',1881],['MLU101',1881]]); // 99 % de 1900
 assert.equal(m.estado.publicaciones.MLU100.precio_original,2000);assert.equal(m.estado.publicaciones.MLU100.precio_aplicado,1881);assert.equal(m.estado.publicaciones.MLU100.pendiente,undefined);
 assert.deepEqual((await query(`SELECT estado FROM ${turno.CAMBIOS}`)).map(x=>x.estado),['aplicado','aplicado']);
 // En prueba no se manda nada.
 const p=mundo(query,libros(2));assert.equal((await p.correr({real:false})).bajas,2);assert.equal(p.puts.length,0);assert.equal(p.guardados,0);
});

test('1. la subida llega con Precio Ganador corriendo: termina ese libro, guarda por dónde iba y suelta; después sigue ahí',async t=>{
 const query=await base(t);let llego=false;
 const m=mundo(query,libros(5),{antes:async({m})=>{if(!llego&&m.puts.length===1){llego=true;assert.equal(await tomarCandado(query,'subida',m.reloj),true,'la subida nunca espera');}}});
 const r=await m.correr();
 assert.equal(r.estado,'subida');assert.deepEqual(m.puts.map(p=>p[0]),['MLU100']);assert.equal(m.mem.pos_lista,1);
 assert.equal(m.estado.publicaciones.MLU100.pendiente,undefined,'el libro que tenía en la mano quedó terminado');
 // Mientras la subida tenga el candado no arranca; cuando lo suelta, sigue desde el segundo.
 assert.equal((await m.correr()).revisados,0);assert.equal(await turno.motivoParaSoltar(query,m.reloj),'subida');
 await soltarCandado(query,'subida');assert.equal((await m.correr()).estado,'terminada');
 assert.deepEqual(m.puts.map(p=>p[0]),['MLU100','MLU101','MLU102','MLU103','MLU104']);
});

test('2. "demasiados pedidos": corta la tanda al primero, no insiste, y ese libro se vuelve a mirar',async t=>{
 const query=await base(t);let una=true;
 const m=mundo(query,libros(4),{antes:({path})=>{if(una&&path.includes('MLU101/price_to_win')){una=false;return error(429);}}});
 const r=await m.correr();assert.equal(r.estado,'demasiados_pedidos');assert.equal(m.mem.pos_lista,1);
 const llamadas=m.ml.stats.llamadas;assert.ok(m.ml.stats.porStatus[429]===1&&llamadas<15);
 // El cliente real tampoco reintenta, y la pausa puesta por otro corta sin mandar nada a Mercado Libre.
 let enviados=0;const ritmo=crearRitmo({query,tipo:'precio',now:()=>m.reloj,sleep:async()=>{}});
 const falso=conRitmo(async()=>{enviados++;return new Response('{}',{status:429});},ritmo);
 const ml=crearCliente({getToken:async()=>'t',invalidate(){}},{fetcher:falso,concurrencia:1,intentos:1,sleep:async()=>{}});
 await assert.rejects(ml.get('/x'),/http_429/);assert.equal(enviados,1);
 await assert.rejects(ml.get('/x'),/http_429/);assert.equal(enviados,1,'con la pausa puesta no se pide');
 assert.equal(await turno.motivoParaSoltar(query,m.reloj),'demasiados_pedidos');
});

test('Precio Ganador va por turnos aunque la subida no esté corriendo',async t=>{
 const query=await base(t);let reloj=T0;const ritmo=crearRitmo({query,tipo:'precio',now:()=>reloj,sleep:async ms=>{reloj+=ms;}});
 for(let i=0;i<20;i++)assert.equal(await ritmo.turno(),0);
 assert.ok(reloj-T0>=9000,'20 consultas a 2 por segundo');
});

test('3. la corrida que se alarga: corta a los 9 minutos o a las 1.200 consultas y sigue en la próxima',async t=>{
 const query=await base(t);
 const m=mundo(query,libros(100),{antes:({m})=>{m.reloj+=5000;}});
 const r=await m.correr(),paso=m.reloj-T0;assert.equal(r.estado,'tiempo');assert.ok(paso>=turno.MAX_MS&&paso<turno.MAX_MS+MIN);
 const donde=m.mem.pos_lista;assert.ok(donde>0&&donde<100);
 m.leidos.length=0;await m.correr();assert.equal(m.leidos[0],m.mem.lista[donde]);
 const c=mundo(query,libros(100)),x=await c.correr({maxConsultas:60});assert.equal(x.estado,'consultas');assert.ok(c.ml.stats.llamadas<75);
 const wf=await fs.readFile(new URL('../../.github/workflows/precio-ganador-vintage.yml',import.meta.url),'utf8');
 assert.match(wf,/timeout -k 20 720 node precio-ganador\/src\/chico\.mjs/);assert.ok(turno.TURNO_MS>740000,'el turno no vence antes que el corte');
});

test('4. corte a mitad de tanda: el precio original no se pierde y el cambio a medias se resuelve solo',async t=>{
 const query=await base(t);let caer=true;
 const m=mundo(query,libros(3),{antes:({path,m})=>{if(caer&&m.puts.length===2&&path.includes('bulk')){caer=false;throw Object.assign(new Error('corte'),{fatal:true});}}});
 m.correrRoto=m.correr;const seguro=JSON.parse(JSON.stringify(m.estado));
 // La relectura después del segundo cambio se corta: ese queda pendiente; y se pierde todo lo que no llegó al repositorio.
 await m.correrRoto();
 const e=seguro;assert.deepEqual(e.publicaciones,{});
 assert.equal(await turno.recuperar(query,e)>=2,true);
 assert.equal(e.publicaciones.MLU100.precio_original,2000);assert.equal(e.publicaciones.MLU101.precio_original,2000);assert.equal(e.publicaciones.MLU101.pendiente.precio,1881);
 m.estado=e;m.mem=memoriaInicial(null,['MLU100','MLU101','MLU102']);m.puts.length=0;
 await m.correr();
 assert.equal(e.publicaciones.MLU101.precio_aplicado,1881);assert.equal(e.publicaciones.MLU101.pendiente,undefined);assert.equal(e.publicaciones.MLU101.precio_original,2000);
 assert.equal(m.puts.filter(p=>p[0]!=='MLU102').length,0,'no se manda dos veces');
 // Lo ya guardado no se pisa con lo viejo.
 e.actualizado=new Date(m.reloj+1).toISOString();assert.equal(await turno.recuperar(query,e),0);
});

test('4b. sin registro en D1 no se cambia ningún precio, y sin lectura del turno se corta',async t=>{
 const query=await base(t),caida=Object.assign(new Error('cloudflare_http_500'),{code:'cloudflare_http_500'});
 const m=mundo(query,libros(2));
 const q1=async(s,p)=>{if(s.startsWith('INSERT INTO '+turno.CAMBIOS))throw caida;return query(s,p);};
 await assert.rejects(m.correr({query:q1}),/cloudflare/);assert.equal(m.puts.length,0);
 await assert.rejects(m.correr({query:async()=>{throw caida;}}),/cloudflare/);assert.equal(m.puts.length,0);
});

test('5. dos arranques a la vez: uno solo toma el turno; si muere, vence solo',async t=>{
 const query=await base(t);
 const r=await Promise.all([turno.tomarTurno(query,'a',T0),turno.tomarTurno(query,'b',T0)]);
 assert.equal(r.filter(Boolean).length,1);
 const gano=r[0]?'a':'b',otro=r[0]?'b':'a';
 assert.equal(await turno.tomarTurno(query,otro,T0+turno.TURNO_MS-1),false);assert.equal(await turno.tomarTurno(query,otro,T0+turno.TURNO_MS),true);
 await turno.soltarTurno(query,gano,{estado:'x',revisados:0,cambios:0,consultas:1});assert.equal(await turno.tomarTurno(query,'c',T0+turno.TURNO_MS+1),false,'el que ya no lo tiene no lo suelta');
 // Subida y Precio Ganador juntos: la subida toma su candado igual y Precio Ganador no revisa nada.
 await tomarCandado(query,'subida',T0);const m=mundo(query,libros(2));assert.deepEqual([(await m.correr()).estado,m.ml.stats.llamadas],['subida',0]);
});

test('arranca sólo cuando la subida completó el tope o no queda nada, en horario y con cupo de consultas',async t=>{
 const query=await base(t),no=(ahora=T0)=>turno.porQueNo(query,{tope:3,ahora});
 assert.equal(await no(),'quedan_libros_por_subir');
 await anotarInicio(query,{id:'a',inicio:T0-H,manual:false});await anotarFin(query,{id:'a',fin:T0-H/2,estado:'time_slice_done',pendientes:500});
 for(const i of ['1','2'])await publicar(query,i,T0-H);
 assert.equal(await no(),'quedan_libros_por_subir');
 await publicar(query,'3',T0-H);assert.equal(await no(),null);
 assert.equal(await no(Date.parse('2026-12-24T11:59:00Z')),'fuera_de_horario');assert.equal(await no(Date.parse('2026-12-25T02:00:00Z')),'fuera_de_horario');
 assert.equal(await no(T0+24*H),'quedan_libros_por_subir','el día siguiente empieza de cero');
 await turno.pausar(query,T0+H,'no_arranco');assert.equal(await no(),'pausado');assert.equal(await no(T0+H),null);
 await turno.tomarTurno(query,'t1',T0);await turno.soltarTurno(query,'t1',{fin:T0,estado:'tiempo',revisados:9,cambios:1,consultas:900});
 await turno.tomarTurno(query,'t2',T0+H);assert.equal(await turno.consultasDeHoy(query,T0+H),900+turno.MAX_CONSULTAS,'la que no avisó cuenta entera');
 await turno.soltarTurno(query,'t2',{fin:T0+H,estado:'tiempo',revisados:9,cambios:1,consultas:1100});assert.equal(await no(T0+2*H),'cupo_diario_de_consultas');
 const otra=await base(t);await anotarInicio(otra,{id:'a',inicio:T0-H,manual:false});await anotarFin(otra,{id:'a',fin:T0,estado:'x',pendientes:0});
 assert.equal(await turno.porQueNo(otra,{tope:800,ahora:T0}),null,'sin pendientes no hace falta llegar al tope');
});

test('la lista: antes de bajar mide ventas o visitas y margen; el que no cumple sale; subir no lo necesita',async t=>{
 const item={id:'MLU1',vendidos:0},ml=v=>({get:async()=>({total_visits:v})}),c=x=>()=>x===null?null:({sobre_costo:()=>x});
 assert.equal(await porQueNoVale({ml:ml(50),item,precio:1,cotizar:c(null)}),'sin_costo_conocido');
 assert.equal(await porQueNoVale({ml:ml(50),item,precio:1,cotizar:c(17.9)}),'margen_insuficiente');
 assert.equal(await porQueNoVale({ml:ml(1),item,precio:1,cotizar:c(18)}),'sin_ventas_ni_visitas');
 assert.equal(await porQueNoVale({ml:ml(5),item,precio:1,cotizar:c(18)}),null);
 assert.equal(await porQueNoVale({ml:ml(0),item:{id:'x',vendidos:1},precio:1,cotizar:c(18)}),null);
 const query=await base(t),m=mundo(query,[{id:'MLU1',vendidos:0},{id:'MLU2',gana:1000},{id:'MLU3',estado:'winning'},{id:'MLU4',estado:'not_listed'},{id:'MLU5'}]);
 await m.correr();assert.deepEqual(m.puts.map(p=>p[0]),['MLU5']);
 assert.deepEqual(m.mem.afuera,{MLU1:'sin_ventas_ni_visitas',MLU2:'no_se_gana_con_las_reglas',MLU4:'no_compite'});assert.deepEqual(m.mem.lista,['MLU3','MLU5']);
 // Uno ya bajado que ahora gana vuelve al precio original aunque no se conozca su costo.
 const s=mundo(query,[{id:'MLU9',precio:1881,estado:'winning'}]);s.cotizar=()=>null;s.mem.lista=[];
 s.estado.publicaciones.MLU9={precio_original:1890,precio_aplicado:1881,fecha:new Date(T0).toISOString(),ganando:5};
 s.ml.get=(g=>async p=>p.startsWith('/products/')?{results:[],paging:{total:0}}:g(p))(s.ml.get);
 // 9 pesos es menos que el paso mínimo: queda. Con 100 de diferencia sube.
 await s.correr();assert.equal(s.puts.length,0);s.estado.publicaciones.MLU9.precio_original=2000;s.estado.publicaciones.MLU9.ganando=5;
 await s.correr();assert.equal(s.puts.length,1);assert.ok(s.puts[0][1]>1881);
});

test('después de la lista sigue con el resto de a poco, y la lista nunca pasa de 100',async t=>{
 const query=await base(t),todos=libros(LISTA_MAX+2),m=mundo(query,todos);
 for(const l of todos)await publicar(query,l.id,T0-H);
 m.mem.lista=todos.slice(0,LISTA_MAX-1).map(l=>l.id);m.mem.lista_dia='2026-12-24';m.mem.pos_lista=LISTA_MAX-1;
 const r=await m.correr();assert.equal(r.revisados,3);assert.equal(m.mem.lista.length,LISTA_MAX);assert.equal(r.afuera.lista_completa,2);assert.equal(m.puts.length,1);
 assert.equal(JSON.parse(await fs.readFile(new URL('../../precio-ganador/lista/vintage.json',import.meta.url),'utf8')).length,LISTA_MAX);
});

test('Mercado Libre no deja leer la competencia (403): el libro queda en la lista y a los 20 seguidos se corta',async t=>{
 const query=await base(t);let niega=p=>/MLU10[01]\//.test(p);
 const m=mundo(query,libros(40),{antes:({path})=>path.includes('price_to_win')&&niega(path)?error(403):null});
 let r=await m.correr({maxConsultas:40});assert.equal(r.con_403,2);assert.ok(m.mem.lista.includes('MLU100'));assert.ok(m.puts.length>0);
 m.mem.pos_lista=0;niega=()=>true;r=await m.correr();assert.equal(r.estado,'mercado_libre_no_deja_leer');assert.equal(r.revisados,20);assert.equal(m.mem.lista.length,40);
});

test('vigilancia: a los 30 minutos de atraso frena Precio Ganador, relanza y avisa una vez; una corrida larga no es atraso',async t=>{
 const ids=x=>evaluar({tope:800,altasHoy:100,ultimaAlta:T0-H,ahora:T0,...x}).problemas.map(p=>p.id);
 assert.deepEqual(ids({corridas:[{inicio:T0-82*MIN,fin:T0-50*MIN}]}),[]);assert.deepEqual(ids({corridas:[{inicio:T0-91*MIN,fin:T0-50*MIN}]}),['no_arranco']);
 assert.deepEqual(ids({corridas:[{inicio:T0-119*MIN,fin:T0-10*MIN}]}),[],'terminó recién');assert.deepEqual(ids({corridas:[{inicio:T0-100*MIN,fin:null}]}),[],'sigue trabajando');
 assert.deepEqual(ids({corridas:[{inicio:T0-100*MIN,fin:null}],viva:false}),['no_arranco'],'murió sin avisar');
 const query=await base(t),mails=[];let lanzadas=0;await publicar(query,'1',T0-H);await anotarInicio(query,{id:'a',inicio:T0-95*MIN,manual:false});await anotarFin(query,{id:'a',fin:T0-60*MIN,estado:'time_slice_done'});
 const ir=ahora=>vigilar({query,campaign:{ejecutor:'nube',nube:{modo:'real',robusto:true,tope_diario:800}},ahora,relanzar:async()=>{lanzadas++;return 'lanzada';},enviar:async m=>{mails.push(m);return 'enviado';}});
 await ir(T0);assert.equal(lanzadas,1);assert.equal(mails.length,1);assert.match(mails[0].texto,/atraso.*La relancé recién.*Precio Ganador quedó en pausa/s);
 assert.equal(await turno.motivoParaSoltar(query,T0+1),'pausado');
 await ir(T0+15*MIN);assert.equal(lanzadas,1);assert.equal(mails.length,1);
 await anotarInicio(query,{id:'b',inicio:T0+20*MIN,manual:false});await ir(T0+30*MIN);
 assert.equal(await turno.motivoParaSoltar(query,T0+76*MIN),null,'cuando la subida anda, la pausa vence sola');
});

test('el mail de las 07:00: precios cambiados, choques y la cuenta de 7 días, que vuelve a cero con un choque',async t=>{
 assert.equal(contarChoques([{inicio:0,fin:5*MIN}],[{inicio:4.5*MIN,fin:60*MIN}]),0,'soltar el turno lleva hasta un minuto');
 assert.equal(contarChoques([{inicio:0,fin:9*MIN}],[{inicio:4*MIN,fin:60*MIN}]),1);assert.equal(contarChoques([{inicio:0,fin:null}],[{inicio:4*MIN,fin:null}]),1);
 const query=await base(t),desde=Date.parse('2026-12-24T03:00:00Z'),dia=(n,iso)=>({desde:desde+n*24*H,hasta:desde+(n+1)*24*H,iso,fecha:iso});
 await turno.tomarTurno(query,'t',T0);await turno.anotarCambio(query,{item:'MLU1',tanda:'t',entrada:{},ahora:T0}).then(id=>turno.cerrarCambio(query,id,'aplicado',{}));
 await turno.soltarTurno(query,'t',{fin:T0+8*MIN,estado:'tiempo',revisados:70,cambios:1,consultas:500});
 assert.match(lineasPrecios(await leerPrecios({query,apagado:false,dia:dia(0,'2026-12-24')})).join('\n'),/1 precios cambiados, 0 choques.*70 libros[\s\S]*día 1 de 7/);
 assert.match(lineasPrecios(await leerPrecios({query,apagado:false,dia:dia(1,'2026-12-25')})).join('\n'),/No corrió[\s\S]*día 2 de 7/);
 await anotarInicio(query,{id:'s',inicio:T0+2*24*H,manual:false});await turno.tomarTurno(query,'u',T0+2*24*H);
 assert.match(lineasPrecios(await leerPrecios({query,apagado:false,dia:dia(2,'2026-12-26')})).join('\n'),/1 choques[\s\S]*vuelve a cero/);
 // Apagado: el día no suma ni corta la cuenta, y el mail lo dice.
 const antes=await query('SELECT COUNT(*) n FROM vintage_pg_dias');
 assert.match(lineasPrecios(await leerPrecios({query,apagado:true,dia:dia(3,'2026-12-27')})).join('\n'),/0 precios cambiados[\s\S]*apagado[\s\S]*en pausa/);
 assert.deepEqual(await query('SELECT COUNT(*) n FROM vintage_pg_dias'),antes);
});

test('la subida no mira a Precio Ganador y Precio Ganador tiene su interruptor',async()=>{
 const wf=f=>fs.readFile(new URL('../../.github/workflows/'+f,import.meta.url),'utf8');
 const subida=(await wf('vintage-nube.yml')).split('\n').filter(l=>!/^\s*#/.test(l)).join('\n'),pg=await wf('precio-ganador-vintage.yml');
 assert.doesNotMatch(subida,/precio-ganador-vintage\.yml/);assert.match(pg,/run: node precio-ganador\/src\/turno\.mjs/);assert.doesNotMatch(pg,/run\.mjs "\$\{ARGS/);
 assert.match(await fs.readFile(new URL('../../precio-ganador/src/turno.mjs',import.meta.url),'utf8'),/modo !== 'real'/);
});
