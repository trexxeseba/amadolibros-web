// Cola del publicador guardada en D1 (Seba, 23/12/2026): qué pasó con cada libro que ya se tocó.
//   en_proceso  alta enviada o por confirmar, o reintento pendiente    apartado  no se publica, con su motivo
//   publicado   terminó publicado                                      pendiente volvió a la fila
// Los pendientes que nunca se tocaron no se escriben (son decenas de miles y salen de la lista de SBS), y los publicados
// ya tienen su recibo en ml_vintage_pub_receipts. El motor sigue usando su base local; si se pierde, los apartados vuelven de acá.
export const TABLA='vintage_cola';
export const ESQUEMA=`CREATE TABLE IF NOT EXISTS ${TABLA} (isbn TEXT PRIMARY KEY,estado TEXT NOT NULL,paso TEXT NOT NULL,motivo TEXT,item_id TEXT,intentos INTEGER NOT NULL DEFAULT 0,desde INTEGER NOT NULL,actualizado INTEGER NOT NULL)`;
const SOMBRA='CREATE TABLE IF NOT EXISTS vintage_cola_sombra (isbn TEXT PRIMARY KEY,firma TEXT NOT NULL)';
const FIRMA="j.state||'|'||COALESCE(j.error_code,'')||'|'||COALESCE(j.item_id,'')||'|'||(j.state='uncertain' AND j.attempts>=8)";
export function estadoDe(paso,intentos=0){
 if(paso==='published')return 'publicado';
 if(paso==='pending'||paso==='validated')return 'pendiente';
 if(paso==='uncertain')return intentos>=8?'apartado':'en_proceso';
 if(paso==='creating'||paso==='retry')return 'en_proceso';
 return 'apartado';
}
// Sube sólo lo que cambió desde la última vez. Devuelve cuántas filas mandó.
export async function guardarCola(query,db,run,{ahora=Date.now(),grupo=400}={}){
 await db.prepare(SOMBRA).run();
 const filas=(await db.prepare(`SELECT j.isbn,j.state,j.error_code,j.item_id,j.attempts,${FIRMA} firma FROM ml_vintage_pub_jobs j LEFT JOIN vintage_cola_sombra v ON v.isbn=j.isbn WHERE j.run_id=? AND ((v.isbn IS NULL AND j.state NOT IN ('pending','validated','published')) OR (v.isbn IS NOT NULL AND v.firma<>${FIRMA}))`).bind(run).all()).results;
 if(!filas.length)return 0;
 await query(ESQUEMA);
 for(let i=0;i<filas.length;i+=grupo){
  const parte=filas.slice(i,i+grupo),json=JSON.stringify(parte.map(f=>[f.isbn,estadoDe(f.state,f.attempts),f.state,f.state==='uncertain'&&f.attempts>=8?'alta_sin_confirmar':f.error_code??(estadoDe(f.state)==='apartado'?f.state:null),f.item_id,f.attempts]));
  await query(`INSERT INTO ${TABLA}(isbn,estado,paso,motivo,item_id,intentos,desde,actualizado) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]'),json_extract(value,'$[4]'),json_extract(value,'$[5]'),?,? FROM json_each(?) WHERE true ON CONFLICT(isbn) DO UPDATE SET desde=CASE WHEN ${TABLA}.estado=excluded.estado THEN ${TABLA}.desde ELSE excluded.desde END,estado=excluded.estado,paso=excluded.paso,motivo=excluded.motivo,item_id=excluded.item_id,intentos=excluded.intentos,actualizado=excluded.actualizado`,[ahora,ahora,json]);
  await db.batch(parte.map(f=>db.prepare('INSERT INTO vintage_cola_sombra(isbn,firma) VALUES(?,?) ON CONFLICT(isbn) DO UPDATE SET firma=excluded.firma').bind(f.isbn,f.firma)));
 }
 return filas.length;
}
// Base local nueva: los apartados recuperan su estado y su motivo. Nunca toca un libro con recibo ni con alta hecha.
export async function restaurarCola(query,db,run){
 await query(ESQUEMA);await db.prepare(SOMBRA).run();
 let n=0,desde='';
 for(;;){
  const filas=await query(`SELECT isbn,paso,motivo,intentos FROM ${TABLA} WHERE isbn>? AND estado='apartado' AND paso<>'uncertain' ORDER BY isbn LIMIT 2000`,[desde]);
  if(!filas.length)return n;
  desde=filas.at(-1).isbn;
  const ok=filas.filter(f=>/^(review|skipped_[a-z_]{1,40})$/.test(f.paso));
  if(ok.length){const r=await db.batch(ok.map(f=>db.prepare("UPDATE ml_vintage_pub_jobs SET state=?,error_code=?,attempts=? WHERE run_id=? AND isbn=? AND state='pending' AND item_id IS NULL").bind(f.paso,f.motivo===f.paso?null:f.motivo,f.intentos,run,f.isbn)));n+=r.reduce((a,x)=>a+x.meta.changes,0);}
 }
}
export async function resumenCola(query,ahora=Date.now()){
 await query(ESQUEMA);
 const motivos=await query(`SELECT motivo,COUNT(*) n FROM ${TABLA} WHERE estado='apartado' GROUP BY motivo ORDER BY n DESC LIMIT 12`);
 const [t]=await query(`SELECT SUM(estado='apartado') apartados,SUM(estado='en_proceso') en_proceso,SUM(estado='en_proceso' AND desde<?) trabados FROM ${TABLA}`,[ahora-2*86400000]);
 return {apartados:Number(t?.apartados)||0,en_proceso:Number(t?.en_proceso)||0,trabados:Number(t?.trabados)||0,motivos};
}
