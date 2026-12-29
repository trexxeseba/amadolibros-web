// Parte corto de Amado Vintage, una vez por día, sin IA (.github/workflows/vintage-parte.yml).
// Reemplaza a la tarea programada de Claude "Parte corto de Vintage" (Seba, 18/11/2026).
//
// Sólo lee la API de GitHub: la última corrida del vigía (vintage-vigia.yml) y las últimas del
// publicador (D1, corre en el servidor). No llama a Mercado Libre, no cambia nada y no publica.
// Si hay freno, infracción o aviso, el freno ya lo puso el vigía: acá sólo se avisa fuerte.
// El mail lleva conteos y estados, nunca claves ni montos.
//
//   node scripts/partes/vintage-parte.mjs
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs/promises';
import { cliente, ultimoJson, jsonDespuesDe, horasDesde, horaUy } from './github.mjs';
import { sendMail } from '../vintage-cloud/aviso.mjs';
import { d1Client } from '../vintage-cloud/d1.mjs';
import { leerSubida, lineasSubida } from './vintage-subida.mjs';
import { leerPrecios, lineasPrecios } from './vintage-precios.mjs';

export const VIGIA_MAX_HORAS = 2;
const pct = n => n === null || n === undefined ? 'sin dato' : `${(n * 100).toFixed(1).replace('.', ',')} %`;

