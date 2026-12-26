import { nextInternalEmailAt } from '../../functions/_shared/internal-email-schedule.js';
// Resumen, tabla de detalle y correo diario (Resend, el que ya usa el proyecto).
import { CAMBIA } from './decision.mjs';
import { fechaMontevideo } from './config.mjs';
import { formatoML, avisoUnico } from '../../scripts/lib/mail-ml.mjs';

// Pie común de los mails de Precio Ganador (Seba 26/11/2026, M5a).
const DESACTIVAR_PG = ['Resumen diario: sacar --correo-diario en .github/workflows/precio-ganador.yml (cron 0 0 * * *).', 'Lista de ocultas: LISTA_DEMANDA_EMAIL_TO o HORAS_LISTA_DEMANDA en precio-ganador/src/run.mjs.', 'Todo Precio Ganador: desactivar el workflow Precio Ganador en Actions.'];

export function resumir(filas, { cuenta, real, inicio, ids, stats, umbral }) {
  const c = a => filas.filter(f => f.d.accion === a).length;
  const aplicada = a => filas.filter(f => f.d.accion === a && (real ? f.aplicado : true)).length;
  const contadores = {
    fecha: new Date().toISOString(), modo: real ? 'real' : 'dry_run',
    activas: ids, revisadas: filas.length,
    compiten: filas.filter(f => f.comp?.compite).length,
    marcadas: filas.filter(f => f.comp?.marcada).length,
    precio_dinamico: c('saltear_precio_dinamico'),
    automatizada_ml: c('saltear_automatizada') + c('liberar_automatizada'),
    vendedor_excluido: c('saltear_vendedor_excluido'),
    ganador_inmediato: c('saltear_ganador_inmediato'),
    ganador_sin_dato: c('saltear_ganador_sin_dato'),
    bajadas: aplicada('bajar'),
    ajustadas: aplicada('ajustar'),
    subidas: aplicada('subir'),
    restauradas: aplicada('restaurar'),
    sin_tocar_umbral: c('sin_tocar_umbral'),
    sin_tocar_pct: c('sin_tocar_pct'),
    verificadas: filas.filter(f => f.verificado === true).length,
    no_verificadas: filas.filter(f => f.verificado === false).length,
    promo: c('saltear_promo') + c('saltear_promo_desconocida'),
    bajo_piso: filas.filter(f => f.d.accion === 'saltear_piso' && !/piso 1000000000000/.test(f.d.motivo)).length,
    sin_costo: filas.filter(f => f.d.accion === 'saltear_piso' && /piso 1000000000000/.test(f.d.motivo)).length,
    otras_salteadas: filas.filter(f => /^saltear_(moneda|variaciones|sin_precio)$/.test(f.d.accion)).length,
    editadas_a_mano: c('liberar_editada'),
    precio_a_mano: c('saltear_a_mano') + c('saltear_excluida'),
    // Rechazos 403 de Mercado Libre (PolicyAgent, desde el 23/11/2026): no son errores nuestros ni
    // cambian precios. Se cuentan aparte para que el mail no los llame "errores" (Seba, 02/12/2026).
    bloqueos_ml: filas.filter(f => f.d.accion === 'error_consulta' && /http_403/.test(String(f.d.motivo ?? ''))).length,
    errores: c('error_consulta') + c('error_aplicar') - filas.filter(f => f.d.accion === 'error_consulta' && /http_403/.test(String(f.d.motivo ?? ''))).length,
    cambios_stock: filas.filter(f => Number.isFinite(f.d.stock) && (real ? f.aplicado : true)).length,
  };
  // Cómo está la cuenta en la competencia de catálogo, para contrastar con los
  // contadores del panel de ML (que suman sugerencias, no sólo las que pierden).
  const estados = {}, sugerencias = {}, motivos = {}, porTipo = {};
  for (const f of filas) if ((f.comp?.tipo === 'catalogo' || f.comp?.tipo === 'tradicional') && !f.comp.error) {
    estados[f.comp.estado || 'sin_estado'] = (estados[f.comp.estado || 'sin_estado'] ?? 0) + 1;
    for (const o of f.comp.oportunidades ?? []) sugerencias[o] = (sugerencias[o] ?? 0) + 1;
    for (const m of f.comp.motivos ?? []) { const k = `${f.comp.estado}:${typeof m === 'string' ? m : (m?.id ?? JSON.stringify(m))}`; motivos[k] = (motivos[k] ?? 0) + 1; }
    const k2 = `${f.comp.tipo}:${f.comp.estado}:${f.item.demanda ? 'a_demanda' : 'con_stock'}`; porTipo[k2] = (porTipo[k2] ?? 0) + 1;
  }
  const errores = {};
  for (const f of filas) if (/^error/.test(f.d.accion)) errores[f.d.motivo] = (errores[f.d.motivo] ?? 0) + 1;
  // Ejemplos de errores con el motivo que dio Mercado Libre (sin tokens ni datos personales).
  const ejemplosError = filas.filter(f => /^error/.test(f.d.accion)).slice(0, 10).map(f => ({ id: f.item.id, accion: f.d.accion, motivo: f.d.motivo ?? null, detalle: f.d.detalle ?? null }));
  // Por qué pierden las que compiten (precio, envío gratis, reputación o entrega).
  const contraDemanda = filas.filter(f => f.perdida?.contra_demanda).length;
  const causasPerdida = filas.filter(f => f.perdida).reduce((a, f) => (a[f.perdida.causa] = (a[f.perdida.causa] ?? 0) + 1, a), {});
  // Quién gana las fichas en las que perdemos (sólo si la cuenta resuelve vendedores).
  const porVendedor = {};
  for (const f of filas) if (f.comp?.compite && f.comp.ganadorVendedor) {
    const k = f.comp.ganadorVendedor, dif = Number(f.item.price) - Number(f.comp.ganador);
    (porVendedor[k] ??= []).push(dif);
  }
  const mediana = a => { const o = [...a].sort((x, y) => x - y); return o.length ? o[Math.floor(o.length / 2)] : null; };
  const vendedoresGanadores = Object.entries(porVendedor).map(([vendedor, d]) => ({ vendedor, publicaciones: d.length, mediana_diferencia: mediana(d) })).sort((a, b) => b.publicaciones - a.publicaciones).slice(0, 15);
  return { cuenta: cuenta.clave, umbral, vendedores_ganadores: vendedoresGanadores, causas_perdida: causasPerdida, pierden_contra_demanda: contraDemanda, ejemplos_error: ejemplosError, duracion_s: Math.round((Date.now() - inicio) / 1000), contadores, catalogo: { estados, publicaciones_con_alguna_sugerencia: filas.filter(f => f.comp?.oportunidades?.length).length, sugerencias, motivos, por_tipo: porTipo, errores_por_tipo: filas.filter(f => f.comp?.error).reduce((a, f) => (a[f.comp.error] = (a[f.comp.error] ?? 0) + 1, a), {}) }, errores, llamadas: stats.llamadas, por_status: stats.porStatus };
}

