// Cambio de precio a mano, pedido por Seba, sobre publicaciones concretas.
//
//   node precio-ganador/src/precio-manual.mjs --cuenta libros --cambios "MLU1=1500,MLU2=1100" [--real]
//
// Usa la misma conexión que Precio Ganador (token de D1, cliente con reintentos) y
// antes de tocar cada publicación vuelve a comprobar:
//   - sigue activa, en pesos, sin variaciones y sin precio administrado por ML;
//   - sin descuento a la vista ni promoción activa (un PUT de precio los pisa);
//   - el precio nuevo es un entero, no baja del piso de la cuenta y es distinto al actual.
// Escribe con PUT, relee y verifica. Sin --real sólo lista lo que haría. El stock no se toca.
// Con --salir-de-promo (Seba, 08/12/2026: "ganémosle" a un competidor y subir las que ganan lejos):
// si la publicación está en una promoción, primero la saca (DELETE con promotion_type, nunca sin él),
// confirma que quedó sin descuento y recién ahí escribe el precio. Los cupones y el descuento por
// cantidad no se tocan. Para que el motor de promos no la vuelva a adherir, sumar el MLU a
// agentes-ml/config/exclusiones.json.
// Con --bajo-competidor verifica en la ficha, antes de escribir, que el precio pedido quede por
// debajo del otro vendedor más barato y a no más de 10 % de él; si no, no la toca.
// Con --solo-si-gana la toca sólo si Mercado Libre dice que hoy gana la ficha (winning).
// Con --incluir-agotadas (Seba, 08/12/2026: "si está agotado dejale el precio subido") también cambia
// publicaciones pausadas sin stock, para que cuando se reponga vuelvan con el precio nuevo.
// Si la publicación estaba en el estado de Precio Ganador, el motor la saca solo en la
// próxima corrida (precio cambiado a mano): acá no se toca el estado.
import { CUENTAS } from './config.mjs';
import { fuenteTokenD1 } from './token.mjs';
import { crearCliente } from './ml.mjs';
import { detalle } from './publicaciones.mjs';
import { promocionActiva, ofertasCatalogo } from './competencia.mjs';

