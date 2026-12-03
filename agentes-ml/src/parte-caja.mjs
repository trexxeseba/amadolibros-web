// Parte diario de caja de Mercado Libre, Amado Libros (Seba, 1/12/2026: "un parte diario con lo que se
// vendió, la caja que entró y qué acción la trajo"). SÓLO LECTURA: el cliente sólo hace GET.
//
//   node agentes-ml/src/parte-caja.mjs --salida DIR [--fecha AAAA-MM-DD]   (por defecto, ayer en Montevideo)
//
// - Ventas: /orders/search del vendedor, pedidos pagados del día (los cancelados no cuentan).
// - Caja estimada = precio cobrado - comisión de Mercado Libre - cupones de vendedor. El envío no se descuenta:
//   Mercado Libre informa costo 0 en las publicaciones con envío gratis y el costo real no está verificado.
// - Qué acción la trajo, por cada libro vendido:
//     Liquidación: la publicación está "started" en la campaña "Liquidación diciembre".
//     Otra promoción: se vendió por debajo del precio de lista sin estar en la liquidación.
//     Precio normal: el resto.
//   Aparte, Mercado Ads: unidades y monto que Mercado Libre atribuye directo a un anuncio ese día, y lo gastado.
//   Aparte, cupones: pedidos que usaron un cupón de vendedor.
// - Comparación: el mismo día de la semana anterior y el promedio de los 7 días previos.
// El repo es público: el log sólo dice qué pasos terminaron. El detalle va al mail y al repo privado.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTA, fechaMontevideo } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { NOMBRE as LIQUIDACION } from './liquidacion.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';
import { crearD1 } from './d1.mjs';
import { cargarCostos, conMargen, resumenMargen, aPerdida, cobertura } from './margen.mjs';
import { vigiaPrecios, corridasConError } from './vigia-precios.mjs';

const DIA = 86400000, ADV = 51659, SITE = 'MLU', H = { headers: { 'Api-Version': '2' } }, FANTASMA = '301999953';
const V2 = 'app_version=v2';
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? 0 : Number(v);
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];

// Fecha AAAA-MM-DD sumando días (función pura).
export const sumarDias = (f, n) => new Date(Date.parse(`${f}T12:00:00Z`) + n * DIA).toISOString().slice(0, 10);

// Líneas vendidas de una lista de pedidos de /orders/search (función pura). Sólo pagados.
export function lineas(pedidos) {
  const out = [];
  for (const p of pedidos) {
    if (String(p?.status) !== 'paid') continue;
    const fecha = fechaMontevideo(new Date(p.date_closed ?? p.date_created));
    const items = Array.isArray(p.order_items) ? p.order_items : [];
    const bruto = items.reduce((a, it) => a + num(it.unit_price) * num(it.quantity), 0);
    const cupon = num(p.coupon?.amount);
    for (const it of items) {
      const b = num(it.unit_price) * num(it.quantity);
      out.push({
        pedido: String(p.id), pack: p.pack_id ? String(p.pack_id) : String(p.id), fecha,
        id: String(it.item?.id ?? ''), titulo: it.item?.title ?? '', unidades: num(it.quantity),
        precio: num(it.unit_price), lista: num(it.full_unit_price) || num(it.unit_price), bruto: b,
        comision: num(it.sale_fee) * num(it.quantity),
        cupon: bruto > 0 ? cupon * b / bruto : 0,
      });
    }
  }
  return out;
}

// Totales de un conjunto de líneas (función pura).
export function totales(ls) {
  const t = { compras: new Set(ls.map(l => l.pack)).size, unidades: 0, bruto: 0, comision: 0, cupones: 0, caja: 0 };
  for (const l of ls) { t.unidades += l.unidades; t.bruto += l.bruto; t.comision += l.comision; t.cupones += l.cupon; }
  t.caja = t.bruto - t.comision - t.cupones;
  for (const k of ['bruto', 'comision', 'cupones', 'caja']) t[k] = Math.round(t[k]);
  return t;
}

