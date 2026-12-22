#!/usr/bin/env node
/**
 * Correo para el equipo, por cada pedido buscado: quién vino, qué pidió, qué
 * le ofrecemos (con tienda, precio de origen y enlace) y cómo contestarle, con
 * el mensaje listo y el enlace para mandárselo por WhatsApp o correo.
 *
 * Solo lectura. A Claude nunca le llega el contacto: lo usa este correo
 * interno, que va directo al equipo. El repo es
 * público: el contenido no se imprime en el log; se escribe en
 * artifacts/buscador/ y lo manda por correo el workflow.
 *
 *   node scripts/ops/buscador-resultados.mjs   (CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { query } from '../reports/weekly/fetch-d1.mjs';
import { informe, respuesta } from '../../functions/_shared/buscador-informe.js';

const OUT = 'artifacts/buscador/resultados.md';

export function sqlResultados(ahora = new Date(), desde = null) {
  const limite = desde ? new Date(desde) : new Date(ahora.getTime() - 7 * 86400000);
  return `SELECT r.public_code, r.query, r.author_isbn, r.request_type, r.created_at AS pedido_at,
      c.contact_type, c.contact_value, c.contact_name,
      s.status, s.identified_json, s.options_json, s.model, s.created_at, s.sent_at, s.token
    FROM book_request_scouts s JOIN book_requests r ON r.id = s.request_id
    LEFT JOIN book_request_contacts c ON c.request_id = s.request_id
    WHERE s.created_at >= '${limite.toISOString()}'
    ORDER BY (s.sent_at IS NOT NULL), (s.status <> 'found'), s.created_at DESC`;
}

export { informe, respuesta };

async function main() {
  // BUSCADOR_DESDE: solo lo buscado desde ese momento (aviso después de cada corrida).
  const desde = process.env.BUSCADOR_DESDE || null;
  const rows = await query(sqlResultados(new Date(), desde));
  if (desde && !rows.length) { console.log('Sin búsquedas nuevas: no se manda correo.'); return; }
  await mkdir('artifacts/buscador', { recursive: true });
  await writeFile(OUT, informe(rows));
  console.log(`Informe armado: ${rows.length} búsquedas.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(error => {
    console.error('buscador-resultados:', error?.message?.startsWith('Command failed') ? 'falló el acceso a D1' : error?.message || 'error');
    process.exit(1);
  });
}
