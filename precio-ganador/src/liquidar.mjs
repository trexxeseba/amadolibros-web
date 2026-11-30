// Liquidación de stock quieto de Amado Libros (Seba, 30/11/2026, opción c: hacer caja). Sólo lee.
//
//   node precio-ganador/src/liquidar.mjs --cuenta libros --salida DIR
//
// Candidatas: activas, en pesos, con stock propio (sin plazo de fabricación: las "a pedido" no son stock),
// publicadas hace más de 90 días y sin ventas en los últimos 90 días (ventas de D1, sólo SELECT).
// Descuento propuesto: 30 % si vendió algo entre 90 y 180 días atrás; 40 % si no vendió en 180 días.
// Nunca debajo de $500 (piso de Seba). El precio de partida es el de lista (el regular si hay promo).
// No escribe nada: la lista la ve Seba antes de aplicar (regla del repo para precios de publicaciones activas).
// Detalle con títulos y precios al repo privado; el log sólo lleva conteos.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTAS } from './config.mjs';
import { d1 } from './ventas.mjs';
import { fuenteTokenD1 } from './token.mjs';
import { crearCliente } from '../../agentes-ml/src/ml.mjs';
import { idsActivos, detalle } from './publicaciones.mjs';
import { bulkItemsPath, bulkEntryItem } from '../../worker-sync/meli-bulk.js';

const DIA = 86400_000;
export const PISO = 500;

// Descuento según la última venta. Función pura.
export function descuentoPara(ultimaVentaMs, ahora = Date.now()) {
  if (ultimaVentaMs && ahora - ultimaVentaMs < 90 * DIA) return null; // vendió hace poco: no se liquida
  if (ultimaVentaMs && ahora - ultimaVentaMs < 180 * DIA) return 0.30;
  return 0.40;
}

// Fila de liquidación o null. Función pura.
export function propuesta(it, { creadaMs, ultimaVentaMs, ahora = Date.now() }) {
  if (!it || it.status !== 'active' || it.currency_id !== 'UYU' || it.demanda || it.variaciones) return null;
  if (!(Number(it.available_quantity) >= 1)) return null;
  if (!creadaMs || ahora - creadaMs < 90 * DIA) return null;
  const d = descuentoPara(ultimaVentaMs, ahora);
  if (d === null) return null;
  const lista = Number(it.original_price) > 0 ? Number(it.original_price) : Number(it.price);
  if (!(lista > PISO)) return null;
  const nuevo = Math.max(PISO, Math.round((lista * (1 - d)) / 10) * 10);
  return { id: it.id, sku: it.seller_custom_field ?? null, titulo: it.title, stock: Number(it.available_quantity), precio_lista: lista, precio_hoy: Number(it.price), en_promo: Number(it.price) < lista,
    descuento: Math.round((1 - nuevo / lista) * 100), precio_liquidacion: nuevo, caja_si_vende_todo: nuevo * Number(it.available_quantity),
    ultima_venta: ultimaVentaMs ? new Date(ultimaVentaMs).toISOString().slice(0, 10) : null, publicada: new Date(creadaMs).toISOString().slice(0, 10), catalogo: !!it.catalog_listing, permalink: it.permalink };
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (n, d = null) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
  const cuenta = CUENTAS[opt('cuenta')];
  if (!cuenta || cuenta.clave !== 'libros') { console.error('Sólo --cuenta libros'); process.exit(2); }
  const salida = opt('salida', '.');
  const ml = crearCliente(fuenteTokenD1(cuenta), { intentos: 4, concurrencia: 4, soloLectura: true });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== cuenta.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });

  const ids = await idsActivos(ml, cuenta.sellerId);
  const items = await detalle(ml, ids);
  const creada = new Map();
  for (let i = 0; i < ids.length; i += 20) {
    const d = await ml.get(bulkItemsPath(ids.slice(i, i + 20), 'id,date_created,start_time'));
    for (const e of Array.isArray(d) ? d : []) { const b = bulkEntryItem(e); if (b?.id) creada.set(b.id, Date.parse(b.date_created ?? b.start_time) || null); }
  }
  const ventas = await d1(`SELECT i.item_id AS item_id, MAX(o.date_created_ms) AS ultima, SUM(i.quantity) AS unidades FROM ml_sales_items i JOIN ml_sales_orders o ON o.order_id = i.order_id
    WHERE o.seller_id = ? AND o.status NOT IN ('cancelled', 'invalid') GROUP BY i.item_id`, [cuenta.sellerId]);
  const ultima = new Map(ventas.map(v => [String(v.item_id), Number(v.ultima) || null]));
  const historico = new Map(ventas.map(v => [String(v.item_id), Number(v.unidades) || 0]));

  const filas = [];
  for (const it of items.values()) {
    const p = propuesta(it, { creadaMs: creada.get(it.id), ultimaVentaMs: ultima.get(it.id) });
    if (p) filas.push({ ...p, vendidas_historico: historico.get(it.id) ?? 0 });
  }
  filas.sort((a, b) => b.caja_si_vende_todo - a.caja_si_vende_todo);
  const conStock = [...items.values()].filter(i => i.status === 'active' && !i.demanda && Number(i.available_quantity) >= 1).length;
  const prefijos = {}; for (const it of items.values()) { const k = String(it.seller_custom_field ?? '').replace(/[-_ ]?\d[\w-]*$/, '').slice(0, 20) || 'sin_sku'; prefijos[k] = (prefijos[k] ?? 0) + 1; }
  const resumen = { fecha: new Date().toISOString().slice(0, 10), activas: items.size, con_stock_propio: conStock, candidatas: filas.length,
    al_30: filas.filter(f => f.descuento <= 30).length, al_40: filas.filter(f => f.descuento > 30).length, unidades: filas.reduce((a, f) => a + f.stock, 0), en_promo_hoy: filas.filter(f => f.en_promo).length, prefijos_sku: Object.entries(prefijos).sort((a, b) => b[1] - a[1]).slice(0, 15) };
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, `${cuenta.clave}-liquidar.json`), JSON.stringify({ resumen, caja_total: filas.reduce((a, f) => a + f.caja_si_vende_todo, 0), filas }, null, 1));
  console.log(JSON.stringify(resumen)); // sólo conteos: el log es público
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('liquidar:', e?.code ?? e?.message); process.exit(1); });