export const ACCIONES = ['Liquidación', 'Difusión', 'Bajada de precio', 'Otra promoción', 'Precio normal'];

// Acción que trajo cada línea (función pura). liquidadas = Set de ids en la liquidación.
// op (2/12/2026) = lo que hizo el operador en la PC: bajadas = Map id -> [{ fecha, precio }] (sin catálogo) y
// difundidas = Map id -> [fecha] (promoción comunicada en el canal de difusión).
//   Difusión: el libro se comunicó ese día o hasta 3 días antes.
//   Bajada de precio: el operador lo bajó en los 30 días anteriores y se vendió a ese precio o menos.
export function accion(l, liquidadas, op = {}) {
  if (liquidadas.has(l.id)) return 'Liquidación';
  if ((op.difundidas?.get(l.id) ?? []).some(f => f <= l.fecha && f >= sumarDias(l.fecha, -3))) return 'Difusión';
  if ((op.bajadas?.get(l.id) ?? []).some(b => b.fecha <= l.fecha && b.fecha >= sumarDias(l.fecha, -30) && l.precio <= b.precio + 1)) return 'Bajada de precio';
  if (l.lista - l.precio > 0.5) return 'Otra promoción';
  return 'Precio normal';
}

export function porAccion(ls, liquidadas, op = {}) {
  const g = {};
  for (const l of ls) { const k = accion(l, liquidadas, op); (g[k] ??= []).push(l); }
  return Object.fromEntries(ACCIONES.map(k => [k, totales(g[k] ?? [])]));
}

// Lo que el operador registró en la PC (función pura): líneas JSONL de registro-cambios y de difusión.
export function registrosOperador(cambiosJsonl = '', difusionJsonl = '') {
  const filas = s => String(s).split('\n').map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean);
  const fechaUY = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Montevideo' });
  const bajadas = new Map(), difundidas = new Map(), cupones = [];
  for (const c of filas(cambiosJsonl)) if (c.id && c.fecha && c.precio_nuevo) (bajadas.get(c.id) ?? bajadas.set(c.id, []).get(c.id)).push({ fecha: fechaUY(c.fecha), precio: Number(c.precio_nuevo) });
  for (const d of filas(difusionJsonl)) {
    if (d.estado !== 'programada') continue;
    const f = /^\d{4}-\d{2}-\d{2}/.test(d.programada_para ?? '') ? d.programada_para.slice(0, 10) : fechaUY(d.fecha);
    if (d.tipo === 'promocion' && d.item) (difundidas.get(d.item) ?? difundidas.set(d.item, []).get(d.item)).push(f);
    if (d.tipo === 'cupon') cupones.push(f);
  }
  return { bajadas, difundidas, cupones };
}

// Tope de publicidad (función pura). c7 y c14 = campañas con metrics de 7 y 14 días; comision = fracción.
export function evaluarTopeAds(c7, c14, comision) {
  const m = (c, k) => num(c.metrics?.[k]);
  const ventasDe = c => m(c, 'total_amount') || m(c, 'direct_amount') + m(c, 'indirect_amount');
  const gasto = c7.reduce((a, c) => a + m(c, 'cost'), 0), ventas = c7.reduce((a, c) => a + ventasDe(c), 0);
  const caja = ventas * (1 - comision);
  const campanas_en_rojo = c14.filter(c => m(c, 'cost') > 0 && m(c, 'cost') > ventasDe(c) * (1 - comision))
    .map(c => ({ nombre: c.name ?? String(c.id), gasto: Math.round(m(c, 'cost')), caja: Math.round(ventasDe(c) * (1 - comision)) }));
  return { gasto: Math.round(gasto), ventas: Math.round(ventas), caja: Math.round(caja), alerta: gasto > caja, campanas_en_rojo };
}

const pesos = n => '$' + Math.round(n).toLocaleString('es-UY');
const variacion = (a, b) => !b ? 'sin dato para comparar' : `${a >= b ? '+' : ''}${Math.round((a - b) / b * 100)} %`;

