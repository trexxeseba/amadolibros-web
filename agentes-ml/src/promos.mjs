// Promociones de Amado Libros por API, por título (Job A de agentes-ml).
//
//   ACCION=estado    ITEM=MLU...                      lee promos de la cuenta y de una publicación
//   ACCION=sumar     ITEM=MLU... PROMOCION="Amado 15" [PRECIO=2090] [PEDIDO_SEBA=true]
//   ACCION=sumar-lote ITEMS="MLU...,MLU..." PROMOCION="Amado 15" [PEDIDO_SEBA=true]   de a uno, mismas guardas
//   ACCION=sacar     ITEM=MLU... PROMOCION="Amado 15"
//   ACCION=seleccion [PROMOCION="Amado 15"] [DIAS_VENTAS=60] [LIMITE=50]   títulos con ventas y visitas
//   ACCION=ads-gasto                                  gasto de Product Ads del mes contra el tope
//
// Modo: AGENTES_ML_MODO=real escribe (sólo sumar y sacar); si no, prueba: muestra qué
// haría. Toda escritura pasa por evaluarEscritura; después de escribir se relee
// sale_price y, si el visible pasa del 15 %, se saca el ítem. Product Ads: sólo GET.
// El log de Actions es público: se imprimen ids, títulos, precios y promos propios
// (ya visibles en Mercado Libre); nunca unidades vendidas, visitas ni montos de Ads.
import { readFileSync, appendFileSync } from 'node:fs';
import { CUENTA, SITE_ID, fechaMontevideo, fechaCorrida } from './config.mjs';
import { crearCliente } from './ml.mjs';
import { texto, elegir, detalleError, forma } from './sanear.mjs';
import { modoDeEscritura, evaluarEscritura, aplicarPedidoSeba, verificarPostEscritura, cuponVigente, evaluarGastoAds, esLibroMedico, LIMITES } from './guardas.mjs';
import { buscarPromo, buscarCupon, entradaEnPromo, precioObjetivo, cuerpoPost, cuponesVigentes, unidadesPorItem, armarSeleccion, gastoDelMes, primerDiaDelMes, bucketPct, TIPOS_ESCRIBIBLES, TIPOS_PROHIBIDOS, evaluarCambioPrecio, TOPE_CAMBIO_PRECIO_PCT, parsearRelistar, precioDelTope, cubreCosto } from './promos-logica.mjs';
import { fuenteTokenD1 } from '../../precio-ganador/src/token.mjs';
import { bulkItemsPath, bulkEntryItem } from '../../worker-sync/meli-bulk.js';
import { gtinDe } from '../../precio-ganador/src/publicaciones.mjs';
import { loadCostModel } from '../../functions/_shared/panel-bi.js';
import { crearD1 } from './d1.mjs';
import { cargarCostos } from './margen.mjs';

const V2 = 'app_version=v2';
const ADS = version => ({ headers: { 'Api-Version': String(version) } });
const env = process.env;
const ACCION = String(env.ACCION ?? 'estado').trim();
const normalizarId = v => String(v ?? '').trim().toUpperCase().replace(/^#?(\d+)$/, 'MLU$1');
const ITEM = normalizarId(env.ITEM);
const ITEMS = String(env.ITEMS ?? '').split(/[\s,;]+/).map(normalizarId).filter(Boolean);
const PROMOCION = String(env.PROMOCION ?? 'Amado 15').trim();
const PRECIO = env.PRECIO ? Number(env.PRECIO) : null;
const PEDIDO_SEBA = String(env.PEDIDO_SEBA ?? '').toLowerCase() === 'true';
const DIAS_VENTAS = Math.min(180, Math.max(7, Number(env.DIAS_VENTAS) || 60));
const LIMITE = Math.min(200, Math.max(1, Number(env.LIMITE) || 50));
const modo = modoDeEscritura(env);
const config = JSON.parse(readFileSync(new URL('../config/exclusiones.json', import.meta.url), 'utf8'));
const ID_RE = /^MLU\d{6,15}$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lista = j => Array.isArray(j) ? j : Array.isArray(j?.results) ? j.results : [];

const salida = {};
function imprimir(titulo, valor) { salida[titulo] = valor; console.log(`\n## ${titulo}\n` + JSON.stringify(valor, null, 1)); }
function resumen(md) { if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, md + '\n'); console.log(md); }
const fallo = (code, extra = {}) => { imprimir('resultado', { ok: false, error: code, ...extra }); process.exitCode = 1; };

const escribe = modo === 'real' && ['sumar', 'sumar-lote', 'sacar', 'cambiar-precio', 'envio-gratis', 'tope-promo', 'tope-reponer', 'barrido-tope', 'relistar', 'bajar-lote', 'cupon-apagar', 'sumar-fuera'].includes(ACCION);
const HILOS = Math.min(16, Math.max(1, Number(env.HILOS) || 4)); // el barrido largo sube a 12; un 429 pausa a todos
const ml = crearCliente(fuenteTokenD1(CUENTA), { intentos: 4, concurrencia: HILOS, soloLectura: !escribe });
const CAMPOS_ITEM = 'id,title,price,base_price,original_price,available_quantity,sold_quantity,status,sub_status,catalog_listing,catalog_product_id,date_created,last_updated,listing_type_id';

async function leerItems(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 20) {
    const d = await ml.get(bulkItemsPath(ids.slice(i, i + 20), CAMPOS_ITEM));
    for (const e of Array.isArray(d) ? d : []) { const it = bulkEntryItem(e); if (it) out.push(it); }
  }
  return out;
}
const leerItem = async id => (await leerItems([id]))[0] ?? null;
const leerSalePrice = id => ml.sonda(`/items/${id}/sale_price`).then(r => r.ok ? r.json : null);
const leerPromosCuenta = () => ml.get(`/seller-promotions/users/${CUENTA.sellerId}?${V2}`).then(lista);
const leerPromosItem = id => ml.sonda(`/seller-promotions/items/${id}?${V2}`).then(r => r.ok ? lista(r.json) : []);
const leerPtw = id => ml.sonda(`/items/${id}/price_to_win?version=v2`).then(r => r.ok ? r.json : { http: r.status });

// Cupones vigentes: el monto sale de los items de cada campaña de cupón (fixed_amount).
async function leerCupones(promos) {
  const montos = {};
  for (const p of promos.filter(p => p?.type === 'SELLER_COUPON_CAMPAIGN')) {
    const r = await ml.sonda(`/seller-promotions/promotions/${encodeURIComponent(p.id)}/items?promotion_type=SELLER_COUPON_CAMPAIGN&${V2}&limit=1`);
    const it = lista(r.json)[0];
    if (r.ok && it) montos[p.id] = { fixed_amount: it.fixed_amount ?? null };
  }
  return cuponesVigentes(promos, montos);
}
const resumenPromo = p => elegir(p, ['id', 'type', 'sub_type', 'status', 'name', 'start_date', 'finish_date', 'deadline_date']);
const resumenEntrada = e => elegir(e ?? {}, ['id', 'type', 'status', 'name', 'price', 'original_price', 'offer_id', 'min_discounted_price', 'max_discounted_price', 'suggested_discounted_price', 'meli_percentage', 'seller_percentage', 'start_date', 'finish_date', 'end_date', 'stock']);

async function fichaItem(id) {
  const [item, venta, promosItem, ptw] = await Promise.all([leerItem(id), leerSalePrice(id), leerPromosItem(id), leerPtw(id)]);
  return { item: item ? elegir(item, ['id', 'title', 'price', 'available_quantity', 'status', 'catalog_listing', 'date_created']) : null, itemCompleto: item, venta: venta ? elegir(venta, ['amount', 'regular_amount', 'currency_id', 'metadata']) : null, promos: promosItem.map(resumenEntrada), promosCrudas: promosItem, competencia: ptw ? { status: ptw.status ?? null, reason: ptw.reason ?? null, http: ptw.http ?? 200 } : null, ptw };
}

async function estado() {
  const promos = await leerPromosCuenta();
  imprimir('promociones_cuenta', { cantidad: promos.length, promociones: promos.map(resumenPromo) });
  if (ITEM) {
    if (!ID_RE.test(ITEM)) return fallo('item_invalido');
    const f = await fichaItem(ITEM);
    imprimir('publicacion', { item: f.item, precio_visible: f.venta, promos: f.promos, competencia: f.competencia });
    if (PROMOCION) {
      const b = buscarPromo(promos, PROMOCION);
      imprimir('promo_destino', b.promo ? { ...resumenPromo(b.promo), entrada_del_item: resumenEntrada(entradaEnPromo(f.promosCrudas, b.promo)) } : b);
    }
  }
  imprimir('resultado', { ok: true, modo, accion: ACCION });
}

