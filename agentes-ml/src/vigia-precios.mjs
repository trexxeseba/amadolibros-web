// Vigía de precios (Seba, 2/12/2026). Un libro quedó 40 % debajo de su precio de lista: el precio automático
// de Mercado Libre lo bajó para competir, el competidor se fue y nadie lo volvió a subir.
// Este vigía lo detecta solo, todos los días, y lo avisa en el parte de caja. SÓLO LEE.
//
// - Referencia: el precio de lista más alto que tuvo cada publicación en los últimos 60 días (archivo en el repo
//   privado, precios/referencia.json, que se actualiza en cada corrida). Precio de lista = original_price si hay
//   una promoción a la vista; si no, price. Las promociones no cuentan como baja.
// - Baja: el precio de lista de hoy está 20 % o más debajo de la referencia.
// - Para cada baja se pregunta a Mercado Libre si hay competencia (price_to_win):
//     compitiendo o compartiendo el primer lugar = en orden (la bajó Precio Ganador para competir);
//     cualquier otro estado = ALERTA: barata y sin competencia.
//   Las que bajó el operador a propósito (registro-cambios, últimos 60 días) se informan aparte, sin alerta.
// - También se avisa si la baja tiene todavía el precio automático de Mercado Libre.
import { idsActivos, detalle } from '../../precio-ganador/src/publicaciones.mjs';

export const UMBRAL_BAJA = 0.80, DIAS_REFERENCIA = 60, MAX_CONSULTAS = 80;
const DIA = 86400000;
const precioLista = it => Number(it.original_price) > Number(it.price) ? Number(it.original_price) : Number(it.price);

// Referencia nueva (función pura). ref: { id: { max, fecha } }; items: Map id -> item normalizado; hoy: AAAA-MM-DD.
// Sólo quedan las activas. Si el máximo tiene más de 60 días, se reemplaza por el precio de hoy.
export function actualizarReferencia(ref, items, hoy, dias = DIAS_REFERENCIA) {
  const out = {}, limite = new Date(Date.parse(`${hoy}T12:00:00Z`) - dias * DIA).toISOString().slice(0, 10);
  for (const [id, it] of items) {
    const p = precioLista(it);
    if (!(p > 0)) continue;
    const r = ref?.[id];
    out[id] = r && r.max > p && r.fecha >= limite ? r : { max: p, fecha: hoy };
  }
  return out;
}

// Bajas fuertes contra la referencia de AYER (función pura), de mayor a menor baja.
export function bajas(refAyer, items, umbral = UMBRAL_BAJA) {
  const out = [];
  for (const [id, it] of items) {
    const r = refAyer?.[id], p = precioLista(it);
    if (!r || !(p > 0) || p >= r.max * umbral) continue;
    out.push({ id, titulo: String(it.title ?? '').slice(0, 70), precio: p, referencia: r.max, desde: r.fecha, baja_pct: Math.round((1 - p / r.max) * 100) });
  }
  return out.sort((a, b) => b.baja_pct - a.baja_pct);
}

// Clasifica una baja (función pura). estado = status de price_to_win (o null); aProposito = la bajó el operador.
export function clasificar(estado, aProposito) {
  if (['competing', 'sharing_first_place'].includes(String(estado))) return 'compite';
  if (aProposito) return 'a_proposito';
  return 'alerta';
}

export async function vigiaPrecios(ml, sellerId, { refTxt, bajadasOperador = new Map(), hoy }) {
  let refAyer = null;
  try { refAyer = refTxt ? JSON.parse(refTxt) : null; } catch { refAyer = null; }
  const items = await detalle(ml, await idsActivos(ml, sellerId));
  const referencia = actualizarReferencia(refAyer ?? {}, items, hoy);
  if (!refAyer) return { primera_vez: true, revisadas: items.size, referencia, alertas: [], compiten: 0, a_proposito: 0, sin_consultar: 0 };
  const hace60 = new Date(Date.parse(`${hoy}T12:00:00Z`) - DIAS_REFERENCIA * DIA).toISOString().slice(0, 10);
  const todas = bajas(refAyer, items), consultar = todas.slice(0, MAX_CONSULTAS);
  const alertas = []; let compiten = 0, aProposito = 0;
  for (const b of consultar) {
    const pw = await ml.sonda(`/items/${b.id}/price_to_win?version=v2`);
    const estado = pw.ok ? String(pw.json?.status ?? '') : null;
    const k = clasificar(estado, (bajadasOperador.get(b.id) ?? []).some(x => x.fecha >= hace60));
    if (k === 'compite') { compiten++; continue; }
    if (k === 'a_proposito') { aProposito++; continue; }
    const auto = await ml.sonda(`/pricing-automation/items/${b.id}/automation`);
    alertas.push({ ...b, competencia: estado || 'sin dato', precio_automatico: auto.ok && String(auto.json?.status ?? '').toUpperCase() !== 'INACTIVE' });
  }
  return { primera_vez: false, revisadas: items.size, referencia, alertas, compiten, a_proposito: aProposito, sin_consultar: todas.length - consultar.length };
}

// Corridas de cambios masivos (promos, precio manual) que terminaron con error en las últimas 24 horas.
// Repo público: la lista de corridas se lee sin credenciales.
export async function corridasConError(desdeIso, { repo = 'trexxeseba/amadolibros-web', workflows = ['agentes-ml-promos.yml', 'precio-manual.yml'], fetcher = globalThis.fetch } = {}) {
  const out = [];
  for (const w of workflows) {
    try {
      const r = await fetcher(`https://api.github.com/repos/${repo}/actions/workflows/${w}/runs?created=>=${desdeIso}&per_page=50`, {
        headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'parte-caja', ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) { out.push({ workflow: w, error: `http_${r.status}` }); continue; }
      const j = await r.json();
      for (const run of j.workflow_runs ?? []) if (run.conclusion === 'failure') out.push({ workflow: w, url: run.html_url, fecha: run.created_at });
    } catch { out.push({ workflow: w, error: 'sin_respuesta' }); }
  }
  return out;
}
