// Amado Vintage (2341378249), pedido de Seba del 11/12/2026:
//   1) Sacar el cupón de la tienda de $200 (promo + cupón no pasa del 16 %).
//   2) Armar promo a las publicaciones activas que no tienen ninguna, con el mayor descuento que
//      entra en los topes (hasta 15 % visible, 16 % total con cupón, nunca debajo del piso del libro),
//      en la campaña del vendedor "Vintage diciembre" (14 días).
//
// MODO=prueba (por defecto) no escribe nada: arma la lista y la deja en el archivo de salida.
// MODO=real escribe (sólo desde main, lo exige el workflow). Antes de leer o escribir verifica con
// /users/me que el token es de Vintage. Si el cupón no se puede sacar, los precios se calculan con el
// cupón puesto: el total igual queda en 16 % o menos.
//
// Uso: node vintage-promos/src/sin-promo.mjs <archivo-detalle.json>
// Variables: MODO, SACAR_CUPONES (200), LIMITE_ITEMS (50000), ITEMS (lista MLU para probar con pocos).
// El log lleva sólo conteos; el detalle por libro va al archivo (no se imprime).
import fs from 'node:fs/promises';
import { CUENTAS, fechaMontevideo } from '../../precio-ganador/src/config.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';
import { crearCliente } from '../../precio-ganador/src/ml.mjs';
import { idsActivos, detalle } from '../../precio-ganador/src/publicaciones.mjs';
import { exigirVintage, exigirItemDeVintage } from '../../hermes-monitor/guardia.mjs';
import { cargarPisos, origenDe } from './costos.mjs';
import { TOPES, tienePromo, cuponesDeDetalle, cuponesASacar, describirCupon, precioPromo, cuerpoCampana, buscarCampana, contar } from './sin-promo-logica.mjs';

const V2 = 'app_version=v2';
const CUENTA = CUENTAS.vintage;
const real = process.env.MODO === 'real';
const salida = process.argv[2] ?? 'vintage-sin-promo.json';
const LIMITE = Number(process.env.LIMITE_ITEMS) || 50000;
const SOLO = String(process.env.ITEMS ?? '').split(/[\s,;]+/).map(s => s.trim().toUpperCase()).filter(s => /^MLU\d{6,15}$/.test(s));
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];
const pausa = ms => new Promise(r => setTimeout(r, ms));
const codigo = e => `${e?.code ?? 'error'}${e?.detalle?.message ? `: ${String(e.detalle.message).slice(0, 160)}` : ''}`;
const L = [];
const decir = s => { L.push(s); console.log(s); };

const ml = crearCliente(fuenteTokenD1(CUENTA), { concurrencia: 3 });
const yo = await exigirVintage(ml);
decir(`Cuenta verificada: ${yo.id}. Modo: ${real ? 'REAL (escribe)' : 'prueba (no escribe)'}. Topes: ${TOPES.visibleMaxPct} % visible, ${TOPES.totalConCuponMaxPct} % total con cupón, mínimo ${TOPES.minimoPct} %.`);

const { pisoDe, info: pisos } = await cargarPisos();
decir(`Lista de SBS para el piso: ${pisos.lista_sbs} (${pisos.lista_vigente ? 'vigente' : 'VENCIDA: ningún libro tiene piso, no se arma nada'}).`);

