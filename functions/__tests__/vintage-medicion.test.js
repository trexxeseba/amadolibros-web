import test from 'node:test';
import assert from 'node:assert/strict';
import {reiniciar,marcarFase,marcarSinConfirmar,anotarPausa,anotarEsperaMotor,resumen,tareaDe,ruta} from '../../scripts/vintage-cloud/medicion.mjs';
import {crearRitmo,conRitmo} from '../../scripts/vintage-cloud/ritmo.mjs';

const ML='https://api.mercadolibre.com',ISBN='9788467083378',OTRO='9788432222825';
const cliente=responder=>{
 let ahora=Date.now();const fila={next_at:0,pausa_hasta:0,prioridad_hasta:0};
 const query=async(sql,p)=>{if(/^UPDATE.*pausa_hasta=MAX/.test(sql)){fila.pausa_hasta=ahora+15000;return [{pausa_hasta:fila.pausa_hasta}];}
  if(/^UPDATE/.test(sql)){if(fila.pausa_hasta>ahora)return [];fila.next_at=Math.max(fila.next_at,ahora)+p[1];return [{...fila}];}
  return /^SELECT/.test(sql)?[{...fila}]:[];};
 return conRitmo(responder,crearRitmo({query,tipo:'subida',now:()=>ahora,sleep:async ms=>{ahora+=ms;}}));
};

test('medición: cuenta por tarea, marca las repetidas y separa los rechazos de Mercado Libre de los propios',async t=>{
 reiniciar();t.after(reiniciar);let estado=200;
 const pedir=cliente(async()=>new Response(JSON.stringify(estado===429?{error:'too_many_requests',message:ISBN}:{}),{status:estado}));
 marcarFase('vigia_pi');await pedir(ML+'/users/2341378249');
 marcarFase('stock');await pedir(ML+'/items/bulk?ids=MLU1,MLU2');
 marcarFase('motor');marcarSinConfirmar([OTRO]);
 await pedir(`${ML}/users/2341378249/items/search?sku=AMADO-AR-${OTRO}`);
 await pedir(`${ML}/users/2341378249/items/search?seller_sku=AMADO-AR-${ISBN}`);
 for(let i=0;i<2;i++)await pedir(`${ML}/products/search?product_identifier=${ISBN}`);
 await pedir(ML+'/items',{method:'POST',body:'{}'});
 estado=403;await pedir(ML+'/products/MLU19988351/items');
 estado=429;await pedir(ML+'/products/MLU19988351');
 const propio=await pedir(ML+'/users/me');assert.equal(propio.status,429);
 const r=resumen();
 assert.equal(r.pedidos,9,'el rechazo propio no es una consulta');assert.equal(r.repetidas,1);
 assert.deepEqual(r.tareas,{seguridad:{n:1,repetidas:0},stock:{n:1,repetidas:0},sin_confirmar:{n:1,repetidas:0},publicar_buscar_duplicado:{n:1,repetidas:0},publicar_buscar_ficha:{n:2,repetidas:1},publicar_crear:{n:1,repetidas:0},publicar_ofertas:{n:1,repetidas:0},publicar_leer_ficha:{n:1,repetidas:0}});
 assert.equal(r.detalle['publicar_ofertas GET /products/#/items'].negadas,1);
 assert.deepEqual(r.rechazos,{'mercado_libre /products/#':1,'propio /users/me':1});
 assert.equal(r.ultimos_rechazos[0].codigo,'too_many_requests');
 assert.equal(r.pausas.pidio_mercado_libre_s,0,'no mandó Retry-After');assert.ok(r.pausas.pusimos_nosotros_s>=14);
 // El reporte es público: ni ISBN, ni publicaciones, ni la cuenta.
 assert.doesNotMatch(JSON.stringify(r),/978\d{10}|MLU\d|2341378249/);
});

test('medición: parte la espera del motor entre la pausa común y lo que agrega él',t=>{
 reiniciar();t.after(reiniciar);const t0=1e12;
 anotarPausa(t0+60000,t0);anotarPausa(t0+90000,t0+30000);anotarEsperaMotor(120000,t0+30000);
 const r=resumen();assert.equal(r.pausas.pusimos_nosotros_s,90,'dos pausas encimadas no se suman dos veces');
 assert.deepEqual(r.esperas,{pausa_comun:{veces:1,segundos:60},agregada_por_el_motor:{veces:1,segundos:60}});
});

test('medición: nunca corta un pedido, aunque la dirección o la respuesta sean raras',async t=>{
 reiniciar();t.after(reiniciar);marcarFase('motor');
 const pedir=cliente(async()=>new Response('no es json',{status:429}));
 assert.equal((await pedir(ML+'/items/validate',{method:'POST'})).status,429);
 await assert.rejects(cliente(async()=>{throw new Error('corte');})(ML+'/items/MLU1'),/corte/);
 assert.equal(resumen().detalle['publicar_releer GET /items/#'].fallas,1);
 assert.equal(ruta(ML+'/catalog_domains/MLU-BOOKS/categories'),'/catalog_domains/#/categories');
 assert.equal(tareaDe(ML+'/items/MLU1?attributes=id,sale_terms','GET'),'publicar_plazo_rival');
});