const ACCION = {
  bajar: 'Bajar al ganador', ajustar: 'Ajustar al ganador', subir: 'Subir (sigue ganando)', restaurar: 'Volver al original',
  sin_tocar_umbral: 'No tocar: diferencia por encima del tope', sin_tocar_pct: 'No tocar: bajaría más del 30 %', saltear_promo: 'Saltear: promoción activa',
  saltear_promo_desconocida: 'Saltear: no se pudo confirmar promoción', saltear_piso: 'Saltear: queda bajo el piso',
  saltear_variaciones: 'Saltear: tiene variaciones', saltear_moneda: 'Saltear: no está en pesos', saltear_sin_precio: 'Saltear: sin precio ganador',
  saltear_vendedor_excluido: 'No tocar: el ganador es un vendedor con el que no se compite', saltear_ganador_inmediato: 'No tocar: el ganador entrega de inmediato', saltear_ganador_sin_dato: 'No tocar: sin dato del plazo del ganador',
  saltear_precio_dinamico: 'No tocar: precio administrado por Mercado Libre', mantener: 'Mantener', mantener_promo: 'Mantener: promoción en curso', saltear_cambio_reciente: 'Saltear: el precio cambió durante la corrida', mantener_umbral: 'Mantener: el ganador bajó más de 360 desde el original', mantener_piso: 'Mantener: piso',
  liberar_editada: 'Liberar: editada a mano', saltear_a_mano: 'No tocar: precio puesto a mano', saltear_excluida: 'No tocar: excluida por pedido de Seba', liberar_automatizada: 'Liberar: precio automatizado por Mercado Libre',
  saltear_automatizada: 'No tocar: precio automatizado por Mercado Libre', saltear_automatizacion_desconocida: 'Saltear: no se pudo confirmar la automatización de ML',error_consulta: 'Error de consulta', error_aplicar: 'Error al aplicar', inactiva: 'Inactiva',
};

