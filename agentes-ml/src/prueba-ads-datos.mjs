// Datos para armar (y después medir) la prueba de Mercado Ads por libro (Seba, 29/12/2026).
// SÓLO LECTURA: D1 rechaza lo que no sea SELECT y el cliente de Mercado Libre rechaza lo que no sea GET.
//
//   node agentes-ml/src/prueba-ads-datos.mjs --salida DIR
//
// Junta, por publicación con stock del catálogo público: ISBN, costo de la última compra, ventas pagas de
// 365, 90 y 30 días, y los anuncios que ya existen con su campaña y estado.
// El repo es público: el log dice cantidades; el detalle va al repo privado.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTA, SITE_ID } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { crearD1 } from './d1.mjs';
import { COUNTED_STATUSES } from '../../worker-sync/ml-sales.js';
import { loadCostModel } from '../../functions/_shared/panel-bi.js';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';

const DIA = 86400000, ADV = 51659, H = { headers: { 'Api-Version': '2' } };
const CATALOGO = 'https://www.amadolibros.com/api/catalogo-publico';
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;

// Ventas por publicación en ventanas de días (función pura). filas: { item, ms, q }.
export function ventasPorItem(filas, ahora, ventanas = [30, 90, 365]) {
  const m = {};
  for (const f of filas) {
    const v = m[f.item] ??= Object.fromEntries(ventanas.map(d => ['u' + d, 0]));
    for (const d of ventanas) if (num(f.ms) >= ahora - d * DIA && num(f.ms) <= ahora) v['u' + d] += num(f.q);
  }
  return m;
}

async function main() {
  const args = process.argv.slice(2), i = args.indexOf('--salida'), salida = i >= 0 ? args[i + 1] : '.';
  const ahora = Date.now(), db = crearD1();
  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 6, soloLectura: true });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== CUENTA.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { code: 'token_de_otra_cuenta' });

  const res = await fetch(CATALOGO, { signal: AbortSignal.timeout(60000) });
  const cat = res.ok ? await res.json() : null;
  if (!cat?.complete) throw Object.assign(new Error('catalogo_incompleto'), { code: 'catalogo_incompleto' });
  const conStock = cat.items.filter(x => x.availability === 'in_stock');

  const isbns = [...new Set(conStock.map(x => x.isbn).filter(Boolean))], costos = {};
  let fee = null, fx = null;
  for (let k = 0; k < isbns.length; k += 400) {
    const m = await loadCostModel(db, isbns.slice(k, k + 400));
    fee = m.feeRate; fx = m.fx?._date ?? null;
    for (const [isbn, c] of m.costs) costos[isbn] = { costo: c.cost, compra: new Date(c.d).toISOString().slice(0, 10) };
  }

  const estados = COUNTED_STATUSES.map(s => `'${s}'`).join(',');
  const ventas = (await db.prepare(`SELECT i.item_id AS item, o.date_created_ms AS ms, i.quantity AS q FROM ml_sales_items i JOIN ml_sales_orders o ON o.order_id=i.order_id
    WHERE o.status IN (${estados}) AND o.date_created_ms >= ?`).bind(ahora - 365 * DIA).all()).results;

  const base = `/advertising/${SITE_ID}/advertisers/${ADV}/product_ads`, anuncios = [], campanas = [];
  for (let off = 0; off <= 500; off += 50) {
    const r = await ml.get(`${base}/campaigns/search?limit=50&offset=${off}`, H);
    for (const c of r?.results ?? []) campanas.push({ id: String(c.id), nombre: c.name, estado: c.status, presupuesto: c.budget ?? null });
    if ((r?.results ?? []).length < 50) break;
  }
  for (const estado of ['active', 'paused']) for (let off = 0; off < 9950; off += 50) {
    const r = await ml.get(`${base}/ad_groups/search?limit=50&offset=${off}&filters[statuses]=${estado}`, H);
    for (const g of r?.results ?? []) anuncios.push({ id: String(g.id), estado: g.status, tipo: g.ad_group_type, ext: g.ad_group_external_id ?? null, campana: String(g.campaign_id), titulo: g.title ?? '' });
    if ((r?.results ?? []).length < 50) break;
  }
  // Un anuncio agrupado puede cubrir varias publicaciones: sin esto se contaminaría el grupo sin anuncios.
  let fallidos = 0;
  await Promise.all(anuncios.map(async g => {
    try { const r = await ml.get(`/advertising/${SITE_ID}/product_ads/ad_groups/${g.id}/ads`, H); g.items = (r?.results ?? []).map(x => x.item_id).filter(Boolean); }
    catch { fallidos++; g.items = g.tipo === 'ITEM' && g.ext ? [g.ext] : []; g.sin_leer = true; }
  }));

  const out = { generado: new Date(ahora).toISOString(), catalogo: cat.catalog_version, comision: fee, cambio: fx,
    libros: conStock.map(x => ({ id: x.id, titulo: x.title, isbn: x.isbn, precio_web: x.price, stock: x.stock })),
    costos, ventas: ventasPorItem(ventas, ahora), campanas, anuncios };
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'prueba-ads.json'), JSON.stringify(out));
  console.log(`Prueba de anuncios: ${conStock.length} publicaciones con stock, ${Object.keys(costos).length} ISBN con costo, ${Object.keys(out.ventas).length} publicaciones con ventas, ${anuncios.length} anuncios, ${fallidos} sin leer.`);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error(`Prueba de anuncios fallida: ${e.code ?? e.message}${e.status ? ` HTTP ${e.status}` : ''}`); process.exit(1); });
