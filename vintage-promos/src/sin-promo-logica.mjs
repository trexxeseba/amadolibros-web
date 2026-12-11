// Lógica pura de "promos para las que no tienen ninguna" en Amado Vintage (Seba, 11/12/2026).
// Sin red ni reloj implícito. La parte con red está en sin-promo.mjs.
//
// Reglas de Seba (11/12/2026):
//   - Descuento total para el comprador (promo + cupón de la tienda) de 16 % como máximo.
//   - Se saca el cupón de $200: con él, un 15 % de promo llegaba a 24,5 % en un libro de $2.100.
//   - Promo visible hasta 15 % (tope de todas las promos desde el 10/12/2026).
//   - Nunca por debajo del piso del libro (costo de SBS + margen mínimo de 18 %, el de Precio Ganador).
//   - Menos de 5 % no se publica: Mercado Libre no muestra campañas del vendedor con menos.

export const TOPES = Object.freeze({ visibleMaxPct: 15, totalConCuponMaxPct: 16, minimoPct: 5 });
export const CUPON_A_SACAR_UYU = 200;
export const NOMBRE_CAMPANA = 'Vintage diciembre';

const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
const vigente = s => ['started', 'active', 'pending'].includes(String(s ?? '').toLowerCase());

// Tipos que NO cuentan como "tener promo": el cupón (es de la tienda, no del libro) y la de volumen
// "llevá 2" (no cambia el precio de una unidad).
const NO_ES_PROMO_DE_PRECIO = new Set(['SELLER_COUPON_CAMPAIGN', 'VOLUME']);

// ¿El libro ya tiene una promoción de precio vigente o por empezar?
// item: { original_price }, entradas: respuesta de /seller-promotions/items/{id}.
export function tienePromo(item, entradas) {
  if (num(item?.original_price) !== null) return true;
  return (Array.isArray(entradas) ? entradas : []).some(e => e && !NO_ES_PROMO_DE_PRECIO.has(e.type) && ['started', 'pending'].includes(String(e.status ?? '').toLowerCase()));
}

// Cupones vigentes a la forma { id, nombre, fijo, pct, tope, minimo }.
export function cuponesDeDetalle(detalles) {
  return (detalles ?? []).filter(d => d && vigente(d.status)).map(d => ({
    id: d.id ?? null, nombre: d.name ?? null, fijo: num(d.fixed_amount), pct: num(d.fixed_percentage), tope: num(d.max_purchase_amount), minimo: num(d.min_purchase_amount),
  })).filter(c => c.fijo !== null || c.pct !== null);
}

// Los cupones a sacar. criterio '200' (por defecto): el "cupón de $200" de Seba, que puede ser de monto
// fijo $200 o un porcentaje con tope de $200. 'todos': todos. 'ninguno': ninguno. Si no, ids separados por coma.
export function cuponesASacar(cupones, criterio = '200') {
  const k = String(criterio ?? '200').trim().toLowerCase();
  if (k === 'ninguno') return [];
  if (k === 'todos') return [...cupones];
  if (k === '200') return cupones.filter(c => c.fijo === CUPON_A_SACAR_UYU || (c.fijo === null && c.tope === CUPON_A_SACAR_UYU));
  const ids = new Set(k.split(/[\s,;]+/).filter(Boolean).map(s => s.toUpperCase()));
  return cupones.filter(c => ids.has(String(c.id).toUpperCase()));
}

// Texto de un cupón para el log (sin datos de clientes).
export const describirCupon = c => `${c.id} "${c.nombre ?? ''}": ${c.fijo !== null ? `$${c.fijo}` : `${c.pct} %`}${c.tope !== null ? ` tope $${c.tope}` : ''}${c.minimo !== null ? ` compra mínima $${c.minimo}` : ''}`;

// Descuento del cupón más fuerte que se le aplicaría a una compra de `precio`.
export function cuponMaximo(precio, cupones) {
  let max = 0;
  for (const c of cupones ?? []) {
    if (c.minimo !== null && precio < c.minimo) continue;
    const v = c.fijo !== null ? c.fijo : c.pct !== null ? Math.min(precio * c.pct / 100, c.tope ?? Infinity) : 0;
    if (v > max) max = v;
  }
  return max;
}

// Precio de promo con el MAYOR descuento que entra en los topes y el piso.
// Devuelve { precio, pct, total_pct } o { error }.
export function precioPromo({ precio, piso, cupones = [], topes = TOPES }) {
  const R = num(precio), F = num(piso);
  if (!(R > 0)) return { error: 'sin_precio' };
  if (!(F > 0)) return { error: 'sin_costo_conocido' };
  const total = d => (R - d + cuponMaximo(d, cupones)) / R * 100;
  const desde = Math.max(Math.ceil(R * (1 - topes.visibleMaxPct / 100)), Math.ceil(F));
  const hasta = Math.floor(R * (1 - topes.minimoPct / 100));
  if (desde > hasta) return { error: F > hasta ? 'no_aguanta_el_minimo' : 'sin_rango' };
  for (let d = desde; d <= hasta; d++) {
    if (total(d) <= topes.totalConCuponMaxPct + 1e-9) return { precio: d, pct: Math.round((1 - d / R) * 10000) / 100, total_pct: Math.round(total(d) * 100) / 100 };
  }
  return { error: 'pasa_el_16_con_cupon' };
}

// Mercado Libre pide fechas locales de Uruguay (UTC-3) sin 'Z'.
const UY_MS = 3 * 3600e3;
export const local = ms => new Date(ms - UY_MS).toISOString().replace(/\.\d{3}Z$/, '');

// Campaña del vendedor: 14 días (Mercado Libre rechaza períodos más largos), empieza en 15 minutos.
export function cuerpoCampana(ahora) {
  const ini = ahora + 15 * 60e3;
  return { promotion_type: 'SELLER_CAMPAIGN', sub_type: 'FLEXIBLE_PERCENTAGE', name: NOMBRE_CAMPANA, start_date: local(ini), finish_date: local(ini + 14 * 86400e3 - 1000) };
}

export const buscarCampana = promos => (promos ?? []).find(p => p?.type === 'SELLER_CAMPAIGN' && String(p.name ?? '').trim().toLowerCase() === NOMBRE_CAMPANA.toLowerCase() && ['pending', 'started'].includes(String(p.status).toLowerCase())) ?? null;

export function contar(filas) {
  const c = {};
  for (const f of filas) c[f.estado] = (c[f.estado] ?? 0) + 1;
  return c;
}
