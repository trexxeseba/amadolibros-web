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
import { optionsLink, replyLink } from '../../functions/_shared/busquedas-web.js';

const OUT = 'artifacts/buscador/resultados.md';
const ESTADOS = { found: 'Con opciones', not_found: 'Sin opciones', error: 'Falló la búsqueda' };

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

function json(text, fallback) {
  try { return JSON.parse(text || ''); } catch { return fallback; }
}

const limpio = value => String(value ?? '').replace(/[|\n\r]+/g, ' ').trim();

/** Qué mandarle al cliente y el enlace para mandárselo (WhatsApp o correo). */
export function respuesta(r) {
  const pagina = `https://www.amadolibros.com/opciones/${r.token}`;
  if (r.status === 'found') {
    const link = optionsLink(r, pagina);
    const texto = link ? decodeURIComponent(link.url.split(/[?&](?:text|body)=/)[1] || '') : '';
    return { texto, url: link?.url || '', pagina };
  }
  const hola = r.contact_name ? `Hola ${r.contact_name}` : 'Hola';
  const texto = `${hola}, te escribimos de Amado Libros por tu búsqueda de "${r.query}" (código ${r.public_code}). Lo estamos buscando en librerías de España y Argentina; apenas aparezca un ejemplar te avisamos por acá.`;
  const link = replyLink(r);
  const url = link ? link.url.replace(/([?&](?:text|body)=).*$/, (_, k) => k + encodeURIComponent(texto)) : '';
  return { texto, url, pagina: '' };
}

function contacto(r) {
  if (!r.contact_value) return 'sin contacto';
  return `${r.contact_type === 'email' ? 'correo' : 'WhatsApp'} ${limpio(r.contact_value)}`;
}

export function informe(rows, ahora = new Date()) {
  const cuenta = estado => rows.filter(r => r.status === estado).length;
  const lineas = [
    '# Pedidos de libros: qué pidió cada cliente y qué le ofrecemos',
    '',
    `Al ${ahora.toISOString().slice(0, 16).replace('T', ' ')} UTC. Con opciones: ${cuenta('found')} · Sin opciones todavía: ${cuenta('not_found') + cuenta('error')} · Ya contestados: ${rows.filter(r => r.sent_at).length}`,
    '',
  ];
  for (const r of rows) {
    const quien = r.contact_name ? limpio(r.contact_name) : 'un cliente';
    const id = json(r.identified_json, {});
    const opciones = json(r.options_json, []);
    lineas.push(`## Vino ${quien} y pidió «${limpio(r.query)}»${r.sent_at ? ' (ya contestado)' : ''}`, '');
    lineas.push(`- Contacto: ${contacto(r)} · código ${r.public_code}${r.author_isbn ? ` · autor o ISBN: ${limpio(r.author_isbn)}` : ''}`);
    const libro = [id.title, id.author, id.publisher, id.year, id.isbn].filter(Boolean).map(limpio).join(' · ');
    if (libro) lineas.push(`- Es este libro: ${libro}`);
    if (opciones.length) {
      lineas.push('', '**Le ofrecemos esto** (tienda y precio son para nosotros; el cliente no los ve):', '');
      lineas.push('| # | Edición | Estado | Desde | Tienda | Precio | Enlace |', '|---|---|---|---|---|---|---|');
      opciones.forEach((o, i) => {
        lineas.push(`| ${i + 1} | ${limpio([o.title, o.edition, o.binding].filter(Boolean).join(', '))} | ${limpio(o.condition)} | ${limpio(o.origin)} | ${limpio(o.source)} | ${limpio([o.source_price, o.currency].filter(Boolean).join(' '))} | ${o.source_url} |`);
      });
    } else {
      lineas.push('- No se encontraron ejemplares a la venta por ahora.');
    }
    const resp = respuesta(r);
    lineas.push('', '**Cómo contestarle** (copiá este mensaje o tocá el enlace de abajo):', '', resp.texto, '');
    if (resp.pagina) lineas.push(`- Página que va a ver: ${resp.pagina}`);
    if (resp.url) lineas.push(`- Mandárselo con un toque: ${resp.url}`);
    lineas.push('');
  }
  if (!rows.length) lineas.push('Todavía no hay búsquedas.');
  return lineas.join('\n');
}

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
