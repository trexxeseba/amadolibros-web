// Compara lo que detectó la sombra con lo que detectó el vigía real.
//
// La sombra tiene memoria propia: arranca con una copia de lo ya visto por el real y desde ahí cada uno anota por su lado.
// Que el real corra antes y marque algo como visto no la afecta, porque ella no mira esa marca para decidir si es nuevo.
// Una diferencia recién cuenta cuando dura más de 90 minutos: la sombra corre una vez por hora y el real cada 10 minutos.
import {releaseBrake,brakeOn,blockedSchema,FLAG} from '../scripts/vintage-cloud/vigia-pi.mjs';
import {REAL,SOMBRA} from './consultas.js';

export const GRACIA_MS=90*60*1000;
const ARRANQUE='sombra_arranque',FRENO_REAL='sombra_freno_real';
// Lo que se copia al arrancar, para partir de la misma situación que el real.
const COPIAR=['vigia_armado','avisos_armado',FLAG,'reputacion'];
// Frenos que pone el vigía. Los demás (un cierre no comprobado) los pone el publicador y no se comparan.
const DEL_VIGIA=new Set(['infraccion_pi','aviso_pi','aviso_grave','reputacion','cuenta_restringida']);
const problema=code=>Object.assign(new Error(code),{code});

const guardar=(q,clave,valor,ahora)=>q.propia(`INSERT INTO ${SOMBRA.frenos}(key,value,at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,at=excluded.at`,[clave,valor,ahora]);
const fila=async(q,tabla,clave)=>(await q.leer(`SELECT value,at FROM ${tabla} WHERE key=?`,[clave]))[0]??null;
export const motivoFreno=async(q,tabla)=>{const f=await fila(q,tabla,FLAG);if(!f)return null;try{return JSON.parse(f.value)?.motivo??null;}catch{return null;}};

// Crea las tablas propias y, la primera vez, copia lo ya visto. Devuelve cuándo arrancó la comparación.
export async function preparar(q,ahora){
 await brakeOn(q.sombra,{now:ahora});await blockedSchema(q.sombra); // los esquemas del código real, con nombre de sombra
 await q.propia(`CREATE TABLE IF NOT EXISTS ${SOMBRA.acciones} (id INTEGER PRIMARY KEY AUTOINCREMENT,corrida INTEGER NOT NULL,tipo TEXT NOT NULL,ref TEXT,detalle TEXT,at INTEGER NOT NULL)`);
 await q.propia(`CREATE TABLE IF NOT EXISTS ${SOMBRA.diferencias} (tipo TEXT NOT NULL,ref TEXT NOT NULL,detalle TEXT,desde INTEGER NOT NULL,ultima INTEGER NOT NULL,resuelta INTEGER,PRIMARY KEY(tipo,ref))`);
 let arranque=(await fila(q,SOMBRA.frenos,ARRANQUE))?.at;
 if(!arranque){
  const tablas=await q.leer("SELECT name FROM sqlite_master WHERE type='table' AND name IN (?,?)",[REAL.vistos,REAL.frenos]);
  if(tablas.length<2||!await fila(q,REAL.frenos,'vigia_armado')||!await fila(q,REAL.frenos,'avisos_armado'))throw problema('vigia_real_sin_base');
  // Primero los frenos y al final la marca: si se corta en el medio, la próxima corrida la rehace.
  await q.propia(`INSERT OR IGNORE INTO ${SOMBRA.frenos}(key,value,at) SELECT key,value,at FROM ${REAL.frenos} WHERE key IN (${COPIAR.map(()=>'?').join(',')})`,COPIAR);
  await q.propia(`INSERT OR IGNORE INTO ${SOMBRA.vistos}(id,item_id,subgroup,ip,created,seen_at) SELECT id,item_id,subgroup,ip,created,seen_at FROM ${REAL.vistos}`);
  await guardar(q,ARRANQUE,'1',ahora);arranque=ahora;
 }
 // Si el freno real estaba y ya no está, lo liberó una persona: se libera también el de la sombra.
 const real=await fila(q,REAL.frenos,FLAG),habia=await fila(q,SOMBRA.frenos,FRENO_REAL);
 if(!real&&habia?.value==='1')await releaseBrake(q.sombra);
 await guardar(q,FRENO_REAL,real?'1':'0',ahora);
 return arranque;
}

