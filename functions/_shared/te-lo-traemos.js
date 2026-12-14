// "Te lo traemos": páginas por autor con ejemplares que hoy están a la venta
// en España y que Amado Libros trae por encargo. Cada página explica qué
// ediciones conviene buscar, muestra los ejemplares con foto y un botón de
// consulta por WhatsApp, y lleva al costado el índice con los demás autores.
//
// No figura precio: disponibilidad, precio final en pesos y plazo se
// confirman en cada consulta. Un autor con `ready: false` aparece en el
// índice y lleva al pedido de libro con su nombre ya escrito.
import { BASE } from './catalog.js';
import {
  BRAND,
  faviconHeadHtml,
  footerHtml,
  FOOTER_STYLES,
  waFloatHtml,
  WA_FLOAT_STYLES,
} from './brand.js';
import { siteHeaderHtml, SITE_HEADER_STYLES, SITE_HEADER_SCRIPT, SITE_FONTS_HEAD } from './site-header.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';

export const TRAEMOS_PATH = '/te-lo-traemos';
export const TRAEMOS_UPDATED = '2026-12-14';

const ONETTI_IMG = '/images/te-lo-traemos/onetti';

export const TRAEMOS_AUTHORS = Object.freeze([
  {
    slug: 'juan-carlos-onetti',
    name: 'Juan Carlos Onetti',
    short: 'Onetti',
    note: 'Montevideo, 1909 · Madrid, 1994',
    ready: true,
    h1: 'Libros de Juan Carlos Onetti: ediciones que te traemos de España',
    title: 'Libros de Juan Carlos Onetti en Uruguay: ediciones traídas de España',
    description: 'Ediciones de Juan Carlos Onetti que te traemos de España: La vida breve de 1950, El astillero, Juntacadáveres, cuentos y obras completas. Consultá por WhatsApp al 099 841 325.',
    lead: 'Onetti vivió en Madrid desde 1975 y recibió el Premio Cervantes en 1980, y por eso en España circulan ediciones suyas que en Uruguay cuesta encontrar. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de Onetti conviene buscar',
        paragraphs: [
          'Las primeras ediciones salieron en el Río de la Plata: La vida breve por Sudamericana en 1950, El astillero por la Compañía General Fabril Editora en 1961 y Juntacadáveres por Alfa, en Montevideo, en 1964. Son las piezas que busca quien colecciona.',
          'Las ediciones españolas son las que más aparecen y las mejor conservadas: Seix Barral, Bruguera, Círculo de Lectores y Alfaguara, además de la edición anotada de El astillero en Cátedra y las Obras completas de Galaxia Gutenberg.',
        ],
        list: [
          'Para leer: Seix Barral, Bruguera y Alfaguara, en bolsillo o tapa blanda.',
          'Para regalar: Círculo de Lectores en tapa dura y las ediciones del Premio Cervantes.',
          'Para estudiar: Cátedra, con introducción y notas, y las Obras completas.',
          'Para coleccionar: primeras ediciones de Sudamericana, Fabril y Alfa.',
        ],
      },
    ],
    editions: [
      ['la-vida-breve-1950', 'La vida breve', 'Sudamericana, 1950', 'Primera edición'],
      ['novelas-obras-completas', 'Novelas I (1939-1954)', 'Obras completas, tomo I. Galaxia Gutenberg', 'Tapa dura'],
      ['cuentos-completos-circulo', 'Cuentos completos', 'Círculo de Lectores, 1975', 'Tapa dura'],
      ['el-astillero-catedra', 'El astillero', 'Cátedra, Letras Hispánicas', 'Edición anotada'],
      ['juntacadaveres-premio-cervantes', 'Juntacadáveres', 'Colección Premio Cervantes', 'Tapa dura'],
      ['cuando-ya-no-importe', 'Cuando ya no importe', 'Círculo de Lectores', 'Tapa dura'],
      ['el-astillero-bruguera', 'El astillero', 'Club Bruguera, 1980', 'Tapa dura'],
      ['dejemos-hablar-al-viento', 'Dejemos hablar al viento', 'Seix Barral, Literatura Contemporánea', ''],
      ['cuentos-completos-alfaguara', 'Cuentos completos', 'Alfaguara', ''],
      ['tan-triste-como-ella', 'Tan triste como ella y otros cuentos', 'Grijalbo Mondadori', ''],
      ['cinco-novelas-cortas', 'Cinco novelas cortas', 'Monte Ávila', ''],
      ['la-muerte-y-la-nina', 'La muerte y la niña', 'Edición de bolsillo', ''],
    ].map(([id, title, edition, tag]) => ({ id, title, edition, tag, image: `${ONETTI_IMG}/${id}.webp` })),
    faqs: [
      ['¿Los ejemplares de la página están disponibles?', 'Son ejemplares que hoy están a la venta en España. Antes de pasarte el precio confirmamos que el tuyo siga disponible; si ya se vendió, te buscamos otro de la misma edición.'],
      ['¿Cuánto sale traer un libro de Onetti?', 'Depende de la edición y del estado. Te pasamos el precio final en pesos uruguayos, con el traslado incluido, antes de que reserves.'],
      ['¿Consiguen primeras ediciones de Onetti?', 'Sí, las buscamos por encargo. Te confirmamos editorial, año y estado del ejemplar con fotos.'],
      ['¿Puedo pedir un título que no está en la página?', 'Claro. Contanos el título y la edición que buscás y lo rastreamos en España y en otros países.'],
    ],
  },
  { slug: 'felisberto-hernandez', name: 'Felisberto Hernández', short: 'Felisberto', note: 'Nadie encendía las lámparas, Las Hortensias' },
  { slug: 'mario-benedetti', name: 'Mario Benedetti', short: 'Benedetti', note: 'Primeras ediciones y poesía' },
  { slug: 'horacio-quiroga', name: 'Horacio Quiroga', short: 'Quiroga', note: 'Losada y ediciones antiguas' },
  { slug: 'eduardo-galeano', name: 'Eduardo Galeano', short: 'Galeano', note: 'Las venas abiertas, Memoria del fuego' },
  { slug: 'mario-levrero', name: 'Mario Levrero', short: 'Levrero', note: 'Trilogía involuntaria, La novela luminosa' },
  { slug: 'jorge-luis-borges', name: 'Jorge Luis Borges', short: 'Borges', note: 'Primeras ediciones de Emecé' },
  { slug: 'julio-cortazar', name: 'Julio Cortázar', short: 'Cortázar', note: 'Rayuela y Sudamericana' },
  { slug: 'adolfo-bioy-casares', name: 'Adolfo Bioy Casares', short: 'Bioy Casares', note: 'Emecé y ediciones de colección' },
  { slug: 'ernesto-sabato', name: 'Ernesto Sabato', short: 'Sabato', note: 'Sobre héroes y tumbas, El túnel' },
  { slug: 'gabriel-garcia-marquez', name: 'Gabriel García Márquez', short: 'García Márquez', note: 'Cien años de soledad, primeras ediciones' },
  { slug: 'roberto-bolano', name: 'Roberto Bolaño', short: 'Bolaño', note: 'Anagrama, primeras ediciones' },
  { slug: 'mario-vargas-llosa', name: 'Mario Vargas Llosa', short: 'Vargas Llosa', note: 'Seix Barral, primeras ediciones' },
  { slug: 'pablo-neruda', name: 'Pablo Neruda', short: 'Neruda', note: 'Losada y obras completas' },
  { slug: 'juan-rulfo', name: 'Juan Rulfo', short: 'Rulfo', note: 'Pedro Páramo, El llano en llamas' },
].map(author => Object.freeze({ ready: false, ...author })));

