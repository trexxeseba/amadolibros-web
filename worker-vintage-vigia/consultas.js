// Las tres únicas puertas del Worker a D1. La lógica del vigía real (vigia-pi.mjs) recibe la de sombra: sus tablas
// se cambian por copias propias y cualquier escritura fuera de vintage_vigia_sombra_ corta la corrida.
import {TABLA as RITMO} from '../scripts/vintage-cloud/ritmo.mjs';

export const PREFIJO='vintage_vigia_sombra_';
export const REAL={vistos:'ml_vintage_cloud_infractions_seen',frenos:'ml_vintage_cloud_flags',bloqueados:'ml_vintage_cloud_ip_blocked'};
export const SOMBRA=Object.fromEntries(['vistos','frenos','bloqueados','acciones','diferencias','latidos'].map(n=>[n,PREFIJO+n]));

const problema=code=>Object.assign(new Error(code),{code});
const LEE=/^\s*SELECT\b/i;
const ESCRIBE=/^\s*(?:INSERT(?:\s+OR\s+IGNORE)?\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS|ALTER\s+TABLE)\s+([A-Za-z0-9_]+)/i;
const REEMPLAZOS=Object.keys(REAL).map(k=>[new RegExp(`\\b${REAL[k]}\\b`,'g'),SOMBRA[k]]);

// query(sql, params) como la de d1.mjs, sobre el binding.
const directa=db=>async(sql,params=[])=>(await db.prepare(sql).bind(...params.map(p=>p===undefined?null:p)).all()).results??[];
// Una sola sentencia por consulta; las que no son SELECT, sólo sobre tablas que `permite` acepta.
const conPermiso=(query,permite)=>async(sql,params)=>{
 if(sql.includes(';'))throw problema('consulta_multiple');
 if(!LEE.test(sql)&&!permite(sql.match(ESCRIBE)?.[1]??''))throw problema('escritura_no_permitida');
 return query(sql,params);
};

export function crearConsultas(db){
 const query=directa(db),propia=conPermiso(query,t=>t.startsWith(PREFIJO));
 return {
  // Lee cualquier tabla con su nombre verdadero; no escribe.
  leer:conPermiso(query,()=>false),
  // Escribe sólo en las tablas propias. Puede leer las reales en la misma consulta (copia inicial).
  propia,
  // La que recibe la lógica real: los nombres de las tablas del vigía pasan a ser los de la sombra.
  sombra:(sql,params)=>propia(REEMPLAZOS.reduce((s,[re,n])=>s.replace(re,n),sql),params),
  // Reloj de pedidos compartido con todos los procesos de Vintage.
  ritmo:conPermiso(query,t=>t===RITMO),
 };
}
