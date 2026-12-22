/**
 * functions/_shared/buscador-informe.js
 *
 * Correo para el equipo, por cada pedido buscado afuera: quién vino, qué
 * pidió, qué le ofrecemos (tienda, precio de origen y enlace, que el cliente no
 * ve) y cómo contestarle, con el mensaje listo y el enlace de WhatsApp o
 * correo. Lo usan el informe de GitHub Actions y la búsqueda en vivo.
 */
import { optionsLink, replyLink } from './busquedas-web.js';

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
  const texto = `${hola}, te escribimos de Amado Libros por tu búsqueda de "${r.query}" (código ${r.public_code}). Lo estamos buscando en librerías del exterior; apenas aparezca un ejemplar te avisamos por acá.`;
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