// Stephen King ya tiene su guía propia: va en el índice con su enlace.
const KING_LINK = Object.freeze({ name: 'Stephen King', note: 'Colección Jet y La Torre Oscura', href: '/libros-stephen-king-uruguay' });

export function traemosAuthor(slug) {
  return TRAEMOS_AUTHORS.find(author => author.slug === slug && author.ready) || null;
}

export const traemosAuthorPath = author => `${TRAEMOS_PATH}/${author.slug}`;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const initials = name => name.split(' ').filter(word => /^[A-ZÁÉÍÓÚÑ]/.test(word)).map(word => word[0]).slice(0, 2).join('');

export function editionWhatsAppMessage(author, edition) {
  return buildWhatsAppMessage({
    motive: 'Ejemplar para traer de España',
    book: `${edition.title} (${edition.edition})`,
    author: author.name,
    page: `${BASE}${traemosAuthorPath(author)}`,
    closing: 'Me interesa este ejemplar. ¿Me confirman estado, precio y plazo? Gracias.',
  });
}

function authorWhatsAppMessage(author) {
  return buildWhatsAppMessage({
    motive: 'Libro para traer de España',
    author: author.name,
    page: `${BASE}${author.ready ? traemosAuthorPath(author) : TRAEMOS_PATH}`,
    closing: `Busco un libro de ${author.name}. Les cuento cuál. Gracias.`,
  });
}

