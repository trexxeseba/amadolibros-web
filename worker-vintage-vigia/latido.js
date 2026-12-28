// Latido del vigía: una fila por corrida con inicio, fin y estado.
import {SOMBRA} from './consultas.js';
export const SILENCIO_MS=30*60*1000;

export async function empezar(query,ahora){
 await query(`CREATE TABLE IF NOT EXISTS ${SOMBRA.latidos} (id INTEGER PRIMARY KEY AUTOINCREMENT,inicio INTEGER NOT NULL,fin INTEGER,estado TEXT NOT NULL,pedidos_ml INTEGER NOT NULL DEFAULT 0,detalle TEXT)`);
 return (await query(`INSERT INTO ${SOMBRA.latidos}(inicio,estado) VALUES(?,'corriendo') RETURNING id`,[ahora]))[0].id;
}
export const terminar=(query,id,{fin,estado,pedidos,detalle})=>query(`UPDATE ${SOMBRA.latidos} SET fin=?,estado=?,pedidos_ml=?,detalle=? WHERE id=?`,[fin,estado,pedidos,JSON.stringify(detalle),id]);

// ¿Pasaron más de 30 minutos sin que termine una corrida? Una que empezó y murió no cuenta como latido.
// `minutos_sin_ok` separa el otro caso: el vigía late pero no logra leer.
export async function haySilencio(query,{ahora=Date.now(),maxMs=SILENCIO_MS}={}){
 const hay=await query("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[SOMBRA.latidos]);
 const r=hay.length?(await query(`SELECT MAX(fin) ultimo,MAX(CASE WHEN estado='ok' THEN fin END) ok FROM ${SOMBRA.latidos}`))[0]:{};
 const min=t=>t?Math.floor((ahora-t)/60000):null;
 return {silencio:!r?.ultimo||ahora-r.ultimo>maxMs,minutos:min(r?.ultimo),minutos_sin_ok:min(r?.ok)};
}
