// Informe diario de Mercado Ads de Amado Libros, sin IA y de SÓLO LECTURA (el cliente sólo hace GET).
// Reemplaza a la tarea programada de Claude "LIBROS - Informe Mercado Ads 20:17", que leía la consola
// con el Chrome de la PC de casa.
//
//   node agentes-ml/src/informe-ads.mjs --salida DIR [--fecha AAAA-MM-DD]   (por defecto, hoy en Montevideo)
//   node agentes-ml/src/informe-ads.mjs --mail DIR/informe-ads.json [--prueba]
//
// Qué cuenta: gasto de hoy, gasto del mes contra el tope mensual (agentes-ml/src/guardas.mjs), lo que
// vendieron los anuncios (directo + indirecto, como en la consola) y cómo viene cada campaña en 7 días.
// El repo es público: el log sólo dice qué pasos terminaron. Los números van al mail.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTA, fechaMontevideo } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { evaluarGastoAds } from './guardas.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';
import { formatoML, avisoUnico } from '../../scripts/lib/mail-ml.mjs';

const DIA = 86400000, ADV = 51659, SITE = 'MLU', H = { headers: { 'Api-Version': '2' } }, FANTASMA = '301999953';
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? 0 : Number(v);
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];
const pesos = n => '$' + Math.round(n).toLocaleString('es-UY');
const veces = (ventas, gasto) => gasto > 0 ? (ventas / gasto).toFixed(1).replace('.', ',') : '-';
export const sumarDias = (f, n) => new Date(Date.parse(`${f}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
export const diasDelMes = f => new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)), 0)).getUTCDate();

// Suma gasto y ventas de una lista de campañas. Función pura.
export function totalizar(campanas) {
  let gasto = 0, ventas = 0;
  for (const c of campanas) { gasto += num(c.metrics?.cost); ventas += num(c.metrics?.total_amount); }
  return { gasto: Math.round(gasto), ventas: Math.round(ventas) };
}

// Arma el informe con lo leído. Función pura: hoy, semana (7 días) y mes son listas de campañas con metrics.
export function armarInformeAds({ fecha, hoy, semana, mes, tope }) {
  const tHoy = totalizar(hoy), tSem = totalizar(semana), tMes = totalizar(mes);
  const dia = Number(fecha.slice(8, 10)), dias = diasDelMes(fecha);
  const proyeccion = Math.round(tMes.gasto / dia * dias);
  const estado = evaluarGastoAds(tMes.gasto, tope);
  const hoyPorId = new Map(hoy.map(c => [String(c.id), c]));
  const filas = semana.map(c => ({ nombre: String(c.name ?? c.id), activa: String(c.status ?? '').toLowerCase() === 'active', gasto7: Math.round(num(c.metrics?.cost)), ventas7: Math.round(num(c.metrics?.total_amount)), gastoHoy: Math.round(num(hoyPorId.get(String(c.id))?.metrics?.cost)) }))
    .filter(f => f.gasto7 > 0 || f.activa).sort((a, b) => b.gasto7 - a.gasto7);
  const sinVentas = filas.filter(f => f.gasto7 > 0 && f.ventas7 === 0);
  const pierden = filas.filter(f => f.gasto7 > 0 && f.ventas7 > 0 && f.ventas7 < f.gasto7);
  const alerta = estado.estado === 'superado' ? 'TOPE SUPERADO' : estado.estado === 'alerta' ? 'cerca del tope' : proyeccion > estado.tope ? 'el ritmo pasa el tope' : '';
  const l = [];
  l.push(`Mercado Ads de Amado Libros, ${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}.`, '');
  l.push('HOY');
  l.push(`- Gastado: ${pesos(tHoy.gasto)}. Vendido por anuncios: ${pesos(tHoy.ventas)} (el día todavía no cerró: Mercado Libre termina de sumar ventas más tarde).`, '');
  l.push('MES');
  l.push(`- Gastado en el mes: ${pesos(tMes.gasto)} de un tope de ${pesos(estado.tope)} (${Math.round(estado.pct ?? 0)} %). Quedan ${pesos(estado.restante ?? 0)}.`);
  l.push(`- A este ritmo el mes cierra en ${pesos(proyeccion)}${proyeccion > estado.tope ? ', por encima del tope' : ', dentro del tope'}.`);
  l.push(`- Vendido por anuncios en el mes: ${pesos(tMes.ventas)}. Cada peso gastado trajo ${veces(tMes.ventas, tMes.gasto)} de venta.`, '');
  l.push('ÚLTIMOS 7 DÍAS');
  l.push(`- Gastado: ${pesos(tSem.gasto)}. Vendido: ${pesos(tSem.ventas)}. Cada peso gastado trajo ${veces(tSem.ventas, tSem.gasto)} de venta.`, '');
  l.push('POR CAMPAÑA (7 días, de mayor a menor gasto)');
  if (!filas.length) l.push('- No hay campañas con gasto ni activas.');
  for (const f of filas.slice(0, 25)) l.push(`- ${f.nombre}${f.activa ? '' : ' (pausada)'}: gastó ${pesos(f.gasto7)}, vendió ${pesos(f.ventas7)} (${veces(f.ventas7, f.gasto7)} por peso). Hoy: ${pesos(f.gastoHoy)}.`);
  l.push('', 'PARA MIRAR');
  if (!sinVentas.length && !pierden.length && !alerta) l.push('- Nada: ninguna campaña gastó sin vender y el mes viene dentro del tope.');
  if (alerta) l.push(`- Tope mensual: ${alerta}.`);
  for (const f of sinVentas) l.push(`- ${f.nombre}: gastó ${pesos(f.gasto7)} en 7 días y no vendió nada.`);
  for (const f of pierden) l.push(`- ${f.nombre}: vendió menos (${pesos(f.ventas7)}) de lo que gastó (${pesos(f.gasto7)}) en 7 días.`);
  l.push('', 'Este informe sólo lee. No pausa ni cambia campañas.');
  return { fecha, hoy: tHoy, semana: tSem, mes: tMes, proyeccion, tope: estado, alerta, campanas: filas.length, para_mirar: sinVentas.length + pierden.length + (alerta ? 1 : 0), texto: l.join('\n') };
}

export const asunto = (r, prueba = false) => `${prueba ? 'PRUEBA - ' : ''}${r.alerta ? 'ALERTA publicidad. ' : ''}Mercado Ads ${r.fecha}: hoy ${pesos(r.hoy.gasto)}, mes ${pesos(r.mes.gasto)} de ${pesos(r.tope.tope)}`;

async function leerCampanas(ml, desde, hasta) {
  const base = `/advertising/${SITE}/advertisers/${ADV}/product_ads`, cs = [];
  for (let off = 0; off < 500; off += 50) {
    const r = await ml.sonda(`${base}/campaigns/search?limit=50&offset=${off}&date_from=${desde}&date_to=${hasta}&metrics=cost,direct_amount,indirect_amount,total_amount`, H);
    if (!r.ok) throw new Error(`ads_http_${r.status}`);
    cs.push(...lista(r.json).filter(c => String(c.id) !== FANTASMA));
    if (lista(r.json).length < 50) break;
  }
  return cs;
}

async function armar(args) {
  const opt = n => args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : '';
  const salida = opt('salida') || 'salida', fecha = opt('fecha') || fechaMontevideo(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('fecha_invalida');
  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 2, soloLectura: true });
  const hoy = await leerCampanas(ml, fecha, fecha); console.log('Hoy leído');
  const semana = await leerCampanas(ml, sumarDias(fecha, -6), fecha); console.log('Últimos 7 días leídos');
  const mes = await leerCampanas(ml, fecha.slice(0, 8) + '01', fecha); console.log('Mes leído');
  const r = armarInformeAds({ fecha, hoy, semana, mes });
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'informe-ads.json'), JSON.stringify(r));
  console.log(`Informe armado: ${r.campanas} campañas, ${r.para_mirar} puntos para mirar`);
}

async function mandar(args) {
  const r = JSON.parse(readFileSync(args[args.indexOf('--mail') + 1], 'utf8')), prueba = args.includes('--prueba');
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) { console.log('Sin RESEND_API_KEY: no se manda'); process.exit(1); }
  if (!(await avisoUnico(`informe-ads-ml-${r.fecha}${prueba ? '-prueba' : ''}`))) { console.log('Ya se mandó el informe de ese día'); return; }
  const { texto, html } = formatoML({
    app: 'GitHub Actions de amadolibros-web', proyecto: 'Mercado Ads de Amado Libros',
    cometido: 'Contar cada noche cuánto se gastó en publicidad, cuánto queda del tope del mes y qué vendieron los anuncios',
    texto: r.texto,
    desactivar: ['Apagarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, "ML informe de Mercado Ads", menú de los tres puntos, Disable workflow.', 'Cambiar la hora: línea cron de .github/workflows/ml-informe-ads.yml. Cambiar la casilla: INFORME_ADS_TO en ese archivo.', 'Cambiar el tope mensual: adsMensualMaxUyu en agentes-ml/src/guardas.mjs.'],
  });
  const to = (process.env.INFORME_ADS_TO || 'sebastian@amadolibros.com').split(',').map(s => s.trim()).filter(Boolean);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `informe-ads-${r.fecha}${prueba ? '-prueba' : ''}` },
    body: JSON.stringify({ from: process.env.REPORT_EMAIL_FROM || 'Amado Libros <web@notificaciones.amadolibros.com>', to, subject: asunto(r, prueba), html, text: texto }),
    signal: AbortSignal.timeout(30000),
  });
  console.log(res.ok ? 'Mail enviado' : `Resend respondió ${res.status}`);
  if (!res.ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  const args = process.argv.slice(2);
  (args.includes('--mail') ? mandar(args) : armar(args)).catch(e => { console.error('informe-ads:', e?.message); process.exit(1); });
}