export function tablaMarkdown(filas, { cuenta, real, resumen }) {
  const relevantes = filas.filter(f => f.comp?.marcada || f.comp?.compite || f.previo || /^error/.test(f.d.accion));
  const l = [`# Precio Ganador · ${cuenta.nombre} · ${real ? 'modo real' : 'DRY_RUN (no se cambió nada)'}`, '', '```json', JSON.stringify(resumen.contadores, null, 2), '```', '',
    '| Publicación | Tipo | Mi precio | Precio ganador | Diferencia | Qué haría | Stock | Motivo ML |', '|---|---|---:|---:|---:|---|---|---|'];
  for (const f of relevantes) {
    const g = f.comp?.ganador, p = f.item.price;
    const dif = Number.isFinite(g) && Number.isFinite(p) ? Math.round((p - g) * 100) / 100 : '';
    const stock = Number.isFinite(f.d.stock) ? `${f.item.available_quantity} → ${f.d.stock}` : (f.item.demanda ? `a demanda (${f.item.dias_demanda} d)` : '');
    const accion = (f.d.accion === 'saltear_piso' && /piso 1000000000000/.test(f.d.motivo) ? 'Saltear: sin costo conocido en la lista de SBS' : f.d.accion === 'saltear_piso' ? `Saltear: queda bajo el piso (${f.d.motivo.replace('piso ', '')})` : (ACCION[f.d.accion] ?? f.d.accion)) + (CAMBIA.has(f.d.accion) ? ` → ${f.d.precio}` : '') + (f.verificado === true ? ' (aplicado y verificado)' : f.verificado === false ? ` (NO verificado: ML muestra ${f.precio_leido})` : '');
    l.push(`| [${f.item.id}](${f.item.permalink ?? `https://articulo.mercadolibre.com.uy/${String(f.item.id).replace('MLU', 'MLU-')}`}) ${esc(f.item.title?.slice(0, 50) ?? '')} | ${f.comp?.tipo ?? ''} ${f.comp?.estado ?? ''} | ${p ?? ''} | ${g ?? ''} | ${dif} | ${accion} | ${stock} | ${(f.comp?.motivos ?? []).map(m => typeof m === 'string' ? m : (m?.id ?? '')).join(', ')} |`);
  }
  const conCausa = filas.filter(f => f.perdida);
  if (conCausa.length) {
    l.push('', '## Por qué pierden', '', `Nuestro nivel: ${conCausa.find(f => f.perdida.nuestro_nivel)?.perdida.nuestro_nivel ?? 'sin dato'}`, '', `Causas: ${Object.entries(resumen.causas_perdida ?? {}).map(([k, v]) => `${CAUSA[k] ?? k} ${v}`).join(' · ')}`, '',
      '| Publicación | Mi precio | Más barato de otro vendedor | Ganador | Nivel del ganador | Envío gratis nuestro | ML marca que nos falta | Causa | Días del ganador | Costo envío gratis | Palanca (todavía no se aplica) |', '|---|---:|---:|---:|---|---|---|---|---:|---:|---|');
    for (const f of conCausa) {
      const q = f.perdida;
      l.push(`| ${f.item.id} ${esc(f.item.title?.slice(0, 40) ?? '')} | ${f.item.price} | ${q.mas_barato ?? 'nadie'} | ${q.ganador_precio ?? ''} | ${q.ganador_nivel ?? ''} | ${q.envio_gratis_propio === true ? 'sí' : q.envio_gratis_propio === false ? 'no' : ''} | ${(q.le_falta ?? []).map(b => FALTA[b] ?? b).join(', ')} | ${CAUSA[q.causa] ?? q.causa} | ${q.ganador_dias ?? ''}${q.contra_demanda ? ' (a demanda)' : ''} | ${q.costo_envio_gratis ?? ''} | ${PALANCA[q.palanca] ?? q.palanca ?? ''} |`);
    }
  }
  const demanda = listaDemanda(filas);
  if (demanda.length) {
    l.push('', '## Pierden contra vendedores a demanda (más de 5 días): para publicar fuera de catálogo', '', '| Publicación | Mi precio | Precio del que gana | Días del que gana |', '|---|---:|---:|---:|');
    for (const x of demanda) l.push(`| ${x.id} ${esc(x.titulo.slice(0, 50))} | ${x.precio} | ${x.ganador ?? ''} | ${x.dias} |`);
  }
  if (Object.keys(resumen.errores).length) l.push('', '## Errores', '', ...Object.entries(resumen.errores).map(([k, v]) => `- ${k}: ${v}`));
  return l.join('\n') + '\n';
}
const esc = s => String(s).replace(/\|/g, '/');
const CAUSA = { precio: 'por precio', envio_gratis: 'por envío gratis', reputacion_entrega: 'por reputación o entrega', otro: 'otro', error: 'no se pudo leer', sin_ficha: 'sin ficha' };
const PALANCA = { bajar: 'bajar el precio', envio_gratis: 'poner envío gratis' };
const FALTA = { free_shipping: 'envío gratis', fulfillment: 'Full', same_day_shipping: 'envío en el día', free_installments: 'cuotas sin interés', shipping_collect: 'colecta' };

// ---------------------------------------------------------------------------------------
// Reporte diario (Seba, 12/11/2026: "bien claro, sin dudas que me queden"). Se arma con lo
// que cada corrida del día fue dejando en el acumulado (acum.cambios, acum.foto) y dice, en
// este orden: cómo estamos, qué hizo el sistema, quién nos persigue, qué perdemos y por qué,
// qué hay que decidir y si hubo problemas. Sin jerga: todo con título y precios.
// ---------------------------------------------------------------------------------------
const peso = n => (n === null || n === undefined || !Number.isFinite(Number(n))) ? '—' : '$ ' + Math.round(Number(n)).toLocaleString('es-UY');
const VERBO = { bajar: 'bajó el precio para ganar', ajustar: 'ajustó el precio al rival', subir: 'subió porque ya ganaba', restaurar: 'volvió a su precio original' };
const PORQUE = { precio: 'otro vendedor cobra menos', envio_gratis: 'el rival tiene envío gratis y nosotros no', reputacion_entrega: 'el rival tiene más reputación o entrega más rápido', otro: 'otro motivo' };

export function armarReporteDiario({ cuenta, acum, resumen, ayer = null, fecha = fechaMontevideo() }) {
  const suma = k => acum.corridas.reduce((s, c) => s + (Number(c[k]) || 0), 0);
  const est = acum.foto?.estados ?? resumen?.catalogo?.estados ?? {};
  const gana = (est.winning ?? 0) + (est.sharing_first_place ?? 0), pierde = est.competing ?? 0, total = gana + pierde;
  const pct = total ? Math.round(gana / total * 1000) / 10 : null;
  const estAyer = ayer?.foto?.estados, pctAyer = estAyer ? (() => { const g = (estAyer.winning ?? 0) + (estAyer.sharing_first_place ?? 0), t = g + (estAyer.competing ?? 0); return t ? Math.round(g / t * 1000) / 10 : null; })() : null;
  const cambios = acum.cambios ?? [];
  const porPub = new Map();
  for (const c of cambios) { const v = porPub.get(c.id) ?? { id: c.id, titulo: c.titulo, n: 0, primero: c.antes, ultimo: c.despues }; v.n++; v.ultimo = c.despues; porPub.set(c.id, v); }
  const persegidas = [...porPub.values()].filter(v => v.n >= 3).sort((a, b) => b.n - a.n);
  const bloqueos = suma('bloqueos_ml');
  const errores = suma('errores');
  // Cuenta en la que Mercado Libre rechazó todas las lecturas de competencia: no hay dato para ganar.
  const ciego = bloqueos > 0 && acum.corridas.every(c => !Number(c.compiten));
  const perdiendo = acum.foto?.perdiendo ?? [];
  const porCausa = {};
  for (const p of perdiendo) porCausa[p.causa ?? 'otro'] = (porCausa[p.causa ?? 'otro'] ?? 0) + 1;
  const ocultas = perdiendo.filter(p => p.contra_demanda);
  const frenadas = perdiendo.filter(p => /^sin_tocar|^mantener_(umbral|piso)/.test(p.accion ?? ''));
  const decidir = [];
  if (frenadas.length) decidir.push(`${frenadas.length} libros pierden la ficha y el sistema NO los baja porque para ganar tendría que bajar más del 50 % o quedar por debajo de $ 500. Si querés ganar alguno igual, decime cuál.`);
  if (ocultas.length) decidir.push(`${ocultas.length} libros están ocultos detrás de vendedores que tardan días: conviene armar una publicación fuera de catálogo (llega otro mail con la lista).`);
  if (errores) decidir.push(`Hubo ${errores} errores hoy: ninguno dejó un precio equivocado, pero conviene revisarlos.`);
  if (persegidas.length) decidir.push(`${persegidas.length} libros se movieron 3 veces o más hoy: un rival los está persiguiendo. Hoy el sistema sigue persiguiendo (decisión tuya del 12/11).`);

  const L = [];
  L.push(`REPORTE DEL DÍA · ${cuenta.nombre} · ${fecha}`, '');
  L.push('1. CÓMO ESTAMOS');
  if (!total && ciego) L.push('Sin dato: Mercado Libre no dejó ver la competencia de ninguna publicación, así que hoy el sistema no pudo comparar precios ni cambiar ninguno.', '');
  else {
    L.push(`Ganamos la ficha de catálogo en ${gana} de ${total} publicaciones (${pct ?? '—'} %).${pctAyer !== null ? ` Ayer: ${pctAyer} %.` : ''}`);
    L.push(`Perdemos ${pierde}. Compartimos el primer lugar en ${est.sharing_first_place ?? 0}.`, '');
  }
  L.push('2. QUÉ HIZO EL SISTEMA HOY');
  if (!cambios.length) L.push('No cambió ningún precio.');
  else {
    L.push(`Cambió ${cambios.length} precios en ${porPub.size} libros (${suma('bajadas') + suma('ajustadas')} bajas, ${suma('subidas') + suma('restauradas')} subidas). Los de mayor movimiento:`);
    for (const c of cambios.slice(0, 15)) L.push(`- ${c.titulo}: ${peso(c.antes)} → ${peso(c.despues)} (${VERBO[c.accion] ?? c.accion}, ${c.hora})`);
    if (cambios.length > 15) L.push(`… y ${cambios.length - 15} cambios más (están en el detalle del repositorio privado).`);
  }
  const aMano = Number(acum.corridas.at(-1)?.precio_a_mano) || 0;
  if (aMano) L.push(`${aMano} publicaciones tienen precio puesto a mano por vos: el sistema no las toca.`);
  L.push('');
  L.push('3. QUIÉN NOS PERSIGUE');
  if (!persegidas.length) L.push('Ningún libro se movió 3 veces o más hoy: no hay persecuciones.');
  else for (const v of persegidas.slice(0, 10)) L.push(`- ${v.titulo}: ${v.n} cambios hoy, de ${peso(v.primero)} a ${peso(v.ultimo)}.`);
  L.push('');
  L.push('4. LO QUE PERDEMOS Y POR QUÉ');
  if (!perdiendo.length) L.push('No perdemos ninguna ficha.');
  else {
    L.push(`Causas: ${Object.entries(porCausa).map(([k, v]) => `${v} porque ${PORQUE[k] ?? k}`).join('; ')}.`);
    for (const p of [...perdiendo].sort((a, b) => ((b.precio - (b.ganador ?? b.precio)) / b.precio) - ((a.precio - (a.ganador ?? a.precio)) / a.precio)).slice(0, 8))
      L.push(`- ${p.titulo}: nosotros ${peso(p.precio)}, el que gana ${peso(p.ganador)}${p.dias ? `, entrega en ${p.dias} días` : ''}.`);
  }
  L.push('');
  L.push('5. PARA DECIDIR VOS');
  if (!decidir.length) L.push('Nada. Todo en orden.'); else for (const d of decidir) L.push(`- ${d}`);
  L.push('');
  L.push('6. ¿HUBO PROBLEMAS?');
  L.push(errores ? `Sí: ${errores} errores (revisar). Los precios cambiados se verificaron en Mercado Libre: ${suma('verificadas')} de ${suma('verificadas') + suma('no_verificadas')}.` : `No. ${suma('verificadas')} de ${suma('verificadas') + suma('no_verificadas')} cambios verificados en Mercado Libre, 0 errores.`);
  if (bloqueos) L.push(`Mercado Libre no dejó ver la competencia de ${bloqueos.toLocaleString('es-UY')} consultas${ciego ? ' (todas las de esta cuenta)' : ''}. Lo rechaza Mercado Libre desde el 23/11; no es un error del sistema y no cambió ningún precio.`);
  L.push(`Corridas del día: ${acum.corridas.length}. Modo: ${acum.corridas.at(-1)?.modo === 'real' ? 'real' : 'prueba (no cambió nada)'}.`);
  const texto = L.join('\n');
  const escH = v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = '<div style="font-family:sans-serif;font-size:15px;line-height:1.5;max-width:680px">' + L.map(l => !l ? '' : /^\d\. [A-ZÁÉÍÓÚ ]+$/.test(l) ? `<h3 style="margin:18px 0 4px">${escH(l)}</h3>` : l.startsWith('REPORTE') ? `<h2>${escH(l)}</h2>` : l.startsWith('- ') ? `<div style="margin-left:14px">• ${escH(l.slice(2))}</div>` : `<div>${escH(l)}</div>`).join('') + '</div>';
  const asunto = !total && ciego ? `${cuenta.nombre}: sin dato de competencia (Mercado Libre no deja verla) · ${cambios.length} cambios de precio${errores ? ` · ${errores} errores` : ''}` : `${cuenta.nombre}: ganamos ${pct ?? '—'} % de las fichas · ${cambios.length} cambios de precio${errores ? ` · ${errores} errores` : ''}`;
  return { asunto, texto, html, datos: { gana, pierde, total, pct, cambios: cambios.length, persegidas: persegidas.length, ocultas: ocultas.length, errores, bloqueos } };
}

export async function enviarResumen({ cuenta, acum, resumen, ayer = null, fetcher = (...a) => globalThis.fetch(...a) }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { status: 'sin_credenciales' };
  const to = (process.env.PRECIO_GANADOR_EMAIL_TO || 'undiaes@gmail.com').split(',').map(x => x.trim()).filter(Boolean);
  const from = process.env.REPORT_EMAIL_FROM || 'Amado Libros <web@notificaciones.amadolibros.com>';
  const r = armarReporteDiario({ cuenta, acum, resumen, ayer });
  // M3a (26/11): un resumen por cuenta por día con registro propio. El 25/11 salieron dos porque la
  // corrida del Worker falló y la del cron no se salteó.
  if (!(await avisoUnico(`precio-ganador-resumen-${cuenta.clave}`, { fetcher }))) return { status: 'ya_enviado' };
  const { asunto } = r;
  const { texto, html } = formatoML({ app: 'GitHub Actions de amadolibros-web', proyecto: `Precio Ganador (${cuenta.nombre})`, cometido: 'Resumen diario de precios y competencia en Mercado Libre', texto: r.texto, html: r.html, desactivar: DESACTIVAR_PG });
  try {
    const res = await fetcher('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `precio-ganador-${cuenta.clave}-${fechaMontevideo()}` },
      body: JSON.stringify({ scheduled_at: nextInternalEmailAt(), from, to, subject: asunto, html, text: texto }),
      signal: AbortSignal.timeout(30000),
    });
    // Un resumen por cuenta por día: si el Worker y el cron de GitHub corren los dos a las 21:00, el segundo da 409.
    if (res.status === 409) return { status: 'ya_enviado' };
    return res.ok ? { status: 'enviado' } : { status: 'error', http: res.status };
  } catch { return { status: 'error_transporte' }; }
}

