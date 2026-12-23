// Registro de corridas del publicador y candado de "una sola a la vez" en D1 (Seba, 23/12/2026).
// Lo escribe el publicador; lo leen la vigilancia (vigilancia.mjs) y el resumen diario (scripts/partes/vintage-parte.mjs).
export const CORRIDAS='vintage_corridas',CANDADO='vintage_candado';
const E1=`CREATE TABLE IF NOT EXISTS ${CORRIDAS} (id TEXT PRIMARY KEY,inicio INTEGER NOT NULL,fin INTEGER,estado TEXT,motivo TEXT,altas INTEGER,pendientes INTEGER,intentos INTEGER,manual INTEGER NOT NULL DEFAULT 0)`;
const E2=`CREATE TABLE IF NOT EXISTS ${CANDADO} (id INTEGER PRIMARY KEY CHECK(id=1),dueno TEXT NOT NULL,hasta INTEGER NOT NULL)`;
export const CANDADO_MS=10*60000;
const SELLER='2341378249';
export async function esquema(query){await query(E1);await query(E2);}
// Por la fecha en que quedó publicado y no por la del recibo: un alta rechazada que vuelve a la cola conserva la fecha de
// su primer intento, y el 23/12/2026 9 de 20 no se contaron ni para el tope del día.
export const altasDesde=async(query,desde,hasta=Number.MAX_SAFE_INTEGER)=>Number((await query("SELECT COUNT(*) n FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND updated_at>=? AND updated_at<?",[SELLER,desde,hasta]))[0]?.n??0);

// true = la corrida puede seguir. El candado vence solo a los 10 minutos si la corrida muere.
export async function tomarCandado(query,dueno,ahora=Date.now()){
 await query(`INSERT INTO ${CANDADO}(id,dueno,hasta) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET dueno=excluded.dueno,hasta=excluded.hasta WHERE ${CANDADO}.hasta<=? OR ${CANDADO}.dueno=excluded.dueno`,[dueno,ahora+CANDADO_MS,ahora]);
 const [r]=await query(`SELECT dueno FROM ${CANDADO} WHERE id=1`);
 return !r||r.dueno===dueno;
}
export const soltarCandado=(query,dueno)=>query(`DELETE FROM ${CANDADO} WHERE dueno=?`,[dueno]);
export const anotarInicio=(query,{id,inicio,manual})=>query(`INSERT INTO ${CORRIDAS}(id,inicio,manual) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING`,[id,inicio,manual?1:0]);
export const anotarFin=(query,{id,fin,estado,motivo=null,altas=null,pendientes=null,intentos=1})=>query(`UPDATE ${CORRIDAS} SET fin=?,estado=?,motivo=?,altas=?,pendientes=?,intentos=? WHERE id=?`,[fin,estado,motivo,altas,pendientes,intentos,id]);
// Datos de esta corrida de GitHub. Un relanzamiento de la vigilancia lo firma el robot de GitHub: no cuenta como reinicio a mano.
export const quienSoy=(env=process.env)=>({id:env.GITHUB_RUN_ID?`${env.GITHUB_RUN_ID}.${env.GITHUB_RUN_ATTEMPT??1}`:`local-${Date.now()}`,manual:env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_ACTOR!=='github-actions[bot]'||Number(env.GITHUB_RUN_ATTEMPT??1)>1});