// Arma el parte con lo leído. Pura: sin red.
//  vigia: {corrida, salida}  ·  nube: {corridas, ultimaOk, reporte}
//  memoria: lo que ya se avisó en partes anteriores ({restriccion, hermes_ciego_desde, hermes_avisado_at}), o null si no
//  se pudo leer (entonces se avisa todo, como antes). Devuelve la memoria nueva para guardar.
export const HERMES_REPETIR_DIAS = 7;
export function armar({ vigia, nube, dia = null, subida = null, precios = null, memoria = null, ahora = Date.now() }) {
  const fuerte = [], mem = memoria ? { ...memoria } : null;
  const v = vigia?.salida, pi = v?.vigia_pi, s = v?.senales;

  // 1. Publicador
  const corridas = nube?.corridas ?? [], fallidas = corridas.filter(c => c.conclusion !== 'success').length;
  const r = nube?.reporte, freno = r?.freno;
  let publicador = 'Publicador: sin corridas para leer.';
  if (nube?.ultimaOk) {
    const partes = [`última corrida buena ${horaUy(nube.ultimaOk.updated_at)}`];
    if (r?.estado) partes.push(`estado ${r.estado}`);
    if (freno) partes.push(`${freno.altas_hoy} altas hoy de ${freno.tope_diario}`);
    if (r?.publicacion?.publicados_total != null) partes.push(`total ${r.publicacion.publicados_total}`);
    partes.push(fallidas ? `${fallidas} de las últimas ${corridas.length} corridas fallaron` : `las últimas ${corridas.length} corridas terminaron bien`);
    publicador = `Publicador: ${partes.join(', ')}.`;
  }
  if (fallidas) fuerte.push(`el publicador falló en ${fallidas} de las últimas ${corridas.length} corridas`);
  if (!nube?.ultimaOk) fuerte.push('no hay ninguna corrida buena del publicador entre las últimas');
  if (r?.estado === 'frenado_por_infraccion_pi') fuerte.push('el publicador está frenado');
  if (r?.estado === 'frenado_por_vigia_sin_lectura') fuerte.push('el publicador está frenado: el vigía lleva más de 2 horas sin poder leer la cuenta (se libera solo cuando vuelva a leer)');

  // 2. Riesgo
  let riesgo = 'Riesgo: no se pudo leer la salida del vigía.';
  if (!vigia?.corrida) fuerte.push('no hay corridas del vigía');
  else if (horasDesde(vigia.corrida.updated_at, ahora) > VIGIA_MAX_HORAS) fuerte.push(`el vigía no corre desde ${horaUy(vigia.corrida.updated_at)}`);
  if (vigia?.corrida && !v) fuerte.push('la última corrida del vigía no dejó su resultado');
  if (v && v.ok === false) { fuerte.push(`el vigía falló (${v.error ?? 'sin detalle'})`); riesgo = `Riesgo: el vigía falló (${v.error ?? 'sin detalle'}).`; }
  if (v?.ok) {
    riesgo = `Riesgo: ${pi?.nuevas_pi ?? 0} infracciones nuevas, ${pi?.denuncias_abiertas ?? 'sin dato de'} denuncias abiertas, ${s?.avisos_nuevos ?? 0} avisos nuevos, freno ${pi?.freno ? 'PUESTO' : 'libre'}.`;
    if (pi?.freno) fuerte.push(`freno puesto (${pi.freno.motivo ?? 'sin motivo'})`);
    if (pi?.nuevas_pi > 0) fuerte.push(`${pi.nuevas_pi} infracciones nuevas`);
    if (s?.avisos_pi > 0) fuerte.push(`${s.avisos_pi} avisos de propiedad intelectual`);
    if (s?.avisos_graves > 0) fuerte.push(`${s.avisos_graves} avisos de sanción`);
    if (s?.reputacion_frena) fuerte.push('la reputación empeoró');
    if (s?.error) fuerte.push(`no se leyeron avisos ni reputación (${s.error})`);
  }

  // 3. Reputación
  const rep = s?.reputacion;
  const reputacion = rep ? `Reputación: nivel ${rep.level ?? 'sin dato'}, cancelaciones ${pct(rep.cancelaciones)}, reclamos ${pct(rep.reclamos)}, demoras ${pct(rep.demoras)}, ${rep.ventas ?? 'sin dato de'} ventas.` : 'Reputación: sin dato.';

  // 4. Restricción: mientras todas las muestras digan non_trusted_seller, sigue puesta.
  const comp = s?.competencia;
  let restriccion = 'Restricción: sin dato de la foto de competencia.';
  if (comp?.total > 0) {
    const no = Object.entries(comp.por_razon ?? {}).filter(([k]) => /non_trusted_seller/.test(k)).reduce((a, [, n]) => a + n, 0);
    restriccion = `Restricción: ${no} de ${comp.total} muestras con non_trusted_seller (${Math.round(no * 100 / comp.total)} %).`;
    // 18/12/2026 (Seba): se avisa una sola vez, el día que cambia, no todos los días.
    const estado = no < comp.total ? 'levantada' : 'puesta';
    const aviso = estado === 'levantada'
      ? `la proporción non_trusted_seller bajó de 100 % (${no} de ${comp.total}): señal de que levantaron la restricción`
      : `volvió la restricción: ${no} de ${comp.total} muestras con non_trusted_seller`;
    if (!mem) { if (estado === 'levantada') fuerte.push(aviso); }
    else {
      if (mem.restriccion && mem.restriccion !== estado) fuerte.push(aviso);
      mem.restriccion = estado;
    }
  }

  // 5. Altas de ayer de TODAS las fuentes, retenidos por el filtro (18/12/2026: un solo mail por día).
  const extra = [];
  if (dia) {
    const a = dia.altas;
    if (a) {
      const fuentes = [
        ['SBS', a.sbs], ['Arnoia', a.arnoia], ['Librerías', a.librerias],
        ['Celesa', a.celesa], ['Novedades', a.novedades], ['HERMES_PROMOSML', a.hermes || null], ['Otras', a.otras || null],
      ].filter(([, cantidad]) => cantidad != null);
      const total = fuentes.reduce((suma, [, cantidad]) => suma + cantidad, 0);
      extra.push(`Altas del ${dia.fecha}: ${total} en total. Tope diario: ${dia.tope ?? 'sin dato'}.`);
      for (const [nombre, cantidad] of fuentes) extra.push(`- ${nombre} ${cantidad}`);
      if (dia.tope && total < dia.tope * 0.8) fuerte.push(`ayer se publicaron ${total} de ${dia.tope} (menos del 80 % del tope)`);
    } else extra.push(`Altas del ${dia.fecha}: sin dato (${dia.errorAltas ?? 'no se pudo leer'}).`);
    const ret = dia.retenidos;
    if (Array.isArray(ret)) {
      extra.push(`Libros retenidos por el filtro el ${dia.fecha}: ${ret.length}.`);
      for (const r of ret.slice(0, 60)) extra.push(`- ${r.titulo || '(sin título)'} | ${r.editorial || 'sin editorial'} | ${r.motivo}`);
      if (ret.length > 60) extra.push(`- y ${ret.length - 60} más (lista completa: workflow "Vintage nube", acción listar_en_riesgo).`);
    } else extra.push(`Libros retenidos: sin dato (${dia.errorRetenidos ?? 'no se pudo leer'}).`);
    // 18/12/2026 (Seba, opción B): chequeo de Hermes y fichas nuevas de Hermes apagados. Ya no se avisa que está ciego.
    if (mem) { delete mem.hermes_ciego_desde; delete mem.hermes_avisado_at; }
  }

  if (subida?.trabados) fuerte.push(`${subida.trabados} libros llevan más de 2 días sin terminar ni apartarse`);
  if (precios?.choques) fuerte.push(`${precios.choques} choques entre Precio Ganador y la subida (tienen que ser cero)`);
  const lineas = [...(precios ? [...lineasPrecios(precios), ''] : []), ...(subida ? [...lineasSubida(subida), ''] : []), publicador, riesgo, reputacion, restriccion, ...(extra.length ? ['', ...extra] : [])];
  return {
    atencion: fuerte.length > 0,
    asunto: fuerte.length ? `ATENCIÓN: ${fuerte[0]}` : 'todo normal',
    texto: (fuerte.length ? `ATENCIÓN:\n${fuerte.map(f => `- ${f}`).join('\n')}\n\n` : '') + lineas.join('\n'),
    lineas, fuerte, memoria: mem,
  };
}

