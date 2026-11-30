// Liquidación de stock quieto de Amado Libros, primera tanda (Seba, 30/11/2026: opción c, "avancemos";
// stock de Administrado y 30 %).
//
//   MODO=prueba|real PCT=30 TOPE=300 node agentes-ml/src/liquidacion.mjs --lista libros-liquidar.json --salida DIR
//
// - Lista: la que arma precio-ganador/src/liquidar.mjs (sólo lee; repo privado). Se toman las publicaciones
//   cargadas desde Administrado (SKU con PrMPC), se agrupan por ISBN y se eligen los TOPE libros que más caja
//   darían. Todas las publicaciones de un libro llevan el mismo descuento.
// - Campaña del vendedor "Liquidación diciembre" (SELLER_CAMPAIGN): si no existe y el modo es real, se crea
//   por 14 días. La corrida diaria de promo-masiva no toca campañas con "liquidación" en el nombre.
// - Precio: hasta PCT % de descuento visible sobre el regular, pero con el cupón de vendedor más fuerte el
//   total nunca pasa el 40 % (piso de 60 %, tope de Seba del 26/11). Fuera: libros médicos, lista manual de
//   exclusiones, publicaciones sin stock o ya más baratas por otra promo.
// - Después de cada alta relee la entrada y confirma el precio. Registro para deshacer en el archivo de salida.
// El repo es público: el log sólo lleva conteos.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CUENTA } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { detalleError } from './sanear.mjs';
import { esLibroMedico } from './guardas.mjs';
import { precioConTopes, cuponesDeDetalle, reintentable } from './promo-masiva.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';

export const NOMBRE = 'Liquidación diciembre';
const V2 = 'app_version=v2';
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? null : Number(v);
const UY_MS = 3 * 3600e3;
const local = ms => new Date(ms - UY_MS).toISOString().replace(/\.\d{3}Z$/, '');

// ISBN del SKU de Administrado ({"PrId":..,"PrMPC":..,"SKU":"978..."}) o null. Función pura.
export function isbnAdministrado(sku) {
  try { const o = JSON.parse(sku); return o && o.PrMPC && /^\d{10,13}$/.test(String(o.SKU ?? '')) ? String(o.SKU) : null; } catch { return null; }
}

// Tanda: libros de Administrado agrupados por ISBN, los `tope` que más caja darían. Función pura.
export function elegirTanda(filas, tope) {
  const g = new Map();
  for (const f of filas) { const k = isbnAdministrado(f.sku); if (!k) continue; const a = g.get(k) ?? []; a.push(f); g.set(k, a); }
  return [...g.entries()].map(([isbn, pubs]) => ({ isbn, pubs, caja: Math.max(...pubs.map(p => p.stock)) * Math.min(...pubs.map(p => p.precio_liquidacion)) }))
    .sort((a, b) => b.caja - a.caja).slice(0, tope);
}

// Topes de la liquidación. Función pura.
export const topesLiquidacion = pct => ({ visibleMaxPct: Math.min(40, Math.max(1, Number(pct) || 30)), visibleNoLibroMaxPct: 0, totalConCuponMaxPct: 40, pisoPct: 60 });

