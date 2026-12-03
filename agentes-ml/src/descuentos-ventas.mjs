// Qué descuento se aplicó en las ventas de las últimas N horas (Seba, 2/12/2026: "revisar las ventas de las
// últimas 96 horas y decirme qué porcentaje de descuento se aplicó"). SÓLO LECTURA.
//
//   node agentes-ml/src/descuentos-ventas.mjs --salida DIR [--horas 96]
//
// Por cada libro vendido (pedidos pagados):
//   - precio de lista (full_unit_price) y precio cobrado (unit_price): la diferencia es la promoción.
//   - cupón del vendedor del pedido, repartido entre sus libros.
//   - descuento total = (lista - cobrado + cupón) / lista.
//   - qué promociones tenía activas la publicación (/seller-promotions/items).
// Ojo: si el precio de la publicación se bajó a mano, eso no figura como descuento (la lista ya es la nueva).
// El repo es público: el log dice cantidades; el detalle va al repo privado.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTA } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { lineas } from './parte-caja.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';

const V2 = 'app_version=v2';
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];
const pesos = n => '$' + Math.round(n).toLocaleString('es-UY');
const pct = (a, b) => b > 0 ? Math.round(a / b * 1000) / 10 : 0;
const coma = n => String(n).replace('.', ',');

// Descuento de una línea (función pura).
export function descuento(l) {
  const listaT = l.lista * l.unidades, cobrado = l.precio * l.unidades;
  return { lista: listaT, cobrado, promo: listaT - cobrado, cupon: l.cupon, total: listaT - cobrado + l.cupon };
}

export function tramo(p) {
  if (p < 0.5) return 'sin descuento';
  if (p <= 10) return 'hasta 10 %';
  if (p <= 20) return '11 a 20 %';
  if (p <= 30) return '21 a 30 %';
  return 'más de 30 %';
}

// Resumen (función pura). ls = líneas con .promos (array de nombres de promoción).
export function resumir(ls) {
  const sum = (arr) => arr.reduce((a, l) => { const d = descuento(l); a.unidades += l.unidades; a.lista += d.lista; a.cobrado += d.cobrado; a.promo += d.promo; a.cupon += d.cupon; a.total += d.total; return a; },
    { unidades: 0, lista: 0, cobrado: 0, promo: 0, cupon: 0, total: 0 });
  const t = sum(ls);
  const tramos = {};
  for (const k of ['sin descuento', 'hasta 10 %', '11 a 20 %', '21 a 30 %', 'más de 30 %']) tramos[k] = 0;
  for (const l of ls) { const d = descuento(l); tramos[tramo(pct(d.total, d.lista))] += l.unidades; }
  const porPromo = {};
  for (const l of ls) { const k = l.promos.length ? l.promos.join(' + ') : (descuento(l).promo > 0.5 ? 'debajo del precio normal, sin promoción identificada' : 'precio normal'); (porPromo[k] ??= []).push(l); }
  return { ...t, pct_promo: pct(t.promo, t.lista), pct_cupon: pct(t.cupon, t.lista), pct_total: pct(t.total, t.lista), tramos,
    por_promo: Object.fromEntries(Object.entries(porPromo).map(([k, v]) => { const s = sum(v); return [k, { unidades: s.unidades, pct_total: pct(s.total, s.lista), descuento: Math.round(s.total) }]; })) };
}

export function texto(r) {
  const s = r.resumen, l = [];
  l.push(`Descuentos en las ventas de las últimas ${r.horas} horas (desde ${r.desde} hasta ${r.hasta}, hora de Montevideo).`, '');
  l.push(`- ${s.unidades} libros vendidos. A precio de lista sumaban ${pesos(s.lista)}; se cobró ${pesos(s.cobrado - s.cupon)}.`);
  l.push(`- Descuento total aplicado: ${coma(s.pct_total)} % (${pesos(s.total)}).`);
  l.push(`  - Por promociones de Mercado Libre: ${coma(s.pct_promo)} % (${pesos(s.promo)}).`);
  l.push(`  - Por cupones del vendedor: ${coma(s.pct_cupon)} % (${pesos(s.cupon)}).`, '');
  l.push('Cuántos libros se vendieron con cada descuento');
  for (const [k, v] of Object.entries(s.tramos)) l.push(`- ${k}: ${v}`);
  l.push('', 'Por promoción activa en la publicación');
  for (const [k, v] of Object.entries(s.por_promo).sort((a, b) => b[1].unidades - a[1].unidades)) l.push(`- ${k}: ${v.unidades} libros, ${coma(v.pct_total)} % de descuento (${pesos(v.descuento)})`);
  l.push('', 'Venta por venta');
  for (const x of r.ventas) l.push(`- ${x.fecha} ${x.titulo}: ${x.unidades} u., lista ${pesos(x.lista_unit)}, cobrado ${pesos(x.precio_unit)}${x.cupon ? `, cupón ${pesos(x.cupon)}` : ''} = ${coma(x.pct_total)} %${x.promos.length ? ` (${x.promos.join(' + ')})` : ''}`);
  l.push('', 'Cómo se calcula: el precio normal es el de hoy de cada publicación (Mercado Libre, tipo standard). Si el precio normal se cambió después de la venta, el porcentaje de esa venta puede variar. Una baja de precio hecha a mano no figura como descuento.');
  return l.join('\n');
}