// Promo destino y cupón vigente: se leen una vez por corrida.
async function prepararPromo() {
  const promos = await leerPromosCuenta();
  const b = buscarPromo(promos, PROMOCION);
  if (!b.promo) return { error: 'promo_' + b.error, candidatas: b.candidatas ?? [] };
  const promo = b.promo;
  if (TIPOS_PROHIBIDOS.has(promo.type) || !TIPOS_ESCRIBIBLES.has(promo.type)) return { error: 'tipo_no_permitido', tipo: promo.type };
  const cupones = await leerCupones(promos);
  const cupon = cuponVigente({ cuponesApi: cupones });
  return { promos, promo, cupones, cupon };
}

// Suma UNA publicación a la promo: lectura, guardas, POST, relectura y, si hace falta, DELETE.
// Devuelve { estado: 'sumado'|'ya_estaba'|'frenado'|'error'|'sacado', ... } y nunca tira.
async function sumarUno(id, { promo, cupon, cupones }, { imprimirDetalle = true } = {}) {
  const out = (estado, extra = {}) => ({ item: id, estado, ...extra });
  try {
    if (!ID_RE.test(id)) return out('error', { error: 'item_invalido' });
    const f = await fichaItem(id);
    if (!f.itemCompleto) return out('error', { error: 'item_no_leido' });
    const entrada = entradaEnPromo(f.promosCrudas, promo);
    const titulo = f.item?.title ?? null;
    if (entrada && String(entrada.status).toLowerCase() === 'started') return out('ya_estaba', { titulo, entrada: resumenEntrada(entrada) });
    const objetivo = precioObjetivo({ entrada, precioPedido: PRECIO, precioActual: f.itemCompleto.price });
    if (imprimirDetalle) imprimir('lectura', { promo: resumenPromo(promo), item: f.item, precio_visible: f.venta, entrada: resumenEntrada(entrada), objetivo, cupon, competencia: f.competencia, cupones_vigentes: cupones.filter(c => ['started', 'active'].includes(String(c.status).toLowerCase())).length });
    if (objetivo.error) return out('error', { titulo, error: 'precio_' + objetivo.error, min: objetivo.min ?? null, max: objetivo.max ?? null, fijo: objetivo.fijo ?? null });
    const ctx = { modo, ahora: new Date(), config, item: f.itemCompleto, venta: f.venta, promo: { id: promo.id, type: promo.type, name: promo.name, price: objetivo.precio, seller_percentage: entrada?.seller_percentage ?? null }, cupon, competencia: f.ptw };
    let r = evaluarEscritura(['SMART_LIGHTNING', 'LIGHTNING'].includes(promo.type) ? 'lightning' : 'unirse_promo', ctx);
    if (PEDIDO_SEBA) r = aplicarPedidoSeba(r);
    const guardas = { permitido: r.permitido, alerta: r.alerta, saltadas_por_pedido_de_seba: r.saltadas ?? [], fallas: r.fallas.map(x => ({ guarda: x.guarda, tipo: x.tipo, motivo: x.motivo })) };
    if (imprimirDetalle) imprimir('guardas', guardas);
    const body = cuerpoPost(promo, objetivo.precio, entrada);
    if (!r.permitido) return out('frenado', { titulo, deal_price: objetivo.precio, haria: modo !== 'real' ? body : null, frenado_por: r.fallas.map(x => x.guarda), alerta: r.alerta, saltadas: r.saltadas ?? [] });
    let post;
    try { post = await ml.post(`/seller-promotions/items/${id}?${V2}`, body); }
    catch (e) { return out('error', { titulo, error: 'post_fallo', detalle: detalleError(e), body }); }
    if (imprimirDetalle) imprimir('escritura', { body, respuesta: elegir(post ?? {}, ['id', 'type', 'status', 'price', 'original_price', 'start_date', 'finish_date', 'end_date', 'message']) });
    await sleep(8000);
    const [venta2, promos2] = await Promise.all([leerSalePrice(id), leerPromosItem(id)]);
    const despues = entradaEnPromo(promos2, promo);
    const check = verificarPostEscritura(venta2 ?? {});
    // Si la promo todavía no impacta en sale_price (pending), se juzga por el precio que se mandó.
    const regular = Number(venta2?.regular_amount ?? venta2?.amount ?? f.venta?.amount);
    const visibleEsperado = regular > 0 ? Math.round((1 - objetivo.precio / regular) * 10000) / 100 : null;
    if (imprimirDetalle) imprimir('verificacion', { precio_visible: venta2 ? elegir(venta2, ['amount', 'regular_amount', 'metadata']) : null, entrada: resumenEntrada(despues), relectura: check, visible_esperado_pct: visibleEsperado });
    if (!check.ok || (visibleEsperado !== null && visibleEsperado > LIMITES.visibleMaxPct)) {
      let del = null;
      try { del = await ml.delete(`/seller-promotions/items/${id}?promotion_type=${encodeURIComponent(promo.type)}&promotion_id=${encodeURIComponent(promo.id)}&${V2}`); } catch (e) { del = { error: detalleError(e) }; }
      return out('sacado', { titulo, error: 'visible_alto_se_saco', relectura: check, delete: del });
    }
    return out('sumado', { titulo, deal_price: objetivo.precio, visible_pct: check.visiblePct || visibleEsperado, estado_entrada: despues?.status ?? null, saltadas: r.saltadas ?? [] });
  } catch (e) { return out('error', { error: 'inesperado', detalle: detalleError(e) }); }
}

async function sumar() {
  if (!ID_RE.test(ITEM)) return fallo('item_invalido');
  const prep = await prepararPromo();
  if (prep.error) return fallo(prep.error, { candidatas: prep.candidatas ?? [], tipo: prep.tipo ?? null });
  const r = await sumarUno(ITEM, prep);
  if (r.estado === 'ya_estaba') { imprimir('resultado', { ok: true, ya_estaba: true, promo: resumenPromo(prep.promo), entrada: r.entrada }); return; }
  if (r.estado === 'frenado') { imprimir('resultado', { ok: false, modo, accion: ACCION, haria: r.haria, frenado_por: r.frenado_por }); if (r.alerta) process.exitCode = 1; return; }
  if (r.estado !== 'sumado') return fallo(r.error, r);
  imprimir('resultado', { ok: true, modo, accion: ACCION, item: ITEM, promo: resumenPromo(prep.promo), deal_price: r.deal_price, visible_pct: r.visible_pct, estado_entrada: r.estado_entrada });
}

// Lote: ITEMS separados por coma o espacio. Se suman de a uno, con las mismas guardas y
// relectura; un título que falla no frena a los demás. Resumen al final.
async function sumarLote() {
  const ids = [...new Set(ITEMS)];
  if (!ids.length) return fallo('sin_items');
  if (ids.length > 200) return fallo('lote_demasiado_grande', { items: ids.length });
  const prep = await prepararPromo();
  if (prep.error) return fallo(prep.error, { candidatas: prep.candidatas ?? [], tipo: prep.tipo ?? null });
  imprimir('lote', { promo: resumenPromo(prep.promo), cupon: prep.cupon, items: ids.length, modo, pedido_seba: PEDIDO_SEBA });
  const resultados = [];
  for (const id of ids) {
    const r = await sumarUno(id, prep, { imprimirDetalle: false });
    resultados.push(r);
    console.log(`- ${id} ${r.estado}${r.deal_price ? ` $${r.deal_price}` : ''}${r.visible_pct !== undefined ? ` ${r.visible_pct}%` : ''}${r.frenado_por ? ' ' + r.frenado_por.join('+') : ''}${r.error ? ' ' + r.error : ''}`);
  }
  const porEstado = resultados.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});
  imprimir('resultados', resultados);
  const fila = r => `| ${r.item} | ${texto(r.titulo ?? '')} | ${r.estado} | ${r.deal_price ?? ''} | ${r.visible_pct ?? ''} | ${texto((r.frenado_por ?? []).join('+') || r.error || '')} |`;
  resumen(`### Lote a "${texto(prep.promo.name)}" (${modo}, ${fechaMontevideo()})\n\n${Object.entries(porEstado).map(([k, v]) => `${k}: ${v}`).join(' · ')}\n\n| MLU | Título | Estado | Precio | Visible % | Detalle |\n|---|---|---|---|---|---|\n` + resultados.map(fila).join('\n'));
  imprimir('resultado', { ok: !resultados.some(r => ['error', 'sacado'].includes(r.estado)), modo, accion: ACCION, por_estado: porEstado });
  if (resultados.some(r => r.estado === 'sacado' || r.estado === 'error')) process.exitCode = 1;
}

