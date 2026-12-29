// Cuánto le queda al servidor: memoria, intercambio, carga y procesos que el sistema mató por falta de memoria.
// Una medida cada 5 minutos en D1 (servidor_medidas), para decidir con datos si hay que ampliarlo. Sólo números: nada de
// nombres de procesos, claves ni direcciones.
//   node scripts/vintage-cloud/servidor-medidas.mjs medir     (lo llama vintage-medidas.timer)
//   node scripts/vintage-cloud/servidor-medidas.mjs resumen   (lo muestra vintage-latido.yml)
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';

export const TABLA='servidor_medidas',GUARDAR_MS=7*86400000;
const ESQUEMA=`CREATE TABLE IF NOT EXISTS ${TABLA} (cuando INTEGER PRIMARY KEY,mem_total_mb INTEGER NOT NULL,mem_disponible_mb INTEGER NOT NULL,swap_total_mb INTEGER NOT NULL,swap_usado_mb INTEGER NOT NULL,carga1 REAL NOT NULL,carga15 REAL NOT NULL,nucleos INTEGER NOT NULL,muertos_memoria INTEGER NOT NULL,presion_memoria REAL,disco_libre_mb INTEGER)`;
const mb=kb=>Math.round(Number(kb)/1024);
const entero=x=>{const n=Number(x);if(x==null||!Number.isFinite(n)||n<0)throw Object.assign(new Error('medida_invalida'),{code:'medida_invalida'});return n;};

// Lee /proc. Sin un dato obligatorio falla: una medida a medias engaña más que ninguna.
export async function medir({proc='/proc',disco=null}={}){
 const leer=f=>fs.readFile(path.join(proc,f),'utf8');
 const mem=Object.fromEntries((await leer('meminfo')).split('\n').map(l=>l.match(/^(\w+):\s+(\d+)/)).filter(Boolean).map(m=>[m[1],Number(m[2])]));
 const [c1,,c15]=(await leer('loadavg')).trim().split(/\s+/).map(Number);
 const vm=(await leer('vmstat')).match(/^oom_kill (\d+)$/m);
 // Parte del tiempo de los últimos 5 minutos en que algún proceso esperó por memoria. No está en todos los núcleos.
 const psi=(await leer('pressure/memory').catch(()=>'')).match(/^some .*avg300=([\d.]+)/m);
 const nucleos=((await leer('cpuinfo').catch(()=>'')).match(/^processor\s*:/gm)??[]).length||1;
 return {
  mem_total_mb:mb(entero(mem.MemTotal)),mem_disponible_mb:mb(entero(mem.MemAvailable)),
  swap_total_mb:mb(entero(mem.SwapTotal??0)),swap_usado_mb:mb(entero((mem.SwapTotal??0)-(mem.SwapFree??0))),
  carga1:entero(c1),carga15:entero(c15),nucleos,muertos_memoria:entero(vm?.[1]),
  presion_memoria:psi?Number(psi[1]):null,disco_libre_mb:disco==null?null:Math.round(entero(disco)),
 };
}
export async function guardar(query,m,ahora=Date.now()){
 await query(ESQUEMA);
 await query(`INSERT OR REPLACE INTO ${TABLA}(cuando,mem_total_mb,mem_disponible_mb,swap_total_mb,swap_usado_mb,carga1,carga15,nucleos,muertos_memoria,presion_memoria,disco_libre_mb) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
  [ahora,m.mem_total_mb,m.mem_disponible_mb,m.swap_total_mb,m.swap_usado_mb,m.carga1,m.carga15,m.nucleos,m.muertos_memoria,m.presion_memoria,m.disco_libre_mb]);
 await query(`DELETE FROM ${TABLA} WHERE cuando<?`,[ahora-GUARDAR_MS]);
}
// Lo peor del período. muertos_memoria es un contador desde el arranque: cuenta la suba, y si bajó hubo un reinicio.
export async function resumen(query,{horas=24,ahora=Date.now(),cadaMs=5*60000}={}){
 await query(ESQUEMA);
 const f=await query(`SELECT * FROM ${TABLA} WHERE cuando>=? ORDER BY cuando`,[ahora-horas*3600000]);
 if(!f.length)return {medidas:0,horas};
 let muertos=0,reinicios=0,hueco=0;
 for(let i=1;i<f.length;i++){
  const d=f[i].muertos_memoria-f[i-1].muertos_memoria;
  if(d>0)muertos+=d;else if(d<0){reinicios++;muertos+=f[i].muertos_memoria;}
  hueco=Math.max(hueco,f[i].cuando-f[i-1].cuando);
 }
 const col=k=>f.map(x=>x[k]).filter(x=>x!=null),max=k=>col(k).length?Math.max(...col(k)):null,min=k=>col(k).length?Math.min(...col(k)):null;
 return {
  medidas:f.length,horas,cobertura:Math.min(1,Math.round(f.length*cadaMs/(horas*3600000)*100)/100),
  desde:new Date(f[0].cuando).toISOString(),hasta:new Date(f.at(-1).cuando).toISOString(),mayor_hueco_min:Math.round(hueco/60000),
  mem_total_mb:f.at(-1).mem_total_mb,mem_disponible_min_mb:min('mem_disponible_mb'),swap_usado_max_mb:max('swap_usado_mb'),
  carga1_max:max('carga1'),carga15_max:max('carga15'),nucleos:f.at(-1).nucleos,
  muertos_por_memoria:muertos,reinicios,presion_memoria_max:max('presion_memoria'),disco_libre_min_mb:min('disco_libre_mb'),
 };
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const orden=process.argv[2];
 if(orden==='medir'){const s=await fs.statfs('/');await guardar(d1Client(),await medir({disco:s.bavail*s.bsize/1048576}));}
 else if(orden==='resumen')console.log(JSON.stringify({medidas_servidor:await resumen(d1Client())}));
 else{console.error('Uso: servidor-medidas.mjs medir | resumen');process.exit(2);}
}
