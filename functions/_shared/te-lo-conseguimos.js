// "Te lo conseguimos": una página por cada libro que nos pidieron por la web,
// que el buscador automático identificó y para el que el equipo ya le mandó
// opciones a un cliente (book_request_scouts.sent_at). Esa revisión humana es
// el filtro: no se publica nada que nadie miró.
//
// Se muestran solo datos bibliográficos (título, autor, editorial, año,
// ISBN) y desde dónde lo traemos. Nunca el texto que escribió el cliente, la
// tienda de origen, su precio ni las fotos de los vendedores.
import { BASE } from './catalog.js';
import { pageShell, STEPS } from './te-lo-traemos.js';
import { slugify } from './slug.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';

export const CONSEGUIMOS_PATH = '/te-lo-conseguimos';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function parseJson(raw, fallback) {
  try { const value = JSON.parse(raw || ''); return value ?? fallback; } catch { return fallback; }
}

const clean = (value, max = 160) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * Agrupa las búsquedas revisadas por libro (ISBN, o título + autor). Solo
 * entran libros con título y autor identificados.
 */
export function conseguimosBooks(rows) {
  const byKey = new Map();
  for (const row of rows || []) {
    const found = parseJson(row.identified_json, {});
    const title = clean(found.title);
    const author = clean(found.author, 120);
    if (!title || !author) continue;
    const isbn = clean(found.isbn, 20).replace(/[^\dXx]/g, '');
    const key = isbn || `${slugify(title)}|${slugify(author)}`;
    const options = parseJson(row.options_json, []);
    const origins = [...new Set((Array.isArray(options) ? options : []).map(o => clean(o?.origin, 40)).filter(Boolean))];
    const current = byKey.get(key);
    if (current) {
      current.requests += 1;
      for (const origin of origins) if (!current.origins.includes(origin)) current.origins.push(origin);
      continue;
    }
    byKey.set(key, {
      slug: slugify(`${title} ${author}`),
      title, author, isbn,
      publisher: clean(found.publisher, 80), year: clean(found.year, 12),
      origins, requests: 1, last: String(row.sent_at || row.created_at || ''),
    });
  }
  // Dos libros distintos con el mismo slug: el segundo lleva el ISBN al final.
  const seen = new Set();
  const books = [...byKey.values()].sort((a, b) => (b.requests - a.requests) || b.last.localeCompare(a.last));
  for (const book of books) {
    if (seen.has(book.slug) && book.isbn) book.slug = `${book.slug}-${book.isbn.toLowerCase()}`;
    seen.add(book.slug);
  }
  return books.filter((book, index) => books.findIndex(b => b.slug === book.slug) === index);
}

export const conseguimosPath = book => `${CONSEGUIMOS_PATH}/${book.slug}`;

function originText(origins) {
  if (origins.some(origin => /espa/i.test(origin))) return 'Lo traemos de España en 12 a 18 días.';
  if (origins.length) return `Lo traemos desde ${origins.join(' o ')}. Te confirmamos el plazo.`;
  return 'Te confirmamos desde dónde viene y el plazo.';
}

function waFor(book, canonical) {
  return buildWhatsAppMessage({
    motive: 'Libro por encargo',
    book: `${book.title}, de ${book.author}`,
    page: canonical,
    closing: '¿Me pasan opciones y el precio? Gracias.',
  });
}