async function sacar() {
  if (!ID_RE.test(ITEM)) return fallo('item_invalido');
  const promos = await leerPromosCuenta();
  const b = buscarPromo(promos, PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  const promo = b.promo;
  if (TIPOS_PROHIBIDOS.has(promo.type)) return fallo('tipo_no_permitido', { tipo: promo.type });
  const f = await fichaItem(ITEM);
  const entrada = entradaEnPromo(f.promosCrudas, promo);
  imprimir('lectura', { promo: resumenPromo(promo), item: f.item, precio_visible: f.venta, entrada: resumenEntrada(entrada) });
  if (!entrada || !['started', 'pending', 'scheduled'].includes(String(entrada.status).toLowerCase())) { imprimir('resultado', { ok: true, no_estaba: true }); return; }
  const r = evaluarEscritura('sacar_de_promo', { modo, item: f.itemCompleto, promo: { id: promo.id, type: promo.type, name: promo.name } });
  imprimir('guardas', { permitido: r.permitido, fallas: r.fallas.map(x => ({ guarda: x.guarda, tipo: x.tipo, motivo: x.motivo })) });
  if (!r.permitido) { imprimir('resultado', { ok: false, modo, frenado_por: r.fallas.map(x => x.guarda) }); if (r.alerta) process.exitCode = 1; return; }
  let del;
  // SMART y SMART_LIGHTNING piden además el offer_id (HTTP 400 "Offer id is required", observado el 25/11/2026).
  const oferta = ['SMART', 'SMART_LIGHTNING'].includes(promo.type) && entrada?.offer_id ? `&offer_id=${encodeURIComponent(entrada.offer_id)}` : '';
  try { del = await ml.delete(`/seller-promotions/items/${ITEM}?promotion_type=${encodeURIComponent(promo.type)}&promotion_id=${encodeURIComponent(promo.id)}${oferta}&${V2}`); }
  catch (e) { return fallo('delete_fallo', { detalle: detalleError(e) }); }
  await sleep(5000);
  const despues = entradaEnPromo(await leerPromosItem(ITEM), promo);
  imprimir('resultado', { ok: true, modo, accion: ACCION, item: ITEM, promo: resumenPromo(promo), respuesta: elegir(del ?? {}, ['status', 'message']), estado_entrada: despues?.status ?? 'sin_entrada' });
}

// Cambia el precio de un título que ya está en la promo (solo hacia abajo). Guarda el precio anterior
// en el registro, relee y, si la lectura no coincide o el visible pasa del tope, vuelve al anterior.
const descuentoPctLocal = (regular, precio) => { const r = Number(regular), p = Number(precio); return r > 0 && p >= 0 && Number.isFinite(r) && Number.isFinite(p) ? Math.round((1 - p / r) * 10000) / 100 : null; };
async function cambiarPrecio() {
  if (!ID_RE.test(ITEM)) return fallo("item_invalido");
  if (!(PRECIO > 0)) return fallo("falta_precio");
  const prep = await prepararPromo();
  if (prep.error) return fallo(prep.error, { candidatas: prep.candidatas ?? [], tipo: prep.tipo ?? null });
  const promo = prep.promo;
  const f = await fichaItem(ITEM);
  const entrada = entradaEnPromo(f.promosCrudas, promo);
  const ev = evaluarCambioPrecio(entrada, PRECIO);
  const envio = await ml.sonda(`/items/${ITEM}?attributes=shipping`);
  const envioGratis = envio.ok ? envio.json?.shipping?.free_shipping === true : null;
  imprimir("lectura", { promo: resumenPromo(promo), item: f.item, entrada: resumenEntrada(entrada), evaluacion: ev, envio_gratis: envioGratis });
  if (!ev.ok) return fallo(ev.motivo, { evaluacion: ev });
  // Seba (24/11/2026): se baja el precio igual; el envío no se toca. Solo se informa.
  const body = cuerpoPost(promo, ev.despues, entrada);
  if (modo !== "real") { imprimir("resultado", { ok: true, modo, accion: ACCION, item: ITEM, haria: body, antes: ev.antes, despues: ev.despues, pct: ev.pct }); return; }
  let r;
  try { r = await ml.put(`/seller-promotions/items/${ITEM}?${V2}`, body); }
  catch (e) { return fallo("put_fallo", { detalle: detalleError(e), body, antes: ev.antes }); }
  // Mercado Libre tarda en reflejar el cambio: se relee hasta 4 veces antes de juzgar.
  let despues = null, venta2 = null, coincide = false;
  for (const ms of [8000, 12000, 20000, 30000]) {
    await sleep(ms);
    despues = entradaEnPromo(await leerPromosItem(ITEM), promo);
    coincide = Number(despues?.price) === ev.despues;
    if (coincide) break;
  }
  venta2 = await leerSalePrice(ITEM);
  // El visible se juzga contra el freno de este camino (50 %), no contra el 16 % de las promos comunes.
  const visible = descuentoPctLocal(venta2?.regular_amount, venta2?.amount);
  const check = venta2?.amount == null ? { ok: false, visiblePct: null, motivo: "no se pudo releer sale_price" } : { ok: visible === null || visible <= TOPE_CAMBIO_PRECIO_PCT, visiblePct: visible };
  imprimir("verificacion", { respuesta: elegir(r ?? {}, ["id", "status", "price", "original_price", "message"]), entrada: resumenEntrada(despues), relectura: check, coincide });
  // Dentro de una promo Mercado Libre no deja subir el precio (NEW_FINAL_PRICE_GREATER_THAN_CURRENT,
  // observado el 24/11/2026): no se intenta volver con PUT. Si el visible pasa del tope se saca el
  // título de la promo; si la lectura no coincide se avisa con el precio anterior para deshacer a mano.
  if (!check.ok) {
    let del; try { del = await ml.delete(`/seller-promotions/items/${ITEM}?promotion_type=${encodeURIComponent(promo.type)}&promotion_id=${encodeURIComponent(promo.id)}&${V2}`); } catch (e) { del = { error: detalleError(e) }; }
    return fallo("visible_alto_se_saco_de_la_promo", { antes: ev.antes, intentado: ev.despues, relectura: check, delete: elegir(del ?? {}, ["status", "message", "error"]) });
  }
  if (!coincide) return fallo("relectura_no_coincide", { antes: ev.antes, intentado: ev.despues, leido: despues?.price ?? null });
  resumen(`| ${ITEM} | ${texto(f.item?.title ?? "")} | antes ${ev.antes} | despues ${ev.despues} | ${ev.pct}% |`);
  imprimir("resultado", { ok: true, modo, accion: ACCION, item: ITEM, antes: ev.antes, despues: ev.despues, pct: ev.pct });
}

// Tope de descuento dentro de una promo ya empezada (Seba, 2/12/2026: "dejar las promociones en máximo 16 %",
// prueba en la mitad). Mercado Libre no deja subir el precio dentro de una promo empezada
// (NEW_FINAL_PRICE_GREATER_THAN_CURRENT), así que por cada título: se saca de la promo y se vuelve a sumar con
// el precio que deja TOPE_PCT de descuento sobre el precio normal. Si Mercado Libre no acepta ese precio, se
// vuelve a sumar con el precio que tenía (queda como estaba). Nunca baja un precio.
const TOPE_PCT = Math.min(50, Math.max(1, Number(env.TOPE_PCT) || 15));
async function topeUno(id, promo, { reponer = false, sacarSiNoDeja = false, estados = ['started'] } = {}) {
  const out = (estado, extra = {}) => ({ item: id, estado, ...extra });
  try {
    if (!ID_RE.test(id)) return out('error', { error: 'item_invalido' });
    const entrada = entradaEnPromo(await leerPromosItem(id), promo);
    // tope-reponer: la publicación quedó fuera de la promo (candidate) porque falló la vuelta a sumarla.
    // Se suma de nuevo al tope, sin DELETE. Sólo para los ids que se pasan a mano.
    if (reponer && String(entrada?.status ?? '').toLowerCase() === 'candidate') {
      const original = Number(entrada.original_price);
      if (!(original > 0)) return out('error', { error: 'entrada_sin_precios' });
      const objetivo = precioDelTope(original, TOPE_PCT, entrada.max_discounted_price);
      // La promo pide más descuento que el tope para esta publicación (precio más bajo en su historial): no entra.
      const maxPromo = Number(entrada.max_discounted_price);
      if (maxPromo > 0 && objetivo > maxPromo) return out('pide_mas_descuento', { desc_min_pct: Math.round((1 - maxPromo / original) * 1000) / 10 });
      if (modo !== 'real') return out('haria', { objetivo });
      try { await ml.post(`/seller-promotions/items/${id}?${V2}`, cuerpoPost(promo, objetivo, entrada)); }
      catch (e) { return out('error', { error: 'post_rechazado', detalle: detalleError(e), objetivo }); }
      await sleep(5000);
      const despues = entradaEnPromo(await leerPromosItem(id), promo);
      return out(Number(despues?.price) === objetivo ? 'repuesto' : 'sin_verificar', { objetivo, despues: Number(despues?.price ?? 0) || null, estado_entrada: despues?.status ?? null });
    }
    if (!entrada || !estados.includes(String(entrada.status).toLowerCase())) return out('no_estaba');
    const original = Number(entrada.original_price), antes = Number(entrada.price);
    if (!(original > 0) || !(antes > 0)) return out('error', { error: 'entrada_sin_precios' });
    const pctHoy = Math.round((1 - antes / original) * 1000) / 10;
    if (pctHoy <= TOPE_PCT + 0.05) return out('ya_dentro', { antes, pct: pctHoy });
    let objetivo = precioDelTope(original, TOPE_PCT, entrada.max_discounted_price);
    if (objetivo <= antes) return out('error', { error: 'objetivo_no_sube', antes, objetivo });
    if (modo !== 'real') return out('haria', { antes, objetivo, pct_hoy: pctHoy });
    try { await ml.delete(`/seller-promotions/items/${id}?promotion_type=${encodeURIComponent(promo.type)}&promotion_id=${encodeURIComponent(promo.id)}&${V2}`); }
    catch (e) { return out('error', { error: 'delete_fallo', detalle: detalleError(e), antes }); }
    await sleep(4000);
    const cand = entradaEnPromo(await leerPromosItem(id), promo);
    const sumarCon = async precio => { try { await ml.post(`/seller-promotions/items/${id}?${V2}`, cuerpoPost(promo, precio, cand)); return null; } catch (e) { return detalleError(e); } };
    // Ya fuera de la promo, la entrada candidata trae el precio máximo que acepta: el objetivo no lo pasa por el redondeo.
    const objetivoFinal = precioDelTope(original, TOPE_PCT, cand?.max_discounted_price);
    if (objetivoFinal > antes) objetivo = objetivoFinal;
    const err = await sumarCon(objetivo);
    if (err && sacarSiNoDeja) {
      // Seba, 10/12/2026: "bajar a 15 % y si no deja, sacar". Mercado Libre no aceptó el precio del tope: la
      // publicación queda fuera de la promo (ya se hizo el DELETE) y no se vuelve a sumar al descuento alto.
      await sleep(3000);
      const quedo = entradaEnPromo(await leerPromosItem(id), promo);
      const sigue = ['started', 'pending'].includes(String(quedo?.status ?? '').toLowerCase());
      return out(sigue ? 'error' : 'sacado', { error: sigue ? 'sigue_en_la_promo' : null, detalle: err, antes, objetivo, pct_hoy: pctHoy, estado_entrada: quedo?.status ?? null });
    }
    if (err) {
      const errVuelta = await sumarCon(antes);
      return out(errVuelta ? 'error' : 'quedo_como_estaba', { error: 'post_rechazado', detalle: err, antes, objetivo, rango: { min: cand?.min_discounted_price ?? null, max: cand?.max_discounted_price ?? null }, vuelta: errVuelta });
    }
    await sleep(5000);
    const despues = entradaEnPromo(await leerPromosItem(id), promo);
    return out(Number(despues?.price) === objetivo ? 'cambiado' : 'sin_verificar', { antes, despues: Number(despues?.price ?? 0) || null, objetivo, estado_entrada: despues?.status ?? null, pct: Math.round((1 - objetivo / original) * 1000) / 10 });
  } catch (e) { return out('error', { error: 'inesperado', detalle: detalleError(e) }); }
}

async function topePromo() {
  const ids = [...new Set(ITEMS.length ? ITEMS : [ITEM].filter(Boolean))];
  if (!ids.length) return fallo('sin_items');
  if (ids.length > 300) return fallo('lote_demasiado_grande', { items: ids.length });
  if (modo === 'real' && !PEDIDO_SEBA) return fallo('falta_pedido_seba');
  const promos = await leerPromosCuenta();
  const b = buscarPromo(promos, PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  if (TIPOS_PROHIBIDOS.has(b.promo.type) || !TIPOS_ESCRIBIBLES.has(b.promo.type)) return fallo('tipo_no_permitido', { tipo: b.promo.type });
  imprimir('lote', { promo: resumenPromo(b.promo), tope_pct: TOPE_PCT, items: ids.length, modo });
  const resultados = [];
  for (const id of ids) {
    const r = await topeUno(id, b.promo, { reponer: ACCION === 'tope-reponer' });
    resultados.push(r);
    console.log(`- ${id} ${r.estado}${r.error ? ' ' + r.error : ''}`);
  }
  const porEstado = resultados.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});
  imprimir('resultados', resultados);
  imprimir('resultado', { ok: !resultados.some(r => r.estado === 'error'), modo, accion: ACCION, por_estado: porEstado });
  if (resultados.some(r => r.estado === 'error')) process.exitCode = 1;
}

