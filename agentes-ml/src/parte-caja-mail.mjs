// Manda por mail el parte de caja que armó parte-caja.mjs (un mail por día, con el encabezado y el pie de
// las reglas de mails de Mercado Libre).
//
//   node agentes-ml/src/parte-caja-mail.mjs --entrada DIR/parte-caja.json
import { readFileSync } from 'node:fs';
import { formatoML, avisoUnico } from '../../scripts/lib/mail-ml.mjs';

const pesos = n => '$' + Math.round(n).toLocaleString('es-UY');

export function asunto(r) {
  const alertaAds = r.tope_ads && (r.tope_ads.alerta || r.tope_ads.campanas_en_rojo?.length) ? 'ALERTA publicidad. ' : '';
  const alertaPrecios = r.vigia?.alertas?.length || r.vigia?.corridas_con_error?.some(c => c.url) ? 'ALERTA precios. ' : '';
  const alerta = alertaPrecios + alertaAds;
  return `${alerta}Parte de caja Mercado Libre ${r.fecha}: ${pesos(r.dia.caja)} de caja, ${r.dia.unidades} libros`;
}

async function main() {
  const args = process.argv.slice(2);
  const r = JSON.parse(readFileSync(args[args.indexOf('--entrada') + 1], 'utf8'));
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) { console.log('Sin RESEND_API_KEY: no se manda'); process.exit(1); }
  if (!(await avisoUnico(`parte-caja-ml-${r.fecha}`))) { console.log('Ya se mandó el parte de ese día'); return; }
  const { texto, html } = formatoML({
    app: 'GitHub Actions de amadolibros-web', proyecto: 'Parte de caja de Mercado Libre (Amado Libros)',
    cometido: 'Contar cada mañana lo que se vendió ayer, la caja que entró y qué acción la trajo',
    texto: r.texto,
    desactivar: ['Desactivar el workflow "ML parte de caja" en GitHub Actions, o cambiar PARTE_CAJA_TO para mandarlo a otra casilla.'],
  });
  const to = (process.env.PARTE_CAJA_TO || 'sebastian@amadolibros.com').split(',').map(s => s.trim()).filter(Boolean);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `parte-caja-${r.fecha}` },
    body: JSON.stringify({ from: process.env.REPORT_EMAIL_FROM || 'Amado Libros <web@notificaciones.amadolibros.com>', to, subject: asunto(r), html, text: texto }),
    signal: AbortSignal.timeout(30000),
  });
  console.log(res.ok ? 'Mail enviado' : `Resend respondió ${res.status}`);
  if (!res.ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('parte-caja-mail:', e?.message); process.exit(1); });
