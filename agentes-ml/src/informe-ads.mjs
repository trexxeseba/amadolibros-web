// Informe diario de Mercado Ads de Amado Libros, sin IA y de SÓLO LECTURA (el cliente sólo hace GET).
// Reemplaza a la tarea programada de Claude "LIBROS - Informe Mercado Ads 20:17", que leía la consola
// con el Chrome de la PC de casa.
//
//   node agentes-ml/src/informe-ads.mjs --salida DIR [--fecha AAAA-MM-DD]   (por defecto, hoy en Montevideo)
//   node agentes-ml/src/informe-ads.mjs --mail DIR/informe-ads.json [--prueba]
//
// Qué cuenta: gasto de hoy, gasto del mes contra el tope mensual (agentes-ml/src/guardas.mjs), lo que
// vendieron los anuncios (directo + indirecto, como en la consola) cómo viene cada campaña activa en 7 días y qué anuncios activos conviene pausar (30 días).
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
const ventasTxt = n => `${n} ${n === 1 ? 'venta' : 'ventas'}`;
const veces = (ventas, gasto) => gasto > 0 ? (ventas / gasto).toFixed(1).replace('.', ',') : '-';
export const sumarDias = (f, n) => new Date(Date.parse(`${f}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);
export const diasDelMes = f => new Date(Date.UTC(Number(f.slice(0, 4)), Number(f.slice(5, 7)), 0)).getUTCDate();

// Suma gasto y ventas de una lista de campañas. Función pura.
export function totalizar(campanas) {
  let gasto = 0, ventas = 0;
  for (const c of campanas) { gasto += num(c.metrics?.cost); ventas += num(c.metrics?.total_amount); }
  return { gasto: Math.round(gasto), ventas: Math.round(ventas) };
}

// Umbrales para proponer pausar un anuncio (se miden en 30 días, con venta directa + indirecta).
export const UMBRALES = { gastoSinVentas: 100, cpcAlto: 30, clicsMinimos: 3, gastoRevisar: 100 };
const MAX_ANUNCIOS_MAIL = 12;

// Separa los anuncios activos que conviene pausar de los que conviene revisar. Función pura.
// Cada anuncio: { id, item, titulo, campania, m: { cost, clicks, cpc, units_quantity, total_amount } }.
// Si se pasa `apagadas` (ids de campañas que no están activas), sus anuncios no se listan: ya no gastan.
export function clasificarAnuncios(anuncios, nombres = new Map(), apagadas = null) {
  const filas = anuncios.filter(a => !apagadas?.has(String(a.campania))).map(a => {
    const gasto = Math.round(num(a.m?.cost)), clics = num(a.m?.clicks), ventas = Math.round(num(a.m?.total_amount)), unidades = num(a.m?.units_quantity);
    const cpc = num(a.m?.cpc) || (clics > 0 ? num(a.m?.cost) / clics : 0);
    return { id: String(a.id), item: String(a.item ?? ''), titulo: String(a.titulo ?? a.item ?? a.id), campania: nombres.get(String(a.campania)) ?? '', gasto, clics, cpc: Math.round(cpc), ventas, unidades };
  });
  const pausar = [], revisar = [];
  for (const f of filas) {
    if (f.unidades === 0 && f.ventas === 0 && (f.gasto >= UMBRALES.gastoSinVentas || (f.cpc >= UMBRALES.cpcAlto && f.clics >= UMBRALES.clicsMinimos))) {
      pausar.push({ ...f, motivo: `sin ninguna venta en 30 días${f.cpc >= UMBRALES.cpcAlto ? `, con clic caro (${pesos(f.cpc)} cada uno)` : ''}` });
    } else if (f.gasto >= UMBRALES.gastoRevisar && f.ventas < f.gasto) {
      revisar.push({ ...f, motivo: `vendió ${pesos(f.ventas)} y gastó ${pesos(f.gasto)} en 30 días` });
    }
  }
  pausar.sort((a, b) => b.gasto - a.gasto); revisar.sort((a, b) => b.gasto - a.gasto);
  return { pausar, revisar };
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const C = { tinta: '#1f1f1f', gris: '#707070', linea: '#e8e8e8', fondo: '#f6f6f4', rojo: '#b3261e', verde: '#1e7a46', ambar: '#9a6700' };
const tarjeta = (titulo, grande, chico) => `<td style="width:33%;padding:14px 12px;background:${C.fondo};vertical-align:top"><div style="font-size:11px;letter-spacing:.08em;color:${C.gris}">${esc(titulo)}</div><div style="font-size:22px;font-weight:bold;color:${C.tinta};padding-top:4px">${esc(grande)}</div><div style="font-size:12px;color:${C.gris};padding-top:4px">${esc(chico)}</div></td>`;
const seccion = (titulo, cuerpo) => `<div style="padding:28px 0 6px;font-size:12px;letter-spacing:.1em;font-weight:bold;color:${C.gris};border-bottom:1px solid ${C.linea}">${esc(titulo)}</div>${cuerpo}`;

function htmlInforme(d) {
  const { fecha, tHoy, tSem, tMes, proyeccion, ritmo, estado, alerta, filas, clasif, anunciosLeidos, fechaTxt } = d;
  const pct = Math.min(100, Math.round(estado.pct ?? 0)), colorBarra = alerta ? C.rojo : C.verde;
  const sobre = proyeccion > estado.tope;
  const cab = `<div style="font-size:13px;color:${C.gris}">${esc(fechaTxt)}</div><div style="font-size:24px;font-weight:bold;color:${C.tinta};padding:2px 0 14px">Mercado Ads de Amado Libros</div>`
    + (alerta ? `<div style="padding:10px 14px;background:#fdecea;color:${C.rojo};font-weight:bold;font-size:14px">${esc(alerta.charAt(0).toUpperCase() + alerta.slice(1))}</div>` : `<div style="padding:10px 14px;background:#e8f5ee;color:${C.verde};font-weight:bold;font-size:14px">El mes viene dentro del tope</div>`);
  const kpis = `<table role="presentation" width="100%" cellspacing="6" cellpadding="0" style="margin:14px -6px 0;border-collapse:separate"><tr>${tarjeta('HOY', pesos(tHoy.gasto), `vendió ${pesos(tHoy.ventas)}`)}${tarjeta('ÚLTIMOS 7 DÍAS', pesos(tSem.gasto), `vendió ${pesos(tSem.ventas)} · ${veces(tSem.ventas, tSem.gasto)} por peso`)}${tarjeta('MES', pesos(tMes.gasto), `vendió ${pesos(tMes.ventas)} · ${veces(tMes.ventas, tMes.gasto)} por peso`)}</tr></table><div style="font-size:12px;color:${C.gris};padding-top:2px">Hoy: el día no cerró, Mercado Libre termina de sumar ventas más tarde.</div>`;
  const tope = seccion('TOPE DEL MES', `<div style="padding:14px 0 0;font-size:15px;color:${C.tinta}"><b>${pesos(tMes.gasto)}</b> de ${pesos(estado.tope)} <span style="color:${C.gris}">(${Math.round(estado.pct ?? 0)} %)</span></div><div style="margin:8px 0;height:10px;background:${C.linea}"><div style="width:${pct}%;height:10px;background:${colorBarra}"></div></div><div style="font-size:13px;color:${C.gris}">Quedan ${pesos(estado.restante ?? 0)}. Con las campañas activas de hoy (cerca de ${pesos(ritmo)} por día) el mes cierra en <b style="color:${sobre ? C.rojo : C.tinta}">${pesos(proyeccion)}</b>${sobre ? ', por encima del tope' : ', dentro del tope'}.</div>`);

  const filaAnuncio = (a, color) => `<tr><td style="padding:12px 0;border-bottom:1px solid ${C.linea}"><div style="font-size:14px;color:${C.tinta};font-weight:bold">${esc(a.titulo)}</div><div style="font-size:12px;color:${C.gris};padding-top:2px">${esc(a.campania || 'sin campaña')}${a.item ? ` · ${esc(a.item)}` : ''}</div><div style="font-size:13px;color:${color};padding-top:6px">${esc(a.motivo)}</div><div style="font-size:12px;color:${C.gris};padding-top:4px">${a.clics} clics · clic a ${pesos(a.cpc)} · gastó ${pesos(a.gasto)} · ${ventasTxt(a.unidades)}</div></td></tr>`;
  const listaAnuncios = (lista, color) => `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${lista.slice(0, MAX_ANUNCIOS_MAIL).map(a => filaAnuncio(a, color)).join('')}</table>${lista.length > MAX_ANUNCIOS_MAIL ? `<div style="font-size:12px;color:${C.gris};padding-top:8px">y ${lista.length - MAX_ANUNCIOS_MAIL} más, de menor gasto.</div>` : ''}`;
  let anuncios;
  if (!anunciosLeidos) anuncios = seccion('ANUNCIOS', `<div style="padding:12px 0;font-size:13px;color:${C.gris}">Hoy no se pudieron leer los anuncios de Mercado Libre. Mañana vuelve.</div>`);
  else {
    anuncios = seccion(`ANUNCIOS PARA PAUSAR (${clasif.pausar.length})`, clasif.pausar.length ? `<div style="padding:10px 0 0;font-size:12px;color:${C.gris}">Activos, de campañas activas, ordenados por lo que gastaron en 30 días.</div>${listaAnuncios(clasif.pausar, C.rojo)}` : `<div style="padding:12px 0;font-size:13px;color:${C.verde}">Ninguno. Todos los anuncios activos que gastaron vendieron algo en 30 días.</div>`);
    if (clasif.revisar.length) anuncios += seccion(`ANUNCIOS PARA REVISAR (${clasif.revisar.length})`, listaAnuncios(clasif.revisar, C.ambar));
  }

  const th = (t, der = true) => `<td style="padding:8px 0;font-size:11px;color:${C.gris};letter-spacing:.06em${der ? ';text-align:right' : ''}">${t}</td>`;
  const td = (t, der = true, extra = '') => `<td style="padding:10px 0;border-top:1px solid ${C.linea};font-size:13px;color:${C.tinta}${der ? ';text-align:right' : ''}${extra}">${t}</td>`;
  const cuerpoCampanas = filas.length ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:6px"><tr>${th('CAMPAÑA', false)}${th('GASTO')}${th('VENTAS')}${th('VENDIÓ')}${th('POR PESO')}${th('HOY')}</tr>${filas.map(f => {
    const ret = f.gasto7 > 0 ? f.ventas7 / f.gasto7 : null, col = ret === null ? C.gris : ret < 1 ? C.rojo : ret < 3 ? C.ambar : C.verde;
    return `<tr>${td(`<b>${esc(f.nombre)}</b>`, false)}${td(pesos(f.gasto7))}${td(String(f.unidades7))}${td(pesos(f.ventas7))}${td(`<b>${veces(f.ventas7, f.gasto7)}</b>`, true, `;color:${col}`)}${td(pesos(f.gastoHoy))}</tr>`;
  }).join('')}</table><div style="font-size:12px;color:${C.gris};padding-top:6px">Sólo campañas activas, últimos 7 días. VENTAS es la cantidad de unidades; VENDIÓ, el monto.</div>` : `<div style="padding:12px 0;font-size:13px;color:${C.gris}">No hay campañas activas.</div>`;

  return `<div style="max-width:640px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:${C.tinta}">${cab}${kpis}${anuncios}${tope}${seccion('CAMPAÑAS ACTIVAS', cuerpoCampanas)}<div style="padding:24px 0 0;font-size:12px;color:${C.gris}">Este informe sólo lee. No pausa ni cambia campañas ni anuncios.</div></div>`;
}

// Arma el informe con lo leído. Función pura: hoy, semana (7 días) y mes son listas de campañas con metrics;
// anuncios (30 días) es la lista de anuncios o null si no se pudo leer.
export function armarInformeAds({ fecha, hoy, semana, mes, tope, anuncios = null }) {
  const tHoy = totalizar(hoy), tSem = totalizar(semana), tMes = totalizar(mes);
  const dia = Number(fecha.slice(8, 10)), dias = diasDelMes(fecha);
  const estado = evaluarGastoAds(tMes.gasto, tope);
  const hoyPorId = new Map(hoy.map(c => [String(c.id), c]));
  const nombres = new Map(semana.concat(mes, hoy).map(c => [String(c.id), String(c.name ?? c.id)]));
  // Sólo campañas activas: las pausadas no se muestran.
  const filas = semana.filter(c => String(c.status ?? '').toLowerCase() === 'active')
    .map(c => ({ nombre: String(c.name ?? c.id), gasto7: Math.round(num(c.metrics?.cost)), ventas7: Math.round(num(c.metrics?.total_amount)), unidades7: num(c.metrics?.units_quantity), gastoHoy: Math.round(num(hoyPorId.get(String(c.id))?.metrics?.cost)) }))
    .sort((a, b) => b.gasto7 - a.gasto7);
  // Proyección: lo gastado en el mes más lo que gastan por día las campañas que hoy están activas (el mayor entre
  // su promedio de 7 días y lo de hoy) por los días que faltan. Las pausadas ya no gastan y no cuentan.
  const ritmo = Math.round(Math.max(filas.reduce((a, f) => a + f.gasto7, 0) / 7, filas.reduce((a, f) => a + f.gastoHoy, 0)));
  const proyeccion = Math.round(tMes.gasto + ritmo * (dias - dia));
  const apagadas = new Set(semana.concat(mes, hoy).filter(c => c.status && String(c.status).toLowerCase() !== 'active').map(c => String(c.id)));
  const sinVentas = filas.filter(f => f.gasto7 > 0 && f.ventas7 === 0);
  const pierden = filas.filter(f => f.gasto7 > 0 && f.ventas7 > 0 && f.ventas7 < f.gasto7);
  const alerta = estado.estado === 'superado' ? 'TOPE SUPERADO' : estado.estado === 'alerta' ? 'cerca del tope' : proyeccion > estado.tope ? 'el ritmo pasa el tope' : '';
  const clasif = anuncios ? clasificarAnuncios(anuncios, nombres, apagadas) : { pausar: [], revisar: [] };
  const fechaTxt = `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;
  const l = [];
  l.push(`Mercado Ads de Amado Libros, ${fechaTxt}.`, '');
  if (alerta) l.push(`ATENCIÓN: ${alerta}.`, '');
  l.push('RESUMEN');
  l.push(`- Hoy: gastó ${pesos(tHoy.gasto)}, vendió ${pesos(tHoy.ventas)} (el día no cerró; ML termina de sumar ventas más tarde).`);
  l.push(`- 7 días: gastó ${pesos(tSem.gasto)}, vendió ${pesos(tSem.ventas)} (${veces(tSem.ventas, tSem.gasto)} por peso).`);
  l.push(`- Mes: gastó ${pesos(tMes.gasto)} de ${pesos(estado.tope)} (${Math.round(estado.pct ?? 0)} %), vendió ${pesos(tMes.ventas)} (${veces(tMes.ventas, tMes.gasto)} por peso). Quedan ${pesos(estado.restante ?? 0)}.`);
  l.push(`- Con las campañas activas de hoy (cerca de ${pesos(ritmo)} por día) el mes cierra en ${pesos(proyeccion)}${proyeccion > estado.tope ? ', por encima del tope' : ', dentro del tope'}.`, '');
  if (!anuncios) l.push('ANUNCIOS', '- Hoy no se pudieron leer los anuncios de Mercado Libre.', '');
  else {
    l.push(`ANUNCIOS PARA PAUSAR (${clasif.pausar.length})`);
    if (!clasif.pausar.length) l.push('- Ninguno.');
    for (const a of clasif.pausar.slice(0, MAX_ANUNCIOS_MAIL)) l.push(`- ${a.titulo} [${a.item}] (${a.campania}): ${a.motivo}. ${a.clics} clics, gastó ${pesos(a.gasto)}, ${ventasTxt(a.unidades)}.`);
    if (clasif.pausar.length > MAX_ANUNCIOS_MAIL) l.push(`- y ${clasif.pausar.length - MAX_ANUNCIOS_MAIL} más.`);
    l.push('');
    if (clasif.revisar.length) {
      l.push(`ANUNCIOS PARA REVISAR (${clasif.revisar.length})`);
      for (const a of clasif.revisar.slice(0, MAX_ANUNCIOS_MAIL)) l.push(`- ${a.titulo} [${a.item}] (${a.campania}): ${a.motivo}.`);
      l.push('');
    }
  }
  l.push('CAMPAÑAS ACTIVAS (7 días, de mayor a menor gasto)');
  if (!filas.length) l.push('- No hay campañas activas.');
  for (const f of filas.slice(0, 25)) l.push(`- ${f.nombre}: ${ventasTxt(f.unidades7)}, gastó ${pesos(f.gasto7)}, vendió ${pesos(f.ventas7)} (${veces(f.ventas7, f.gasto7)} por peso). Hoy: ${pesos(f.gastoHoy)}.`);
  l.push('', 'PARA MIRAR');
  if (!sinVentas.length && !pierden.length && !alerta) l.push('- Nada: ninguna campaña activa gastó sin vender y el mes viene dentro del tope.');
  if (alerta) l.push(`- Tope mensual: ${alerta}.`);
  for (const f of sinVentas) l.push(`- ${f.nombre}: gastó ${pesos(f.gasto7)} en 7 días y no vendió nada.`);
  for (const f of pierden) l.push(`- ${f.nombre}: vendió menos (${pesos(f.ventas7)}) de lo que gastó (${pesos(f.gasto7)}) en 7 días.`);
  l.push('', 'Este informe sólo lee. No pausa ni cambia campañas ni anuncios.');
  const html = htmlInforme({ fecha, tHoy, tSem, tMes, proyeccion, ritmo, estado, alerta, filas: filas.slice(0, 25), clasif, anunciosLeidos: Boolean(anuncios), fechaTxt });
  return { fecha, hoy: tHoy, semana: tSem, mes: tMes, proyeccion, ritmo, tope: estado, alerta, campanas: filas.length, anuncios_pausar: clasif.pausar.length, anuncios_revisar: clasif.revisar.length, para_mirar: sinVentas.length + pierden.length + (alerta ? 1 : 0), texto: l.join('\n'), html };
}

export const asunto = (r, prueba = false) => `${prueba ? 'PRUEBA - ' : ''}${r.alerta ? 'ALERTA publicidad. ' : ''}Mercado Ads ${r.fecha}: hoy ${pesos(r.hoy.gasto)}, mes ${pesos(r.mes.gasto)} de ${pesos(r.tope.tope)}${r.anuncios_pausar ? `, ${r.anuncios_pausar} anuncios para pausar` : ''}`;

async function leerCampanas(ml, desde, hasta) {
  const base = `/advertising/${SITE}/advertisers/${ADV}/product_ads`, cs = [];
  for (let off = 0; off < 500; off += 50) {
    const r = await ml.sonda(`${base}/campaigns/search?limit=50&offset=${off}&date_from=${desde}&date_to=${hasta}&metrics=cost,direct_amount,indirect_amount,total_amount,units_quantity`, H);
    if (!r.ok) throw new Error(`ads_http_${r.status}`);
    cs.push(...lista(r.json).filter(c => String(c.id) !== FANTASMA));
    if (lista(r.json).length < 50) break;
  }
  return cs;
}

// Anuncios activos (ad groups) con sus métricas en el rango. Lee de a 50 y avanza con lo que vuelve.
async function leerAnuncios(ml, desde, hasta) {
  const base = `/advertising/${SITE}/advertisers/${ADV}/product_ads`, out = [];
  for (let off = 0; off < 6000; off += 50) {
    const r = await ml.sonda(`${base}/ad_groups/search?limit=50&offset=${off}&date_from=${desde}&date_to=${hasta}&metrics=clicks,cost,cpc,units_quantity,total_amount&filters[statuses]=active`, H);
    if (!r.ok) throw new Error(`anuncios_http_${r.status}`);
    for (const g of lista(r.json)) if (String(g.campaign_id) !== FANTASMA) out.push({ id: g.id, item: g.ad_group_external_id ?? '', titulo: g.title ?? '', campania: g.campaign_id, m: g.metrics ?? {} });
    if (lista(r.json).length < 50) break;
  }
  return out;
}

async function armar(args) {
  const opt = n => args.includes('--' + n) ? args[args.indexOf('--' + n) + 1] : '';
  const salida = opt('salida') || 'salida', fecha = opt('fecha') || fechaMontevideo(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('fecha_invalida');
  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 2, soloLectura: true });
  const hoy = await leerCampanas(ml, fecha, fecha); console.log('Hoy leído');
  const semana = await leerCampanas(ml, sumarDias(fecha, -6), fecha); console.log('Últimos 7 días leídos');
  const mes = await leerCampanas(ml, fecha.slice(0, 8) + '01', fecha); console.log('Mes leído');
  let anuncios = null;
  try { anuncios = await leerAnuncios(ml, sumarDias(fecha, -29), fecha); console.log('Anuncios leídos'); } catch (e) { console.log(`Anuncios no leídos: ${e?.message}`); }
  const r = armarInformeAds({ fecha, hoy, semana, mes, anuncios });
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'informe-ads.json'), JSON.stringify(r));
  console.log(`Informe armado: ${r.campanas} campañas activas, ${r.para_mirar} puntos para mirar, ${r.anuncios_pausar} anuncios para pausar`);
}

async function mandar(args) {
  const r = JSON.parse(readFileSync(args[args.indexOf('--mail') + 1], 'utf8')), prueba = args.includes('--prueba');
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) { console.log('Sin RESEND_API_KEY: no se manda'); process.exit(1); }
  if (!(await avisoUnico(`informe-ads-ml-${r.fecha}${prueba ? '-prueba' : ''}`))) { console.log('Ya se mandó el informe de ese día'); return; }
  const { texto, html } = formatoML({
    app: 'GitHub Actions de amadolibros-web', proyecto: 'Mercado Ads de Amado Libros',
    cometido: 'Contar cada noche cuánto se gastó en publicidad, cuánto queda del tope del mes, cómo viene cada campaña activa y qué anuncios conviene pausar',
    texto: r.texto, html: r.html,
    desactivar: ['Apagarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, "ML informe de Mercado Ads", menú de los tres puntos, Disable workflow.', 'Cambiar la hora: línea cron de .github/workflows/ml-informe-ads.yml. Cambiar la casilla: INFORME_ADS_TO en ese archivo.', 'Cambiar el tope mensual: adsMensualMaxUyu en agentes-ml/src/guardas.mjs.', 'Cambiar cuándo un anuncio aparece para pausar: UMBRALES en agentes-ml/src/informe-ads.mjs.'],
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
