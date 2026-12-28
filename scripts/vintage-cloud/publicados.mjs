// Registro único de lo publicado en Amado Vintage (seller 2341378249), en D1, con reserva por cuenta + libro.
// Lo comparten los dos publicadores (SBS en scripts/vintage-cloud/ y Hermes/Arnoia en hermes-monitor/): el que reserva
// primero un ISBN es el único que lo puede crear, aunque los dos corran a la vez. No consulta a Mercado Libre.
//
// Estados: 'reservado' (alguien está por crearlo) y 'publicado' (tiene publicación).
// Una reserva vencida sin publicación queda en duda: pudo haberse creado justo antes de que la corrida muriera. Por eso
// nadie la retoma salvo que lo pida con retomar:true, y sólo su mismo origen. Es para quien antes comprueba en Mercado Libre
// que el libro no existe (SBS busca por SKU). Hermes no lo comprueba: sus reservas en duda quedan para revisar (enDuda).
export const PUBLICADOS='vintage_publicados',RESERVA_MS=30*60000;
const SELLER='2341378249';
const E=`CREATE TABLE IF NOT EXISTS ${PUBLICADOS} (seller_id TEXT NOT NULL,isbn TEXT NOT NULL,estado TEXT NOT NULL,origen TEXT NOT NULL,item_id TEXT,dueno TEXT NOT NULL,vence INTEGER NOT NULL DEFAULT 0,creado INTEGER NOT NULL,actualizado INTEGER NOT NULL,PRIMARY KEY(seller_id,isbn))`;
const problema=code=>Object.assign(new Error(code),{code});
const limpio=isbn=>{const s=String(isbn??'').replace(/[\s-]/g,'');if(!/^\d{13}$/.test(s))throw problema('isbn_invalido');return s;};
const texto=(v,code)=>{const s=String(v??'').trim();if(!s)throw problema(code);return s;};
export const esquema=query=>query(E);
const fila=async(query,isbn)=>(await query(`SELECT estado,origen,item_id,dueno,vence FROM ${PUBLICADOS} WHERE seller_id=? AND isbn=?`,[SELLER,isbn]))[0]??null;

