// Turno de Precio Ganador en Amado Vintage (Seba, 23/12/2026): la subida de libros va siempre primero.
//
// La subida no pide permiso ni mira a Precio Ganador. Es Precio Ganador el que mira a la subida:
//  - para arrancar: sólo si la subida ya completó el tope del día (o no queda nada para subir), si no está corriendo y si
//    Mercado Libre no pidió bajar el ritmo;
//  - antes de cada libro: si la subida tomó su candado o hay una pausa, suelta el turno.
// Si D1 no contesta no se puede saber si la subida quiere el turno: Precio Ganador no corre (la subida sí).
//
// Cada cambio de precio se anota en D1 ANTES de mandarlo: si la corrida se corta y no llega a guardar su estado en el
// repositorio privado, la siguiente lo recupera de ahí y no se pierde el precio original.
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { d1Client } from '../../scripts/vintage-cloud/d1.mjs';
import { CANDADO, CORRIDAS, altasDesde, esquema as esquemaSubida } from '../../scripts/vintage-cloud/corridas.mjs';
import { ESQUEMA as ESQUEMA_RITMO, TABLA as RITMO } from '../../scripts/vintage-cloud/ritmo.mjs';

export const TURNO = 'vintage_pg_turno', TANDAS = 'vintage_pg_tandas', CAMBIOS = 'vintage_pg_cambios';
export const TURNO_MS = 15 * 60000, PAUSA_429_MS = 60 * 60000;
export const MAX_MS = 9 * 60000, MAX_CONSULTAS = 1200, MAX_CONSULTAS_DIA = 2000, HORA_DESDE = 9, HORA_HASTA = 23;
const UY = 3 * 3600000, DIA = 24 * 3600000;
export const inicioDiaUy = t => Math.floor((t - UY) / DIA) * DIA + UY;

export async function esquema(query) {
  await esquemaSubida(query);
  await query(ESQUEMA_RITMO);
  await query(`CREATE TABLE IF NOT EXISTS ${TURNO} (id INTEGER PRIMARY KEY CHECK(id=1), dueno TEXT, hasta INTEGER NOT NULL DEFAULT 0, pausado_hasta INTEGER NOT NULL DEFAULT 0, motivo TEXT)`);
  await query(`INSERT OR IGNORE INTO ${TURNO}(id) VALUES(1)`);
  await query(`CREATE TABLE IF NOT EXISTS ${TANDAS} (id TEXT PRIMARY KEY, inicio INTEGER NOT NULL, fin INTEGER, estado TEXT, revisados INTEGER, cambios INTEGER, consultas INTEGER)`);
  await query(`CREATE TABLE IF NOT EXISTS ${CAMBIOS} (id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL, at INTEGER NOT NULL, tanda TEXT, estado TEXT NOT NULL, entrada TEXT)`);
}

// Una sola consulta: qué hay que respetar ahora mismo. Devuelve el motivo para soltar, o null.
export async function motivoParaSoltar(query, ahora = Date.now()) {
  const [r] = await query(`SELECT (SELECT hasta FROM ${CANDADO} WHERE id=1) subida, (SELECT pausa_hasta FROM ${RITMO} WHERE id=1) pausa, (SELECT pausado_hasta FROM ${TURNO} WHERE id=1) pausado`);
  if (!r) throw new Error('turno_sin_lectura');
  if (Number(r.subida) > ahora) return 'subida';
  if (Number(r.pausa) > ahora) return 'demasiados_pedidos';
  if (Number(r.pausado) > ahora) return 'pausado';
  return null;
}

// ¿Le toca? null = sí; si no, el motivo.
export async function porQueNo(query, { tope, ahora = Date.now() }) {
  const hora = Math.floor((ahora - inicioDiaUy(ahora)) / 3600000);
  if (hora < HORA_DESDE || hora >= HORA_HASTA) return 'fuera_de_horario';
  const soltar = await motivoParaSoltar(query, ahora);
  if (soltar) return soltar;
  const desde = inicioDiaUy(ahora);
  if (await altasDesde(query, desde) < tope) {
    const [u] = await query(`SELECT pendientes FROM ${CORRIDAS} WHERE pendientes IS NOT NULL AND inicio>=? ORDER BY inicio DESC LIMIT 1`, [desde]);
    if (!u || Number(u.pendientes) > 0) return 'quedan_libros_por_subir';
  }
  if (await consultasDeHoy(query, ahora) >= MAX_CONSULTAS_DIA) return 'cupo_diario_de_consultas';
  return null;
}