// Día anterior en Montevideo (UTC-3): fecha dd/mm y límites en milisegundos.
export function diaAnteriorUy(ahora = Date.now()) {
  const H = 3600000, D = 24 * H;
  const inicioHoy = Math.floor((ahora - 3 * H) / D) * D + 3 * H;
  const desde = inicioHoy - D, hasta = inicioHoy;
  const iso = new Date(desde - 3 * H).toISOString().slice(0, 10), [y, m, d] = iso.split('-');
  return { desde, hasta, iso, fecha: `${d}/${m}/${y}` };
}
// Fuente de una entrada de publicadas-vintage.json: el campo "fuente" (novedades, celesa, arnoia…); sin él, la clave
// ("arnoia:…", o la ficha de Hermes MLU…).
export const fuenteDe = (clave, p = {}) => p?.fuente ? String(p.fuente) : /^MLU\d+$/.test(clave) ? 'hermes' : (String(clave).split(':')[0] || 'otras');

export function contarAltasHermesDatos(publicadas, { desde, hasta }) {
  const c = { hermes: 0, novedades: 0, celesa: 0, arnoia: 0, librerias: 0, otras: 0 };
  for (const [clave, p] of Object.entries(publicadas ?? {})) {
    if (!p?.item_id || !(Number(p.ts) >= desde && Number(p.ts) < hasta)) continue;
    const f = fuenteDe(clave, p);
    c[Object.hasOwn(c, f) ? f : 'otras']++;
  }
  return c;
}

export function estadoHermes(historial) {
  if (!Array.isArray(historial) || !historial.length) return null;
  const fechas = [...new Set(historial.map(r => r.fecha))].sort();
  const ult = fechas.at(-1), filas = historial.filter(r => r.fecha === ult);
  const n = e => filas.filter(r => r.estado === e).length;
  let ciegoDesde = null;
  if (n('error') === filas.length) {
    for (let i = fechas.length - 1; i >= 0; i--) { const f = historial.filter(r => r.fecha === fechas[i]); if (f.every(r => r.estado === 'error')) ciegoDesde = fechas[i]; else break; }
  }
  const dmy = f => f ? f.split('-').reverse().join('/') : null;
  return { fecha: dmy(ult), ofrece: n('ofrece'), sin_oferta: n('sin_oferta'), error: n('error'), ciegoDesde: dmy(ciegoDesde) };
}

// Lo del día anterior: altas de todas las fuentes (D1 para SBS, rama hermes-datos para el resto), retenidos (D1) y Hermes.
export async function leerDia({ gh, repo, query, tope = null, ahora = Date.now() }) {
  const dia = diaAnteriorUy(ahora), out = { fecha: dia.fecha, tope };
  let sbs = null, otras = null;
  try { sbs = Number((await query("SELECT COUNT(*) n FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND created_at>=? AND created_at<?", ['2341378249', dia.desde, dia.hasta]))[0]?.n ?? 0); }
  catch (e) { out.errorAltas = 'D1: ' + (e.code ?? 'error'); }
  try { otras = contarAltasHermesDatos(JSON.parse(await gh.archivo(repo, 'publicadas-vintage.json', 'hermes-datos')), dia); }
  catch (e) { out.errorAltas = (out.errorAltas ? out.errorAltas + ', ' : '') + 'hermes-datos: ' + (e.message ?? 'error'); }
  if (sbs !== null && otras) out.altas = { sbs, ...otras };
  try { out.retenidos = await query('SELECT titulo,editorial,motivo FROM ml_vintage_en_riesgo WHERE creado_at>=? AND creado_at<? ORDER BY creado_at', [dia.desde, dia.hasta]); }
  catch (e) { out.errorRetenidos = 'D1: ' + (e.code ?? 'error'); }
  try { out.hermes = estadoHermes(JSON.parse(await gh.archivo(repo, 'historial.json', 'hermes-datos'))); } catch {}
  return out;
}

// Memoria de avisos del parte en D1: una fila con lo ya avisado. Si D1 falla, el parte sale igual y avisa todo.
const MEMORIA_SQL = 'CREATE TABLE IF NOT EXISTS ml_vintage_parte_memoria (clave TEXT PRIMARY KEY, valor TEXT NOT NULL, actualizado_at INTEGER NOT NULL)';
export async function leerMemoria(query) {
  await query(MEMORIA_SQL);
  const [fila] = await query("SELECT valor FROM ml_vintage_parte_memoria WHERE clave='parte'");
  return fila ? JSON.parse(fila.valor) : {};
}
export async function guardarMemoria(query, memoria, ahora = Date.now()) {
  await query("INSERT INTO ml_vintage_parte_memoria (clave, valor, actualizado_at) VALUES ('parte', ?, ?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor, actualizado_at=excluded.actualizado_at", [JSON.stringify(memoria), ahora]);
}

