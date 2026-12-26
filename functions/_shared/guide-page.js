// Render de las guías de seo-guides.js: respuesta directa arriba, detalle,
// libros en stock del catálogo y preguntas frecuentes marcadas como FAQPage.
import { BASE, fetchCatalog } from './catalog.js';
import {
  BRAND,
  faviconHeadHtml,
  footerHtml,
  FOOTER_STYLES,
  waFloatHtml,
  WA_FLOAT_STYLES,
} from './brand.js';
import { siteHeaderHtml, SITE_HEADER_STYLES, SITE_HEADER_SCRIPT, SITE_FONTS_HEAD } from './site-header.js';
import { slugify } from './slug.js';
import { promoAwareCacheControl } from './web-promo.js';
import { bookCoverUrl, CARD_IMAGE_SIZES, responsiveImage } from './cloudflare-images.js';
import { guideById, SEO_GUIDES } from './seo-guides.js';
import { dedupeCatalogResults } from './catalog-dedupe.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';
import { displayBookTitle } from '../../shared/book-editorial-identity.js';

export const GUIDE_BOOK_LIMIT = 12;

// Textos fijos de la plantilla. Una guía con `lang: 'en'` se sirve en inglés
// para quien busca en ese idioma; la cabecera y el pie siguen en español.
const TEXTS = Object.freeze({
  es: Object.freeze({
    htmlLang: 'es-UY', ogLocale: 'es_UY', dateLocale: 'es-UY', home: 'Inicio', crumbs: 'Migas de pan',
    inStock: 'En stock', coverOf: 'Portada de', orderBook: 'Pedir un libro', byTopic: 'Buscar por tema',
    faq: 'Preguntas frecuentes', more: 'Más ayuda para encontrar tu libro',
    outOfPrint: 'Libros agotados e importados', shipping: 'Envíos y retiro', about: 'Quiénes somos',
    reviewed: (time) => `Contenido revisado el ${time} por el equipo de Amado Libros.`,
    catalogLink: Object.freeze({ href: '/catalogo', label: 'Ver el catálogo', allLabel: 'Ver todo el catálogo' }),
  }),
  en: Object.freeze({
    htmlLang: 'en', ogLocale: 'en_US', dateLocale: 'en-GB', home: 'Home', crumbs: 'Breadcrumb',
    inStock: 'In stock', coverOf: 'Cover of', orderBook: 'Request a book', byTopic: 'Browse by subject',
    faq: 'Frequently asked questions', more: 'More help finding your book',
    outOfPrint: 'Out-of-print and imported books', shipping: 'Shipping and pickup', about: 'About us',
    reviewed: (time) => `Content reviewed on ${time} by the Amado Libros team.`,
    catalogLink: Object.freeze({ href: '/catalogo', label: 'Browse the catalogue', allLabel: 'See the full catalogue' }),
  }),
});

const guideTexts = guide => TEXTS[guide?.lang] || TEXTS.es;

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

function fallbackCover(item) {
  const source = Array.isArray(item?.pictures) && item.pictures[0] ? item.pictures[0] : item?.thumbnail || '';
  return String(source).replace('http://', 'https://');
}

/**
 * Libros en stock que cumplen el criterio de la guía, contados igual que la
 * pestaña "Disponibles ahora" del catálogo: publicación activa con stock y la
 * misma deduplicación por ISBN (o título y autor). Así la cifra que anuncia la
 * guía coincide con los libros que el comprador encuentra al tocar el enlace.
 */
export function guideStockBooks(items, guide) {
  if (!Array.isArray(items) || !guide) return [];
  const seen = new Set();
  const inStock = items.filter(item => {
    if (!item?.id || !item?.title || item.status !== 'active') return false;
    if ((Number(item.available_quantity) || 0) <= 0) return false;
    if (seen.has(item.id) || !guide.selectBooks(item)) return false;
    seen.add(item.id);
    return true;
  });
  return dedupeCatalogResults(inStock);
}

/** Libros para mostrar en la guía: los del conteo que además tienen precio. */
export function selectGuideBooks(items, guide) {
  return guideStockBooks(items, guide).filter(item => Number(item.price) > 0);
}

/** Los mejor ubicados de la vitrina primero; el resto, en el orden del catálogo. */
export function featuredGuideBooks(books, limit = GUIDE_BOOK_LIMIT) {
  const rank = item => (Number.isFinite(Number(item.showcase_rank)) && item.showcase_rank != null
    ? Number(item.showcase_rank)
    : Number.MAX_SAFE_INTEGER);
  return [...books].sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

/**
 * Puntos con rótulo en negrita: [['Precio', 'texto'], …].
 */
function itemsHtml(section) {
  if (!section.items) return '';
  const tag = section.ordered ? 'ol' : 'ul';
  return `<${tag}>${section.items.map(([label, text]) => `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(text)}</li>`).join('')}</${tag}>`;
}