// barrido-tope (Seba, 10/12/2026: "dejar como máximo el 15 % de promos, fijate si deja bajar, sino elimina"):
// recorre TODAS las promociones escribibles de la cuenta (empezadas y programadas; nunca cupones ni relámpago
// LIGHTNING) y, por cada publicación cuyo descuento visible pasa de TOPE_PCT, aplica topeUno con
// sacarSiNoDeja: baja al tope y, si Mercado Libre no lo acepta, la saca de esa promo. En prueba sólo lista.
// El log es público: ids, título no, promo y porcentajes (ya visibles en Mercado Libre).
const ESTADOS_BARRIDO = ['started', 'pending'];
const SOLO_PROMO = String(env.SOLO_PROMO ?? '').trim();
async function entradasDePromo(promo) {
  const out = [];
  for (const st of ESTADOS_BARRIDO) {
    let token = null;
    for (let i = 0; i < 400; i++) {
      const r = await ml.get(`/seller-promotions/promotions/${encodeURIComponent(promo.id)}/items?promotion_type=${promo.type}&status=${st}&${V2}&limit=50${token ? `&search_after=${encodeURIComponent(token)}` : ''}`);
      const res = lista(r); out.push(...res.map(e => ({ ...e, status: e.status ?? st })));
      token = r?.paging?.searchAfter ?? r?.paging?.search_after ?? null;
      if (!res.length || !token) break;
    }
  }
  return out;
}
async function barridoTope() {
  if (modo === 'real' && !PEDIDO_SEBA) return fallo('falta_pedido_seba');
  const tanda = Math.min(600, Math.max(1, Number(env.TANDA) || 150));
  // Seba, 10/12/2026 ("todo todo"): entra todo, también la Liquidación de diciembre. "Amado Week" sigue afuera.
  const esLiquidacion = p => /amado\s*week/i.test(String(p.name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const promos = (await leerPromosCuenta()).filter(p => p?.id && TIPOS_ESCRIBIBLES.has(p.type) && !TIPOS_PROHIBIDOS.has(p.type) && !esLiquidacion(p) && ESTADOS_BARRIDO.includes(String(p.status ?? '').toLowerCase()));
  // SOLO_PROMO (Seba, 14/12/2026: "Navidad y Reyes al 14 %"): el barrido se limita a esa promoción, por nombre.
  if (SOLO_PROMO) {
    const b = buscarPromo(promos, SOLO_PROMO);
    if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
    promos.splice(0, promos.length, b.promo);
  }
  imprimir('promos_a_recorrer', promos.map(resumenPromo));
  const pasan = [];
  const porPromo = {};
  for (const promo of promos) {
    const entradas = await entradasDePromo(promo);
    let alto = 0;
    for (const e of entradas) {
      const original = Number(e.original_price), precio = Number(e.price);
      if (!(original > 0) || !(precio > 0)) continue;
      const pct = Math.round((1 - precio / original) * 1000) / 10;
      if (pct <= TOPE_PCT + 0.05) continue;
      alto++;
      const objetivo = Math.ceil(original * (1 - TOPE_PCT / 100));
      const max = Number(e.max_discounted_price);
      const min = Number(e.min_discounted_price);
      // Rango de descuento que acepta la promo para esta publicación, en % (sin montos: el log es público).
      const pctDe = v => Number.isFinite(v) && v > 0 ? Math.round((1 - v / original) * 1000) / 10 : null;
      const detalle = { estado: e.status ?? null, descMinPct: pctDe(max), descMaxPct: pctDe(min), meliPct: Number.isFinite(Number(e.meli_percentage)) ? Number(e.meli_percentage) : null, vendedorPct: Number.isFinite(Number(e.seller_percentage)) ? Number(e.seller_percentage) : null };
      pasan.push({ item: e.id, promo, pct, objetivo, detalle, prevision: Number.isFinite(max) && max > 0 ? (objetivo <= max ? 'baja' : 'saca') : 'intenta' });
    }
    porPromo[`${promo.name ?? promo.id} (${promo.type}, ${promo.status})`] = { entradas: entradas.length, sobre_el_tope: alto };
  }
  pasan.sort((a, b) => b.pct - a.pct);
  const previsiones = pasan.reduce((a, r) => ({ ...a, [r.prevision]: (a[r.prevision] ?? 0) + 1 }), {});
  imprimir('barrido', { tope_pct: TOPE_PCT, modo, por_promo: porPromo, entradas_sobre_el_tope: pasan.length, publicaciones_distintas: new Set(pasan.map(r => r.item)).size, prevision: previsiones, tanda });
  resumen(`### Barrido del tope de ${TOPE_PCT} % (${modo})\n\n| Promoción | Entradas | Sobre el tope |\n|---|---|---|\n` + Object.entries(porPromo).map(([k, v]) => `| ${texto(k)} | ${v.entradas} | ${v.sobre_el_tope} |`).join('\n') + `\n\nPrevisión (según el rango que acepta cada promo): ${JSON.stringify(previsiones)}`);
  if (modo !== 'real') {
    // Lista completa (hasta 300) en el resumen de la corrida: los logs largos de Actions se truncan y no se pueden leer.
    const cel = v => v === null || v === undefined ? '' : String(v);
    resumen(`\n#### Entradas sobre el tope (${Math.min(pasan.length, 300)} de ${pasan.length})\n\n| Publicación | Promoción | Tipo | Estado | Descuento % | Rango que acepta la promo % | Aporta ML % | Aporta vendedor % | Previsión |\n|---|---|---|---|---|---|---|---|---|\n` + pasan.slice(0, 300).map(r => `| ${r.item} | ${texto(r.promo.name ?? r.promo.id)} | ${r.promo.type} | ${cel(r.detalle.estado)} | ${r.pct} | ${r.detalle.descMinPct !== null || r.detalle.descMaxPct !== null ? `${cel(r.detalle.descMinPct)} a ${cel(r.detalle.descMaxPct)}` : 'sin rango'} | ${cel(r.detalle.meliPct)} | ${cel(r.detalle.vendedorPct)} | ${r.prevision} |`).join('\n'));
    imprimir('muestra_mayor_descuento', pasan.slice(0, 40).map(r => ({ item: r.item, promo: r.promo.name, pct: r.pct, prevision: r.prevision })));
    return imprimir('resultado', { ok: true, modo, accion: ACCION, sobre_el_tope: pasan.length });
  }
  // Con PRESUPUESTO_MIN se procesa todo lo que se pueda dentro de ese tiempo (corrida larga encadenada); si no, una
  // tanda de TANDA publicaciones. Una publicación se trabaja entera (todas sus promos, una tras otra) por un solo
  // hilo: Mercado Libre bloquea la oferta si se tocan dos promos del mismo ítem a la vez.
  const presupuestoMs = (Number(env.PRESUPUESTO_MIN) || 0) * 60000, inicio = Date.now();
  const porItem = new Map();
  for (const r of pasan) { if (!porItem.has(r.item)) porItem.set(r.item, []); porItem.get(r.item).push(r); }
  const grupos = [...porItem.values()];
  const cola = presupuestoMs ? [...grupos] : grupos.slice(0, tanda);
  const resultados = [];
  let sinTocar = 0;
  await Promise.all(Array.from({ length: HILOS }, async () => {
    while (cola.length) {
      if (presupuestoMs && Date.now() - inicio > presupuestoMs) { sinTocar += cola.length; cola.length = 0; break; }
      const grupo = cola.shift();
      for (const r of grupo) {
        const x = await topeUno(r.item, r.promo, { sacarSiNoDeja: true, estados: ESTADOS_BARRIDO });
        resultados.push({ ...x, promo: r.promo.name, pct_antes: r.pct });
        console.log(`- ${x.item} ${r.promo.name} ${x.estado}${x.error ? ' ' + x.error : ''}`);
      }
    }
  }));
  const porEstado = resultados.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});
  const quedan = presupuestoMs ? sinTocar : Math.max(0, grupos.length - Math.min(grupos.length, tanda));
  imprimir('resultados', resultados.map(r => ({ item: r.item, promo: r.promo, estado: r.estado, error: r.error ?? null, pct_antes: r.pct_antes })));
  imprimir('resultado', { ok: !resultados.some(r => r.estado === 'error'), modo, accion: ACCION, procesadas: resultados.length, publicaciones_que_quedan: quedan, por_estado: porEstado });
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `quedan=${quedan}\n`);
  if (resultados.some(r => r.estado === 'error')) process.exitCode = 1;
}