// Texto del mail (función pura).
export function texto(r) {
  const t = r.dia, l = [];
  l.push(`Parte de caja de Mercado Libre, Amado Libros, ${r.fecha}.`, '');
  l.push('Lo vendido');
  l.push(`- ${t.compras} compras, ${t.unidades} libros, ${pesos(t.bruto)} cobrados.`);
  l.push(`- Caja estimada: ${pesos(t.caja)} (después de ${pesos(t.comision)} de comisión de Mercado Libre y ${pesos(t.cupones)} de cupones; sin descontar envíos).`);
  l.push(`- Contra el mismo día de la semana pasada (${pesos(r.semana_pasada.caja)}): ${variacion(t.caja, r.semana_pasada.caja)}.`);
  l.push(`- Contra el promedio de los 7 días anteriores (${pesos(r.promedio_7d.caja)}): ${variacion(t.caja, r.promedio_7d.caja)}.`, '');
  l.push('Qué acción la trajo');
  for (const [k, v] of Object.entries(r.por_accion)) l.push(`- ${k}: ${v.unidades} libros, ${pesos(v.caja)} de caja.`);
  if (r.ads) l.push(`- Mercado Ads: ${r.ads.unidades} libros vendidos directo desde un anuncio, ${pesos(r.ads.monto)}; gasto del día ${pesos(r.ads.gasto)}${r.ads.gasto > 0 ? ` (vendió ${(r.ads.monto / r.ads.gasto).toFixed(1).replace('.', ',')} veces lo gastado)` : ''}.`);
  else l.push('- Mercado Ads: no se pudo leer hoy.');
  if (r.tope_ads) {
    const a = r.tope_ads;
    l.push(`- Tope de publicidad, últimos 7 días: se gastaron ${pesos(a.gasto)} y las ventas de anuncios dejaron ${pesos(a.caja)} de caja (${pesos(a.ventas)} vendidos menos comisión). ${a.alerta ? 'ALERTA: se gastó más de lo que entró.' : 'En orden: entró más de lo que se gastó.'}`);
    for (const c of a.campanas_en_rojo) l.push(`  - ALERTA campaña ${c.nombre}: en 14 días gastó ${pesos(c.gasto)} y dejó ${pesos(c.caja)} de caja.`);
  }
  l.push(`- Cupones: ${r.cupones.compras === 1 ? '1 compra usó' : `${r.cupones.compras} compras usaron`} un cupón, ${pesos(r.cupones.monto)} de descuento${r.cupones.difundido ? ' (había un cupón comunicado en el canal de difusión en los 3 días anteriores)' : ''}.`, '');
  if (r.vigia) {
    const v = r.vigia;
    l.push('Vigía de precios');
    if (v.error) l.push(`- No se pudo revisar hoy (${v.error}).`);
    else if (v.primera_vez) l.push(`- Primera corrida: se guardó el precio de referencia de ${v.revisadas} publicaciones. Desde mañana avisa las bajas.`);
    else {
      if (!v.alertas.length) l.push(`- En orden: ninguna de las ${v.revisadas} publicaciones quedó barata sin competencia.`);
      for (const a of v.alertas) l.push(`- ALERTA ${a.titulo} (${a.id}): ${pesos(a.precio)}, ${a.baja_pct} % debajo de su precio de ${pesos(a.referencia)} y ${a.competencia === 'sin dato' ? 'sin dato de competencia' : 'sin nadie compitiendo'}${a.precio_automatico ? '; tiene el precio automático de Mercado Libre' : ''}.`);
      if (v.compiten) l.push(`- ${v.compiten} ${v.compiten === 1 ? 'bajó' : 'bajaron'} para competir y siguen con competencia: en orden.`);
      if (v.a_proposito) l.push(`- ${v.a_proposito} ${v.a_proposito === 1 ? 'la bajó' : 'las bajó'} el operador a propósito en los últimos 60 días.`);
      if (v.sin_consultar) l.push(`- ${v.sin_consultar} bajas más quedaron sin revisar hoy (se revisan las ${v.consultadas} más fuertes).`);
    }
    for (const c of v.corridas_con_error ?? []) l.push(c.error ? `- No se pudieron leer las corridas de ${c.workflow} (${c.error}).` : `- ALERTA: un cambio masivo terminó con errores (${c.workflow}): ${c.url}`);
    l.push('');
  }
  if (r.margen) {
    const m = r.margen;
    l.push('Margen (costo de la última compra al cambio de hoy)');
    if (m.error) l.push(`- No se pudo calcular hoy (${m.error}).`);
    else {
      const linea = (t, x) => x.unidades_con_costo ? `- ${t}: ${pesos(x.margen)} de margen${x.pct !== null ? ` (${x.pct} % de lo cobrado)` : ''} en los ${x.unidades_con_costo} de ${x.unidades} libros con costo conocido.` : `- ${t}: ningún libro vendido tiene costo cargado.`;
      l.push(linea('Ese día', m.dia), linea('Últimos 30 días', m.ult30));
      for (const [k, x] of Object.entries(m.por_accion ?? {})) if (x.unidades_con_costo) l.push(`  - ${k}: ${pesos(x.margen)}${x.pct !== null ? ` (${x.pct} %)` : ''}, ${x.unidades_con_costo} libros con costo.`);
      if (m.perdida.length) { l.push('- Vendidos a pérdida en 30 días:'); for (const p of m.perdida) l.push(`  - ${p.titulo}: ${p.unidades} u. a ${pesos(p.precio)} con costo ${pesos(p.costo_unitario)}, perdió ${pesos(-p.margen)}.`); }
      if (m.cobertura) l.push(`- Costos cargados: ${m.cobertura.con_costo} de los ${m.cobertura.top} libros que más venden en 12 meses.`);
    }
    l.push('');
  }
  if (r.operador) {
    const o = r.operador;
    l.push('Lo que hizo el operador, últimos 30 días');
    l.push(`- Bajadas de precio (sin catálogo): ${o.bajadas.publicaciones} publicaciones bajadas; después vendieron ${o.bajadas.unidades} libros, ${pesos(o.bajadas.caja)} de caja.`);
    l.push(`- Difusión: ${o.difusion.comunicaciones === 1 ? '1 comunicación programada' : `${o.difusion.comunicaciones} comunicaciones programadas`}; los libros comunicados vendieron ${o.difusion.unidades} libros, ${pesos(o.difusion.caja)} de caja.`);
    if (!o.datos) l.push('- Sin datos de la PC hoy: no se pudieron leer los registros del operador.');
    l.push('');
  }
  if (r.liquidacion) {
    l.push(`Liquidación diciembre, desde que arrancó (${r.liquidacion.desde})`);
    l.push(`- ${r.liquidacion.unidades} libros vendidos, ${pesos(r.liquidacion.caja)} de caja estimada.`);
    if (r.liquidacion.publicaciones) l.push(`- ${r.liquidacion.publicaciones} publicaciones en la campaña.`);
    l.push('');
  }
  if (r.top.length) {
    l.push('Lo que más caja hizo ese día');
    for (const x of r.top) l.push(`- ${x.titulo}: ${x.unidades} u., ${pesos(x.caja)} (${x.accion})`);
    l.push('');
  }
  l.push('Cómo se calcula: caja = precio cobrado menos comisión de Mercado Libre y cupones del vendedor. Margen = caja menos el costo de la última compra del libro. El envío no se descuenta porque su costo real todavía no está verificado.');
  return l.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const salida = opt('salida') || '.';
  const fecha = opt('fecha') || fechaMontevideo(new Date(Date.now() - DIA));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('fecha_invalida');
  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 4, soloLectura: true });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== CUENTA.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });
  const S = CUENTA.sellerId;

  // Campaña de liquidación (si existe): sus publicaciones y desde cuándo corre.
  const promos = lista(await ml.get(`/seller-promotions/users/${S}?${V2}`));
  const camp = promos.filter(p => p.type === 'SELLER_CAMPAIGN' && String(p.name ?? '').trim().toLowerCase() === LIQUIDACION.toLowerCase())
    .sort((a, b) => String(b.start_date).localeCompare(String(a.start_date)))[0] ?? null;
  const liquidadas = new Set();
  if (camp) {
    let token = null;
    for (let i = 0; i < 100; i++) {
      const r = await ml.sonda(`/seller-promotions/promotions/${encodeURIComponent(camp.id)}/items?promotion_type=SELLER_CAMPAIGN&status=started&limit=50${token ? `&search_after=${encodeURIComponent(token)}` : ''}&${V2}`);
      if (!r.ok) break;
      for (const it of lista(r.json)) liquidadas.add(String(it.id));
      token = r.json?.paging?.searchAfter ?? null;
      if (!token || !lista(r.json).length) break;
    }
  }
  const enCampana = liquidadas.size;
  console.log('Liquidación leída');

  // Pedidos: desde 7 días antes del día pedido (o desde que arrancó la liquidación, si es antes) hasta ese día.
  const inicioLiq = camp?.start_date ? String(camp.start_date).slice(0, 10) : null;
  let desde = sumarDias(fecha, -30);
  if (inicioLiq && inicioLiq < desde) desde = inicioLiq;
  const pedidos = [];
  for (let off = 0; off < 10000; off += 50) {
    const r = await ml.get(`/orders/search?seller=${S}&order.date_created.from=${desde}T00:00:00.000-03:00&order.date_created.to=${fecha}T23:59:59.999-03:00&sort=date_asc&limit=50&offset=${off}`);
    const res = lista(r);
    pedidos.push(...res);
    if (res.length < 50 || off + 50 >= num(r?.paging?.total)) break;
  }
  const todas = lineas(pedidos);
  const delDia = todas.filter(l => l.fecha === fecha);
  console.log('Pedidos leídos');

  // Cada libro vendido desde que arrancó la liquidación se confirma uno por uno (por si la lista de la
  // campaña vino incompleta): está en la liquidación si tiene la entrada de la campaña "started".
  if (camp) {
    const vendidas = [...new Set(todas.filter(l => !inicioLiq || l.fecha >= inicioLiq).map(l => l.id))].filter(id => !liquidadas.has(id));
    await Promise.all(vendidas.map(async id => {
      const r = await ml.sonda(`/seller-promotions/items/${id}?${V2}`);
      if (r.ok && lista(r.json).some(e => e.id === camp.id && ['started', 'finished'].includes(String(e.status)))) liquidadas.add(id);
    }));
  }

  // En el pedido, Mercado Libre pone el precio con promoción también como full_unit_price (visto el 2/12/2026):
  // el precio normal de los libros del día sale de /items/{id}/prices (tipo standard).
  const normal = new Map();
  await Promise.all([...new Set(delDia.map(l => l.id))].map(async id => {
    const p = await ml.sonda(`/items/${id}/prices`);
    const std = (p.ok ? (p.json?.prices ?? []) : []).find(x => x.type === 'standard');
    if (std?.amount) normal.set(id, Number(std.amount));
  }));
  for (const l of delDia) if ((normal.get(l.id) ?? 0) > l.lista) l.lista = normal.get(l.id);

  // Lo que hizo el operador en la PC (repo privado, operador/): bajadas de precio y difusión.
  const leerPrivado = async ruta => {
    if (!process.env.ESTADO_TOKEN) return null;
    try {
      const r = await fetch(`https://api.github.com/repos/trexxeseba/amadolibros-privado/contents/${ruta}?ref=estado%2Fdiagnostico`, {
        headers: { Authorization: `Bearer ${process.env.ESTADO_TOKEN}`, Accept: 'application/vnd.github.raw', 'User-Agent': 'parte-caja' }, signal: AbortSignal.timeout(20000) });
      return r.ok ? await r.text() : (r.status === 404 ? '' : null);
    } catch { return null; }
  };
  const [cambiosTxt, difusionTxt] = await Promise.all([leerPrivado('operador/registro-cambios.jsonl'), leerPrivado('operador/difusion.jsonl')]);
  const op = registrosOperador(cambiosTxt ?? '', difusionTxt ?? '');
  const hace30 = sumarDias(fecha, -29);
  const ult30 = todas.filter(l => l.fecha >= hace30 && l.fecha <= fecha);
  const conAccion = k => ult30.filter(l => accion(l, liquidadas, op) === k);
  const operador = {
    datos: cambiosTxt !== null && difusionTxt !== null,
    bajadas: { publicaciones: [...op.bajadas.values()].filter(v => v.some(b => b.fecha >= hace30 && b.fecha <= fecha)).length, ...totales(conAccion('Bajada de precio')) },
    difusion: { comunicaciones: [...op.difundidas.values()].flat().concat(op.cupones).filter(f => f >= hace30 && f <= fecha).length, ...totales(conAccion('Difusión')) },
  };
  console.log('Registros del operador leídos');

  // Margen (Seba, 2/12/2026): costo de la última compra cargada en D1.
  let margen = null, coberturaCostos = null;
  try {
    const db = crearD1();
    const { isbnDe, costos } = await cargarCostos(db, [...new Set(ult30.map(l => l.id))]);
    const m30 = conMargen(ult30, isbnDe, costos), mDia = m30.filter(l => l.fecha === fecha);
    const g = {}; for (const l of mDia) (g[accion(l, liquidadas, op)] ??= []).push(l);
    coberturaCostos = await cobertura(db);
    margen = { dia: resumenMargen(mDia), ult30: resumenMargen(m30), por_accion: Object.fromEntries(ACCIONES.map(k => [k, resumenMargen(g[k] ?? [])])),
      perdida: aPerdida(m30), cobertura: { top: coberturaCostos.top, con_costo: coberturaCostos.con_costo, faltan: coberturaCostos.faltan } };
  } catch (e) { margen = { error: e?.code ?? 'error' }; }
  console.log('Margen calculado');

  // Vigía de precios (Seba, 2/12/2026): publicaciones que quedaron baratas sin competencia.
  let vigia = null, referencia = null;
  try {
    const v = await vigiaPrecios(ml, S, { refTxt: await leerPrivado('precios/referencia.json'), bajadasOperador: op.bajadas, hoy: fechaMontevideo(new Date()) });
    referencia = v.referencia; delete v.referencia;
    vigia = { ...v, consultadas: v.alertas.length + v.compiten + v.a_proposito };
  } catch (e) { vigia = { error: e?.code ?? 'error' }; }
  try { vigia.corridas_con_error = await corridasConError(new Date(Date.now() - DIA).toISOString().slice(0, 19)); } catch { /* sin lista de corridas */ }
  console.log('Vigía de precios revisado');

  const previos = [];
  for (let d = 1; d <= 7; d++) previos.push(totales(todas.filter(l => l.fecha === sumarDias(fecha, -d))));
  const promedio = { caja: Math.round(previos.reduce((a, t) => a + t.caja, 0) / 7), unidades: Math.round(previos.reduce((a, t) => a + t.unidades, 0) / 7 * 10) / 10 };

  // Mercado Ads del día: lo que Mercado Libre atribuye directo a un anuncio y el gasto.
  let ads = null;
  try {
    const base = `/advertising/${SITE}/advertisers/${ADV}/product_ads`;
    let unidades = 0, monto = 0, gasto = 0;
    for (let off = 0; off < 500; off += 50) {
      const r = await ml.sonda(`${base}/campaigns/search?limit=50&offset=${off}&date_from=${fecha}&date_to=${fecha}&metrics=cost,direct_units_quantity,direct_amount`, H);
      if (!r.ok) throw new Error(`ads_http_${r.status}`);
      for (const c of lista(r.json)) { if (String(c.id) === FANTASMA) continue; unidades += num(c.metrics?.direct_units_quantity); monto += num(c.metrics?.direct_amount); gasto += num(c.metrics?.cost); }
      if (lista(r.json).length < 50) break;
    }
    ads = { unidades, monto: Math.round(monto), gasto: Math.round(gasto) };
  } catch (e) { console.log('Ads sin leer:', e?.message); }

  // Tope de publicidad (Seba, 2/12/2026: "verificar que no se gaste más en publicidad de lo que ingresa"):
  // 7 días de gasto contra la caja que dejaron las ventas de anuncios (directas e indirectas, menos la comisión
  // promedio de los últimos 30 días), y por campaña en 14 días.
  let topeAds = null;
  try {
    const base = `/advertising/${SITE}/advertisers/${ADV}/product_ads`;
    const leer = async (desde) => {
      const cs = [];
      for (let off = 0; off < 500; off += 50) {
        const r = await ml.sonda(`${base}/campaigns/search?limit=50&offset=${off}&date_from=${desde}&date_to=${fecha}&metrics=cost,direct_amount,indirect_amount,total_amount`, H);
        if (!r.ok) throw new Error(`ads_http_${r.status}`);
        cs.push(...lista(r.json).filter(c => String(c.id) !== FANTASMA));
        if (lista(r.json).length < 50) break;
      }
      return cs;
    };
    const ult30b = todas.filter(l => l.fecha >= sumarDias(fecha, -29) && l.fecha <= fecha);
    const t30 = totales(ult30b);
    topeAds = evaluarTopeAds(await leer(sumarDias(fecha, -6)), await leer(sumarDias(fecha, -13)), t30.bruto > 0 ? t30.comision / t30.bruto : 0.15);
  } catch (e) { console.log('Tope de Ads sin leer:', e?.message); }

  const porItem = new Map();
  for (const l of delDia) { const x = porItem.get(l.id) ?? { titulo: l.titulo, unidades: 0, ls: [] }; x.unidades += l.unidades; x.ls.push(l); porItem.set(l.id, x); }
  const top = [...porItem.entries()].map(([id, x]) => ({ id, titulo: x.titulo, unidades: x.unidades, caja: totales(x.ls).caja, accion: accion(x.ls[0], liquidadas, op) }))
    .sort((a, b) => b.caja - a.caja).slice(0, 5);

  const liq = inicioLiq ? todas.filter(l => l.fecha >= inicioLiq && liquidadas.has(l.id)) : [];
  const r = {
    generado: new Date().toISOString(), fecha,
    dia: totales(delDia), semana_pasada: previos[6], promedio_7d: promedio,
    por_accion: porAccion(delDia, liquidadas, op), ads, tope_ads: topeAds,
    cupones: { compras: new Set(delDia.filter(l => l.cupon > 0).map(l => l.pack)).size, monto: Math.round(delDia.reduce((a, l) => a + l.cupon, 0)),
      difundido: op.cupones.some(f => f <= fecha && f >= sumarDias(fecha, -3)) },
    operador, margen, vigia,
    liquidacion: camp ? { desde: inicioLiq, publicaciones: enCampana, ...totales(liq) } : null,
    top,
  };
  r.texto = texto(r);
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'parte-caja.json'), JSON.stringify(r, null, 1));
  writeFileSync(join(salida, 'parte-caja.txt'), r.texto);
  if (referencia) writeFileSync(join(salida, 'precios-referencia.json'), JSON.stringify(referencia));
  if (coberturaCostos) writeFileSync(join(salida, 'costos-faltantes.json'), JSON.stringify(coberturaCostos.faltan_todos));
  console.log('Parte armado');
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('parte-caja:', e?.code ?? e?.message); process.exit(1); });