// "MLU1=1500, MLU2=1100" → Map. Rechaza ids repetidos, precios no enteros o no positivos.
export function parsearCambios(texto) {
  const out = new Map();
  for (const parte of String(texto ?? '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean)) {
    const m = parte.match(/^(MLU\d{6,})\s*=\s*(\d+)$/i);
    if (!m) throw new Error(`cambio_invalido: "${parte}" (esperado MLU123=1500)`);
    const id = m[1].toUpperCase(), precio = Number(m[2]);
    if (!Number.isInteger(precio) || precio <= 0) throw new Error(`precio_invalido: "${parte}"`);
    if (out.has(id)) throw new Error(`id_repetido: ${id}`);
    out.set(id, precio);
  }
  if (!out.size) throw new Error('sin_cambios');
  return out;
}

// Parte pura (con tests): decide una publicación con todo lo ya leído.
export function planManual({ item, precio, promo, minimo = 0, incluirAgotadas = false }) {
  if (!item) return { accion: 'omitir', motivo: 'no se pudo leer la publicación' };
  const agotada = item.status === 'paused' && Number(item.available_quantity) === 0;
  if (item.status !== 'active' && !(incluirAgotadas && agotada)) return { accion: 'omitir', motivo: `no está activa (${item.status})` };
  if (item.currency_id !== 'UYU') return { accion: 'omitir', motivo: 'no está en pesos' };
  if (item.variaciones) return { accion: 'omitir', motivo: 'tiene variaciones' };
  if (item.precio_dinamico) return { accion: 'omitir', motivo: 'precio administrado por Mercado Libre' };
  if (item.original_price !== null && item.original_price !== undefined) return { accion: 'omitir', motivo: 'descuento a la vista' };
  if (promo !== false) return { accion: 'omitir', motivo: promo === true ? 'promoción activa' : 'no se pudo confirmar la promoción' };
  if (!Number.isInteger(precio) || precio <= 0) return { accion: 'omitir', motivo: 'precio pedido inválido' };
  if (precio < minimo) return { accion: 'omitir', motivo: `por debajo del piso de la cuenta (${minimo})` };
  if (Number(item.price) === precio) return { accion: 'omitir', motivo: 'ya tiene ese precio' };
  return { accion: 'cambiar', objetivo: precio, motivo: `${item.price} → ${precio}` };
}

// Promociones de las que se sale para poner un precio a mano, y las que se dejan como están.
export const PROMOS_QUE_SE_SACAN = ['DEAL', 'SELLER_CAMPAIGN', 'PRICE_DISCOUNT'];
export const PROMOS_QUE_QUEDAN = ['SELLER_COUPON_CAMPAIGN', 'VOLUME'];

// Parte pura (con tests): qué hacer con las promociones vigentes de una publicación.
// promos: [{ id, type, status }] tal como las devuelve /seller-promotions/items/{id}.
export function planPromos(promos) {
  if (!Array.isArray(promos)) return { accion: 'omitir', motivo: 'no se pudo confirmar la promoción' };
  const vigentes = promos.filter(p => String(p?.status ?? '').toLowerCase() === 'started');
  const sacar = [];
  for (const p of vigentes) {
    const type = String(p?.type ?? '');
    if (PROMOS_QUE_QUEDAN.includes(type)) continue;
    if (!PROMOS_QUE_SE_SACAN.includes(type)) return { accion: 'omitir', motivo: `promoción de un tipo que no se saca a mano (${type || 'sin tipo'})` };
    if (type !== 'PRICE_DISCOUNT' && !p?.id) return { accion: 'omitir', motivo: `promoción ${type} sin identificador` };
    sacar.push({ type, id: p?.id ?? null });
  }
  return { accion: 'seguir', sacar };
}

// Parte pura (con tests): el precio pedido tiene que quedar debajo del otro vendedor más barato
// de la ficha, y cerca (a no más de 10 %): así se comprueba que el dato del pedido es real.
export function planCompetidor({ objetivo, precios }) {
  const lista = (precios ?? []).map(Number).filter(n => Number.isFinite(n) && n > 0);
  if (!lista.length) return { ok: false, motivo: 'sin competidor visible en la ficha' };
  const min = Math.min(...lista);
  if (objetivo >= min) return { ok: false, motivo: `el competidor más barato (${min}) no queda por arriba del precio pedido` };
  if (objetivo < min * 0.9) return { ok: false, motivo: `el competidor más barato (${min}) está más de 10 % arriba del precio pedido` };
  return { ok: true, min };
}

const rutaSalida = (id, p) => `/seller-promotions/items/${id}?promotion_type=${encodeURIComponent(p.type)}${p.id ? `&promotion_id=${encodeURIComponent(p.id)}` : ''}&app_version=v2`;
const dormir = ms => new Promise(r => setTimeout(r, ms));

async function promosDe(ml, id) {
  try { const d = await ml.get(`/seller-promotions/items/${id}?app_version=v2`); return Array.isArray(d) ? d : Array.isArray(d?.results) ? d.results : []; }
  catch (e) { if (e?.status === 404) return []; if (e?.fatal || e?.status === 429) throw e; return null; }
}

async function main() {
  const args = process.argv.slice(2);
  const opt = (n, d = null) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
  const cuenta = CUENTAS[opt('cuenta')];
  if (!cuenta) { console.error('Usar --cuenta libros|vintage'); process.exit(2); }
  const real = args.includes('--real');
  const salirDePromo = args.includes('--salir-de-promo'), bajoCompetidor = args.includes('--bajo-competidor'), soloSiGana = args.includes('--solo-si-gana'), incluirAgotadas = args.includes('--incluir-agotadas');
  const cambios = parsearCambios(opt('cambios'));
  if (cambios.size > 50) throw new Error('mas_de_50_cambios');
  // En Actions (repo público) los logs no muestran precios, sólo IDs y resultado.
  const log = (id, publico, texto) => console.log(process.env.GITHUB_ACTIONS ? `${id}: ${publico}` : `${id}: ${texto}`);

  const ml = crearCliente(fuenteTokenD1(cuenta), { concurrencia: 2 });
  const yo = await ml.get('/users/me');
  if (String(yo?.id) !== cuenta.sellerId) throw Object.assign(new Error('token_de_otra_cuenta'), { fatal: true });
  const ids = [...cambios.keys()];
  const items = await detalle(ml, ids);
  const conteo = { pedidas: ids.length, cambiadas: 0, omitidas: 0, errores: 0 };
  for (const id of ids) {
    let item = items.get(id) ?? null;
    const omitir = motivo => { conteo.omitidas++; log(id, `omitida (${motivo.replace(/\d+/g, 'N')})`, `omitida (${motivo})`); };
    let promo = null, sacar = [];
    if (item && salirDePromo) {
      const pp = planPromos(await promosDe(ml, id));
      if (pp.accion !== 'seguir') { omitir(pp.motivo); continue; }
      sacar = pp.sacar; promo = false;
    } else {
      try { if (item) promo = await promocionActiva(ml, id); } catch (e) { if (e?.fatal || e?.status === 429) throw e; }
    }
    // Con promociones por sacar, el descuento a la vista se va con ellas: se vuelve a mirar después.
    const plan = planManual({ item: item && sacar.length ? { ...item, original_price: null } : item, precio: cambios.get(id), promo, minimo: cuenta.minimo ?? 0, incluirAgotadas });
    if (plan.accion !== 'cambiar') { omitir(plan.motivo); continue; }
    if (bajoCompetidor || soloSiGana) {
      // Estado en la ficha según Mercado Libre: winning / competing, y el precio del que gana.
      let ptw = null, falla = '';
      try { ptw = await ml.get(`/items/${id}/price_to_win?version=v2`); }
      catch (e) { if (e?.fatal || e?.status === 429) throw e; falla = String(e?.code ?? 'error'); }
      const estado = String(ptw?.status ?? '');
      if (!ptw) { conteo.omitidas++; console.log(`${id}: omitida (no se pudo leer la competencia: ${falla})`); continue; }
      if (soloSiGana && estado !== 'winning') { conteo.omitidas++; console.log(`${id}: omitida (no gana la ficha: ${estado || 'sin dato'})`); continue; }
      if (bajoCompetidor) {
        // Primero las ofertas de la ficha; si ML no las deja leer (403), el ganador que informa price_to_win.
        let precios = null;
        try { if (item.catalog_product_id) precios = (await ofertasCatalogo(ml, item.catalog_product_id)).filter(o => String(o.seller_id) !== cuenta.sellerId && o.item_id !== id).map(o => o.price); }
        catch (e) { if (e?.fatal || e?.status === 429) throw e; }
        if (!precios) {
          if (estado !== 'competing') { conteo.omitidas++; console.log(`${id}: omitida (sin precio del competidor: ${estado || 'sin dato'})`); continue; }
          precios = [ptw?.winner?.price ?? ptw?.price_to_win];
        }
        const pc = planCompetidor({ objetivo: plan.objetivo, precios });
        if (!pc.ok) { omitir(pc.motivo); continue; }
      }
    }
    const salida = sacar.length ? ` saliendo de ${sacar.map(p => p.type).join('+')}` : '';
    log(id, (real ? 'cambia' : 'cambiaría') + salida, plan.motivo + salida);
    if (!real) continue;
    try {
      if (sacar.length) {
        for (const p of sacar) await ml.delete(rutaSalida(id, p));
        let limpia = false;
        for (let i = 0; i < 8 && !limpia; i++) {
          await dormir(4000);
          const pp = planPromos(await promosDe(ml, id));
          item = (await detalle(ml, [id])).get(id) ?? null;
          limpia = pp.accion === 'seguir' && pp.sacar.length === 0 && item && (item.original_price === null || item.original_price === undefined);
        }
        if (!limpia) { conteo.errores++; log(id, 'salió de la promo sin confirmar: precio sin tocar', 'salió de la promo sin confirmar: precio sin tocar'); continue; }
      }
      if (Number(item.price) !== plan.objetivo) await ml.put(`/items/${id}`, { price: plan.objetivo });
      const leido = await ml.get(`/items/${id}?attributes=id,price`);
      if (Number(leido?.price) !== plan.objetivo) { conteo.errores++; log(id, 'no se verificó', `no se verificó (ML muestra ${leido?.price})`); continue; }
      conteo.cambiadas++; log(id, 'verificada', `verificada en ${leido.price}`);
    } catch (err) { conteo.errores++; console.log(`${id}: error ${err?.code ?? 'error'}${err?.detalle?.cause?.length ? ' ' + err.detalle.cause.join(',') : ''}`); }
  }
  console.log(JSON.stringify({ modo: real ? 'real' : 'dry_run', ...conteo }));
  if (conteo.errores) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch(e => { console.error(e?.code ?? e?.message ?? 'error'); process.exit(1); });
}