// {reservado:true} = este dueño puede crear el libro. Con false, `por` dice quién lo tiene.
// Una sola escritura decide: si dos corridas llegan juntas, D1 deja pasar a una.
export async function reservar(query,{isbn,origen,dueno,ahora=Date.now(),plazoMs=RESERVA_MS,retomar=false}){
 const i=limpio(isbn),o=texto(origen,'falta_origen'),d=texto(dueno,'falta_dueno');
 await query(`INSERT INTO ${PUBLICADOS}(seller_id,isbn,estado,origen,dueno,vence,creado,actualizado) VALUES(?,?,'reservado',?,?,?,?,?) ON CONFLICT(seller_id,isbn) DO UPDATE SET dueno=excluded.dueno,vence=excluded.vence,actualizado=excluded.actualizado WHERE ${PUBLICADOS}.estado='reservado' AND ${PUBLICADOS}.item_id IS NULL AND ${PUBLICADOS}.origen=excluded.origen AND (${PUBLICADOS}.dueno=excluded.dueno OR ${PUBLICADOS}.vence<=?)`,[SELLER,i,o,d,ahora+plazoMs,ahora,ahora,retomar?ahora:-1]);
 const r=await fila(query,i);
 if(!r)throw problema('reserva_sin_confirmar');
 return {reservado:r.estado==='reservado'&&r.dueno===d&&r.origen===o,por:r};
}
// Anota la publicación creada. false = la reserva ya no era de este dueño: hay que revisarlo, no se pisa nada.
export async function confirmar(query,{isbn,dueno,itemId,ahora=Date.now()}){
 const i=limpio(isbn),d=texto(dueno,'falta_dueno'),id=texto(itemId,'falta_publicacion');
 await query(`UPDATE ${PUBLICADOS} SET estado='publicado',item_id=?,vence=0,actualizado=? WHERE seller_id=? AND isbn=? AND dueno=? AND estado='reservado'`,[id,ahora,SELLER,i,d]);
 const r=await fila(query,i);
 return r?.estado==='publicado'&&r.item_id===id&&r.dueno===d;
}
// Sólo para cuando se sabe que no se creó nada (Mercado Libre rechazó el alta, o se saltó antes de pedirla).
export const soltar=(query,{isbn,dueno})=>query(`DELETE FROM ${PUBLICADOS} WHERE seller_id=? AND isbn=? AND dueno=? AND estado='reservado' AND item_id IS NULL`,[SELLER,limpio(isbn),texto(dueno,'falta_dueno')]);
// Carga inicial desde los registros viejos: no pisa lo que ya esté.
export async function importar(query,{isbn,origen,itemId,ahora=Date.now()}){
 await query(`INSERT INTO ${PUBLICADOS}(seller_id,isbn,estado,origen,item_id,dueno,vence,creado,actualizado) VALUES(?,?,'publicado',?,?,'carga-inicial',0,?,?) ON CONFLICT(seller_id,isbn) DO NOTHING`,[SELLER,limpio(isbn),texto(origen,'falta_origen'),texto(itemId,'falta_publicacion'),ahora,ahora]);
}
export const isbnsPublicados=async query=>new Set((await query(`SELECT isbn FROM ${PUBLICADOS} WHERE seller_id=? AND estado='publicado'`,[SELLER])).map(r=>String(r.isbn)));
// Reservas que vencieron sin publicación: para el parte, hay que comprobar en Mercado Libre si el libro se creó.
export const enDuda=(query,ahora=Date.now())=>query(`SELECT isbn,origen,dueno,vence FROM ${PUBLICADOS} WHERE seller_id=? AND estado='reservado' AND vence<=? ORDER BY vence`,[SELLER,ahora]);
// Carga inicial en tandas (11 filas x 9 columnas = 99 parámetros; D1 admite 100). filas: [{isbn,origen,itemId}].
export async function importarLote(query,filas,{ahora=Date.now(),paralelo=6}={}){
 const validas=[];let descartadas=0;
 for(const f of filas){try{validas.push([SELLER,limpio(f.isbn),'publicado',texto(f.origen,'falta_origen'),texto(f.itemId,'falta_publicacion'),'carga-inicial',0,ahora,ahora]);}catch{descartadas++;}}
 const grupos=[];for(let i=0;i<validas.length;i+=11)grupos.push(validas.slice(i,i+11));
 let n=0;
 await Promise.all(Array.from({length:Math.min(paralelo,grupos.length)},async()=>{for(;;){const g=grupos[n++];if(!g)return;
  await query(`INSERT INTO ${PUBLICADOS}(seller_id,isbn,estado,origen,item_id,dueno,vence,creado,actualizado) VALUES ${g.map(()=>'(?,?,?,?,?,?,?,?,?)').join(',')} ON CONFLICT(seller_id,isbn) DO NOTHING`,g.flat());
 }}));
 return {enviadas:validas.length,descartadas};
}
// Anota una publicación ya creada aunque la reserva sea de otra corrida del mismo origen o no exista (un alta que se
// reconcilia más tarde). No pisa la de otro origen ni una ya publicada. true = el registro quedó con esta publicación.
export async function anotarPublicado(query,{isbn,origen,dueno,itemId,ahora=Date.now()}){
 const i=limpio(isbn),o=texto(origen,'falta_origen'),id=texto(itemId,'falta_publicacion');
 await query(`INSERT INTO ${PUBLICADOS}(seller_id,isbn,estado,origen,item_id,dueno,vence,creado,actualizado) VALUES(?,?,'publicado',?,?,?,0,?,?) ON CONFLICT(seller_id,isbn) DO UPDATE SET estado='publicado',item_id=excluded.item_id,dueno=excluded.dueno,vence=0,actualizado=excluded.actualizado WHERE ${PUBLICADOS}.estado='reservado' AND ${PUBLICADOS}.origen=excluded.origen`,[SELLER,i,o,id,texto(dueno,'falta_dueno'),ahora,ahora]);
 return (await fila(query,i))?.item_id===id;
}
// Lo que usa el motor de SBS (scripts/vintage-local/engine.mjs). SBS puede retomar sus reservas vencidas: además de esta
// tabla tiene su propio recibo por ISBN en el servidor, que no deja crear dos veces el mismo libro.
export const registroSbs=(query,dueno)=>({
 abrir:()=>esquema(query),
 reservar:isbn=>reservar(query,{isbn,origen:'sbs',dueno,retomar:true}),
 publicado:(isbn,itemId)=>anotarPublicado(query,{isbn,origen:'sbs',dueno,itemId}),
 soltar:isbn=>soltar(query,{isbn,dueno}),
});