// Las últimas corridas de la subida, que corre en el servidor y las anota en D1. Una sin final de hace más de 3 horas murió.
export async function leerCorridas(query, ahora = Date.now()) {
  const filas = await query('SELECT id,inicio,fin,estado FROM vintage_corridas ORDER BY inicio DESC LIMIT 7');
  const corridas = filas.filter(f => f.fin || ahora - f.inicio > 3 * 3600e3).slice(0, 6).map(f => ({ id: f.id, estado: f.estado, conclusion: f.fin && f.estado !== 'fallo' ? 'success' : 'failure', updated_at: new Date(Number(f.fin || f.inicio)).toISOString() }));
  const ultimaOk = corridas.find(c => c.conclusion === 'success') ?? null;
  return { corridas, ultimaOk, reporte: ultimaOk ? { estado: ultimaOk.estado } : null };
}

export async function leer({ gh, repo, query = null }) {
  const [corridaVigia] = await gh.corridas(repo, 'vintage-vigia.yml', 1);
  const salida = corridaVigia ? ultimoJson(await gh.registro(repo, corridaVigia.id), '{"ok":') : null;
  if (query) return { vigia: { corrida: corridaVigia ?? null, salida }, nube: await leerCorridas(query) };
  const corridas = await gh.corridas(repo, 'vintage-nube.yml', 6);
  const ultimaOk = corridas.find(c => c.conclusion === 'success') ?? null;
  const reporte = ultimaOk ? jsonDespuesDe(await gh.registro(repo, ultimaOk.id), '=== REPORTE ===') : null;
  return { vigia: { corrida: corridaVigia ?? null, salida }, nube: { corridas, ultimaOk, reporte } };
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY;
  let parte, query = null;
  try {
    const gh = cliente(), leido = await leer({ gh, repo, query: d1Client() });
    let dia = null, memoria = null;
    try { query = d1Client(); memoria = await leerMemoria(query); } catch { memoria = null; }
    try {
      const campaign = JSON.parse(await fs.readFile(new URL('../vintage-local/campaign.json', import.meta.url), 'utf8'));
      const { TOPE_DIARIO_COMPARTIDO } = await import('../../hermes-monitor/lib.mjs');
      dia = await leerDia({ gh, repo, query: query ?? d1Client(), tope: TOPE_DIARIO_COMPARTIDO ?? campaign?.nube?.tope_diario ?? null });
    } catch (e) { dia = { fecha: diaAnteriorUy().fecha, errorAltas: e.message ?? 'error', errorRetenidos: e.message ?? 'error' }; }
    let subida = null;
    try {
      const deHermes = Object.entries(JSON.parse(await gh.archivo(repo, 'publicadas-vintage.json', 'hermes-datos')) ?? {}).filter(([, p]) => p?.item_id).map(([k, p]) => String(p.ean ?? k.split(':').pop()));
      subida = await leerSubida({ query: query ?? d1Client(), dia: diaAnteriorUy(), deHermes });
    } catch (e) { console.error(JSON.stringify({ resumen_subida: 'sin_dato' })); }
    let precios = null;
    try { precios = await leerPrecios({ query: query ?? d1Client(), dia: diaAnteriorUy() }); } catch { console.error(JSON.stringify({ resumen_precios: 'sin_dato' })); }
    parte = armar({ ...leido, dia, subida, precios, memoria });
  }
  catch (error) { parte = { atencion: true, asunto: 'ATENCIÓN: el parte no pudo leer GitHub', texto: `El parte de Vintage no pudo leer las corridas (${/^[a-z0-9_]{1,60}$/.test(error.message) ? error.message : 'error'}).`, fuerte: ['sin lectura'] }; }
  const pie = process.env.RUN_URL ? `\n\nDetalle: ${process.env.RUN_URL}` : '';
  // 18/12/2026 (Seba): el parte llega a las 07:00, no en la tanda de las 20:00.
  const mail = await sendMail({ asunto: parte.asunto, texto: parte.texto + pie, prefijo: 'Vintage parte', inmediato: true });
  // Lo avisado se anota recién con el mail enviado: si el mail falla, mañana se vuelve a avisar.
  if (mail === 'enviado' && parte.memoria && query) { try { await guardarMemoria(query, parte.memoria); } catch {} }
  if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, `## Parte de Vintage\n\n${parte.texto.replace(/\n/g, '  \n')}\n`);
  console.log(JSON.stringify({ atencion: parte.atencion, motivos: parte.fuerte.length, mail }));
  if (mail !== 'enviado') process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await main();
