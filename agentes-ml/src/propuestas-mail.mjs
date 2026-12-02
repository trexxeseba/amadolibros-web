// Manda por mail la propuesta semanal que armó propuestas.mjs (un mail por semana).
//
//   node agentes-ml/src/propuestas-mail.mjs --entrada DIR/propuestas.json
import { readFileSync } from 'node:fs';
import { formatoML, avisoUnico } from '../../scripts/lib/mail-ml.mjs';

export function asunto(r) {
  const partes = [r.subir.length ? `${r.subir.length} para subir precio` : null, r.ads?.bajo.length ? `${r.ads.bajo.length} campañas que rinden poco` : null, r.reponer.length ? `${r.reponer.length} para reponer` : null].filter(Boolean);
  return `Propuesta semanal Mercado Libre ${r.fecha}: ${partes.length ? partes.join(', ') : 'nada urgente'}`;
}

async function main() {
  const args = process.argv.slice(2);
  const r = JSON.parse(readFileSync(args[args.indexOf('--entrada') + 1], 'utf8'));
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) { console.log('Sin RESEND_API_KEY: no se manda'); process.exit(1); }
  if (!(await avisoUnico(`propuestas-ml-${r.fecha}`))) { console.log('Ya se mandó la propuesta de esa fecha'); return; }
  const { texto, html } = formatoML({
    app: 'GitHub Actions de amadolibros-web', proyecto: 'Propuesta semanal del operador de Mercado Libre (Amado Libros)',
    cometido: 'Traer cada lunes propuestas con números para decidir: precios, anuncios y reposición. Nada se aplica sin respuesta',
    texto: r.texto,
    desactivar: ['Desactivar el workflow "ML propuesta semanal" en GitHub Actions, o cambiar PROPUESTAS_TO para mandarlo a otra casilla.'],
  });
  const to = (process.env.PROPUESTAS_TO || 'sebastian@amadolibros.com').split(',').map(s => s.trim()).filter(Boolean);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `propuestas-${r.fecha}` },
    body: JSON.stringify({ from: process.env.REPORT_EMAIL_FROM || 'Amado Libros <web@notificaciones.amadolibros.com>', to, subject: asunto(r), html, text: texto }),
    signal: AbortSignal.timeout(30000),
  });
  console.log(res.ok ? 'Mail enviado' : `Resend respondió ${res.status}`);
  if (!res.ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) main().catch(e => { console.error('propuestas-mail:', e?.message); process.exit(1); });
