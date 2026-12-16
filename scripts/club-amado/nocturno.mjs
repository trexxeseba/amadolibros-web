#!/usr/bin/env node
// Club Amado — corrida nocturna (GitHub Actions, sin IA y sin la PC de Seba).
//
//   1. Lee la planilla de ventas de WhatsApp de Gaby y acredita las ventas
//      pagadas desde que arrancó el club. Lo dudoso queda para revisar en
//      /panel/club.
//   2. Acredita los pedidos web pagados que todavía no sumaron.
//   3. Regalo de cumpleaños de hoy.
//   4. Bienvenida (100 amaditos) a los clientes de antes: los celulares de
//      la planilla y los correos de pedidos web pagados.
//
// Todo es idempotente: correrla dos veces no suma dos veces.
//
// Variables: GOOGLE_ACCESS_TOKEN, CLUB_SHEET_ID, CLOUDFLARE_ACCOUNT_ID,
// CLOUDFLARE_API_TOKEN, CLUB_D1_DATABASE_ID (por defecto, la de producción),
// CLUB_DRY_RUN=1 para mirar sin escribir.
import { appendFileSync } from 'node:fs';
import { CLUB_INICIO, fechaMontevideo, normalizarEmail } from '../../functions/_shared/club-logic.js';
import { acreditarCompra, acreditarCumples, acreditarPedidosWeb, anularMovimiento, asegurarMiembro, miembroPorLlave } from '../../functions/_shared/club-db.js';
import { analizarPlanilla, celularesDeHoja, historialDePlanilla, tituloNormal } from './planilla.mjs';

const D1_PRODUCCION = '6dc8dc3a-2d4f-4045-b428-14323c7b0bcd';