export function renderConseguimosBook(book) {
  const canonical = `${BASE}${conseguimosPath(book)}`;
  const waMessage = waFor(book, canonical);
  const facts = [
    ['Autor', book.author], ['Editorial', book.publisher], ['Año', book.year], ['ISBN', book.isbn],
  ].filter(([, value]) => value);
  const requestHref = `/pedir-libro/?tipo=exacto&q=${encodeURIComponent(`${book.title} - ${book.author}`)}`;
  const body = `<nav class="tlt-crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › <a href="${CONSEGUIMOS_PATH}">Te lo conseguimos</a> › ${escapeHtml(book.title)}</nav>
  <div class="tlt-layout tlt-layout-hub">
    <main class="tlt-main">
      <header class="tlt-hero">
        <p class="tlt-eyebrow">Te lo conseguimos</p>
        <h1>${escapeHtml(book.title)}, de ${escapeHtml(book.author)}</h1>
        <p class="tlt-lead">No lo tenemos en la librería, pero ya lo encontramos afuera. ${escapeHtml(originText(book.origins))} Te mandamos fotos de cada ejemplar y el precio final en pesos, sin compromiso.</p>
        <div class="tlt-hero-actions">
          <a class="tlt-btn tlt-btn-wa" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Pedir opciones por WhatsApp</a>
          <a class="tlt-btn tlt-btn-ghost" href="${escapeHtml(requestHref)}">Pedirlo desde la web</a>
        </div>
      </header>
      <section class="tlt-card" aria-labelledby="tlc-datos">
        <h2 id="tlc-datos">Datos del libro</h2>
        <dl class="tlc-facts">${facts.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
      </section>
      <section class="tlt-card" aria-labelledby="tlc-pasos">
        <h2 id="tlc-pasos">Cómo funciona</h2>
        <ol class="tlt-steps">${STEPS.map(([name, text]) => `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></li>`).join('')}</ol>
      </section>
    </main>
  </div>
  <style>.tlc-facts{display:grid;gap:.5rem;margin-top:.6rem}.tlc-facts div{display:grid;grid-template-columns:7rem 1fr;gap:.5rem}.tlc-facts dt{font-weight:700;color:#6b6157}</style>`;
  const jsonLd = [{
    '@context': 'https://schema.org', '@type': 'Book', name: book.title,
    author: { '@type': 'Person', name: book.author },
    ...(book.isbn ? { isbn: book.isbn } : {}), ...(book.publisher ? { publisher: { '@type': 'Organization', name: book.publisher } } : {}),
    url: canonical,
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` },
      { '@type': 'ListItem', position: 2, name: 'Te lo conseguimos', item: `${BASE}${CONSEGUIMOS_PATH}` },
      { '@type': 'ListItem', position: 3, name: book.title, item: canonical },
    ],
  }];
  return pageShell({
    title: `${book.title}, de ${book.author}: te lo conseguimos en Uruguay`,
    description: `${book.title} de ${book.author}: no está en stock en Uruguay y Amado Libros lo trae por encargo. ${originText(book.origins)} Consultá por WhatsApp al 099 841 325.`,
    canonical, jsonLd, body, waMessage,
  });
}

export function renderConseguimosHub(books) {
  const canonical = `${BASE}${CONSEGUIMOS_PATH}`;
  const waMessage = buildWhatsAppMessage({
    motive: 'Libro por encargo', page: canonical,
    closing: 'Busco un libro que no consigo en Uruguay. Les cuento cuál. Gracias.',
  });
  const cards = books.map(book => `<li><a class="tlt-hub-card" href="${escapeHtml(conseguimosPath(book))}">
          <strong>${escapeHtml(book.title)}</strong>
          <small>${escapeHtml(book.author)}${book.year ? ` · ${escapeHtml(book.year)}` : ''}</small>
          <em>Ver cómo lo traemos</em>
        </a></li>`).join('\n        ');
  const body = `<nav class="tlt-crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › Te lo conseguimos</nav>
  <div class="tlt-layout tlt-layout-hub">
    <main class="tlt-main">
      <header class="tlt-hero">
        <p class="tlt-eyebrow">Te lo conseguimos</p>
        <h1>Libros que nos pidieron y que ya sabemos dónde conseguir</h1>
        <p class="tlt-lead">Son libros que no están en la librería y que encontramos para otros lectores en España, Argentina y otros países. Si buscás alguno, te mandamos opciones con fotos y el precio final en pesos, sin compromiso.</p>
        <div class="tlt-hero-actions">
          <a class="tlt-btn tlt-btn-wa" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Pedir un libro por WhatsApp</a>
          <a class="tlt-btn tlt-btn-ghost" href="/te-lo-traemos">Ver Te lo traemos</a>
        </div>
      </header>
      <section class="tlt-card" aria-labelledby="tlc-lista">
        <h2 id="tlc-lista">Libros que te conseguimos</h2>
        ${books.length ? `<ul class="tlt-hub">\n        ${cards}\n        </ul>` : '<p>Muy pronto vas a ver acá los libros que más nos piden.</p>'}
      </section>
    </main>
  </div>`;
  return pageShell({
    title: 'Te lo conseguimos: libros que traemos por encargo a Uruguay',
    description: 'Libros que nos pidieron y que Amado Libros consigue por encargo desde España, Argentina y otros países. Pedí opciones con fotos por WhatsApp al 099 841 325.',
    canonical, body, waMessage,
  });
}