// cupon-apagar (Seba, 14/12/2026, "opción 1": campaña al 14 % y cupones apagados, para que nadie vea más de
// 14 %): termina UNA campaña de cupón del vendedor, por nombre exacto. Es la única escritura sobre cupones y
// pide pedido_seba. Antes imprime la configuración del cupón (ya visible en Mercado Libre) para poder
// recrearlo a mano: por API no se crean. Nunca imprime presupuesto ni uso del cupón (el log es público).
const CLAVE_PRIVADA_CUPON = /budget|presupuesto|used|usado|redeem|canje|spent|gast|consum|remaining|restante|buyers|orders|sales|ventas/i;
const sinPrivados = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, CLAVE_PRIVADA_CUPON.test(k) ? '(no se imprime)' : (v && typeof v === 'object' ? forma(v) : v)])) : null;
async function cuponApagar() {
  const b = buscarCupon(await leerPromosCuenta(), PROMOCION);
  if (!b.cupon) return fallo('cupon_' + b.error, { candidatas: b.candidatas ?? [] });
  const cupon = b.cupon;
  const ruta = `/seller-promotions/promotions/${encodeURIComponent(cupon.id)}?promotion_type=SELLER_COUPON_CAMPAIGN&${V2}`;
  const det = await ml.sonda(ruta);
  const muestra = await ml.sonda(`/seller-promotions/promotions/${encodeURIComponent(cupon.id)}/items?promotion_type=SELLER_COUPON_CAMPAIGN&${V2}&limit=1`);
  imprimir('cupon', { resumen: resumenPromo(cupon), http: det.status, configuracion: det.ok ? sinPrivados(det.json) : null, entrada_de_muestra: sinPrivados(lista(muestra.json)[0] ?? null) });
  if (!['started', 'pending'].includes(String(cupon.status ?? '').toLowerCase())) return imprimir('resultado', { ok: true, modo, accion: ACCION, cupon: cupon.name, no_estaba_activo: true, estado: cupon.status ?? null });
  if (modo !== 'real') return imprimir('resultado', { ok: true, modo, accion: ACCION, cupon: cupon.name, haria: 'apagar' });
  if (!PEDIDO_SEBA) return fallo('falta_pedido_seba');
  let del;
  try { del = await ml.delete(ruta); }
  catch (e) { return fallo('delete_fallo', { cupon: cupon.name, detalle: detalleError(e) }); }
  await sleep(5000);
  const despues = (await leerPromosCuenta()).find(p => p?.id === cupon.id);
  const sigue = ['started', 'pending'].includes(String(despues?.status ?? '').toLowerCase());
  imprimir('resultado', { ok: !sigue, modo, accion: ACCION, cupon: cupon.name, respuesta: elegir(del ?? {}, ['status', 'message']), estado_despues: despues?.status ?? 'ya_no_figura' });
  if (sigue) process.exitCode = 1;
}