// Informe de la regla (sólo en prueba): qué haría la corrida, con rangos y ejemplos.
export function informeRegla(filas, { cuenta, maxCambios, reglas }) {
  const por = a => filas.filter(f => f.d.accion === a);
  const ej = (lista, extra = f => '') => lista.slice(0, 5).map(f => `- ${f.item.id} ${String(f.item.title ?? '').slice(0, 45).replace(/\|/g, '/')}: ${f.item.price}${f.comp?.ganador != null ? ` · ganador ${f.comp.ganador}` : ''}${f.d.precio != null ? ` · nuevo ${f.d.precio}` : ''}${extra(f)}`).join('\n') || '- ninguna';
  const rango = p => p < 1200 ? 'menos de 1.200' : p < 1500 ? '1.200 a 1.499' : p <= 1600 ? '1.500 a 1.600' : 'más de 1.600';
  const bajar = por('bajar'), ajustar = por('ajustar'), subir = por('subir'), restaurar = por('restaurar');
  const piso = por('saltear_piso'), inmediato = por('saltear_ganador_inmediato'), sinDato = por('saltear_ganador_sin_dato'), umbral = por('sin_tocar_umbral'), promo = filas.filter(f => /^saltear_promo/.test(f.d.accion));
  const cambios = bajar.length + ajustar.length + subir.length + restaurar.length;
  const rangos = {};
  for (const f of piso) rangos[rango(f.item.price)] = (rangos[rango(f.item.price)] ?? 0) + 1;
  const bajo1200 = filas.filter(f => f.comp?.compite && f.item.price < 1200);
  const enEstado = filas.filter(f => f.previo);
  const porEntrega = {};
  for (const f of enEstado) { const k = f.comp?.entrega_ganador ?? (f.comp?.compite ? 'sin consultar' : 'no compite'); porEntrega[k] = (porEntrega[k] ?? 0) + 1; }
  const l = [`# Informe de la regla · ${cuenta.nombre}`, '', `Regla: diferencia ${reglas.umbralInclusivo ? '<=' : '<'} ${reglas.umbral}, nuevo precio = ${Math.round((1 - (reglas.descuento || 0)) * 100)} % del ganador, piso ${cuenta.minimo ?? 'sin piso'}, ${cuenta.soloContraDemanda ? 'sólo contra ganadores a demanda' : 'contra cualquier ganador'}.`, '',
    '## Qué haría', '', '| Acción | Publicaciones |', '|---|---:|',
    `| Compiten sin ganar | ${filas.filter(f => f.comp?.compite).length} |`, `| Bajar | ${bajar.length} |`, `| Ajustar (ya bajadas, sigue al ganador) | ${ajustar.length} |`, `| Subir (ya bajadas, sigue ganando) | ${subir.length} |`, `| Volver al original | ${restaurar.length} |`,
    `| No tocar: diferencia por encima de ${reglas.umbral} | ${umbral.length} |`, `| No tocar: queda bajo el piso | ${piso.length} |`, `| No tocar: el ganador entrega de inmediato | ${inmediato.length} |`, `| No tocar: sin dato del plazo del ganador | ${sinDato.length} |`, `| Saltear: promoción | ${promo.length} |`,
    '', `**Cambios totales: ${cambios}** (freno: ${maxCambios}${cambios > maxCambios ? `; superado, propuesta maxCambios = ${Math.ceil(cambios * 1.2)}` : ''}).`, '',
    '## Bajo el piso, por precio actual', '', '| Precio actual | Publicaciones |', '|---|---:|', ...['menos de 1.200', '1.200 a 1.499', '1.500 a 1.600', 'más de 1.600'].map(k => `| ${k} | ${rangos[k] ?? 0} |`), '',
    `## Ya cuestan menos de 1.200 y compiten sin ganar: ${bajo1200.length} (no se tocan; Seba decide)`, '', ej(bajo1200), '',
    '## Ejemplos', '', '### Bajar', ej(bajar), '', '### Bajo el piso', ej(piso, f => ` · piso ${f.piso ?? ''}`), '', '### Ganador de entrega inmediata', ej(inmediato), '', '### Sin dato del plazo', ej(sinDato), '', '### Subir', ej(subir, f => ` · competidor a demanda en ${f.comp?.techo_de ?? '?'}`), '', '### Volver al original', ej(restaurar), '', '### Ajustar', ej(ajustar), '',
    `## Ya bajadas por el sistema (${enEstado.length}), según el ganador de hoy`, '', '| Ganador | Publicaciones |', '|---|---:|', ...Object.entries(porEntrega).map(([k, v]) => `| ${k} | ${v} |`), '',
    `De ellas, contra ganador de entrega inmediata: ${enEstado.filter(f => f.comp?.entrega_ganador === 'inmediato').length}; volverían al original ${enEstado.filter(f => f.comp?.entrega_ganador === 'inmediato' && f.d.accion === 'restaurar').length} y subirían ${enEstado.filter(f => f.comp?.entrega_ganador === 'inmediato' && f.d.accion === 'subir').length}.`];
  return l.join('\n') + '\n';
}

