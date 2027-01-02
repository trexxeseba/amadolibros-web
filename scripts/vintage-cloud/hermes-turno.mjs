// Quién puede publicar con Hermes: una sola máquina (GitHub o el servidor) y una sola corrida a la vez. El turno vive en D1.
//
// Nace APAGADO: mientras nadie corra "preparar", la tabla no existe, en GitHub todo sigue igual y el servidor NO puede publicar.
// Desde que existe, las dos máquinas la respetan: publica sólo la que figura como ejecutor, y sólo si consigue el turno.
// Si D1 no contesta no se publica. El turno vence solo a los 15 minutos si la corrida muere, y se renueva mientras trabaja.
//
//   node scripts/vintage-cloud/hermes-turno.mjs ver
//   node scripts/vintage-cloud/hermes-turno.mjs preparar            crea la tabla; queda publicando GitHub
//   node scripts/vintage-cloud/hermes-turno.mjs pasar servidor      (o: pasar github) cambia de máquina; si hay una corrida en curso, no cambia nada
//   node scripts/vintage-cloud/hermes-turno.mjs soltar              al terminar la corrida (HERMES_TURNO_DUENO)
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';

export const TURNO='hermes_turno',PLAZO_MS=15*60000,RENOVAR_MS=4*60000,MARGEN_MS=3*60000;
const EJECUTORES=['github','servidor'];
const problema=code=>Object.assign(new Error(code),{code});
export const ejecutorPropio=(env=process.env)=>env.HERMES_EJECUTOR==='servidor'?'servidor':'github';
// Todas las partes de una misma corrida (novedades, Celesa, Arnoia…) comparten el dueño: el turno es de la corrida.
export const duenoPropio=(env=process.env)=>env.HERMES_TURNO_DUENO||(env.GITHUB_RUN_ID?`github-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT??1}`:`suelta-${process.pid}-${Date.now()}`);
const existe=async query=>(await query("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[TURNO])).length>0;
export async function ver(query){
 if(!await existe(query))return null;
 const [f]=await query(`SELECT ejecutor,dueno,vence FROM ${TURNO} WHERE id=1`);
 if(!f||!EJECUTORES.includes(f.ejecutor))throw problema('turno_ilegible');
 return {ejecutor:f.ejecutor,dueno:f.dueno??'',vence:Number(f.vence)};
}
export async function preparar(query){
 await query(`CREATE TABLE IF NOT EXISTS ${TURNO} (id INTEGER PRIMARY KEY CHECK(id=1),ejecutor TEXT NOT NULL,dueno TEXT,vence INTEGER NOT NULL DEFAULT 0)`);
 await query(`INSERT INTO ${TURNO}(id,ejecutor,vence) VALUES(1,'github',0) ON CONFLICT(id) DO NOTHING`);
 return ver(query);
}
// {puede:true,vence} o {puede:false,motivo}. Una sola escritura decide: si dos llegan juntas, D1 deja pasar a una.
export async function tomar(query,{ejecutor,dueno,ahora=Date.now()}){
 const antes=await ver(query);
 if(!antes)return ejecutor==='github'?{puede:true,vence:Infinity}:{puede:false,motivo:'turno_sin_preparar'};
 const vence=ahora+PLAZO_MS;
 await query(`UPDATE ${TURNO} SET dueno=?,vence=? WHERE id=1 AND ejecutor=? AND (vence<=? OR dueno=?)`,[dueno,vence,ejecutor,ahora,dueno]);
 const f=await ver(query);
 if(f?.ejecutor!==ejecutor)return {puede:false,motivo:'publica_la_otra_maquina'};
 return f.dueno===dueno&&f.vence===vence?{puede:true,vence}:{puede:false,motivo:'otra_corrida_en_curso'};
}
export async function soltar(query,dueno){if(await existe(query))await query(`UPDATE ${TURNO} SET vence=0 WHERE id=1 AND dueno=?`,[dueno]);}
export async function pasar(query,a,ahora=Date.now()){
 if(!EJECUTORES.includes(a))throw problema('ejecutor_desconocido');
 if(!await ver(query))throw problema('turno_sin_preparar');
 await query(`UPDATE ${TURNO} SET ejecutor=? WHERE id=1 AND vence<=?`,[a,ahora]);
 const f=await ver(query);
 if(f.ejecutor!==a)throw problema('otra_corrida_en_curso');
 return f;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [,,orden,a]=process.argv,query=d1Client(),decir=f=>console.log(JSON.stringify({hermes_turno:f?{publica:f.ejecutor,corrida_en_curso:f.vence>Date.now()}:'sin preparar: publica GitHub, como siempre'}));
 try{
  if(orden==='ver')decir(await ver(query));
  else if(orden==='preparar')decir(await preparar(query));
  else if(orden==='pasar')decir(await pasar(query,a));
  else if(orden==='soltar')await soltar(query,duenoPropio());
  else throw problema('orden_desconocida');
 }catch(e){console.log(JSON.stringify({hermes_turno:{error:e.code??'error'}}));process.exitCode=1;}
}
