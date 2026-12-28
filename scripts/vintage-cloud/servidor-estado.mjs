// Qué pasó en el servidor, en D1: así se ve desde afuera sin entrar por SSH. Sólo estados cortos, nunca claves.
//   node scripts/vintage-cloud/servidor-estado.mjs anotar <clave> <valor> [version]   (lo llama servidor/estrenar-sbs.sh)
//   node scripts/vintage-cloud/servidor-estado.mjs leer                               (lo muestra vintage-latido.yml)
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';

export const TABLA='servidor_estado';
const ESQUEMA=`CREATE TABLE IF NOT EXISTS ${TABLA} (clave TEXT PRIMARY KEY,valor TEXT NOT NULL,version TEXT,cuando INTEGER NOT NULL)`;
const limpio=(x,re)=>{if(!re.test(x??''))throw new Error('valor_invalido');return x;};
export async function anotar(query,clave,valor,version='',ahora=Date.now()){
 limpio(clave,/^[a-z_]{1,40}$/);limpio(valor,/^[a-z0-9_: ]{1,200}$/);limpio(version,/^[0-9a-f]{0,40}$/);
 await query(ESQUEMA);
 await query(`INSERT INTO ${TABLA}(clave,valor,version,cuando) VALUES(?,?,?,?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor,version=excluded.version,cuando=excluded.cuando`,[clave,valor,version,ahora]);
}
export async function leer(query){
 await query(ESQUEMA);
 return (await query(`SELECT clave,valor,version,cuando FROM ${TABLA} ORDER BY clave`)).map(f=>({clave:f.clave,valor:f.valor,version:f.version,cuando:new Date(Number(f.cuando)).toISOString()}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [,,orden,...resto]=process.argv;
 if(orden==='anotar')await anotar(d1Client(),...resto);
 else if(orden==='leer')for(const f of await leer(d1Client()))console.log(JSON.stringify(f));
 else process.exitCode=2;
}
