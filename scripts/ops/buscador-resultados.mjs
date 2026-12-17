#!/usr/bin/env node
/**
 * Informe de lo que encontró el buscador de libros en el exterior en los
 * últimos 7 días: por pedido, el libro identificado, cada ejemplar con su
 * tienda, precio de origen y enlace, y el enlace a la página del cliente.
 *
 * Solo lectura. Nunca lee el nombre ni el contacto del cliente. El repo es
 * público: el contenido no se imprime en el log; se escribe en
 * artifacts/buscador/ y lo manda por correo el workflow.
 *
 *   node scripts/ops/buscador-resultados.mjs   (CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID)
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { query } from '../reports/weekly/fetch-d1.mjs';

const OUT = 'artifacts/buscador/resultados.md';
const ESTADOS = { found: 'Con opciones', not_found: 'Sin opciones', error: 'Falló la búsqueda' };

export function sqlResultados(ahora = new Date(), dias = 7) {
  const desde = new Date(ahora.getTime() - dias * 86400000).toISOString();
  return `SELECT r.public_code, r.query, r.author_isbn, r.request_type, r.created_at AS pedido_at,
      s.status, s.identified_json, s.options_json, s.model, s.created_at, s.sent_at, s.token
    FROM book_request_scouts s JOIN book_requests r ON r.id = s.request_id
    WHERE s.created_at >= '${desde}'
    ORDER BY s.created_at DESC`;
}

function json(text, fallback) {
  try { return JSON.parse(text || ''); } catch { return fallback; }
}

const limpio = value => String(value ?? '').replace(/[|\n\r]+/g, ' ').trim();

export function informe(rows, ahora = new Date()) {
  const cuenta = estado => rows.filter(r => r.status === estado).length;
  const pagadas = rows.filter(r => !String(r.model || '').startsWith('copia')).length;
  const lineas = [
    '# Buscador de libros en el exterior: resultados',
    '',
    `Últimos 7 días, al ${ahora.toISOString().slice(0, 16).replace('T', ' ')} UTC.`,
    '',
    `- Pedidos buscados: ${rows.length} (con Claude: ${pagadas}; copiados de búsquedas previas: ${rows.length - pagadas})`,
    `- Con opciones: ${cuenta('found')} · Sin opciones: ${cuenta('not_found')} · Fallaron: ${cuenta('error')}`,
    `- Ya mandados al cliente: ${rows.filter(r => r.sent_at).length}`,
    '',
  ];
  for (const r of rows) {
    const id = json(r.identified_json, {});
    const opciones = json(r.options_json, []);
    lineas.push(`## ${r.public_code} · ${limpio(r.query)}`, '');
    lineas.push(`- Pidió: ${limpio(r.query)}${r.author_isbn ? ` (${limpio(r.author_isbn)})` : ''} · tipo ${r.request_type}`);
    lineas.push(`- Resultado: ${ESTADOS[r.status] || r.status} · ${r.model || ''}${r.sent_at ? ' · ya mandado' : ''}`);
    const libro = [id.title, id.author, id.publisher, id.year, id.isbn].filter(Boolean).map(limpio).join(' · ');
    if (libro) lineas.push(`- Libro identificado: ${libro}`);
    if (r.status === 'found') lineas.push(`- Página del cliente: https://www.amadolibros.com/opciones/${r.token}`);
    lineas.push('');
    if (opciones.length) {
      lineas.push('| # | Edición | Estado | Origen | Tienda | Precio | Enlace |', '|---|---|---|---|---|---|---|');
      opciones.forEach((o, i) => {
        lineas.push(`| ${i + 1} | ${limpio([o.title, o.edition, o.binding].filter(Boolean).join(', '))} | ${limpio(o.condition)} | ${limpio(o.origin)} | ${limpio(o.source)} | ${limpio([o.source_price, o.currency].filter(Boolean).join(' '))} | ${o.source_url} |`);
      });
      lineas.push('');
    }
  }
  if (!rows.length) lineas.push('Todavía no hay búsquedas.');
  return lineas.join('\n');
}

async function main() {
  const rows = await query(sqlResultados());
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