// Una tanda que murió sin anotar lo que gastó cuenta como si hubiera gastado todo.
export async function consultasDeHoy(query, ahora = Date.now()) {
  const [r] = await query(`SELECT COALESCE(SUM(COALESCE(consultas,?)),0) n FROM ${TANDAS} WHERE inicio>=?`, [MAX_CONSULTAS, inicioDiaUy(ahora)]);
  return Number(r?.n) || 0;
}

// Una tanda a la vez. Si la dueña muere, el turno vence solo.
export async function tomarTurno(query, dueno, ahora = Date.now()) {
  const [r] = await query(`UPDATE ${TURNO} SET dueno=?, hasta=? WHERE id=1 AND (hasta<=? OR dueno=?) RETURNING dueno`, [dueno, ahora + TURNO_MS, ahora, dueno]);
  if (!r) return false;
  await query(`INSERT INTO ${TANDAS}(id,inicio) VALUES(?,?) ON CONFLICT(id) DO NOTHING`, [dueno, ahora]);
  return true;
}
export async function soltarTurno(query, dueno, { fin = Date.now(), estado, revisados, cambios, consultas }) {
  await query(`UPDATE ${TANDAS} SET fin=?, estado=?, revisados=?, cambios=?, consultas=? WHERE id=?`, [fin, estado, revisados, cambios, consultas, dueno]);
  await query(`UPDATE ${TURNO} SET hasta=0 WHERE id=1 AND dueno=?`, [dueno]);
}
export const pausar = (query, hasta, motivo) => query(`UPDATE ${TURNO} SET pausado_hasta=MAX(pausado_hasta,?), motivo=? WHERE id=1`, [hasta, motivo]);

export async function anotarCambio(query, { item, tanda, entrada, ahora = Date.now() }) {
  const [r] = await query(`INSERT INTO ${CAMBIOS}(item_id,at,tanda,estado,entrada) VALUES(?,?,?,'enviado',?) RETURNING id`, [item, ahora, tanda, JSON.stringify(entrada)]);
  return r.id;
}
export const cerrarCambio = (query, id, estado, entrada) => query(`UPDATE ${CAMBIOS} SET estado=?, entrada=? WHERE id=?`, [estado, entrada ? JSON.stringify(entrada) : null, id]);

// Cambios posteriores al último estado guardado: se vuelven a poner en el estado. Devuelve cuántos.
export async function recuperar(query, estado) {
  const filas = await query(`SELECT item_id, entrada FROM ${CAMBIOS} WHERE at>? ORDER BY id`, [Date.parse(estado.actualizado ?? '') || 0]);
  for (const f of filas) { if (f.entrada) estado.publicaciones[f.item_id] = JSON.parse(f.entrada); else delete estado.publicaciones[f.item_id]; }
  return filas.length;
}

export const topeDeSubida = () => Number(JSON.parse(fs.readFileSync(new URL('../../scripts/vintage-local/campaign.json', import.meta.url), 'utf8')).nube?.tope_diario) || 800;

// En el workflow, antes de bajar nada: escribe saltar=si|no.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  let motivo;
  try {
    // Interruptor: modo.json "vintage": "apagado", o la variable PRECIO_GANADOR_DRY_RUN. La subida no se entera.
    const modo = JSON.parse(fs.readFileSync(new URL('../modo.json', import.meta.url), 'utf8')).vintage;
    if (modo !== 'real' || process.env.DRY_VAR === 'true') motivo = 'apagado';
    else { const query = d1Client(); await esquema(query); motivo = await porQueNo(query, { tope: topeDeSubida() }); }
  }
  catch { motivo = 'sin_lectura_de_la_subida'; }
  console.log(motivo ? `No le toca: ${motivo}` : 'Le toca');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `saltar=${motivo ? 'si' : 'no'}\n`);
}
