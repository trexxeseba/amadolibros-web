// Resumen de la subida de SBS para el parte de las 07:00 y cuenta de días seguidos sin fallas (Seba, 23/12/2026).
// Un día cuenta si la subida corrió, ninguna corrida falló ni quedó a medias, nadie la reinició a mano, no hay libros
// trabados y no hay duplicados con Hermes, Celesa o Arnoia. Si un día falla, la cuenta vuelve a cero.
import { CORRIDAS, esquema, altasDesde } from '../vintage-cloud/corridas.mjs';
import { resumenCola } from '../vintage-cloud/cola.mjs';

export const OBSERVACION_DESDE = '2026-12-24', DIAS = 7;
const DIAS_SQL = 'CREATE TABLE IF NOT EXISTS vintage_dias (dia TEXT PRIMARY KEY, ok INTEGER NOT NULL, motivos TEXT NOT NULL)';
const NOMBRES = { alta_sin_confirmar: 'alta que nunca se pudo confirmar', skipped_identity: 'datos del libro que no coinciden', skipped_category: 'categoría dudosa', skipped_stock_uncertain: 'sin stock en SBS', skipped_duplicate: 'ya publicado', ya_publicado_por_hermes: 'ya publicado por otra fuente', ip_risk_bloqueada: 'bloqueado por propiedad intelectual', created_item_check_failed: 'quedó distinto de lo que se mandó' };
const nombre = m => NOMBRES[m] ?? (/^ip_risk_/.test(m ?? '') ? `filtro de propiedad intelectual (${m.slice(8).replace(/_/g, ' ')})` : m ?? 'sin motivo');

// Pura: motivos por los que el día no cuenta (vacío = cuenta).
export function motivosDelDia({ corridas, trabados, duplicados }) {
  const m = [], n = f => corridas.filter(f).length;
  if (!corridas.length) m.push('la subida no corrió');
  if (n(c => c.estado === 'fallo')) m.push(`${n(c => c.estado === 'fallo')} corridas fallaron`);
  if (n(c => !c.fin)) m.push(`${n(c => !c.fin)} corridas quedaron a medias`);
  if (n(c => c.manual)) m.push(`${n(c => c.manual)} reinicios a mano`);
  if (trabados) m.push(`${trabados} libros sin terminar`);
  if (duplicados) m.push(`${duplicados} duplicados`);
  return m;
}
// Días seguidos buenos terminando en `hasta`. filas: {dia, ok}.
export function diasSeguidos(filas, hasta, desde = OBSERVACION_DESDE) {
  const ok = new Map(filas.map(f => [f.dia, Boolean(f.ok)]));
  let n = 0;
  for (let t = Date.parse(hasta + 'T00:00:00Z'); ; t -= 86400000) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (d < desde || !ok.get(d)) return n;
    n++;
  }
}
export async function leerSubida({ query, dia, deHermes = [] }) {
  await esquema(query); await query(DIAS_SQL);
  const corridas = await query(`SELECT inicio,fin,estado,motivo,pendientes,manual FROM ${CORRIDAS} WHERE inicio>=? AND inicio<? ORDER BY inicio`, [dia.desde, dia.hasta]);
  const cola = await resumenCola(query), publicados = await altasDesde(query, dia.desde, dia.hasta);
  const ajenos = new Set(deHermes);
  const duplicados = (await query("SELECT isbn FROM ml_vintage_pub_receipts WHERE seller_id='2341378249' AND state='published' AND updated_at>=? AND updated_at<?", [dia.desde, dia.hasta])).filter(r => ajenos.has(String(r.isbn))).length;
  const motivos = motivosDelDia({ corridas, trabados: cola.trabados, duplicados });
  if (dia.iso >= OBSERVACION_DESDE) await query('INSERT INTO vintage_dias(dia,ok,motivos) VALUES(?,?,?) ON CONFLICT(dia) DO UPDATE SET ok=excluded.ok,motivos=excluded.motivos', [dia.iso, motivos.length ? 0 : 1, JSON.stringify(motivos)]);
  const seguidos = diasSeguidos(await query('SELECT dia,ok FROM vintage_dias'), dia.iso);
  return { fecha: dia.fecha, publicados, pendientes: corridas.filter(c => c.pendientes != null).at(-1)?.pendientes ?? null, apartados: cola.apartados, en_proceso: cola.en_proceso, trabados: cola.trabados, motivosCola: cola.motivos, duplicados, corridas: corridas.length, reprogramadas: corridas.filter(c => c.estado === 'reprogramado').length, motivos, seguidos, enObservacion: dia.iso >= OBSERVACION_DESDE };
}
export function lineasSubida(s) {
  const n = x => x === null || x === undefined ? 'sin dato' : Number(x).toLocaleString('es-UY');
  return [
    `Subida de SBS del ${s.fecha}: ${n(s.publicados)} publicados, ${n(s.pendientes)} pendientes, ${n(s.apartados)} apartados, ${n(s.en_proceso)} en proceso, ${n(s.duplicados)} duplicados.`,
    `Corridas: ${n(s.corridas)}, de las cuales ${n(s.reprogramadas)} esperaron y siguieron en la próxima hora.`,
    ...(s.motivosCola?.length ? [`Apartados por motivo: ${s.motivosCola.map(m => `${nombre(m.motivo)} ${n(m.n)}`).join('; ')}.`] : []),
    s.enObservacion ? (s.motivos.length ? `En observación: la cuenta vuelve a cero (${s.motivos.join(', ')}).` : s.seguidos >= DIAS ? `Terminado: ${s.seguidos} días seguidos sin fallas.` : `En observación, día ${s.seguidos} de ${DIAS}.`) : 'En observación: la cuenta de 7 días empieza el 24/12.',
  ];
}
