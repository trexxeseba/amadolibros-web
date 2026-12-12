// Margen real de lo vendido (Seba, 2/12/2026: decidir por margen y no sólo por caja).
// Costo de cada libro = última compra cargada en D1 (purchase_items), con el gasto del pedido prorrateado
// y al tipo de cambio de hoy: el mismo modelo del panel (functions/_shared/panel-bi.js, loadCostModel).
// Margen de una línea = precio cobrado - comisión de Mercado Libre - cupón - costo x unidades.
// El envío todavía no se descuenta (sin costo real verificado).
import { COUNTED_STATUSES } from '../../worker-sync/ml-sales.js';
import { loadCostModel } from '../../functions/_shared/panel-bi.js';

const COUNTED = COUNTED_STATUSES.map(s => `'${s}'`).join(',');
const filas = async (db, sql, ...p) => (await db.prepare(sql).bind(...p).all()).results ?? [];

// Margen por línea (función pura). isbnDe: Map id -> isbn; costos: Map isbn -> { cost }.
export function conMargen(ls, isbnDe, costos) {
  return ls.map(l => {
    const isbn = isbnDe.get(l.id) ?? null, c = isbn ? costos.get(isbn) : null;
    const caja = l.bruto - l.comision - l.cupon;
    return { ...l, isbn, costo: c ? c.cost * l.unidades : null, margen: c ? Math.round(caja - c.cost * l.unidades) : null };
  });
}

// Resumen de margen (función pura): sólo suma las líneas con costo conocido y dice cuántas son.
export function resumenMargen(ls) {
  const con = ls.filter(l => l.margen !== null);
  const caja = con.reduce((a, l) => a + l.bruto - l.comision - l.cupon, 0), costo = con.reduce((a, l) => a + l.costo, 0);
  const margen = con.reduce((a, l) => a + l.margen, 0), bruto = con.reduce((a, l) => a + l.bruto, 0);
  return {
    unidades: ls.reduce((a, l) => a + l.unidades, 0), unidades_con_costo: con.reduce((a, l) => a + l.unidades, 0),
    caja: Math.round(caja), costo: Math.round(costo), margen: Math.round(margen), pct: bruto > 0 ? Math.round(margen / bruto * 100) : null,
  };
}

// Libros vendidos a pérdida (función pura): margen negativo, de peor a mejor.
export function aPerdida(ls, max = 10) {
  const g = new Map();
  for (const l of ls.filter(x => x.margen !== null && x.margen < 0)) {
    const x = g.get(l.id) ?? { id: l.id, titulo: l.titulo, unidades: 0, margen: 0, precio: l.precio, costo_unitario: Math.round(l.costo / l.unidades) };
    x.unidades += l.unidades; x.margen += l.margen; g.set(l.id, x);
  }
  return [...g.values()].sort((a, b) => a.margen - b.margen).slice(0, max);
}

// Lee de D1 el ISBN de cada publicación vendida y el costo de esos ISBN.
export async function cargarCostos(db, ids) {
  const isbnDe = new Map();
  for (let i = 0; i < ids.length; i += 200) {
    const r = await filas(db, `SELECT item_id, MAX(isbn) AS isbn FROM ml_sales_items WHERE isbn IS NOT NULL AND item_id IN (SELECT value FROM json_each(?)) GROUP BY item_id`, JSON.stringify(ids.slice(i, i + 200)));
    for (const x of r) isbnDe.set(String(x.item_id), String(x.isbn));
  }
  const model = await loadCostModel(db, [...new Set(isbnDe.values())]);
  return { isbnDe, costos: model.costs, fx_fecha: model.fx?._date ?? null };
}

// Cobertura: de los 200 libros que más vendieron en 12 meses, cuántos tienen costo, y los que más faltan.
export async function cobertura(db, ahora = Date.now()) {
  const top = await filas(db, `SELECT i.isbn, MAX(i.title) AS titulo, SUM(i.quantity) AS u FROM ml_sales_items i JOIN ml_sales_orders o ON o.order_id=i.order_id
    WHERE o.status IN (${COUNTED}) AND o.date_created_ms>=? AND i.isbn IS NOT NULL GROUP BY i.isbn ORDER BY u DESC LIMIT 200`, ahora - 365 * 86400000);
  const model = await loadCostModel(db, top.map(t => String(t.isbn)));
  const sin = top.filter(t => !model.costs.has(String(t.isbn)));
  return { top: top.length, con_costo: top.length - sin.length, faltan: sin.slice(0, 15).map(t => ({ isbn: String(t.isbn), titulo: String(t.titulo ?? '').slice(0, 70), unidades_12m: Number(t.u) })), faltan_todos: sin.map(t => ({ isbn: String(t.isbn), titulo: String(t.titulo ?? '').slice(0, 120), unidades_12m: Number(t.u) })) };
}
