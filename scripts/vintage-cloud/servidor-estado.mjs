// Qué pasó en el servidor, en D1: así se ve desde afuera sin entrar por SSH. Sólo estados cortos, nunca claves.
//   node scripts/vintage-cloud/servidor-estado.mjs anotar <clave> <valor> [version]   (lo llama servidor/estrenar-sbs.sh)
//   node scripts/vintage-cloud/servidor-estado.mjs leer                               (lo muestra vintage-latido.yml)
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {CORRIDAS,esquema} from './corridas.mjs';
import {TABLA as FICHAS,turnos} from '../librerias/catalogo.mjs';
import {EN_SERVIDOR} from '../librerias/corre-en.mjs';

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
// Fichas que guardó cada librería mudada. "Está leyendo" no alcanza para pasar la siguiente: tiene que haber libros guardados.
// Usa el índice (fuente,estado,leido_at): sólo recorre lo leído en el último día.
export async function librerias(query,ids=EN_SERVIDOR,ahora=Date.now()){
 const t=new Map((await turnos(query)).map(x=>[x.fuente,x])),H=3600000,out=[];
 for(const fuente of ids){
  const [r]=await query(`SELECT COUNT(*) dia,COALESCE(SUM(leido_at>=?),0) hora,MAX(leido_at) ultima FROM ${FICHAS} WHERE fuente=? AND estado='leido' AND leido_at>=?`,[ahora-H,fuente,ahora-24*H]);
  const x=t.get(fuente);
  out.push({libreria:fuente,lector:x?.dueno?.split('-')[0]??null,leyendo:Boolean(x&&x.vence>=ahora),fichas_24h:r.dia,fichas_1h:r.hora,ultima:r.ultima?new Date(Number(r.ultima)).toISOString():null,corte:x?.ultimo?.corte??null});
 }
 return out;
}
// Las últimas subidas de SBS, de la más nueva a la más vieja: "encendido" no alcanza, tiene que haber subido. Las de GitHub empiezan con número.
export async function subidas(query,n=3){
 await esquema(query);
 const codigo=x=>x==null?null:/^[a-z0-9_]{1,60}$/.test(x)?x:'otro';// el informe es público: nada de texto libre
 const hora=x=>x?new Date(Number(x)).toISOString():null;
 return (await query(`SELECT id,inicio,fin,estado,motivo,altas FROM ${CORRIDAS} ORDER BY inicio DESC LIMIT ?`,[n])).map(c=>({subida_sbs:/^\d/.test(c.id)?'github':'servidor',inicio:hora(c.inicio),fin:hora(c.fin),estado:codigo(c.estado),motivo:codigo(c.motivo),altas:c.altas}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [,,orden,...resto]=process.argv;
 if(orden==='anotar')await anotar(d1Client(),...resto);
 else if(orden==='leer'){const q=d1Client();for(const f of [...await leer(q),...await subidas(q),...await librerias(q)])console.log(JSON.stringify(f));}
 else process.exitCode=2;
}