// 1) Cupones de la tienda.
let promos = lista(await ml.get(`/seller-promotions/users/${CUENTA.sellerId}?${V2}`));
async function leerCupones() {
  const det = [];
  for (const p of promos.filter(p => p.type === 'SELLER_COUPON_CAMPAIGN')) {
    const d = await ml.get(`/seller-promotions/promotions/${encodeURIComponent(p.id)}?promotion_type=SELLER_COUPON_CAMPAIGN&${V2}`);
    det.push({ ...d, id: p.id, status: d?.status ?? p.status, name: p.name });
  }
  return cuponesDeDetalle(det);
}
let cupones = await leerCupones();
const sacar = cuponesASacar(cupones, process.env.SACAR_CUPONES || '200');
for (const c of cupones) decir(`Cupón ${describirCupon(c)}${sacar.includes(c) ? ' (A SACAR)' : ''}.`);
const todosLosCupones = [...cupones];
decir(`Cupones vigentes: ${cupones.length} (${cupones.map(c => c.fijo !== null ? `$${c.fijo}` : `${c.pct} %`).join(', ') || 'ninguno'}). A sacar ($200): ${sacar.length}.`);
const cuponesSacados = [];
if (real) {
  for (const c of sacar) {
    try { await ml.delete(`/seller-promotions/promotions/${encodeURIComponent(c.id)}?promotion_type=SELLER_COUPON_CAMPAIGN&${V2}`); cuponesSacados.push({ id: c.id, resultado: 'ok' }); }
    catch (e) { cuponesSacados.push({ id: c.id, resultado: codigo(e) }); decir(`No se pudo sacar el cupón ${c.id}: ${codigo(e)}. Los precios se calculan con el cupón puesto.`); }
  }
  if (sacar.length) {
    await pausa(3000);
    promos = lista(await ml.get(`/seller-promotions/users/${CUENTA.sellerId}?${V2}`));
    cupones = await leerCupones();
    decir(`Cupones vigentes después de sacar: ${cupones.length} (${cupones.map(c => c.fijo !== null ? `$${c.fijo}` : `${c.pct} %`).join(', ') || 'ninguno'}).`);
  }
} else {
  // En prueba se calcula como quedaría: sin el cupón de $200.
  cupones = cupones.filter(c => !sacar.includes(c));
}

// 2) Publicaciones activas sin promo.
const ids = SOLO.length ? SOLO : await idsActivos(ml, CUENTA.sellerId, { limite: LIMITE });
const items = await detalle(ml, ids);
decir(`Publicaciones leídas: ${items.size}.`);

let campana = buscarCampana(promos);
const filas = [];
const cola = [...items.values()];
const planes = [];
// Escenarios para decidir qué cupones sacar: cuántos libros entran y con qué descuento si se saca cada cupón.
const escenarios = { ninguno_sacado: [], ...Object.fromEntries(todosLosCupones.map(c => [`sin_${c.id}`, []])), todos_sacados: [] };
function escenario(precio, piso) {
  escenarios.ninguno_sacado.push(precioPromo({ precio, piso, cupones: todosLosCupones }));
  for (const c of todosLosCupones) escenarios[`sin_${c.id}`].push(precioPromo({ precio, piso, cupones: todosLosCupones.filter(x => x !== c) }));
  escenarios.todos_sacados.push(precioPromo({ precio, piso, cupones: [] }));
}
await Promise.all(Array.from({ length: 3 }, async () => {
  while (cola.length) {
    const it = cola.shift();
    const base = { id: it.id, titulo: it.title, origen: origenDe(it), precio: it.price };
    try {
      if (String(it.seller_id ?? CUENTA.sellerId) !== String(CUENTA.sellerId)) { filas.push({ ...base, estado: 'otra_cuenta' }); continue; }
      if (it.status !== 'active' || it.currency_id !== 'UYU' || !(it.price > 0) || !(it.available_quantity > 0)) { filas.push({ ...base, estado: 'no_activa' }); continue; }
      if (num(it.original_price) !== null) { filas.push({ ...base, estado: 'ya_tiene_promo' }); continue; }
      const entradas = await ml.get(`/seller-promotions/items/${it.id}?${V2}`).catch(e => ({ error: codigo(e) }));
      if (entradas?.error) { filas.push({ ...base, estado: 'promos_no_leidas', detalle: entradas.error }); continue; }
      if (tienePromo(it, entradas)) { filas.push({ ...base, estado: 'ya_tiene_promo' }); continue; }
      const piso = pisoDe(it);
      const p = precioPromo({ precio: it.price, piso, cupones });
      escenario(it.price, piso);
      if (p.error) { filas.push({ ...base, estado: p.error }); continue; }
      planes.push({ ...base, piso, ...p });
    } catch (e) { if (e?.fatal) throw e; filas.push({ ...base, estado: 'error', detalle: codigo(e) }); }
  }
}));
function num(v) { return v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); }
decir(`Sin promo y con precio armado: ${planes.length}.`);
for (const [k, rs] of Object.entries(escenarios)) {
  const ok = rs.filter(r => !r.error).map(r => r.pct).sort((a, b) => a - b);
  decir(`Escenario ${k}: entran ${ok.length} de ${rs.length}${ok.length ? `, descuento mediano ${ok[ok.length >> 1]} %` : ''}.`);
}

