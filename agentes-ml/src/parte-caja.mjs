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

// Acción que trajo cada línea (función pura). liquidadas = Set de ids en la liquidación.
export function accion(l, liquidadas) {
  if (liquidadas.has(l.id)) return 'Liquidación';
  if (l.lista - l.precio > 0.5) return 'Otra promoción';
  return 'Precio normal';
}

export function porAccion(ls, liquidadas) {
  const g = {};
  for (const l of ls) { const k = accion(l, liquidadas); (g[k] ??= []).push(l); }
  return Object.fromEntries(['Liquidación', 'Otra promoción', 'Precio normal'].map(k => [k, totales(g[k] ?? [])]));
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
  l.push(`- Cupones: ${r.cupones.compras === 1 ? '1 compra usó' : `${r.cupones.compras} compras usaron`} un cupón, ${pesos(r.cupones.monto)} de descuento.`, '');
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
  l.push('Cómo se calcula: caja = precio cobrado menos comisión de Mercado Libre y cupones del vendedor. El envío no se descuenta porque su costo real todavía no está verificado.');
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
  let desde = sumarDias(fecha, -7);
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

  const porItem = new Map();
  for (const l of delDia) { const x = porItem.get(l.id) ?? { titulo: l.titulo, unidades: 0, ls: [] }; x.unidades += l.unidades; x.ls.push(l); porItem.set(l.id, x); }
  const top = [...porItem.entries()].map(([id, x]) => ({ id, titulo: x.titulo, unidades: x.unidades, caja: totales(x.ls).caja, accion: accion(x.ls[0], liquidadas) }))
    .sort((a, b) => b.caja - a.caja).slice(0, 5);

  const liq = inicioLiq ? todas.filter(l => l.fecha >= inicioLiq && liquidadas.has(l.id)) : [];
  const r = {
    generado: new Date().toISOString(), fecha,
    dia: totales(delDia), semana_pasada: previos[6], promedio_7d: promedio,
    por_accion: porAccion(delDia, liquidadas), ads,
    cupones: { compras: new Set(delDia.filter(l => l.cupon > 0).map(l => l.pack)).size, monto: Math.round(delDia.reduce((a, l) => a + l.cupon, 0)) },
    liquidacion: camp ? { desde: inicioLiq, publicaciones: enCampana, ...totales(liq) } : null,
    top,
  };
  r.texto = texto(r);
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'parte-caja.json'), JSON.stringify(r, null, 1));
  writeFileSync(join(salida, 'parte-caja.txt'), r.texto);
  console.log('Parte armado');
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('parte-caja:', e?.code ?? e?.message); process.exit(1); });