// relistar (Seba, 2/12/2026): publicaciones en una promo que quedaron con el precio de lista bajo (el precio
// automático de ML las bajó y no las volvió a subir). Para cada una: lee su descuento actual en la promo, la saca,
// sube el precio de lista al pedido, relee, y la vuelve a sumar con el MISMO porcentaje de descuento que tenía.
// ITEMS = "MLU1=3950,MLU2=2300". Sólo sube (nunca baja) y como mucho 60 %. Si falla la vuelta, intenta dejarla
// como estaba (precio y promo anteriores). El log público no lleva precios.
const SUBA_MAX = 1.6;
async function relistarUno(id, lista, promo) {
  const out = (estado, extra = {}) => ({ item: id, estado, ...extra });
  try {
    const entrada = entradaEnPromo(await leerPromosItem(id), promo);
    if (!entrada || String(entrada.status).toLowerCase() !== 'started') return out('no_estaba');
    const original = Number(entrada.original_price), antes = Number(entrada.price);
    if (!(original > 0) || !(antes > 0)) return out('error', { error: 'entrada_sin_precios' });
    if (!(lista > original)) return out('ya_estaba', { original, lista });
    if (lista > original * SUBA_MAX) return out('error', { error: 'suba_demasiado_grande', original, lista });
    const pct = Math.round((1 - antes / original) * 1000) / 10;
    const objetivo = Math.ceil(lista * (1 - pct / 100));
    if (modo !== 'real') return out('haria', { original, lista, antes, objetivo, pct });
    try { await ml.delete(`/seller-promotions/items/${id}?promotion_type=${encodeURIComponent(promo.type)}&promotion_id=${encodeURIComponent(promo.id)}&${V2}`); }
    catch (e) { return out('error', { error: 'delete_fallo', detalle: detalleError(e), original, antes }); }
    await sleep(4000);
    try { await ml.put(`/items/${id}`, { price: lista }); }
    catch (e) {
      const cand = entradaEnPromo(await leerPromosItem(id), promo);
      let vuelta = null; try { await ml.post(`/seller-promotions/items/${id}?${V2}`, cuerpoPost(promo, antes, cand)); } catch (e2) { vuelta = detalleError(e2); }
      return out(vuelta ? 'error' : 'quedo_como_estaba', { error: 'put_fallo', detalle: detalleError(e), original, antes, vuelta });
    }
    const leido = await ml.get(`/items/${id}?attributes=id,price`);
    if (Number(leido?.price) !== lista) return out('error', { error: 'precio_no_verificado', original, antes, lista, leido: Number(leido?.price) || null });
    await sleep(3000);
    const cand = entradaEnPromo(await leerPromosItem(id), promo);
    try { await ml.post(`/seller-promotions/items/${id}?${V2}`, cuerpoPost(promo, objetivo, cand)); }
    catch (e) { return out('error', { error: 'post_rechazado', detalle: detalleError(e), original, antes, lista, objetivo, pct, fuera_de_promo: true }); }
    await sleep(5000);
    const despues = entradaEnPromo(await leerPromosItem(id), promo);
    return out(Number(despues?.price) === objetivo ? 'relistado' : 'sin_verificar', { original, antes, lista, objetivo, pct, estado_entrada: despues?.status ?? null });
  } catch (e) { return out('error', { error: 'inesperado', detalle: detalleError(e) }); }
}
async function relistar() {
  let pedidos; try { pedidos = parsearRelistar(env.ITEMS); } catch (e) { return fallo(e.message); }
  if (!pedidos.size) return fallo('sin_items');
  if (pedidos.size > 100) return fallo('lote_demasiado_grande', { items: pedidos.size });
  if (modo === 'real' && !PEDIDO_SEBA) return fallo('falta_pedido_seba');
  const b = buscarPromo(await leerPromosCuenta(), PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  if (TIPOS_PROHIBIDOS.has(b.promo.type) || !TIPOS_ESCRIBIBLES.has(b.promo.type)) return fallo('tipo_no_permitido', { tipo: b.promo.type });
  imprimir('lote', { promo: resumenPromo(b.promo), items: pedidos.size, modo });
  const resultados = [];
  for (const [id, lista] of pedidos) {
    const r = await relistarUno(id, lista, b.promo);
    resultados.push(r);
    console.log(`- ${id} ${r.estado}${r.error ? ' ' + r.error : ''}`);
  }
  const porEstado = resultados.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});
  imprimir('resultados', resultados);
  imprimir('resultado', { ok: !resultados.some(r => r.estado === 'error'), modo, accion: ACCION, por_estado: porEstado });
  if (resultados.some(r => r.estado === 'error')) process.exitCode = 1;
}

// Envío gratis en una publicación (Seba, 25/11/2026: "si bajando no ganamos, probá ponerle envío gratis").
// PRECIO=0 lo quita (deshacer). Lee el envío actual, lo deja en el registro, escribe sólo free_shipping y relee.
// No toca precio, modo de envío ni retiro. El costo del envío pasa a cargo nuestro en cada venta.
// bajar-lote (Seba, 28/12/2026: promo de Reyes sobre una lista que vio y aprobó): ITEMS = "MLU1=1575,MLU2=1935".
// Baja el precio de publicaciones que ya están en la promo, hasta TOPE_PCT de descuento. Antes cruza el costo de la
// última compra: si el precio nuevo no lo cubre después de la comisión, no la toca. Nunca sube un precio.
// El log público no lleva precios ni costos.
async function bajarLote() {
  let pedidos; try { pedidos = parsearRelistar(env.ITEMS); } catch (e) { return fallo(e.message); }
  if (!pedidos.size) return fallo('sin_items');
  if (pedidos.size > 60) return fallo('lote_demasiado_grande', { items: pedidos.size });
  if (modo === 'real' && !PEDIDO_SEBA) return fallo('falta_pedido_seba');
  const b = buscarPromo(await leerPromosCuenta(), PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  const promo = b.promo;
  if (TIPOS_PROHIBIDOS.has(promo.type) || !TIPOS_ESCRIBIBLES.has(promo.type)) return fallo('tipo_no_permitido', { tipo: promo.type });
  // Costo por ISBN: el de sus ventas o, si nunca vendió, el código de barras de la publicación.
  const db = crearD1(), ids = [...pedidos.keys()];
  const { isbnDe, costos } = await cargarCostos(db, ids);
  const gtins = new Map();
  for (const id of ids) if (!costos.has(isbnDe.get(id))) gtins.set(id, gtinDe(await ml.get(`/items/${id}?attributes=id,attributes`)));
  const extra = (await loadCostModel(db, [...new Set([...gtins.values()].filter(Boolean).map(String))])).costs;
  const costoDe = id => costos.get(isbnDe.get(id))?.cost ?? extra.get(String(gtins.get(id)))?.cost ?? null;
  const resultados = [];
  for (const [id, precio] of pedidos) {
    const anotar = (estado, detalle = null) => { resultados.push({ item: id, estado, costo_conocido: costoDe(id) !== null, ...(detalle ? { detalle } : {}) }); console.log(`- ${id} ${estado}`); };
    try {
      if (cubreCosto(precio, costoDe(id)) === 'no_cubre') { anotar('frenado'); continue; }
      const ficha = await ml.get(`/items/${id}?attributes=id,status,available_quantity`);
      if (ficha?.status !== 'active' || !(ficha?.available_quantity > 0)) { anotar('no_activa'); continue; }
      const entrada = entradaEnPromo(await leerPromosItem(id), promo);
      const ev = evaluarCambioPrecio(entrada, precio, { topePct: TOPE_PCT + 0.1 });
      if (!ev.ok) { anotar(ev.motivo); continue; }
      if (modo !== 'real') { anotar('haria'); continue; }
      await ml.put(`/seller-promotions/items/${id}?${V2}`, cuerpoPost(promo, precio, entrada));
      let ok = false;
      for (const ms of [6000, 12000, 20000, 30000]) {
        await sleep(ms);
        if (Number(entradaEnPromo(await leerPromosItem(id), promo)?.price) === precio) { ok = true; break; }
      }
      const visible = ok ? Number((await leerSalePrice(id))?.amount) : null;
      anotar(!ok ? 'sin_verificar' : visible === precio ? 'bajado' : 'bajado_visible_distinto');
    } catch (e) { anotar('error', detalleError(e)); }
  }
  const porEstado = resultados.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});
  const mal = resultados.some(r => ['error', 'sin_verificar'].includes(r.estado));
  imprimir('resultados', resultados);
  imprimir('resultado', { ok: !mal, modo, accion: ACCION, con_costo: resultados.filter(r => r.costo_conocido).length, por_estado: porEstado });
  if (mal) process.exitCode = 1;
}

async function envioGratis() {
  if (!ID_RE.test(ITEM)) return fallo("item_invalido");
  const quiere = !(PRECIO === 0 || String(env.PRECIO ?? "").trim() === "0");
  const antes = await ml.sonda(`/items/${ITEM}?attributes=id,title,status,shipping`);
  if (!antes.ok) return fallo("item_no_leido", { http: antes.status });
  const sh = antes.json?.shipping ?? {};
  const foto = e => ({ mode: e?.mode ?? null, free_shipping: e?.free_shipping ?? null, local_pick_up: e?.local_pick_up ?? null, logistic_type: e?.logistic_type ?? null });
  imprimir("lectura", { item: ITEM, titulo: texto(antes.json?.title ?? ""), estado: antes.json?.status ?? null, envio_antes: foto(sh), se_pide: quiere });
  if (antes.json?.status !== "active") return fallo("no_esta_activa");
  if (sh.free_shipping === quiere) { imprimir("resultado", { ok: true, ya_estaba: true, free_shipping: quiere }); return; }
  const body = { shipping: { mode: sh.mode, local_pick_up: sh.local_pick_up === true, free_shipping: quiere } };
  if (modo !== "real") { imprimir("resultado", { ok: true, modo, accion: ACCION, item: ITEM, haria: body, antes: foto(sh) }); return; }
  let r; try { r = await ml.put(`/items/${ITEM}`, body); } catch (e) { return fallo("put_fallo", { detalle: detalleError(e), body, antes: foto(sh) }); }
  await sleep(8000);
  const despues = await ml.sonda(`/items/${ITEM}?attributes=id,shipping`);
  const ok = despues.ok && despues.json?.shipping?.free_shipping === quiere;
  imprimir("resultado", { ok, modo, accion: ACCION, item: ITEM, antes: foto(sh), despues: foto(despues.json?.shipping) });
  if (!ok) process.exitCode = 1;
}