const NOMBRES = { SELLER_CAMPAIGN: 'campaña del vendedor', DEAL: 'oferta del día / campaña de ML', PRICE_DISCOUNT: 'descuento de precio', LIGHTNING: 'oferta relámpago', DOD: 'oferta del día', MARKETPLACE_CAMPAIGN: 'campaña de ML', SMART: 'campaña automática de ML', PRE_NEGOTIATED: 'descuento negociado', UNHEALTHY_STOCK: 'liquidación de stock Full', VOLUME: 'descuento por volumen', PRICE_MATCHING: 'precio competitivo de ML', SELLER_COUPON_CAMPAIGN: 'cupón del vendedor' };

async function main() {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const salida = opt('salida') || '.';
  const horas = Math.min(Math.max(Number(opt('horas')) || 96, 1), 24 * 31);
  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 4, soloLectura: true });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== CUENTA.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });
  const S = CUENTA.sellerId;
  const hasta = new Date(), desde = new Date(Date.now() - horas * 3600e3);
  const iso = d => d.toISOString().replace('Z', '-00:00');
  const pedidos = [];
  for (let off = 0; off < 10000; off += 50) {
    const r = await ml.get(`/orders/search?seller=${S}&order.date_created.from=${iso(desde)}&order.date_created.to=${iso(hasta)}&sort=date_asc&limit=50&offset=${off}`);
    pedidos.push(...lista(r));
    if (lista(r).length < 50 || off + 50 >= Number(r?.paging?.total ?? 0)) break;
  }
  const ls = lineas(pedidos);
  console.log(`Pedidos leídos: ${ls.length} líneas`);
  // En el pedido, Mercado Libre pone el precio con promoción también como full_unit_price. El precio normal
  // sale de /items/{id}/prices (tipo standard). Las promociones que cuentan son las que estaban corriendo el día
  // de la venta y cuyo precio coincide con lo cobrado.
  const promosDe = new Map(), normal = new Map();
  await Promise.all([...new Set(ls.map(l => l.id))].map(async id => {
    const [r, p] = await Promise.all([ml.sonda(`/seller-promotions/items/${id}?${V2}`), ml.sonda(`/items/${id}/prices`)]);
    promosDe.set(id, r.ok ? lista(r.json) : []);
    const std = (p.ok ? (p.json?.prices ?? []) : []).find(x => x.type === 'standard');
    if (std?.amount) normal.set(id, Number(std.amount));
  }));
  for (const l of ls) {
    const std = normal.get(l.id);
    if (std && std > l.lista) l.lista = std;
    const entradas = promosDe.get(l.id) ?? [];
    const delDia = entradas.filter(e => ['started', 'finished'].includes(String(e.status)) && (!e.start_date || String(e.start_date).slice(0, 10) <= l.fecha) && (!e.finish_date || String(e.finish_date).slice(0, 10) >= l.fecha));
    const usadas = l.lista - l.precio > 0.5 ? delDia.filter(e => !e.price || Math.abs(Number(e.price) - l.precio) <= 1) : [];
    l.promos = [...new Set(usadas.map(e => e.type === 'SELLER_CAMPAIGN' && e.name ? `campaña "${e.name}"` : (NOMBRES[e.type] ?? String(e.type).toLowerCase())))];
  }
  const fmt = d => d.toLocaleString('es-UY', { timeZone: 'America/Montevideo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const ventas = ls.map(l => { const d = descuento(l); return { fecha: l.fecha, titulo: l.titulo, id: l.id, unidades: l.unidades, lista_unit: l.lista, precio_unit: l.precio, cupon: Math.round(l.cupon), pct_total: pct(d.total, d.lista), promos: l.promos }; })
    .sort((a, b) => b.pct_total - a.pct_total);
  const r = { generado: hasta.toISOString(), horas, desde: fmt(desde), hasta: fmt(hasta), resumen: resumir(ls), ventas };
  r.texto = texto(r);
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'descuentos.json'), JSON.stringify(r, null, 1));
  writeFileSync(join(salida, 'descuentos.txt'), r.texto);
  console.log('Resumen armado');
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('descuentos:', e?.code ?? e?.message); process.exit(1); });