/** Índice de autores: al costado en computadora, en fila deslizable en celular. */
export function traemosIndexHtml(currentSlug = '') {
  const rows = TRAEMOS_AUTHORS.map(author => {
    const current = author.slug === currentSlug;
    const href = author.ready ? traemosAuthorPath(author) : `/pedir-libro/?q=${encodeURIComponent(author.name)}`;
    const state = author.ready ? `${author.editions.length} ejemplares` : 'Por encargo';
    return `<li><a class="tlt-author${current ? ' is-current' : ''}" href="${escapeHtml(href)}"${current ? ' aria-current="page"' : ''}>
          <span class="tlt-mono" aria-hidden="true">${escapeHtml(initials(author.name))}</span>
          <span class="tlt-author-text"><strong>${escapeHtml(author.name)}</strong><small>${escapeHtml(state)}</small></span>
        </a></li>`;
  }).join('\n        ');
  return `<aside class="tlt-index" aria-labelledby="tlt-index-title">
      <h2 id="tlt-index-title">Autores que traemos</h2>
      <ul>
        ${rows}
        <li><a class="tlt-author" href="${KING_LINK.href}">
          <span class="tlt-mono" aria-hidden="true">SK</span>
          <span class="tlt-author-text"><strong>${KING_LINK.name}</strong><small>${KING_LINK.note}</small></span>
        </a></li>
      </ul>
      <a class="tlt-index-all" href="/pedir-libro/">¿Buscás otro autor? Pedilo acá</a>
    </aside>`;
}

function sectionHtml(section) {
  const paragraphs = (section.paragraphs || []).map(text => `<p>${escapeHtml(text)}</p>`).join('');
  const list = section.list ? `<ul class="tlt-list">${section.list.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : '';
  return `<section class="tlt-card"><h2>${escapeHtml(section.title)}</h2>${paragraphs}${list}</section>`;
}

function editionCardHtml(author, edition, index) {
  return `<li class="tlt-ed">
          <div class="tlt-ed-photo">
            <img src="${escapeHtml(edition.image)}" alt="Foto del ejemplar: ${escapeHtml(edition.title)}, ${escapeHtml(edition.edition)}" width="480" height="640" loading="${index < 4 ? 'eager' : 'lazy'}" decoding="async">
            ${edition.tag ? `<span class="tlt-ed-tag">${escapeHtml(edition.tag)}</span>` : ''}
          </div>
          <div class="tlt-ed-body">
            <h3>${escapeHtml(edition.title)}</h3>
            <p>${escapeHtml(edition.edition)}</p>
            <a href="${escapeHtml(whatsappHref(editionWhatsAppMessage(author, edition)))}" target="_blank" rel="noopener noreferrer">Consultar este ejemplar</a>
          </div>
        </li>`;
}

const STEPS = Object.freeze([
  ['Elegís', 'Tocá "Consultar" en el ejemplar que te gusta, o contanos qué título buscás.'],
  ['Confirmamos', 'Revisamos que siga disponible y te pasamos estado, precio final en pesos y plazo.'],
  ['Lo traemos', 'Si te sirve, lo reservás y nos ocupamos de la compra y del traslado.'],
  ['Lo recibís', 'Coordinamos la entrega en Montevideo o el envío a todo Uruguay.'],
]);

function schemas(author, canonical) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` },
        { '@type': 'ListItem', position: 2, name: 'Te lo traemos', item: `${BASE}${TRAEMOS_PATH}` },
        { '@type': 'ListItem', position: 3, name: author.name, item: canonical },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: author.faqs.map(([question, reply]) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: reply },
      })),
    },
  ];
}