// 3) Escribir (sólo en real).
if (!real) {
  for (const p of planes) filas.push({ ...p, estado: 'haria' });
} else if (planes.length) {
  if (!campana) {
    try {
      const c = await ml.post(`/seller-promotions/promotions?${V2}`, cuerpoCampana(Date.now()));
      if (!c?.id) throw Object.assign(new Error('campana_sin_id'), { code: 'campana_sin_id' });
      campana = { ...c, type: 'SELLER_CAMPAIGN' };
      decir(`Campaña creada: ${campana.id} (${campana.start_date ?? ''} a ${campana.finish_date ?? ''}).`);
    } catch (e) { decir(`No se pudo crear la campaña: ${codigo(e)}. No se cargó ningún libro.`); for (const p of planes) filas.push({ ...p, estado: 'sin_campana' }); campana = null; }
  } else decir(`Campaña existente: ${campana.id} (${campana.status}).`);
  if (campana) {
    // De a 3 en paralelo (como la promo masiva de agentes-ml): con 17.000 libros, de a uno no entra en 3 horas.
    // Frena si se juntan 5 rechazos seguidos con el mismo código.
    let seguidos = 0, ultimo = null;
    const pendientes = [...planes];
    await Promise.all(Array.from({ length: Number(process.env.PARALELO) || 3 }, async () => {
    while (pendientes.length) {
      const p = pendientes.shift();
      if (seguidos >= 5) { filas.push({ ...p, estado: 'frenado' }); continue; }
      try {
        const it = await ml.get(`/items/${p.id}?attributes=id,seller_id,status`);
        exigirItemDeVintage(it);
        await ml.post(`/seller-promotions/items/${p.id}?${V2}`, { promotion_id: campana.id, promotion_type: 'SELLER_CAMPAIGN', deal_price: p.precio });
        await pausa(1500);
        const e = lista(await ml.get(`/seller-promotions/items/${p.id}?${V2}`)).find(x => x.id === campana.id);
        const ok = e && Math.abs(num(e.price) - p.precio) < 0.01;
        filas.push({ ...p, estado: ok ? 'aplicado' : 'no_verificado', leido: num(e?.price), estado_entrada: e?.status ?? null });
        seguidos = 0;
      } catch (e) {
        if (e?.fatal) throw e;
        const c = codigo(e); filas.push({ ...p, estado: 'error', detalle: c });
        seguidos = c === ultimo ? seguidos + 1 : 1; ultimo = c;
        if (seguidos >= 5) decir(`Frené: 5 rechazos seguidos (${c}).`);
      }
      await pausa(250);
    }
    }));
  }
}

const cuenta = contar(filas);
const pcts = planes.map(p => p.pct).sort((a, b) => a - b);
decir(`Resultado: ${JSON.stringify(cuenta)}.`);
if (pcts.length) decir(`Descuento armado: de ${pcts[0]} % a ${pcts[pcts.length - 1]} % (mediana ${pcts[pcts.length >> 1]} %). Total con cupón máximo: ${Math.max(...planes.map(p => p.total_pct))} %.`);
decir(`Llamadas: ${JSON.stringify(ml.stats)}`);
if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, '## Vintage: promos para las que no tienen\n\n' + L.map(s => `- ${s}`).join('\n') + '\n');
await fs.writeFile(salida, JSON.stringify({ fecha: fechaMontevideo(), modo: real ? 'real' : 'prueba', topes: TOPES, pisos, cupones_a_sacar: sacar, cupones_sacados: cuponesSacados, cupones_que_quedan: cupones, campana: campana?.id ?? null, resultado: cuenta, filas }, null, 1));
console.log(`Detalle por libro en ${salida} (no se imprime).`);
if (real && (cuenta.error || cuenta.frenado || cuenta.sin_campana)) process.exitCode = 1;
