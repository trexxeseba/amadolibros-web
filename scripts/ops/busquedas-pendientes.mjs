#!/usr/bin/env node
/**
 * Aviso diario de búsquedas de libros sin responder, con el enlace a
 * /panel/busquedas, donde se responden y se marcan.
 *
 * Antes de avisar mira PEDIDOS en Airtable: la que ya se le respondió al cliente
 * queda marcada como respondida en D1 y no se cuenta. Si Airtable falla, no marca
 * nada y el correo lo dice.
 * El repo es público: nada de los pedidos se imprime en el log, solo cantidades.
 * Si no hay pendientes no manda correo.
 *
 *   node scripts/ops/busquedas-pendientes.mjs          (CLOUDFLARE_*, RESEND_API_KEY, AVISO_FROM, AVISO_TO)
 *   SOLO_MARCAR=1 cruza con Airtable y marca, sin mandar correo.
 *   AVISO_PRUEBA=1 manda un ejemplo con datos inventados, sin leer D1.
 */
import { pathToFileURL } from 'node:url';
import { query } from '../reports/weekly/fetch-d1.mjs';
import { DESDE, SELECT_REQUESTS, escape } from '../../functions/_shared/busquedas-web.js';
import { cruzar, leerPedidos, sqlRespondidas } from './busquedas-airtable.mjs';
import { deadlineLabel, responseDeadline } from '../../shared/book-request-deadline.js';

const PAGE = 'https://www.amadolibros.com/panel/busquedas';

export const SQL = `${SELECT_REQUESTS}
  WHERE r.status IN ('received','in_progress') AND r.created_at >= '${DESDE}'`;

const urgente = row => Number(/^URGENTE:/.test(row.details || ''));

/** El mismo cliente que mandó dos veces el mismo libro es un solo pedido. */
export function sinRepetidas(rows) {
  const vistas = new Set();
  return rows.filter(row => {
    if (!row.contact_value) return true;
    const key = `${row.contact_value}|${row.query}`.toLowerCase();
    return !vistas.has(key) && vistas.add(key);
  });
}

export function buildPendingEmail(rows, now = new Date(), { enAirtable = new Set(), aviso = '' } = {}) {
  const items = sinRepetidas(rows)
    // Primero lo que el cliente marcó como urgente.
    .sort((a, b) => urgente(b) - urgente(a) || responseDeadline(a.created_at) - responseDeadline(b.created_at))
    .map(row => ({ nota: enAirtable.has(row.id) ? ' · ya está en Airtable, falta pasarle la respuesta' : '', state: deadlineLabel(row.created_at, now), book: `${urgente(row) ? 'URGENTE · ' : ''}${row.query}`, who: row.contact_name || 'Sin nombre', code: row.public_code }));
  const overdue = items.filter(item => item.state.overdue).length;
  const subject = `Búsquedas sin responder: ${items.length}${overdue ? ` (${overdue} ${overdue === 1 ? 'vencida' : 'vencidas'})` : ''}`;
  const header = ['APP: GITHUB ACTIONS DE AMADOLIBROS-WEB', 'PROYECTO: BÚSQUEDAS DE LIBROS DE LA WEB',
    'COMETIDO: AVISAR CADA MAÑANA QUÉ PEDIDOS FALTA RESPONDER'];
  const footer = 'Cómo desactivarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, «Búsquedas sin responder», menú de los tres puntos, Disable workflow.';
  const text = [...header, '', subject, '',
    ...items.map(item => `${item.book} · ${item.who} · ${item.code} · ${item.state.text}${item.nota}`),
    ...(aviso ? ['', aviso] : []), '', `Responder y marcar: ${PAGE}`, '', footer].join('\n');
  const html = `<div style="font-family:Arial,sans-serif;color:#1F1B18;line-height:1.45;max-width:600px">
<p style="font-size:12px;font-weight:bold">${header.map(escape).join('<br>')}</p>
<h1 style="font-family:Georgia,serif;font-size:22px">${escape(subject)}</h1>
<ul style="padding-left:18px">${items.map(item => `<li style="margin-bottom:8px"><strong>${escape(item.book)}</strong> · ${escape(item.who)}<br><span style="color:${item.state.overdue ? '#B4442A' : '#5A524B'}">${escape(item.state.text + item.nota)}</span></li>`).join('')}</ul>${aviso ? `\n<p>${escape(aviso)}</p>` : ''}
<p><a href="${PAGE}" style="display:inline-block;padding:14px 22px;border-radius:8px;background:#B4442A;color:#fff;text-decoration:none;font-weight:bold">Abrir las búsquedas</a></p>
<p style="font-size:12px;color:#5A524B">${escape(footer)}</p></div>`;
  return { subject, text, html };
}

const EJEMPLO = [{
  public_code: 'PL-EJEMPLO', query: 'Libro de ejemplo',
  created_at: new Date(Date.now() - 30 * 3600000).toISOString(), contact_name: 'Cliente de ejemplo',
}];

async function main() {
  const prueba = process.env.AVISO_PRUEBA === '1';
  let rows = prueba ? EJEMPLO : await query(SQL);
  let enAirtable = new Set();
  let aviso = '';
  if (!prueba && rows.length) {
    try {
      const primera = Math.min(...rows.map(row => Date.parse(row.created_at)));
      const pedidos = await leerPedidos({ token: process.env.AIRTABLE_TOKEN, desde: new Date(primera - 3 * 86400000).toISOString().slice(0, 10) });
      const cruce = cruzar(rows, pedidos);
      enAirtable = cruce.enAirtable;
      if (cruce.respondidas.length) await query(sqlRespondidas(cruce.respondidas));
      rows = rows.filter(row => !cruce.respondidas.includes(row.id));
      console.log(`Marcadas como respondidas: ${cruce.respondidas.length}. En Airtable sin respuesta: ${enAirtable.size}. Pendientes: ${rows.length}.`);
    } catch (error) {
      console.error(`Cruce con Airtable: ${/^(Airtable HTTP|falta AIRTABLE)/.test(error?.message) ? error.message : 'falló'}`);
      if (process.env.SOLO_MARCAR === '1') { process.exitCode = 1; return; }
      aviso = 'Hoy no se pudo comparar con Airtable: puede haber búsquedas ya respondidas en esta lista.';
    }
  }
  if (process.env.SOLO_MARCAR === '1') return;
  if (!rows.length) { console.log('Sin búsquedas pendientes: no se manda correo.'); return; }
  const { RESEND_API_KEY, AVISO_FROM, AVISO_TO } = process.env;
  if (!RESEND_API_KEY || !AVISO_FROM || !AVISO_TO) throw new Error('Falta configuración de correo.');
  const mail = buildPendingEmail(rows, new Date(), { enAirtable, aviso });
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: AVISO_FROM, to: AVISO_TO.split(',').map(v => v.trim()).filter(Boolean), ...mail,
      ...(prueba ? { subject: `PRUEBA · ${mail.subject}` } : {}) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Resend HTTP ${response.status}`);
  console.log(`Aviso enviado con ${rows.length} pendientes.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  // El mensaje de error puede traer la salida de wrangler: solo se muestra el nombre.
  main().catch(error => { console.error('busquedas-pendientes:', error?.message?.startsWith('Command failed') ? 'falló la consulta a D1' : error?.message || 'error'); process.exit(1); });
}