/** Comparación de dos opciones. En el celular cada fila se apila con su rótulo. */
function compareHtml(section) {
  if (!section.compare) return '';
  const { columns, rows } = section.compare;
  return `<table class="guide-compare">
      <thead><tr><td></td>${columns.map(name => `<th scope="col">${escapeHtml(name)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(([label, ...cells]) => `<tr><th scope="row">${escapeHtml(label)}</th>${cells.map((text, index) => `<td data-label="${escapeHtml(columns[index])}">${escapeHtml(text)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table>`;
}

function sectionHtml(section, ctaHtml = '') {
  const paragraphs = (section.paragraphs || []).map(text => `<p>${escapeHtml(text)}</p>`).join('');
  const list = section.list ? `<ul>${section.list.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : '';
  const steps = section.steps ? `<ol>${section.steps.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ol>` : '';
  const after = section.after ? `<p class="guide-after">${escapeHtml(section.after)}</p>` : '';
  return `<section class="guide-section"><h2>${escapeHtml(section.title)}</h2>${paragraphs}${list}${steps}${itemsHtml(section)}${compareHtml(section)}${after}${section.cta ? ctaHtml : ''}</section>`;
}

function bookCardHtml(item, useCloudflareImages, texts = TEXTS.es) {
  const href = `/libro/${encodeURIComponent(item.id)}/${slugify(item.title)}`;
  const image = responsiveImage(useCloudflareImages ? bookCoverUrl(item.id) : fallbackCover(item), {
    widths: [240, 360, 480],
    defaultWidth: 360,
    sizes: CARD_IMAGE_SIZES,
  });
  const responsiveAttrs = image.srcset
    ? ` srcset="${escapeHtml(image.srcset)}" sizes="${escapeHtml(image.sizes)}"`
    : '';
  const price = Number(item.price).toLocaleString('es-UY');
  return `<article class="guide-book">
      <a class="guide-book-cover" href="${escapeHtml(href)}">${image.src ? `<img src="${escapeHtml(image.src)}"${responsiveAttrs} alt="${texts.coverOf} ${escapeHtml(item.title)}" loading="lazy" decoding="async" width="180" height="270">` : ''}</a>
      <div class="guide-book-body">
        <h3><a href="${escapeHtml(href)}">${escapeHtml(displayBookTitle(item))}</a></h3>
        ${item.author ? `<p class="guide-book-author">${escapeHtml(item.author)}</p>` : ''}
        <p class="guide-book-price">$${escapeHtml(price)} UYU · ${texts.inStock}</p>
      </div>
    </article>`;
}

export function guideWhatsAppMessage(guide) {
  return buildWhatsAppMessage({
    ...(guide.whatsapp.greeting ? { greeting: guide.whatsapp.greeting } : {}),
    motive: guide.whatsapp.motive,
    page: `${BASE}${guide.path}`,
    closing: guide.whatsapp.closing,
  });
}

export function guideSchemas(guide, featured) {
  const canonical = `${BASE}${guide.path}`;
  const schemas = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${canonical}#webpage`,
      'url': canonical,
      'name': guide.h1,
      'description': guide.description,
      'dateModified': guide.updated,
      'inLanguage': guideTexts(guide).htmlLang,
      'isPartOf': { '@id': `${BASE}/#website` },
      'publisher': { '@id': `${BASE}/#bookstore` },
      'reviewedBy': { '@id': `${BASE}/#bookstore` },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${canonical}#faq`,
      'mainEntity': guide.faqs.map(([question, reply]) => ({
        '@type': 'Question',
        'name': question,
        'acceptedAnswer': { '@type': 'Answer', 'text': reply },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      'itemListElement': [
        { '@type': 'ListItem', 'position': 1, 'name': guideTexts(guide).home, 'item': `${BASE}/` },
        { '@type': 'ListItem', 'position': 2, 'name': guide.label },
      ],
    },
  ];
  if (featured.length) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      'name': guide.booksTitle,
      'numberOfItems': featured.length,
      'itemListElement': featured.map((item, index) => ({
        '@type': 'ListItem',
        'position': index + 1,
        'url': `${BASE}/libro/${item.id}/${slugify(item.title)}`,
        'name': item.title,
      })),
    });
  }
  return schemas;
}

export function renderGuidePage(guide, items, useCloudflareImages = true) {
  const canonical = `${BASE}${guide.path}`;
  const stockBooks = guideStockBooks(items, guide);
  const books = stockBooks.filter(item => Number(item.price) > 0);
  const featured = featuredGuideBooks(books, guide.bookLimit || GUIDE_BOOK_LIMIT);
  const texts = guideTexts(guide);
  const catalogLink = guide.catalogLink || texts.catalogLink;
  const waMessage = guideWhatsAppMessage(guide);
  const waLink = whatsappHref(waMessage);
  const ctaHtml = `<a class="guide-cta" href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer">${escapeHtml(guide.cta)}</a>`;
  const introLinks = guide.introLinks || [catalogLink, { href: '/pedir-libro/', label: texts.orderBook }];
  const pageTitle = `${guide.title} | ${BRAND.name}`;
  const updatedLabel = new Intl.DateTimeFormat(texts.dateLocale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(guide.updated));
  const others = SEO_GUIDES.filter(other => other.id !== guide.id && (other.lang || 'es') === (guide.lang || 'es'));
  const stockLine = stockBooks.length ? guide.stockLine(stockBooks.length.toLocaleString('es-UY')) : '';

  return `<!DOCTYPE html>
<html lang="${texts.htmlLang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(guide.description)}">
  <meta name="robots" content="index,follow">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  ${faviconHeadHtml()}
  ${SITE_FONTS_HEAD}
  <meta property="og:type" content="article">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(guide.description)}">
  <meta property="og:image" content="${BASE}/images/compartir-amado-libros.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:locale" content="${texts.ogLocale}">
  ${guideSchemas(guide, featured).map(schema => `<script type="application/ld+json">${safeJson(schema)}</script>`).join('\n  ')}
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Inter,system-ui,-apple-system,sans-serif;background:#f8f5ef;color:#18120e;line-height:1.6}
    a{color:inherit}
    .crumbs{max-width:860px;margin:0 auto;padding:1rem;font-size:.82rem;color:#6b6157}
    .crumbs a{color:#8f493b;text-decoration:underline;text-underline-offset:.18em}
    main{max-width:860px;margin:0 auto;padding:0 1rem 3rem}
    .guide-intro,.guide-section,.guide-faq,.guide-books,.guide-more{background:#fff;border:1px solid #e2dbd0;border-radius:1rem;padding:clamp(1.1rem,3vw,1.75rem);margin-bottom:1rem}
    h1{font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.7rem,5vw,2.5rem);line-height:1.14;margin-bottom:.9rem}
    h2{font-family:Georgia,"Times New Roman",serif;font-size:1.3rem;line-height:1.25;margin-bottom:.6rem}
    .guide-answer{font-size:1.08rem;color:#2b221c}
    .guide-stock{margin-top:.8rem;color:#50463e}
    .guide-cta{display:inline-flex;min-height:44px;align-items:center;margin-top:1.1rem;padding:.7rem 1.1rem;border-radius:.6rem;background:#25d366;color:#0b2e17;font-weight:800;text-decoration:none}
    .guide-phone{display:block;margin-top:.6rem;color:#50463e;font-size:.92rem}
    .guide-section p+p{margin-top:.7rem}
    .guide-section ul,.guide-section ol{padding-left:1.25rem;display:grid;gap:.4rem}
    .guide-section p+ul,.guide-section p+ol,.guide-after{margin-top:.8rem}
    .guide-note{margin-top:.6rem;color:#50463e;font-size:.95rem}
    .guide-compare{width:100%;border-collapse:collapse;font-size:.97rem}
    .guide-compare th,.guide-compare td{text-align:left;vertical-align:top;padding:.6rem .7rem;border-bottom:1px solid #e2dbd0}
    .guide-compare thead th{background:#f5f0ea}
    @media(max-width:639px){.guide-compare,.guide-compare tbody,.guide-compare tr,.guide-compare tbody th,.guide-compare tbody td{display:block}.guide-compare thead{display:none}.guide-compare tbody th{padding:.8rem 0 .2rem;border:0;font-size:1.05rem}.guide-compare tbody td{padding:.2rem 0;border:0}.guide-compare tbody td::before{content:attr(data-label) ": ";font-weight:700}.guide-compare tr{padding-bottom:.8rem;border-bottom:1px solid #e2dbd0}.guide-compare tr:last-child{border-bottom:0;padding-bottom:0}}
    .guide-faq dt{font-weight:800;margin-top:.9rem}
    .guide-faq dd{color:#3f362f;margin-top:.2rem}
    .guide-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem;margin-top:.9rem}
    .guide-book{display:flex;flex-direction:column;border:1px solid #e2dbd0;border-radius:.75rem;overflow:hidden;background:#fff}
    .guide-book-cover{display:grid;place-items:center;aspect-ratio:2/3;background:#eee7de}
    .guide-book-cover img{width:100%;height:100%;object-fit:contain}
    .guide-book-body{padding:.7rem;display:grid;gap:.25rem}
    .guide-book h3{font-size:.86rem;line-height:1.3}
    .guide-book h3 a{text-decoration:none}
    .guide-book-author{font-size:.76rem;color:#6b6157}
    .guide-book-price{font-size:.8rem;font-weight:800}
    .guide-links{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.9rem}
    .guide-links a{display:inline-flex;min-height:44px;align-items:center;padding:.5rem .85rem;border-radius:999px;background:#f5f0ea;text-decoration:none;font-size:.85rem;font-weight:700}
    .guide-updated{color:#6b6157;font-size:.8rem;margin-top:.5rem}
    @media(min-width:640px){.guide-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
    ${guide.extraStyles || ''}
    ${SITE_HEADER_STYLES}
    ${FOOTER_STYLES}
    ${WA_FLOAT_STYLES}
  </style>
</head>
<body>
  ${siteHeaderHtml()}
  <nav class="crumbs" aria-label="${texts.crumbs}"><a href="/">${texts.home}</a> › ${escapeHtml(guide.label)}</nav>
  <main>
    <section class="guide-intro">
      <h1>${escapeHtml(guide.h1)}</h1>
      <p class="guide-answer">${escapeHtml(guide.answer)}</p>
      ${stockLine ? `<p class="guide-stock">${escapeHtml(stockLine)}</p>` : ''}
      ${guide.introHtml || ''}
      ${ctaHtml}
      ${guide.introNote ? `<p class="guide-note">${escapeHtml(guide.introNote)}</p>` : ''}
      <span class="guide-phone">WhatsApp 099 841 325 · ${introLinks.map(link => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`).join(' · ')}</span>
    </section>
    ${guide.sections.map(section => sectionHtml(section, ctaHtml)).join('\n    ')}
    ${typeof guide.extraHtml === 'function' ? guide.extraHtml(books) : ''}
    ${featured.length ? `<section class="guide-books" aria-labelledby="guide-books-title">
      <h2 id="guide-books-title">${escapeHtml(guide.booksTitle)}</h2>
      <div class="guide-grid">
    ${featured.map(item => bookCardHtml(item, useCloudflareImages, texts)).join('\n    ')}
      </div>
      <div class="guide-links"><a href="${escapeHtml(catalogLink.href)}">${escapeHtml(catalogLink.allLabel)}</a><a href="/temas">${texts.byTopic}</a></div>
    </section>` : ''}
    <section class="guide-faq" aria-labelledby="guide-faq-title">
      <h2 id="guide-faq-title">${texts.faq}</h2>
      <dl>${guide.faqs.map(([question, reply]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(reply)}</dd>`).join('')}</dl>
    </section>
    <section class="guide-more" aria-labelledby="guide-more-title">
      <h2 id="guide-more-title">${escapeHtml(guide.moreTitle || texts.more)}</h2>
      <div class="guide-links">
        ${others.map(other => `<a href="${escapeHtml(other.path)}">${escapeHtml(other.label)}</a>`).join('')}
        <a href="/libros-agotados-importados-uruguay">${texts.outOfPrint}</a>
        <a href="/envios/">${texts.shipping}</a>
        <a href="/quienes-somos/">${texts.about}</a>
      </div>
      <p class="guide-updated">${texts.reviewed(`<time datetime="${escapeHtml(guide.updated)}">${escapeHtml(updatedLabel)}</time>`)}</p>
    </section>
  </main>
  ${footerHtml(undefined, canonical)}
  ${waFloatHtml(waMessage, canonical)}
  ${SITE_HEADER_SCRIPT}
</body>
</html>`;
}

export async function renderGuideRoute(ctx, guideId) {
  const guide = guideById(guideId);
  if (!guide) {
    return new Response('Página no encontrada.', {
      status: 404,
      headers: { 'content-type': 'text/plain;charset=UTF-8', 'cache-control': 'no-store' },
    });
  }
  // La guía se sirve aunque el catálogo tenga una caída: el texto no depende
  // de él, y el bloque de libros vuelve en el siguiente pedido.
  let items = [];
  let catalogOk = false;
  try {
    const catalog = await fetchCatalog(ctx);
    if (Array.isArray(catalog?.items)) {
      items = catalog.items;
      catalogOk = true;
    }
  } catch {
    // Sin catálogo: página sin bloque de libros.
  }
  return new Response(renderGuidePage(guide, items, ctx.env?.APP_ENV === 'production'), {
    headers: {
      'content-type': 'text/html;charset=UTF-8',
      'cache-control': catalogOk ? promoAwareCacheControl(3600, new Date(), ctx.env) : 'public, max-age=120',
    },
  });
}