export async function comparar(q,{arranque,ahora}){
 const difs=[],{vistos:rv,bloqueados:rb}=REAL,{vistos:sv,acciones:sa}=SOMBRA;
 const faltantes=(a,b)=>q.leer(`SELECT a.id,a.ip FROM ${a} a LEFT JOIN ${b} b ON b.id=a.id WHERE a.seen_at>=? AND b.id IS NULL`,[arranque]);
 for(const f of await faltantes(rv,sv))difs.push(['solo_real',f.id,`grave=${f.ip}`]);
 for(const f of await faltantes(sv,rv))difs.push(['solo_sombra',f.id,`grave=${f.ip}`]);
 const ambos=await q.leer(`SELECT s.id,s.ip sip,r.ip rip,s.seen_at sat,r.seen_at rat FROM ${sv} s JOIN ${rv} r ON r.id=s.id WHERE s.seen_at>=? OR r.seen_at>=?`,[arranque,arranque]);
 for(const f of ambos)if(f.sip!==f.rip)difs.push(['clasificacion',f.id,`real=${f.rip} sombra=${f.sip}`]);
 // Eliminar la publicación denunciada: el real la deja bloqueada con ese motivo.
 const hayBloqueos=(await q.leer("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[rb])).length>0;
 for(const f of await q.leer(`SELECT DISTINCT ref FROM ${sa} WHERE tipo='eliminar'${hayBloqueos?` AND ref NOT IN (SELECT item_id FROM ${rb})`:''}`))difs.push(['reaccion_solo_sombra',f.ref,'']);
 if(hayBloqueos)for(const f of await q.leer(`SELECT item_id FROM ${rb} WHERE motivo='reaccion_denuncia_eliminada' AND at>=? AND item_id NOT IN (SELECT ref FROM ${sa} WHERE tipo='eliminar')`,[arranque]))difs.push(['reaccion_solo_real',f.item_id,'']);
 const m=await motivoFreno(q,REAL.frenos),real=DEL_VIGIA.has(m)?m:null,sombra=await motivoFreno(q,SOMBRA.frenos);
 if(real!==sombra)difs.push(['freno','freno',`real=${real} sombra=${sombra}`]);

 for(const [tipo,ref,detalle] of difs)await q.propia(`INSERT INTO ${SOMBRA.diferencias}(tipo,ref,detalle,desde,ultima) VALUES(?,?,?,?,?) ON CONFLICT(tipo,ref) DO UPDATE SET detalle=excluded.detalle,ultima=excluded.ultima,desde=CASE WHEN resuelta IS NULL THEN desde ELSE excluded.desde END,resuelta=NULL`,[tipo,ref,detalle,ahora,ahora]);
 await q.propia(`UPDATE ${SOMBRA.diferencias} SET resuelta=? WHERE resuelta IS NULL AND ultima<?`,[ahora,ahora]);
 const firmes=await q.leer(`SELECT tipo,COUNT(*) n FROM ${SOMBRA.diferencias} WHERE resuelta IS NULL AND ultima-desde>=? GROUP BY tipo`,[GRACIA_MS]);
 const demoras=ambos.filter(f=>f.sat>=arranque&&f.rat>=arranque).map(f=>f.sat-f.rat);
 const real_ok=(await fila(q,REAL.frenos,'vigia_ok'))?.at??null;
 return {coinciden:ambos.length,en_espera:difs.length-firmes.reduce((a,f)=>a+f.n,0),diferencias:Object.fromEntries(firmes.map(f=>[f.tipo,f.n])),
  sombra_vs_real_min:demoras.length?Math.round(demoras.reduce((a,b)=>a+b,0)/demoras.length/60000):null,real_ultima_lectura_min:real_ok?Math.floor((ahora-real_ok)/60000):null};
}
