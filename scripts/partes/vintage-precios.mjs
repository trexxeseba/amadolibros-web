// Precio Ganador de Vintage en el parte de las 07:00 (Seba, 23/12/2026): precios cambiados, choques con la subida y la
// cuenta de 7 días sin que la demore. Reemplaza al mail de las 21:00.
// Choque: una tanda y una subida que estuvieron las dos en marcha más de un minuto (lo que tarda en terminar el libro que
// tenía en la mano y soltar el turno).
import fs from 'node:fs';
import { CORRIDAS } from '../vintage-cloud/corridas.mjs';
import { esquema, TANDAS, CAMBIOS, TURNO_MS } from '../../precio-ganador/src/turno.mjs';
import { diasSeguidos, DIAS } from './vintage-subida.mjs';

export const DESDE = '2026-12-24', MARGEN_MS = 60000;
const TABLA = 'vintage_pg_dias';
// Apagado (Seba, 23/12/2026): sin Precio Ganador no puede haber choques, así que esos días no suman a la cuenta de 7.
const apagadoHoy = () => JSON.parse(fs.readFileSync(new URL('../../precio-ganador/modo.json', import.meta.url), 'utf8')).vintage !== 'real';

// Pura. Sin fin anotado, una tanda cuenta hasta que vence su turno, y una subida hasta 2 horas.
export const contarChoques = (tandas, subidas) => tandas.filter(t => subidas.some(s =>
  Math.min(t.fin ?? t.inicio + TURNO_MS, s.fin ?? s.inicio + 2 * 3600000) - Math.max(t.inicio, s.inicio) > MARGEN_MS)).length;

export async function leerPrecios({ query, dia, apagado = apagadoHoy() }) {
  await esquema(query);
  await query(`CREATE TABLE IF NOT EXISTS ${TABLA} (dia TEXT PRIMARY KEY, ok INTEGER NOT NULL, choques INTEGER NOT NULL)`);
  const rango = [dia.desde, dia.hasta];
  const tandas = await query(`SELECT inicio,fin,estado,revisados,consultas FROM ${TANDAS} WHERE inicio>=? AND inicio<?`, rango);
  // Una subida que arrancó antes de la medianoche también cuenta.
  const subidas = await query(`SELECT inicio,fin FROM ${CORRIDAS} WHERE inicio>=? AND inicio<?`, [dia.desde - 3 * 3600000, dia.hasta]);
  const cambios = await query(`SELECT estado, COUNT(*) n FROM ${CAMBIOS} WHERE at>=? AND at<? GROUP BY estado`, rango);
  const n = e => Number(cambios.find(c => c.estado === e)?.n ?? 0), choques = contarChoques(tandas, subidas);
  const enObservacion = dia.iso >= DESDE;
  if (enObservacion && !apagado) await query(`INSERT INTO ${TABLA}(dia,ok,choques) VALUES(?,?,?) ON CONFLICT(dia) DO UPDATE SET ok=excluded.ok,choques=excluded.choques`, [dia.iso, choques ? 0 : 1, choques]);
  return { apagado, fecha: dia.fecha, cambiados: n('aplicado'), sin_confirmar: n('enviado'), choques, tandas: tandas.length, a_medias: tandas.filter(t => !t.fin || t.estado === 'fallo').length,
    revisados: tandas.reduce((a, t) => a + (Number(t.revisados) || 0), 0), enObservacion, seguidos: diasSeguidos(await query(`SELECT dia,ok FROM ${TABLA}`), dia.iso, DESDE) };
}
export function lineasPrecios(p) {
  return [
    `Precio Ganador del ${p.fecha}: ${p.cambiados} precios cambiados, ${p.choques} choques con la subida, ${p.tandas} tandas, ${p.revisados} libros revisados.${p.tandas || p.apagado ? '' : ' No corrió: arranca cuando la subida completa el tope del día.'}`,
    ...(p.sin_confirmar ? [`Cambios de precio sin confirmar: ${p.sin_confirmar}. Se resuelven en la próxima tanda.`] : []),
    ...(p.a_medias ? [`Tandas que se cortaron: ${p.a_medias}.`] : []),
    p.apagado ? 'Precio Ganador apagado mientras se estabiliza la subida: no baja, sube ni reajusta precios. Su cuenta de 7 días está en pausa.'
      : !p.enObservacion ? 'Precio Ganador en observación: la cuenta de 7 días empieza el 24/12.'
      : p.choques ? 'Precio Ganador en observación: la cuenta vuelve a cero.'
        : p.seguidos >= DIAS ? `Resuelto: ${p.seguidos} días seguidos sin demorar la subida.` : `Precio Ganador en observación, día ${p.seguidos} de ${DIAS}.`,
  ];
}