// fuera-de-promo (Seba, 15/12/2026: "¿cuáles quedaron por fuera? quiero todo mi catálogo con un 5 %"): sólo
// lectura. Cruza las publicaciones activas con las entradas de la promoción y cuenta cuáles no tienen el
// descuento, separando las que Mercado Libre invitó (candidatas) de las que no. De una muestra de las no
// invitadas lee qué otras promociones aceptan, para saber por dónde darles el 5 %.
async function leerFuera(promo) {
  const activas = []; let scroll = null;
  for (let i = 0; i < 400; i++) {
    const d = await ml.get(`/users/${CUENTA.sellerId}/items/search?status=active&search_type=scan&limit=100${scroll ? `&scroll_id=${encodeURIComponent(scroll)}` : ''}`);
    const r = d?.results ?? []; if (!r.length) break;
    activas.push(...r); scroll = d?.scroll_id; if (!scroll) break;
  }
  const ids = [...new Set(activas)];
  const porEstado = { started: new Set(), pending: new Set(), candidate: new Set() };
  for (const st of Object.keys(porEstado)) {
    let token = null;
    for (let i = 0; i < 400; i++) {
      const r = await ml.get(`/seller-promotions/promotions/${encodeURIComponent(promo.id)}/items?promotion_type=${promo.type}&status=${st}&${V2}&limit=50${token ? `&search_after=${encodeURIComponent(token)}` : ''}`);
      const res = lista(r); for (const e of res) porEstado[st].add(e.id);
      token = r?.paging?.searchAfter ?? r?.paging?.search_after ?? null;
      if (!res.length || !token) break;
    }
  }
  const dentro = new Set([...porEstado.started, ...porEstado.pending]);
  const fuera = ids.filter(id => !dentro.has(id));
  const items = await leerItems(fuera.slice(0, 4000));
  const excluidosLista = new Set((config.items ?? []).map(x => String(x).toUpperCase()));
  const motivo = it => !(it.available_quantity > 0) ? 'sin_stock' : esLibroMedico(it.title, config) ? 'libro_medico' : excluidosLista.has(it.id) ? 'lista_manual' : 'sin_motivo_a_la_vista';
  return { ids, dentro, fuera, items, motivo, invitadasLista: porEstado.candidate };
}
async function fueraDePromo() {
  const b = buscarPromo(await leerPromosCuenta(), PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  const promo = b.promo;
  const { ids, dentro, fuera, items, motivo } = await leerFuera(promo);
  const cuenta = items.reduce((a, it) => { const m = motivo(it); a[m] = (a[m] ?? 0) + 1; return a; }, {});
  // Muestra de las que no tienen motivo a la vista: qué promociones aceptan hoy (tipo, estado y rango en %).
  const muestra = [];
  for (const it of items.filter(it => motivo(it) === 'sin_motivo_a_la_vista').slice(0, 12)) {
    const entradas = await leerPromosItem(it.id);
    const pct = (v, o) => Number(v) > 0 && Number(o) > 0 ? Math.round((1 - Number(v) / Number(o)) * 1000) / 10 : null;
    muestra.push({ item: it.id, titulo: texto(it.title).slice(0, 60), precio: it.price, alta: String(it.date_created ?? '').slice(0, 10), promos: entradas.map(e => ({ tipo: e.type, nombre: e.name || null, estado: e.status, desc_min_pct: pct(e.max_discounted_price, e.original_price), desc_hoy_pct: pct(e.price, e.original_price) })) });
  }
  imprimir('fuera_de_promo', { promo: resumenPromo(promo), activas: ids.length, con_el_descuento: ids.length - fuera.length, en_la_promo_pero_no_activas: [...dentro].filter(id => !ids.includes(id)).length, fuera: fuera.length, por_motivo: cuenta });
  imprimir('muestra_fuera', muestra);
  resumen(`### Fuera de ${texto(promo.name)}\n\nActivas: ${ids.length} · con el descuento: ${ids.length - fuera.length} · fuera: ${fuera.length} (${JSON.stringify(cuenta)}).`);
  imprimir('resultado', { ok: true, modo, accion: ACCION, fuera: fuera.length });
}

// auditar-promo (15/12/2026): sólo lectura. Para cada publicación con la promoción en curso compara el precio
// con descuento contra el precio de lista de la publicación. Marca las que quedaron con más descuento que
// TOPE_PCT y las que la promoción toma con otro precio de lista. De una muestra lee el precio visible.
async function auditarPromo() {
  const b = buscarPromo(await leerPromosCuenta(), PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  const promo = b.promo, entradas = new Map();
  for (const st of ['started', 'pending']) {
    let token = null;
    for (let i = 0; i < 400; i++) {
      const r = await ml.get(`/seller-promotions/promotions/${encodeURIComponent(promo.id)}/items?promotion_type=${promo.type}&status=${st}&${V2}&limit=50${token ? `&search_after=${encodeURIComponent(token)}` : ''}`);
      const res = lista(r); for (const e of res) entradas.set(e.id, e);
      token = r?.paging?.searchAfter ?? r?.paging?.search_after ?? null;
      if (!res.length || !token) break;
    }
  }
  const items = await leerItems([...entradas.keys()]);
  const pct = (v, o) => Number(v) > 0 && Number(o) > 0 ? Math.round((1 - Number(v) / Number(o)) * 1000) / 10 : null;
  const filas = items.map(it => { const e = entradas.get(it.id); return { item: it.id, titulo: texto(it.title).slice(0, 50), estado: it.status, lista: it.price, promo_lista: Number(e.original_price) || null, promo_precio: Number(e.price) || null, pct_sobre_lista: pct(e.price, it.price), pct_segun_promo: pct(e.price, e.original_price) }; });
  const activas = filas.filter(f => f.estado === 'active');
  const pasadas = activas.filter(f => f.pct_sobre_lista !== null && f.pct_sobre_lista > TOPE_PCT + 0.5).sort((a, c) => c.pct_sobre_lista - a.pct_sobre_lista);
  const otraLista = activas.filter(f => f.promo_lista !== null && Math.abs(f.promo_lista - f.lista) >= 1);
  const tramos = pasadas.reduce((a, f) => { const k = f.pct_sobre_lista > 30 ? 'mas_de_30' : f.pct_sobre_lista > 15 ? '15_a_30' : f.pct_sobre_lista > 10 ? '10_a_15' : 'hasta_10'; a[k] = (a[k] ?? 0) + 1; return a; }, {});
  const muestra = [];
  for (const f of pasadas.slice(0, 25)) {
    const [venta, precios, crudas] = await Promise.all([leerSalePrice(f.item), ml.sonda(`/items/${f.item}/prices`).then(r => r.ok ? r.json : null), leerPromosItem(f.item)]);
    muestra.push({ ...f, visible: venta ? elegir(venta, ['amount', 'regular_amount']) : null, precios: (precios?.prices ?? []).map(x => ({ tipo: x.type, monto: x.amount, tachado: x.regular_amount ?? null, canal: x.conditions?.context_restrictions ?? null })), entrada: resumenEntrada(entradaEnPromo(crudas, promo)) });
  }
  imprimir('auditoria', { promo: resumenPromo(promo), tope_pct: TOPE_PCT, entradas: entradas.size, activas: activas.length, con_mas_descuento_que_el_tope: pasadas.length, por_tramo: tramos, promo_con_otro_precio_de_lista: otraLista.length });
  imprimir('pasadas', pasadas.slice(0, 400).map(f => elegir(f, ['item', 'lista', 'promo_lista', 'promo_precio', 'pct_sobre_lista', 'pct_segun_promo'])));
  imprimir('muestra', muestra);
  resumen(`### Auditoría de ${texto(promo.name)}\n\nEn curso: ${activas.length} · con más de ${TOPE_PCT} % sobre el precio de lista: ${pasadas.length} (${JSON.stringify(tramos)}).`);
  imprimir('resultado', { ok: true, modo, accion: ACCION, pasadas: pasadas.length });
}

// sumar-fuera (Seba, 15/12/2026: "quiero todo mi catálogo con un 5 %"): suma a la promoción, con TOPE_PCT de
// descuento, las publicaciones activas que hoy no lo tienen. Quedan afuera, como siempre, los libros médicos,
// la lista manual y las que no tienen stock; y las que la promo sólo acepta con más descuento que el tope.
// De a TANDA por corrida (hasta 600). No saca ni cambia ninguna que ya esté adentro.
async function sumarFuera() {
  if (modo === 'real' && !PEDIDO_SEBA) return fallo('falta_pedido_seba');
  const b = buscarPromo(await leerPromosCuenta(), PROMOCION);
  if (!b.promo) return fallo('promo_' + b.error, { candidatas: b.candidatas ?? [] });
  if (TIPOS_PROHIBIDOS.has(b.promo.type) || !TIPOS_ESCRIBIBLES.has(b.promo.type)) return fallo('tipo_no_permitido', { tipo: b.promo.type });
  const { fuera, items, motivo } = await leerFuera(b.promo);
  const sumables = items.filter(it => motivo(it) === 'sin_motivo_a_la_vista').map(it => it.id);
  const tanda = Math.min(600, Math.max(1, Number(env.TANDA) || 150));
  imprimir('lote', { promo: resumenPromo(b.promo), tope_pct: TOPE_PCT, fuera: fuera.length, sumables: sumables.length, tanda, modo });
  const cola = sumables.slice(0, tanda), resultados = [];
  await Promise.all(Array.from({ length: HILOS }, async () => {
    while (cola.length) {
      const id = cola.shift();
      const r = await topeUno(id, b.promo, { reponer: true });
      resultados.push(r);
      console.log(`- ${id} ${r.estado}${r.error ? ' ' + r.error : ''}`);
    }
  }));
  const porEstado = resultados.reduce((a, r) => ({ ...a, [r.estado]: (a[r.estado] ?? 0) + 1 }), {});
  imprimir('resultados', resultados.map(r => ({ item: r.item, estado: r.estado, error: r.error ?? null, desc_min_pct: r.desc_min_pct ?? null })));
  imprimir('resultado', { ok: !resultados.some(r => r.estado === 'error'), modo, accion: ACCION, procesadas: resultados.length, quedan_para_otra_corrida: Math.max(0, sumables.length - resultados.length), por_estado: porEstado });
}

async function seleccion() {
  const hoy = fechaMontevideo(), desde = fechaCorrida(-DIAS_VENTAS);
  const ordenes = []; let totalOrdenes = null;
  for (let offset = 0, pagina = 0; pagina < 80; offset += 50, pagina++) {
    const d = await ml.get(`/orders/search?seller=${CUENTA.sellerId}&order.date_created.from=${encodeURIComponent(desde + 'T00:00:00.000-03:00')}&order.date_created.to=${encodeURIComponent(hoy + 'T23:59:59.999-03:00')}&sort=date_desc&limit=50&offset=${offset}`);
    const res = lista(d); ordenes.push(...res); totalOrdenes ??= Number(d?.paging?.total) || null;
    if (res.length < 50 || offset + 50 >= Math.min(10000, Number(d?.paging?.total) || 0)) break;
  }
  const unidades = unidadesPorItem(ordenes);
  // Se leen todas las publicaciones con ventas (tope 600): la primera corrida mostró que
  // casi la mitad de las que más vendieron ya no están activas o quedaron con stock 1 o 2.
  const ranking = [...unidades.entries()].sort((a, b) => b[1] - a[1]).slice(0, Math.max(600, LIMITE * 6)).map(([id]) => id);
  const items = await leerItems(ranking);
  const visitas = new Map();
  await Promise.all(items.map(async it => { const r = await ml.sonda(`/items/${it.id}/visits/time_window?last=30&unit=day`); if (r.ok) visitas.set(it.id, r.json?.total_visits ?? 0); }));
  const promos = await leerPromosCuenta();
  const b = buscarPromo(promos, PROMOCION);
  const enPromo = new Set();
  if (b.promo) {
    let cursor = null;
    for (let pagina = 0; pagina < 40; pagina++) {
      const q = new URLSearchParams({ promotion_type: b.promo.type, app_version: 'v2', limit: '50', status: 'started' });
      if (cursor) { q.set('search_after', cursor); q.set('searchAfter', cursor); }
      const r = await ml.sonda(`/seller-promotions/promotions/${encodeURIComponent(b.promo.id)}/items?${q}`);
      if (!r.ok) break;
      const its = lista(r.json); for (const it of its) if (it?.id) enPromo.add(it.id);
      const sig = r.json?.paging?.searchAfter ?? r.json?.paging?.search_after ?? null;
      if (!its.length || !sig || sig === cursor) break;
      cursor = sig;
    }
  }
  const sel = armarSeleccion({ items, unidades, visitas, config, enPromo, limite: LIMITE });
  // Log público: sin unidades ni visitas; el puntaje ordena.
  imprimir('seleccion', { ventana_dias: DIAS_VENTAS, ordenes_leidas: ordenes.length, ordenes_total_ml: totalOrdenes, publicaciones_con_ventas: unidades.size, leidas: items.length, candidatos: sel.candidatos, fuera: sel.fuera, promo_destino: b.promo ? resumenPromo(b.promo) : b, ya_en_promo: enPromo.size,
    titulos: sel.seleccion.map((s, i) => ({ n: i + 1, id: s.id, title: s.title, price: s.price, stock: s.available_quantity, catalogo: s.catalog_listing, puntaje: s.puntaje })) });
  resumen(`### Selección de ${sel.seleccion.length} títulos (${DIAS_VENTAS} días de ventas, ${hoy})\n\n| # | MLU | Título | Precio | Stock | Puntaje |\n|---|---|---|---|---|---|\n` + sel.seleccion.map((s, i) => `| ${i + 1} | ${s.id} | ${texto(s.title)} | ${s.price} | ${s.available_quantity} | ${s.puntaje} |`).join('\n'));
  imprimir('resultado', { ok: true, modo, accion: ACCION, seleccionados: sel.seleccion.length });
}

async function adsGasto() {
  const hoy = fechaMontevideo(), desde = primerDiaDelMes(hoy);
  const r = await ml.sonda('/advertising/advertisers?product_id=PADS', ADS(1));
  const advs = Array.isArray(r.json?.advertisers) ? r.json.advertisers : [];
  const adv = advs.find(a => a?.site_id === SITE_ID) ?? advs[0];
  if (!r.ok || !adv?.advertiser_id) return fallo('sin_anunciante', { http: r.status });
  const c = await ml.sonda(`/advertising/${adv.site_id ?? SITE_ID}/advertisers/${adv.advertiser_id}/product_ads/campaigns/search?limit=50&offset=0&date_from=${desde}&date_to=${hoy}&metrics=cost,clicks,units_quantity&metrics_summary=true`, ADS(2));
  if (!c.ok) return fallo('campanias_no_leidas', { http: c.status, detalle: texto(JSON.stringify(c.json ?? {}).slice(0, 200)) });
  const gasto = gastoDelMes(c.json);
  const ev = evaluarGastoAds(gasto);
  const camps = lista(c.json);
  // Log público: estado y franja del tope, nunca el monto.
  const publico = { periodo: `${desde} a ${hoy}`, campanias: camps.length, activas: camps.filter(x => String(x?.status).toLowerCase() === 'active').length, tope_mensual: ev.tope, estado: ev.estado, franja_del_tope: bucketPct(ev.pct), con_metrics_summary: c.json?.metrics_summary !== undefined };
  imprimir('ads_gasto_mes', publico);
  resumen(`### Product Ads, mes en curso (${desde} a ${hoy})\n\nEstado frente al tope de $${ev.tope}: **${ev.estado}** (franja ${bucketPct(ev.pct) ?? 'sin dato'}). Campañas: ${publico.campanias}, activas: ${publico.activas}.`);
  imprimir('resultado', { ok: ev.estado !== 'no_leido', modo, accion: ACCION, estado: ev.estado });
  if (ev.estado === 'no_leido') process.exitCode = 1;
}

async function main() {
  console.log(`Promos ${new Date().toISOString()} | accion=${ACCION} modo=${modo} escribe=${escribe} item=${ITEM || '-'} items=${ITEMS.length} promocion="${texto(PROMOCION)}" precio=${PRECIO ?? '-'} pedido_seba=${PEDIDO_SEBA}`);
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== CUENTA.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });
  const acciones = { estado, sumar, 'sumar-lote': sumarLote, sacar, 'cambiar-precio': cambiarPrecio, 'envio-gratis': envioGratis, 'tope-promo': topePromo, 'tope-reponer': topePromo, 'barrido-tope': barridoTope, relistar, 'bajar-lote': bajarLote, 'cupon-apagar': cuponApagar, 'fuera-de-promo': fueraDePromo, 'auditar-promo': auditarPromo, 'sumar-fuera': sumarFuera, seleccion, 'ads-gasto': adsGasto };
  if (!acciones[ACCION]) return fallo('accion_desconocida', { acciones: Object.keys(acciones) });
  await acciones[ACCION]();
  imprimir('estadisticas_cliente', ml.stats);
}
main().catch(e => { console.error('Promos cortado:', texto(e?.code ?? e?.message), JSON.stringify(detalleError(e))); process.exit(1); });