async function main() {
  const args = process.argv.slice(2), env = process.env;
  const opt = n => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : null; };
  const salida = opt('salida') || '.', real = String(env.MODO ?? 'prueba') === 'real';
  const pct = Number(env.PCT) || 30, tope = Math.min(1000, Number(env.TOPE) || 300);
  const precioMin = Number(env.PRECIO_MIN) || 0; // tanda 2 (Seba, 30/11): "cargar la mitad", las de mayor precio
  const datos = JSON.parse(readFileSync(opt('lista'), 'utf8'));
  const config = JSON.parse(readFileSync(new URL('../config/exclusiones.json', import.meta.url), 'utf8'));
  const excluidos = new Set((config.items ?? []).map(s => String(s).toUpperCase()));
  const tanda = elegirTanda(datos.filas ?? [], tope);
  const ids = tanda.flatMap(t => t.pubs.map(p => p.id));

  const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: 3, soloLectura: !real });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== CUENTA.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });

  const promos = lista(await ml.get(`/seller-promotions/users/${CUENTA.sellerId}?${V2}`));
  let campana = promos.find(p => p.type === 'SELLER_CAMPAIGN' && String(p.name ?? '').trim().toLowerCase() === NOMBRE.toLowerCase() && ['pending', 'started'].includes(String(p.status).toLowerCase()));
  let creada = false;
  if (!campana && real) {
    const ahora = Date.now();
    const body = { promotion_type: 'SELLER_CAMPAIGN', sub_type: 'FLEXIBLE_PERCENTAGE', name: NOMBRE, start_date: local(ahora + 15 * 60e3), finish_date: local(ahora + 15 * 60e3 + 14 * 86400e3 - 1000) }; // ML rechaza períodos largos (400 "maximum period cannot exceed the allowed" con 31 días)
    campana = await ml.post(`/seller-promotions/promotions?${V2}`, body);
    creada = true;
    if (!campana?.id) throw Object.assign(new Error('campana_sin_id'), { fatal: true });
    campana = { ...campana, type: 'SELLER_CAMPAIGN' };
  }

  // MODO=verificar: sólo relee en qué estado quedó cada publicación de la tanda en la campaña (Mercado Libre
  // procesa las altas con demora: la primera carga del 30/11 quedó como "candidate" al releer a los 2,5 s).
  if (String(env.MODO) === 'verificar') {
    if (!campana) throw Object.assign(new Error('campana_no_encontrada'), { fatal: true });
    const filas = [], cuenta = {};
    const cola = [...ids];
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (cola.length) {
        const id = cola.shift();
        const [r, sp] = await Promise.all([ml.sonda(`/seller-promotions/items/${id}?${V2}`), ml.sonda(`/items/${id}/sale_price`)]);
        const e = lista(r.json).find(x => x.id === campana.id);
        const estado = !r.ok ? `http_${r.status}` : !e ? 'sin_entrada' : String(e.status ?? 'sin_estado');
        cuenta[estado] = (cuenta[estado] ?? 0) + 1;
        filas.push({ id, estado, precio_campana: num(e?.price), visible: num(sp.json?.amount), regular: num(sp.json?.regular_amount), promo_visible: sp.json?.metadata?.promotion_id ?? null });
      }
    }));
    const resumen = { fecha: new Date().toISOString(), modo: 'verificar', publicaciones: ids.length, campana_estado: campana.status ?? null, resultado: cuenta,
      visible_con_liquidacion: filas.filter(f => f.promo_visible === campana.id).length };
    mkdirSync(salida, { recursive: true });
    writeFileSync(join(salida, 'liquidacion.json'), JSON.stringify({ resumen, filas }, null, 1));
    console.log(JSON.stringify(resumen));
    return;
  }

  const detCup = [];
  for (const p of promos.filter(p => p.type === 'SELLER_COUPON_CAMPAIGN')) {
    const r = await ml.sonda(`/seller-promotions/promotions/${encodeURIComponent(p.id)}?promotion_type=SELLER_COUPON_CAMPAIGN&${V2}`);
    if (!r.ok) throw Object.assign(new Error('cupon_no_leido'), { fatal: true }); // sin cupones no se puede respetar el 40 %
    detCup.push({ ...r.json, status: r.json?.status ?? p.status, name: p.name });
  }
  const cupones = cuponesDeDetalle(detCup), topes = topesLiquidacion(pct);

  const filas = [], cuenta = {};
  const anotar = f => { filas.push(f); cuenta[f.estado] = (cuenta[f.estado] ?? 0) + 1; };
  const cola = [...ids];
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (cola.length) {
      const id = cola.shift();
      try {
        if (excluidos.has(id)) { anotar({ id, estado: 'excluido_lista' }); continue; }
        const [it, sp] = await Promise.all([ml.get(`/items/${id}?attributes=id,title,price,available_quantity,status`), ml.sonda(`/items/${id}/sale_price`)]);
        if (it?.status !== 'active' || !(it?.available_quantity > 0)) { anotar({ id, estado: 'no_activa' }); continue; }
        if (esLibroMedico(it.title, config)) { anotar({ id, estado: 'excluido_medico' }); continue; }
        const regular = num(sp.json?.regular_amount) ?? num(it.price), visible = num(sp.json?.amount) ?? regular;
        if (visible < precioMin) { anotar({ id, estado: 'bajo_precio_min', regular, visible }); continue; }
        const obj = precioConTopes({ regular, techo: visible, cupones, topes });
        if (obj.error) { anotar({ id, estado: obj.error, regular, visible }); continue; }
        if (obj.precio >= visible) { anotar({ id, estado: 'ya_mas_barata', regular, visible }); continue; }
        if (!real || !campana) { anotar({ id, estado: 'haria', titulo: it.title, regular, visible, precio: obj.precio, pct: obj.pct, total_pct: obj.total_pct }); continue; }
        const body = { promotion_id: campana.id, promotion_type: 'SELLER_CAMPAIGN', deal_price: obj.precio };
        let err = null;
        for (const espera of [0, 4000, 10000]) {
          if (espera) await new Promise(r => setTimeout(r, espera));
          try { await ml.post(`/seller-promotions/items/${id}?${V2}`, body); err = null; break; } catch (e) { err = e; if (!reintentable(e)) break; }
        }
        if (err) { anotar({ id, estado: 'error', regular, precio: obj.precio, detalle: detalleError(err) }); continue; }
        await new Promise(r => setTimeout(r, 2500));
        const r2 = await ml.sonda(`/seller-promotions/items/${id}?${V2}`);
        const entrada = lista(r2.json).find(x => x.id === campana.id);
        const ok = entrada && Math.abs(num(entrada.price) - obj.precio) < 0.01;
        anotar({ id, estado: ok ? 'aplicado' : 'no_verificado', titulo: it.title, regular, visible, precio: obj.precio, pct: obj.pct, total_pct: obj.total_pct, leido: num(entrada?.price), estado_entrada: entrada?.status ?? null });
      } catch (e) { if (e?.fatal || e?.status === 429) throw e; anotar({ id, estado: 'error', detalle: detalleError(e) }); }
    }
  }));

  const resumen = { fecha: new Date().toISOString(), modo: real ? 'real' : 'prueba', pct, precio_min: precioMin, libros: tanda.length, publicaciones: ids.length, campana_creada: creada, campana_existe: !!campana, cupones_vigentes: cupones.length, resultado: cuenta };
  mkdirSync(salida, { recursive: true });
  writeFileSync(join(salida, 'liquidacion.json'), JSON.stringify({ resumen, campana: campana ? { id: campana.id, nombre: NOMBRE, inicio: campana.start_date ?? null, fin: campana.finish_date ?? null } : null, filas }, null, 1));
  console.log(JSON.stringify(resumen)); // sólo conteos: el log es público
  if (Object.keys(cuenta).some(k => k === 'error' || k === 'no_verificado')) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('liquidacion:', e?.code ?? e?.message, JSON.stringify(e?.detalle ?? null).replace(/MLU\d+/g, 'MLU…')); process.exit(1); });
