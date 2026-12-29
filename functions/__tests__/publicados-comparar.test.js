// Registro compartido contra la lista de Hermes, con datos ficticios y base en memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {esquema,reservar,confirmar,PUBLICADOS} from '../../scripts/vintage-cloud/publicados.mjs';
import {cargar} from '../../scripts/vintage-cloud/publicados-carga.mjs';
import {comparar} from '../../scripts/vintage-cloud/publicados-comparar.mjs';

function d1(t){const db=openDatabase(':memory:');t.after(()=>db.close());const escrituras=[];
 const query=async(sql,params=[])=>{if(!/^\s*SELECT/i.test(sql))escrituras.push(sql);const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};
 return {query,escrituras};}
const isbn=n=>'97800000'+String(n).padStart(5,'0');
const LISTA={[`arnoia:${isbn(1)}`]:{item_id:'MLU1',ean:isbn(1)},[`arnoia:${isbn(2)}`]:{item_id:'MLU2',ean:isbn(2)},MLU900:{item_id:'MLU3',ean:isbn(3)},MLU901:{item_id:'MLU4'},[`arnoia:${isbn(5)}`]:{sin_catalogo:true}};

test('después de la carga inicial el registro cubre la lista, y SBS ya no puede reservar un libro de Hermes',async t=>{
 const {query,escrituras}=d1(t);
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await cargar({query,publicadas:LISTA});
 const antes=escrituras.length,r=await comparar({query,publicadas:LISTA});
 assert.deepEqual(r,{en_lista:3,sin_isbn_en_lista:1,en_registro:3,faltan_en_registro:0,reservados_sin_confirmar:0,con_otra_publicacion:0,a_nombre_de_sbs:0,completo:true});
 assert.equal(escrituras.length,antes,'comparar no escribe nada');
 const s=await reservar(query,{isbn:isbn(1),origen:'sbs',dueno:'sbs-x',retomar:true});
 assert.equal(s.reservado,false);assert.equal(s.por.origen,'hermes');
});
test('un libro que Hermes publicó y no está en el registro se cuenta como faltante: no está completo',async t=>{
 const {query}=d1(t);await esquema(query);
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 await cargar({query,publicadas:{[`arnoia:${isbn(1)}`]:{item_id:'MLU1',ean:isbn(1)}}});
 // Hermes publica uno nuevo pasando por el registro, deja otro reservado, y un tercero figura sólo en la lista.
 await reservar(query,{isbn:isbn(2),origen:'hermes',dueno:'h1'});await confirmar(query,{isbn:isbn(2),dueno:'h1',itemId:'MLU2'});
 await reservar(query,{isbn:isbn(3),origen:'hermes',dueno:'h2'});
 const lista={...LISTA,[`arnoia:${isbn(6)}`]:{item_id:'MLU6',ean:isbn(6)}};
 const r=await comparar({query,publicadas:lista});
 assert.equal(r.en_lista,4);assert.equal(r.faltan_en_registro,1);assert.equal(r.reservados_sin_confirmar,1);assert.equal(r.completo,false);
});
test('si el registro tiene otra publicación para el mismo libro, o está a nombre de SBS, se informa aparte',async t=>{
 const {query}=d1(t);await esquema(query);
 await query(`INSERT INTO ${PUBLICADOS}(seller_id,isbn,estado,origen,item_id,dueno,vence,creado,actualizado) VALUES('2341378249',?,'publicado','sbs','MLU77','x',0,1,1)`,[isbn(1)]);
 const r=await comparar({query,publicadas:{[`arnoia:${isbn(1)}`]:{item_id:'MLU1'}}});
 assert.equal(r.con_otra_publicacion,1);assert.equal(r.a_nombre_de_sbs,1);assert.equal(r.completo,true,'igual está cubierto: nadie lo crea de nuevo');
});
test('una entrada con el ISBN sólo en la clave: SBS la cuenta, la carga inicial no la cargó, y la comparación lo muestra',async t=>{
 const {query}=d1(t);
 await query('CREATE TABLE ml_vintage_pub_receipts (seller_id TEXT,isbn TEXT,state TEXT,item_id TEXT,run_id TEXT,created_at INTEGER,updated_at INTEGER)');
 const lista={[`arnoia:${isbn(1)}`]:{item_id:'MLU1'}};
 await cargar({query,publicadas:lista});
 const r=await comparar({query,publicadas:lista});
 assert.equal(r.en_lista,1);assert.equal(r.faltan_en_registro,1);assert.equal(r.completo,false);
});
test('comparar sólo lee: una consulta que no sea SELECT corta',async()=>{
 await assert.rejects(comparar({query:async sql=>{if(!/^\s*SELECT/i.test(sql))throw new Error('escribió');return [];},publicadas:{}}).then(()=>{throw Object.assign(new Error('ok'),{code:'ok'});}),/ok/);
});