function pageShell({ title, description, canonical, jsonLd = [], body, waMessage }) {
  const pageTitle = `${title} | ${BRAND.name}`;
  return `<!DOCTYPE html>
<html lang="es-UY">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="index,follow">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  ${faviconHeadHtml()}
  ${SITE_FONTS_HEAD}
  <meta property="og:type" content="article">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${BASE}/images/logo-amado.png">
  <meta property="og:locale" content="es_UY">
  ${jsonLd.map(schema => `<script type="application/ld+json">${safeJson(schema)}</script>`).join('\n  ')}
  <style>
    ${TRAEMOS_STYLES}
    ${SITE_HEADER_STYLES}
    ${FOOTER_STYLES}
    ${WA_FLOAT_STYLES}
  </style>
</head>
<body>
  ${siteHeaderHtml()}
  ${body}
  ${footerHtml(undefined, canonical)}
  ${waFloatHtml(waMessage, canonical)}
  ${SITE_HEADER_SCRIPT}
</body>
</html>`;
}

export function renderTraemosAuthorPage(author) {
  const canonical = `${BASE}${traemosAuthorPath(author)}`;
  const waMessage = authorWhatsAppMessage(author);
  const body = `<nav class="tlt-crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › <a href="${TRAEMOS_PATH}">Te lo traemos</a> › ${escapeHtml(author.name)}</nav>
  <div class="tlt-layout">
    ${traemosIndexHtml(author.slug)}
    <main class="tlt-main">
      <header class="tlt-hero">
        <p class="tlt-eyebrow">Te lo traemos de España</p>
        <h1>${escapeHtml(author.h1)}</h1>
        <p class="tlt-note">${escapeHtml(author.note)}</p>
        <p class="tlt-lead">${escapeHtml(author.lead)}</p>
        <div class="tlt-hero-actions">
          <a class="tlt-btn tlt-btn-wa" href="#ejemplares">Ver los ${author.editions.length} ejemplares</a>
          <a class="tlt-btn tlt-btn-ghost" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Pedir otro título</a>
        </div>
        <ul class="tlt-facts">
          <li><strong>${author.editions.length}</strong> ejemplares disponibles hoy</li>
          <li><strong>Precio final</strong> en pesos, antes de reservar</li>
          <li><strong>Entrega</strong> en todo Uruguay</li>
        </ul>
      </header>
      <section class="tlt-card" id="ejemplares" aria-labelledby="tlt-eds-title">
        <h2 id="tlt-eds-title">Ejemplares de ${escapeHtml(author.short)} que podemos traerte</h2>
        <p>Cada foto es del ejemplar real. Consultá por el que te guste o por cualquier otro que desees.</p>
        <ul class="tlt-eds">
        ${author.editions.map((edition, index) => editionCardHtml(author, edition, index)).join('\n        ')}
        </ul>
      </section>
      ${author.sections.map(sectionHtml).join('\n      ')}
      <section class="tlt-card" aria-labelledby="tlt-steps-title">
        <h2 id="tlt-steps-title">Cómo funciona</h2>
        <ol class="tlt-steps">
          ${STEPS.map(([name, text]) => `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></li>`).join('')}
        </ol>
      </section>
      <section class="tlt-card" aria-labelledby="tlt-faq-title">
        <h2 id="tlt-faq-title">Preguntas frecuentes</h2>
        <dl class="tlt-faq">${author.faqs.map(([question, reply]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(reply)}</dd>`).join('')}</dl>
      </section>
      <section class="tlt-cta">
        <h2>¿Buscás otra edición de ${escapeHtml(author.short)}?</h2>
        <p>Contanos el título, la editorial o mandanos una foto de la tapa, y la buscamos para vos.</p>
        <a class="tlt-btn tlt-btn-wa" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Escribinos por WhatsApp</a>
        <span>WhatsApp 099 841 325</span>
      </section>
    </main>
  </div>`;
  return pageShell({ title: author.title, description: author.description, canonical, jsonLd: schemas(author, canonical), body, waMessage });
}

export function renderTraemosHubPage() {
  const canonical = `${BASE}${TRAEMOS_PATH}`;
  const waMessage = buildWhatsAppMessage({
    motive: 'Libro para traer de España',
    page: canonical,
    closing: 'Busco un libro que no consigo en Uruguay. Les cuento cuál. Gracias.',
  });
  const cards = TRAEMOS_AUTHORS.map(author => {
    const href = author.ready ? traemosAuthorPath(author) : `/pedir-libro/?q=${encodeURIComponent(author.name)}`;
    return `<li><a class="tlt-hub-card" href="${escapeHtml(href)}">
          <span class="tlt-mono" aria-hidden="true">${escapeHtml(initials(author.name))}</span>
          <strong>${escapeHtml(author.name)}</strong>
          <small>${escapeHtml(author.ready ? `${author.editions.length} ejemplares con foto` : author.note)}</small>
          <em>${author.ready ? 'Ver ejemplares' : 'Pedir por encargo'}</em>
        </a></li>`;
  }).join('\n        ');
  const body = `<nav class="tlt-crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › Te lo traemos</nav>
  <div class="tlt-layout tlt-layout-hub">
    <main class="tlt-main">
      <header class="tlt-hero">
        <p class="tlt-eyebrow">Te lo traemos de España</p>
        <h1>Ediciones que en Uruguay cuesta encontrar, traídas para vos</h1>
        <p class="tlt-lead">Buscamos en España ejemplares de los autores más pedidos: primeras ediciones, tapas duras y colecciones que acá ya no circulan. Elegí un autor, mirá los ejemplares y consultá por el que te guste.</p>
        <div class="tlt-hero-actions">
          <a class="tlt-btn tlt-btn-wa" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Pedir un libro por WhatsApp</a>
        </div>
      </header>
      <section class="tlt-card" aria-labelledby="tlt-hub-title">
        <h2 id="tlt-hub-title">Autores que traemos</h2>
        <ul class="tlt-hub">
        ${cards}
        <li><a class="tlt-hub-card" href="${KING_LINK.href}">
          <span class="tlt-mono" aria-hidden="true">SK</span>
          <strong>${KING_LINK.name}</strong>
          <small>${KING_LINK.note}</small>
          <em>Ver ejemplares</em>
        </a></li>
        </ul>
      </section>
      <section class="tlt-card" aria-labelledby="tlt-steps-title">
        <h2 id="tlt-steps-title">Cómo funciona</h2>
        <ol class="tlt-steps">
          ${STEPS.map(([name, text]) => `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></li>`).join('')}
        </ol>
      </section>
    </main>
  </div>`;
  return pageShell({
    title: 'Te lo traemos de España: ediciones difíciles de conseguir en Uruguay',
    description: 'Ediciones de Onetti, Borges, Cortázar, Benedetti y otros autores que Amado Libros trae de España por encargo. Mirá los ejemplares y consultá por WhatsApp al 099 841 325.',
    canonical,
    body,
    waMessage,
  });
}

export const TRAEMOS_STYLES = `
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Inter,system-ui,-apple-system,sans-serif;background:#f8f5ef;color:#18120e;line-height:1.6}
    a{color:inherit}
    .tlt-crumbs{max-width:1180px;margin:0 auto;padding:1rem;font-size:.82rem;color:#6b6157}
    .tlt-crumbs a{color:#8f493b;text-decoration:underline;text-underline-offset:.18em}
    .tlt-layout{max-width:1180px;margin:0 auto;padding:0 1rem 3rem;display:grid;gap:1rem}
    .tlt-main{min-width:0;display:grid;gap:1rem;align-content:start}
    .tlt-index{background:#fff;border:1px solid #e2dbd0;border-radius:1rem;padding:1rem 0 1rem 1rem;min-width:0}
    .tlt-index h2{font-family:Georgia,"Times New Roman",serif;font-size:1.05rem;margin-bottom:.6rem;padding-right:1rem}
    .tlt-index ul{list-style:none;display:flex;gap:.5rem;overflow-x:auto;padding:0 1rem .4rem 0;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
    .tlt-index li{flex:0 0 auto;scroll-snap-align:start}
    .tlt-author{display:flex;align-items:center;gap:.55rem;min-height:48px;padding:.4rem .75rem .4rem .4rem;border:1px solid #e2dbd0;border-radius:999px;text-decoration:none;background:#fbf9f5}
    .tlt-author:hover{border-color:#8f493b}
    .tlt-author.is-current{background:#18120e;color:#fff;border-color:#18120e}
    .tlt-mono{display:grid;place-items:center;flex:0 0 auto;width:36px;height:36px;border-radius:50%;background:#efe7db;color:#8f493b;font-family:Georgia,"Times New Roman",serif;font-weight:700;font-size:.82rem;letter-spacing:.02em}
    .is-current .tlt-mono{background:#c9a36a;color:#18120e}
    .tlt-author-text{display:grid;line-height:1.2}
    .tlt-author-text strong{font-size:.86rem;white-space:nowrap}
    .tlt-author-text small{font-size:.72rem;color:#6b6157;white-space:nowrap}
    .is-current .tlt-author-text small{color:#e2dbd0}
    .tlt-index-all{display:none}
    .tlt-hero{background:#18120e;color:#fff;border-radius:1rem;padding:clamp(1.3rem,4vw,2.4rem)}
    .tlt-eyebrow{font-size:.74rem;letter-spacing:.14em;text-transform:uppercase;color:#c9a36a;font-weight:700;margin-bottom:.6rem}
    .tlt-hero h1{font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.7rem,4.6vw,2.6rem);line-height:1.12}
    .tlt-note{color:#c9a36a;font-size:.9rem;margin-top:.5rem}
    .tlt-lead{color:#efe7db;font-size:1.04rem;margin-top:.8rem;max-width:62ch}
    .tlt-hero-actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.2rem}
    .tlt-btn{display:inline-flex;min-height:48px;align-items:center;justify-content:center;padding:.7rem 1.2rem;border-radius:.7rem;font-weight:800;text-decoration:none;font-size:.95rem}
    .tlt-btn-wa{background:#25d366;color:#0b2e17}
    .tlt-btn-ghost{border:1px solid #6b6157;color:#fff}
    .tlt-facts{list-style:none;display:grid;gap:.5rem;margin-top:1.4rem;padding-top:1.1rem;border-top:1px solid #3a302a;font-size:.86rem;color:#e2dbd0}
    .tlt-facts strong{color:#fff}
    .tlt-card{background:#fff;border:1px solid #e2dbd0;border-radius:1rem;padding:clamp(1.1rem,3vw,1.75rem)}
    .tlt-card h2,.tlt-cta h2{font-family:Georgia,"Times New Roman",serif;font-size:1.35rem;line-height:1.25;margin-bottom:.5rem}
    .tlt-card p+p{margin-top:.7rem}
    .tlt-list{margin-top:.8rem;padding-left:1.2rem;display:grid;gap:.35rem}
    .tlt-eds{list-style:none;margin-top:1rem;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem}
    .tlt-ed{display:flex;flex-direction:column;border:1px solid #e2dbd0;border-radius:.8rem;overflow:hidden;background:#fff;transition:box-shadow .2s,transform .2s}
    .tlt-ed:hover{box-shadow:0 10px 24px rgba(24,18,14,.12);transform:translateY(-2px)}
    .tlt-ed-photo{position:relative;background:#eee7de}
    .tlt-ed-photo img{display:block;width:100%;height:auto;aspect-ratio:3/4;object-fit:cover}
    .tlt-ed-tag{position:absolute;left:.5rem;top:.5rem;background:#18120e;color:#fff;font-size:.68rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:.25rem .5rem;border-radius:.35rem}
    .tlt-ed-body{padding:.7rem;display:flex;flex-direction:column;gap:.2rem;flex:1}
    .tlt-ed h3{font-family:Georgia,"Times New Roman",serif;font-size:.98rem;line-height:1.25}
    .tlt-ed p{font-size:.8rem;color:#6b6157}
    .tlt-ed a{display:inline-flex;justify-content:center;min-height:44px;align-items:center;margin-top:auto;padding:.45rem .6rem;border-radius:.6rem;background:#25d366;color:#0b2e17;text-decoration:none;font-weight:800;font-size:.84rem;text-align:center}
    .tlt-ed p+a{margin-top:.6rem}
    .tlt-steps{list-style:none;counter-reset:paso;display:grid;gap:.8rem;margin-top:.8rem}
    .tlt-steps li{counter-increment:paso;display:grid;grid-template-columns:auto 1fr;column-gap:.8rem;align-items:start}
    .tlt-steps li::before{content:counter(paso);grid-row:span 2;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#18120e;color:#fff;font-weight:800;font-size:.9rem}
    .tlt-steps strong{font-size:1rem}
    .tlt-steps span{color:#50463e;font-size:.92rem}
    .tlt-faq dt{font-weight:800;margin-top:.9rem}
    .tlt-faq dd{color:#3f362f;margin-top:.2rem}
    .tlt-cta{background:#efe7db;border-radius:1rem;padding:clamp(1.3rem,4vw,2rem);display:grid;gap:.6rem;justify-items:start}
    .tlt-cta span{font-size:.86rem;color:#50463e}
    .tlt-hub{list-style:none;margin-top:1rem;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem}
    .tlt-hub-card{display:grid;gap:.25rem;height:100%;padding:1rem;border:1px solid #e2dbd0;border-radius:.8rem;text-decoration:none;background:#fbf9f5;transition:border-color .2s}
    .tlt-hub-card:hover{border-color:#8f493b}
    .tlt-hub-card strong{font-family:Georgia,"Times New Roman",serif;font-size:1.02rem;line-height:1.2;margin-top:.4rem}
    .tlt-hub-card small{color:#6b6157;font-size:.78rem}
    .tlt-hub-card em{font-style:normal;font-weight:800;font-size:.82rem;color:#8f493b;margin-top:.3rem}
    @media(min-width:640px){
      .tlt-eds{grid-template-columns:repeat(3,minmax(0,1fr))}
      .tlt-hub{grid-template-columns:repeat(4,minmax(0,1fr))}
      .tlt-facts{grid-template-columns:repeat(3,1fr)}
      .tlt-steps{grid-template-columns:repeat(2,1fr)}
    }
    @media(min-width:980px){
      .tlt-layout{grid-template-columns:270px minmax(0,1fr);align-items:start;gap:1.25rem}
      .tlt-layout-hub{grid-template-columns:minmax(0,1fr)}
      .tlt-index{position:sticky;top:9.5rem;padding:1.1rem;max-height:calc(100vh - 10.5rem);overflow-y:auto}
      .tlt-index ul{flex-direction:column;gap:.15rem;overflow:visible;padding:0}
      .tlt-author{border:0;border-radius:.6rem;background:transparent;padding:.4rem .5rem}
      .tlt-author:hover{background:#f5f0ea}
      .tlt-author.is-current{background:#18120e}
      .tlt-author-text strong,.tlt-author-text small{white-space:normal}
      .tlt-index-all{display:block;margin-top:.8rem;padding-top:.8rem;border-top:1px solid #e2dbd0;font-size:.84rem;font-weight:700;color:#8f493b}
      .tlt-steps{grid-template-columns:repeat(4,1fr)}
      .tlt-steps li{grid-template-columns:1fr;row-gap:.4rem}
      .tlt-steps li::before{grid-row:auto}
    }
    @media(prefers-reduced-motion:reduce){.tlt-ed{transition:none}.tlt-ed:hover{transform:none}}`;