/** Cliente de D1 por la API de Cloudflare con la misma forma que el binding. */
export function d1Rest({ accountId, token, databaseId, fetchFn = fetch }) {
  async function query(sql, params) {
    let ultimo = 'sin_respuesta';
    for (let intento = 0; intento < 4; intento++) {
      const res = await fetchFn(`https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql, params }),
        signal: AbortSignal.timeout(30_000),
      }).catch(() => null);
      if (!res) { ultimo = 'transporte'; await new Promise(r => setTimeout(r, 1500 * (intento + 1))); continue; }
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success !== false) return body?.result?.[0] ?? { results: [], meta: {} };
      ultimo = `http_${res.status}: ${JSON.stringify(body?.errors ?? '').slice(0, 300)}`;
      if (res.status < 500 && res.status !== 429) break;
      await new Promise(r => setTimeout(r, 1500 * (intento + 1)));
    }
    throw new Error(`D1 ${ultimo}`);
  }
  const preparar = (sql, params = []) => ({
    bind: (...args) => preparar(sql, args),
    first: async () => (await query(sql, params)).results?.[0] ?? null,
    all: async () => ({ results: (await query(sql, params)).results ?? [] }),
    run: async () => ({ meta: { changes: Number((await query(sql, params)).meta?.changes) || 0 } }),
    _sql: sql,
    _params: params,
  });
  return {
    prepare: sql => preparar(sql),
    // La API no tiene lotes atómicos con parámetros: se ejecutan en orden.
    async batch(stmts) {
      const out = [];
      for (const s of stmts) out.push(await s.run());
      return out;
    },
  };
}

async function leerPlanilla({ sheetId, token, fetchFn = fetch }) {
  const h = { Authorization: `Bearer ${token}` };
  const meta = await fetchFn(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}?fields=sheets.properties.title`, { headers: h });
  if (!meta.ok) throw new Error(`Google Sheets respondió ${meta.status}: ${(await meta.text()).slice(0, 300)}`);
  const titulos = (await meta.json()).sheets.map(s => s.properties.title);
  const hojas = [];
  for (let i = 0; i < titulos.length; i += 20) {
    const tanda = titulos.slice(i, i + 20);
    const qs = tanda.map(t => `ranges=${encodeURIComponent(`'${t.replace(/'/g, "''")}'!A1:L1000`)}`).join('&');
    const res = await fetchFn(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values:batchGet?${qs}&valueRenderOption=FORMATTED_VALUE`, { headers: h });
    if (!res.ok) throw new Error(`Google Sheets respondió ${res.status} al leer las hojas`);
    const datos = await res.json();
    datos.valueRanges.forEach((vr, j) => hojas.push({ titulo: tanda[j], filas: vr.values || [] }));
  }
  return hojas;
}

const DETALLE_WSP = 'Compra por WhatsApp: ';

/** Ventas por WhatsApp ya acreditadas y vigentes cuya fila ya no está en la planilla. */
async function ventasSinFila(db, claves) {
  const { results } = await db.prepare(
    "SELECT m.id, m.miembro_id, m.base_uyu, m.fecha, m.detalle FROM club_movimientos m WHERE m.tipo = 'compra' AND m.canal = 'whatsapp' " +
    "AND m.id LIKE 'wsp:%' AND NOT EXISTS (SELECT 1 FROM club_movimientos a WHERE a.id = 'anula:' || m.id)",
  ).all();
  const todas = (results || []).map(m => ({
    ...m, dia: String(m.fecha).slice(0, 10), titulo: tituloNormal(String(m.detalle || '').replace(DETALLE_WSP, '')),
  }));
  return { total: todas.length, sinFila: todas.filter(m => !claves.has(m.id.slice(4))) };
}

/** Si la planilla no se puede leer, la web, los cumpleaños y las bienvenidas corren igual. */
export async function leerPlanillaOSeguir(leer) {
  try {
    return { hojas: await leer(), errorPlanilla: null };
  } catch (error) {
    return { hojas: [], errorPlanilla: error.message };
  }
}

async function llavesExistentes(db, tipo) {
  const { results } = await db.prepare('SELECT valor FROM club_llaves WHERE tipo = ?').bind(tipo).all();
  return new Set((results || []).map(r => r.valor));
}

export async function correr({ db, hojas, now = new Date(), dryRun = false, log = console.log }) {
  const desde = fechaMontevideo(new Date(CLUB_INICIO));
  const resumen = { ventas_acreditadas: 0, amaditos_whatsapp: 0, corregidas: 0, sin_fila: 0, para_revisar: 0, senas_esperando: 0, web: null, cumples: null, bienvenidas: 0, historial_nuevo: 0 };

  // 1. Planilla de WhatsApp
  const { creditos, revision, claves, pendientes } = analizarPlanilla(hojas, { desde });
  resumen.senas_esperando = pendientes.length;
  // Si Gaby corrigió una fila (monto, título, fecha o celular), la venta vieja quedó
  // sin fila: se anula y se acredita la corregida. Si faltan muchas juntas, la
  // planilla cambió de forma o se leyó mal: no se toca nada.
  const { total, sinFila } = hojas.length ? await ventasSinFila(db, claves) : { total: 0, sinFila: [] };
  const huerfanas = sinFila.length <= Math.max(5, total * 0.2) ? [...sinFila] : [];
  if (sinFila.length && !huerfanas.length) log(`Hay ${sinFila.length} ventas sin su fila en la planilla: son demasiadas, no se corrigió ninguna.`);
  const yaAcreditadas = new Set(huerfanas.length
    ? ((await db.prepare("SELECT id FROM club_movimientos WHERE id LIKE 'wsp:%'").all()).results || []).map(m => m.id) : []);
  for (const c of creditos) {
    if (huerfanas.length && !yaAcreditadas.has(`wsp:${c.clave}`)) {
      const duenio = await miembroPorLlave(db, 'tel', c.tel);
      const titulo = tituloNormal(c.titulo);
      const i = huerfanas.findIndex(h => (h.titulo === titulo && h.dia === c.fecha)
        || (duenio && h.miembro_id === duenio && (h.titulo === titulo || h.dia === c.fecha)));
      if (i >= 0) {
        const [vieja] = huerfanas.splice(i, 1);
        resumen.corregidas++;
        if (!dryRun) await anularMovimiento(db, { id: vieja.id, creadoPor: 'planilla', motivo: 'La venta se corrigió en la planilla', now });
      }
    }
    if (dryRun) { resumen.ventas_acreditadas++; continue; }
    const { id: miembroId } = await asegurarMiembro(db, { tipo: 'tel', valor: c.tel, origen: 'whatsapp', now });
    const sumados = await acreditarCompra(db, {
      miembroId, id: `wsp:${c.clave}`, baseUyu: c.base, canal: 'whatsapp', fecha: `${c.fecha}T15:00:00.000Z`,
      detalle: `Compra por WhatsApp: ${c.titulo}`, creadoPor: 'planilla', now,
    });
    if (sumados > 0) { resumen.ventas_acreditadas++; resumen.amaditos_whatsapp += sumados; }
  }
  // Filas borradas: puede ser una devolución. Lo decide Gaby en el panel.
  for (const h of huerfanas) {
    resumen.sin_fila++;
    if (dryRun) continue;
    await db.prepare(
      'INSERT OR IGNORE INTO club_revision (id, hoja, fila, titulo, fecha, monto_uyu, telefono, motivo, creado_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(`sinfila:${h.id}`, 'Ya no está en la planilla', 0, String(h.detalle || '').replace(DETALLE_WSP, ''), h.dia, h.base_uyu, null,
      'La venta ya sumó amaditos y su fila se borró. Si el cliente la devolvió, anulala.', now.toISOString()).run();
  }
  for (const r of revision) {
    if (dryRun) { resumen.para_revisar++; continue; }
    const res = await db.prepare(
      'INSERT OR IGNORE INTO club_revision (id, hoja, fila, titulo, fecha, monto_uyu, telefono, motivo, creado_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(`rev:${r.clave}`, r.hoja, r.fila, r.titulo.slice(0, 200), r.fecha, r.monto, String(r.tel || '').slice(0, 40), r.motivo, now.toISOString()).run();
    if (res.meta.changes > 0) resumen.para_revisar++;
  }

  // 2. Pedidos web
  resumen.web = dryRun ? 'sin escribir' : await acreditarPedidosWeb(db, { now, limite: 500 });
  // 3. Cumpleaños
  resumen.cumples = dryRun ? 'sin escribir' : await acreditarCumples(db, { now });

  // 4. Bienvenida a los clientes de antes
  const tels = new Set(hojas.flatMap(h => celularesDeHoja(h.filas)));
  const { results: pedidos } = await db.prepare(
    "SELECT DISTINCT buyer_email FROM orders WHERE status IN ('paid','fulfilled') AND payment_status = 'approved' AND buyer_email IS NOT NULL",
  ).all();
  const emails = new Set((pedidos || []).map(p => normalizarEmail(p.buyer_email)).filter(Boolean));
  const yaTel = await llavesExistentes(db, 'tel');
  const yaEmail = await llavesExistentes(db, 'email');
  const nuevosTel = [...tels].filter(t => !yaTel.has(t));
  const nuevosEmail = [...emails].filter(e => !yaEmail.has(e));
  log(`Bienvenida: ${nuevosTel.length} celulares y ${nuevosEmail.length} correos nuevos.`);
  if (!dryRun) {
    for (const valor of nuevosTel) if ((await asegurarMiembro(db, { tipo: 'tel', valor, origen: 'planilla', now })).nuevo) resumen.bienvenidas++;
    for (const valor of nuevosEmail) if ((await asegurarMiembro(db, { tipo: 'email', valor, origen: 'web', now })).nuevo) resumen.bienvenidas++;
  } else {
    resumen.bienvenidas = nuevosTel.length + nuevosEmail.length;
  }

  // 5. Compras de los 12 meses antes del club: no dan amaditos, cuentan para el nivel.
  const hace12m = new Date(Date.parse(CLUB_INICIO) - 365 * 86_400_000);
  const historialWsp = historialDePlanilla(hojas, { desde, hace12m: fechaMontevideo(hace12m) });
  const { results: pedidosPrevios } = await db.prepare(
    "SELECT id, buyer_email, paid_at, paid_amount_uyu, payable_total_uyu, shipping_cost_uyu FROM orders WHERE status IN ('paid','fulfilled') " +
    "AND payment_status = 'approved' AND buyer_email IS NOT NULL AND paid_at >= ? AND paid_at < ?",
  ).bind(hace12m.toISOString(), CLUB_INICIO).all();
  if (dryRun) {
    resumen.historial_nuevo = historialWsp.length + (pedidosPrevios || []).length;
    return resumen;
  }
  const { results: llaves } = await db.prepare('SELECT tipo, valor, miembro_id FROM club_llaves').all();
  const miembroDe = new Map((llaves || []).map(l => [`${l.tipo}:${l.valor}`, l.miembro_id]));
  const insertar = (id, miembroId, fecha, monto, canal) => db.prepare(
    'INSERT OR IGNORE INTO club_historial (id, miembro_id, fecha, monto_uyu, canal, creado_at) VALUES (?, ?, ?, ?, ?, ?)',
  ).bind(id, miembroId, fecha, monto, canal, now.toISOString()).run();
  const { results: yaHist } = await db.prepare('SELECT id FROM club_historial').all();
  const ya = new Set((yaHist || []).map(h => h.id));
  for (const h of historialWsp) {
    const id = `hist-wsp:${h.clave}`;
    const miembroId = miembroDe.get(`tel:${h.tel}`);
    if (ya.has(id) || !miembroId) continue;
    if ((await insertar(id, miembroId, `${h.fecha}T15:00:00.000Z`, h.monto, 'whatsapp')).meta.changes > 0) resumen.historial_nuevo++;
  }
  for (const o of pedidosPrevios || []) {
    const id = `hist-web:${o.id}`;
    const email = normalizarEmail(o.buyer_email);
    const miembroId = email && miembroDe.get(`email:${email}`);
    const cobrado = o.paid_amount_uyu == null ? Number(o.payable_total_uyu) : Number(o.paid_amount_uyu);
    const monto = Math.max(0, cobrado - (Number(o.shipping_cost_uyu) || 0));
    if (ya.has(id) || !miembroId || !(monto > 0)) continue;
    if ((await insertar(id, miembroId, o.paid_at, monto, 'web')).meta.changes > 0) resumen.historial_nuevo++;
  }
  return resumen;
}

async function main() {
  const env = process.env;
  const faltan = ['GOOGLE_ACCESS_TOKEN', 'CLUB_SHEET_ID', 'CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_API_TOKEN'].filter(k => !env[k]);
  if (faltan.length) throw new Error(`Faltan variables: ${faltan.join(', ')}`);
  const dryRun = env.CLUB_DRY_RUN === '1';
  const db = d1Rest({ accountId: env.CLOUDFLARE_ACCOUNT_ID, token: env.CLOUDFLARE_API_TOKEN, databaseId: env.CLUB_D1_DATABASE_ID || D1_PRODUCCION });
  const { hojas, errorPlanilla } = await leerPlanillaOSeguir(() => leerPlanilla({ sheetId: env.CLUB_SHEET_ID, token: env.GOOGLE_ACCESS_TOKEN }));
  console.log(errorPlanilla ? `Planilla sin leer: ${errorPlanilla}` : `Planilla: ${hojas.length} hojas leídas.`);
  const resumen = await correr({ db, hojas, dryRun });
  const texto = [
    `## Club Amado — corrida ${fechaMontevideo()}${dryRun ? ' (sin escribir)' : ''}`,
    '',
    ...(errorPlanilla ? ['- ATENCIÓN: no se pudo leer la planilla de WhatsApp. Lo demás sí corrió; esas ventas suman solas cuando vuelva a leerse.'] : []),
    `- Ventas de WhatsApp acreditadas: ${resumen.ventas_acreditadas} (${resumen.amaditos_whatsapp} amaditos)`,
    `- Ventas corregidas en la planilla: ${resumen.corregidas} · con la fila borrada: ${resumen.sin_fila}`,
    `- Filas nuevas para revisar en /panel/club: ${resumen.para_revisar}`,
    `- Señas esperando su saldo: ${resumen.senas_esperando}`,
    `- Pedidos web: ${JSON.stringify(resumen.web)}`,
    `- Cumpleaños: ${JSON.stringify(resumen.cumples)}`,
    `- Bienvenidas nuevas: ${resumen.bienvenidas}`,
    `- Compras de antes del club cargadas para el nivel: ${resumen.historial_nuevo}`,
  ].join('\n');
  console.log(texto);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, texto + '\n');
  // La corrida queda en rojo para que se note, pero después de haber acreditado el resto.
  if (errorPlanilla) throw new Error(`No se pudo leer la planilla: ${errorPlanilla}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