// Lista diaria para Gaby y Lola (adm@amadolibros.com.uy): publicaciones de catálogo que
// pierden contra un vendedor a demanda (más de 5 días). La idea es armar una publicación
// fuera de catálogo con entrega inmediata: el comprador apurado la elige aunque cueste más.
export function listaDemanda(filas) {
  return filas.filter(f => f.perdida?.contra_demanda).map(f => ({
    id: f.item.id, titulo: String(f.item.title ?? '').slice(0, 90), permalink: f.item.permalink ?? `https://articulo.mercadolibre.com.uy/${String(f.item.id).replace('MLU', 'MLU-')}`,
    precio: f.item.price, ganador: f.perdida.ganador_precio ?? f.comp?.ganador ?? null, dias: f.perdida.ganador_dias, competidores: f.perdida.competidores ?? null,
  })).sort((a, b) => (b.dias ?? 0) - (a.dias ?? 0));
}

export async function enviarListaDemanda({ cuenta, lista, franja = '', fetcher = (...a) => globalThis.fetch(...a) }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { status: 'sin_credenciales' };
  if (!lista.length) return { status: 'sin_casos' };
  const to = (process.env.LISTA_DEMANDA_EMAIL_TO || 'adm@amadolibros.com.uy,undiaes@gmail.com').split(',').map(s => s.trim()).filter(Boolean);
  const from = process.env.REPORT_EMAIL_FROM || 'Amado Libros <web@notificaciones.amadolibros.com>';
  const escH = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Una línea por libro, en el tono que pidió Seba (09/11/2026).
  const frase = x => x.ganador != null && x.ganador < x.precio
    ? `"${x.titulo}" queda oculta detrás de otra publicación de catálogo que está más barata ($ ${x.ganador}, la nuestra $ ${x.precio}) pero demora ${x.dias} días.`
    : `"${x.titulo}" queda oculta detrás de otra publicación de catálogo que demora ${x.dias} días (la nuestra $ ${x.precio}).`;
  const intro = 'Seba, estas publicaciones las tenemos para entrega inmediata, pero en la ficha de catálogo gana otro vendedor más barato que tarda días en entregar. Conviene armar una publicación fuera de catálogo que destaque la entrega inmediata.';
  const html = `<p>${escH(intro)}</p><ul style="font-family:sans-serif;font-size:14px">${lista.map(x => `<li style="margin-bottom:8px">${escH(frase(x))} <a href="${escH(x.permalink)}">Ver publicación</a></li>`).join('')}</ul>`;
  const texto0 = intro + '\n\n' + lista.map(x => `- ${frase(x)} ${x.permalink}`).join('\n');
  // M3a (26/11): una lista por día (antes hasta 4, una por franja).
  if (!(await avisoUnico(`lista-demanda-${cuenta.clave}`, { fetcher }))) return { status: 'ya_enviado' };
  const { texto, html: htmlF } = formatoML({ app: 'GitHub Actions de amadolibros-web', proyecto: 'Precio Ganador (Amado Libros)', cometido: 'Avisar qué libros con entrega inmediata quedan ocultos detrás de vendedores que demoran', texto: texto0, html, desactivar: DESACTIVAR_PG });
  try {
    const res = await fetcher('https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `lista-demanda-${cuenta.clave}-${fechaMontevideo()}-${franja}` },
      body: JSON.stringify({ scheduled_at: nextInternalEmailAt(), from, to, subject: `Seba, ${lista.length} ${lista.length === 1 ? 'libro queda oculto' : 'libros quedan ocultos'} detrás de vendedores que demoran días`, html: htmlF, text: texto }),
      signal: AbortSignal.timeout(30000),
    });
    return res.ok ? { status: 'enviado', casos: lista.length } : { status: 'error', http: res.status };
  } catch { return { status: 'error_transporte' }; }
}
