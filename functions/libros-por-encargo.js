import { BASE, fetchPausedIndex } from './_shared/catalog.js';
import {
  BRAND, faviconHeadHtml, footerHtml, FOOTER_STYLES,
  waFloatHtml, WA_FLOAT_STYLES,
} from './_shared/brand.js';
import { bookCoverUrl, CARD_IMAGE_SIZES, responsiveImage } from './_shared/cloudflare-images.js';
import {
  ORDER_HUB_PAGE_SIZE, ORDER_HUB_PATH, orderHubBooks, orderHubDemandBooks,
  orderHubPageCount, orderHubPageSlice, orderHubPath as hubPath, parseOrderHubPage,
} from './_shared/order-hub.js';
import { buildWhatsAppMessage, whatsappHref } from '../shared/whatsapp-messages.js';
import { googleRatingHtml } from '../shared/google-reviews.js';
import { TEMAS_ENCARGO, encargoEnMemoria, enTema, temaEncargoPath, temaFrase, temasConPrecio } from './_shared/encargo-temas.js';
import { cuantosDirectos, paginaConDirectos, resumenDirectos } from './_shared/libros-directos.js';
import { slugify } from './_shared/slug.js';
import { fraseLlegada } from './_shared/encargo-llegada.js';
import { MESAS, MESAS_PATH, MESA_MINIMO, librosDeMesas, mesaDe, mesaPath, mesasDeTema } from './_shared/encargo-mesas.js';
import { displayBookTitle, displayBookAuthor } from '../shared/book-editorial-identity.js';

const TITLE = 'Libros por encargo en Uruguay | Amado Libros';
const DESCRIPTION = 'Libros importados, agotados y difíciles de conseguir, por encargo en Uruguay: miles de títulos con precio en pesos y plazo publicados. Te los traemos y coordinamos la entrega con vos.';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function noindexPage({ status, heading, message, retryAfter = '' }) {
  const headers = {
    'Content-Type': 'text/html;charset=UTF-8',
    'Cache-Control': status === 503 ? 'no-store' : 'public, max-age=300',
    'X-Robots-Tag': 'noindex, nofollow',
  };
  if (retryAfter) headers['Retry-After'] = retryAfter;
  return new Response(`<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${escapeHtml(heading)} | Amado Libros</title>${faviconHeadHtml()}</head><body style="font-family:system-ui,sans-serif;max-width:680px;margin:4rem auto;padding:1rem;line-height:1.6"><main><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(message)}</p><p><a href="${ORDER_HUB_PATH}">Volver a libros por encargo</a></p></main></body></html>`, { status, headers });
}

const orderHubPath = hubPath;

function pageIndexHtml(totalPages, currentPage) {
  return `<nav class="page-index" aria-label="Todas las páginas de libros por encargo">${Array.from({ length: totalPages }, (_, index) => {
    const page = index + 1;
    return page === currentPage
      ? `<span class="page-number is-current" aria-current="page">${page}</span>`
      : `<a class="page-number" href="${orderHubPath(page)}" aria-label="Ir a la página ${page}">${page}</a>`;
  }).join('')}</nav>`;
}

function pagerHtml(totalPages, currentPage, orderHubPath = hubPath) {
  const previous = currentPage > 1
    ? `<a class="pager-link" href="${orderHubPath(currentPage - 1)}" rel="prev">← Anterior</a>`
    : '<span class="pager-link is-disabled" aria-disabled="true">← Anterior</span>';
  const next = currentPage < totalPages
    ? `<a class="pager-link" href="${orderHubPath(currentPage + 1)}" rel="next">Siguiente →</a>`
    : '<span class="pager-link is-disabled" aria-disabled="true">Siguiente →</span>';
  return `<nav class="pager" aria-label="Paginación de libros por encargo">${previous}<span>Página ${currentPage} de ${totalPages}</span>${next}</nav>`;
}

function cardHtml(book, position) {
  const href = `/libro/${encodeURIComponent(book.id)}/${book.slug}`;
  const image = responsiveImage(bookCoverUrl(book.id), {
    widths: [240, 360, 480], defaultWidth: 360, sizes: CARD_IMAGE_SIZES,
  });
  const responsive = image.srcset
    ? ` srcset="${escapeHtml(image.srcset)}" sizes="${escapeHtml(image.sizes)}"`
    : '';
  return `<article class="book-card">
    <a class="book-cover-link" href="${href}" aria-label="Ver ficha de ${escapeHtml(book.title)}"><img src="${escapeHtml(image.src)}"${responsive} alt="Portada de ${escapeHtml(book.title)}" loading="${position < 4 ? 'eager' : 'lazy'}" decoding="async" width="280" height="420"></a>
    <div class="book-body"><span class="order-badge">Por encargo</span><h2><a href="${href}">${escapeHtml(displayBookTitle(book))}</a></h2>
      ${book.author ? `<p class="book-author">${escapeHtml(displayBookAuthor(book))}</p>` : ''}
      ${book.isbn ? `<p class="book-isbn">ISBN ${escapeHtml(book.isbn)}</p>` : ''}
      ${Number(book.price) > 0
        ? `<p class="book-price">$${Number(book.price).toLocaleString('es-UY')}</p>${book.plazo_dias ? `<p class="order-note">${fraseLlegada(book.plazo_dias)}.</p>` : ''}`
        : '<p class="order-note">Edición, disponibilidad, precio y plazo a confirmar.</p>'}<a class="book-cta" href="${href}">${Number(book.price) > 0 ? 'Ver y encargar' : 'Ver ficha y consultar'} →</a>
    </div>
  </article>`;
}

function priorityLinksHtml(priorityBooks) {
  if (!Array.isArray(priorityBooks) || priorityBooks.length === 0) return '';
  const items = priorityBooks.map(book => {
    const href = `/libro/${encodeURIComponent(book.id)}/${book.slug}`;
    const meta = [book.author, book.isbn ? `ISBN ${book.isbn}` : ''].filter(Boolean).join(' · ');
    return `<li class="priority-book"><a href="${href}"><strong>${escapeHtml(book.title)}</strong>${meta ? `<span>${escapeHtml(meta)}</span>` : ''}</a></li>`;
  }).join('\n');
  return `<section class="priority-links" aria-labelledby="priority-links-title">
    <p class="eyebrow">Accesos directos</p>
    <h2 id="priority-links-title">Más títulos por encargo</h2>
    <p class="priority-intro">Otros títulos de la colección para seguir explorando sin recorrer toda la paginación.</p>
    <ul class="priority-grid">${items}</ul>
  </section>`;
}

const styles = `
    *{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background:#f8f5ef;color:#18120e;line-height:1.6}a{color:inherit}.site-header{background:#18120e;color:#fff}.header-inner{max-width:1180px;margin:auto;padding:.75rem 1rem;display:flex;align-items:center;justify-content:space-between;gap:1rem}.brand-link{display:flex;align-items:center;gap:.7rem;text-decoration:none;font-weight:800}.brand-link img{width:48px;height:48px;object-fit:contain;background:#fff;border-radius:50%}.header-links{display:flex;gap:.5rem;font-size:.82rem}.header-links a{padding:.55rem .7rem;text-decoration:none}.crumbs{max-width:1180px;margin:auto;padding:.85rem 1rem;color:#6b6157;font-size:.84rem}.crumbs a,.book-cta{color:#8f4436;text-decoration:none}.crumbs a{text-decoration:underline;text-underline-offset:.18em}main{max-width:1180px;margin:auto;padding:0 1rem 3rem}.hero{padding:clamp(1.35rem,4vw,2.5rem);background:#fff;border:1px solid #e2dbd0;border-radius:1rem}.eyebrow{color:#a94e3d;font-size:.75rem;font-weight:800;letter-spacing:.09em;text-transform:uppercase}h1{max-width:24ch;margin-top:.45rem;font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.9rem,6vw,3rem);line-height:1.08}.lead{max-width:76ch;margin-top:.85rem;color:#574d45}.truth{margin-top:1rem;padding:.85rem 1rem;border-left:4px solid #e49982;background:#fff8f4;color:#6b4b3f;font-size:.9rem}.collection-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.7rem;margin:1.25rem 0 .8rem;color:#6b6157;font-size:.86rem}.book-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}.book-card{display:flex;flex-direction:column;background:#fff;border:1px solid #e2dbd0;border-radius:.8rem;overflow:hidden}.book-cover-link{display:block;aspect-ratio:2/3;background:#f3efe8;overflow:hidden}.book-cover-link img{width:100%;height:100%;object-fit:contain}.book-body{display:flex;flex:1;flex-direction:column;align-items:flex-start;padding:.8rem;gap:.38rem}.order-badge{padding:.2rem .52rem;border-radius:999px;background:#fff1e8;color:#8f4436;font-size:.68rem;font-weight:800;text-transform:uppercase}.book-body h2{font-size:.92rem;line-height:1.3}.book-body h2 a{text-decoration:none}.book-author{font-size:.8rem;color:#574d45}.book-isbn,.order-note{font-size:.74rem;color:#756a61}.book-price{font-size:1.02rem;font-weight:800;color:#18120e}.pasos{margin:.8rem 0 0 1.2rem;display:grid;gap:.5rem;font-size:.92rem;color:#574d45}.pasos strong{color:#18120e}.book-cta{margin-top:auto;padding-top:.45rem;font-size:.8rem;font-weight:800}.pager{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:.6rem;margin:1.25rem 0;padding:.8rem;background:#fff;border:1px solid #e2dbd0;border-radius:.75rem;text-align:center;font-size:.84rem}.pager-link{min-height:44px;display:flex;align-items:center;padding:.55rem .7rem;text-decoration:none;font-weight:800}.pager-link:last-child{justify-content:flex-end}.pager-link.is-disabled{color:#a39a91}.priority-links,.encargo-bloque{margin:1.25rem 0;padding:1rem;background:#fff;border:1px solid #e2dbd0;border-radius:.8rem}.priority-links h2,.encargo-bloque h2{font-size:1.15rem;margin-top:.2rem}.priority-intro{margin-top:.35rem;color:#6b6157;font-size:.84rem}.priority-grid{display:grid;grid-template-columns:1fr;gap:.45rem;margin-top:.8rem;list-style:none}.priority-book a{display:flex;flex-direction:column;min-height:44px;padding:.65rem .75rem;border:1px solid #eee7dd;border-radius:.55rem;text-decoration:none;background:#fffdf9}.priority-book strong{font-size:.82rem;line-height:1.3}.priority-book span{margin-top:.18rem;color:#756a61;font-size:.72rem}.page-index{display:flex;flex-wrap:wrap;gap:.35rem;margin-top:1rem;padding:1rem;background:#fff;border:1px solid #e2dbd0;border-radius:.75rem}.page-number{min-width:38px;min-height:38px;display:inline-flex;align-items:center;justify-content:center;border:1px solid #d8d1c7;border-radius:.45rem;text-decoration:none;font-size:.78rem;font-weight:700}.page-number.is-current{background:#18120e;color:#fff}.service-link{margin-top:1.25rem;padding:1rem;background:#18120e;color:#fff;border-radius:.75rem}.service-link p{color:#ffffffb8;font-size:.88rem}.service-link a{display:inline-flex;margin-top:.65rem;font-weight:800}@media(min-width:640px){.book-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}.book-body{padding:1rem}.priority-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(min-width:980px){.book-grid{grid-template-columns:repeat(4,minmax(0,1fr));}.priority-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media(max-width:560px){.header-links a:last-child{display:none}.pager{grid-template-columns:1fr 1fr}.pager>span{grid-column:1/-1;grid-row:1}.pager-link{grid-row:2}.page-index{max-height:12rem;overflow:auto}}
    .lista-wa p{max-width:70ch;margin-top:.35rem;font-size:.92rem;color:#574d45}.lista-boton{display:inline-flex;margin-top:.75rem;padding:.65rem 1rem;background:#1f7a4d;color:#fff;border-radius:999px;font-weight:800;font-size:.9rem;text-decoration:none}.lista-boton:hover{background:#18623e}
    ${FOOTER_STYLES}${WA_FLOAT_STYLES}`;

function temasHtml(temas, actual = '') {
  if (!temas.length) return '';
  return `<section class="encargo-bloque" aria-labelledby="temas-title"><p class="eyebrow">Con precio y plazo publicados</p>
    <h2 id="temas-title">${actual ? 'Otros temas por encargo' : 'Elegí un tema y encargá tu libro'}</h2>
    <ul class="priority-grid">${temas.filter(t => t.id !== actual).map(t => `<li class="priority-book"><a href="${temaEncargoPath(t.id)}"><strong>${escapeHtml(t.name)}</strong><span>${t.count.toLocaleString('es-UY')} ${t.count === 1 ? 'libro' : 'libros'}</span></a></li>`).join('')}</ul></section>`;
}

/** Alta a la lista de novedades de un tema: la persona la pide con su propio mensaje, y así queda su permiso por escrito. */
export function listaWaHtml(frase, page) {
  const message = buildWhatsAppMessage({
    motive: `Sumarme a la lista de novedades de ${frase}`, page,
    closing: `Quiero que me avisen por WhatsApp cuando sumen libros de ${frase}. Gracias.`,
  });
  return `<section class="encargo-bloque lista-wa" aria-labelledby="lista-title"><p class="eyebrow">Lista de WhatsApp</p>
    <h2 id="lista-title">Novedades de ${escapeHtml(frase)} por WhatsApp</h2>
    <p>Te avisamos cuando sumamos libros de ${escapeHtml(frase)}, con su precio y la fecha estimada de llegada. Como mucho un mensaje por semana, y te das de baja cuando quieras.</p>
    <a class="lista-boton" href="${escapeHtml(whatsappHref(message))}" target="_blank" rel="noopener noreferrer">Sumarme a la lista</a></section>`;
}

function mesasHtml(mesas, titulo = 'Mesas: libros elegidos para cada persona') {
  if (!mesas.length) return '';
  return `<section class="encargo-bloque" aria-labelledby="mesas-title"><p class="eyebrow">Elegidos a mano</p>
    <h2 id="mesas-title">${escapeHtml(titulo)}</h2>
    <ul class="priority-grid">${mesas.map(m => `<li class="priority-book"><a href="${mesaPath(m)}"><strong>${escapeHtml(m.nombre)}</strong><span>${escapeHtml(m.bajada)}</span></a></li>`).join('')}</ul></section>`;
}

/** Las mesas que hoy tienen libros suficientes para mostrarse. Nunca lanza. */
export async function mesasDisponibles(ctx, mesas = MESAS) {
  if (!mesas.length) return [];
  const libros = await librosDeMesas(ctx, mesas).catch(() => new Map());
  return mesas.filter(m => (libros.get(m.slug) || []).length >= MESA_MINIMO);
}

const PASOS_HTML = `<section class="encargo-bloque" aria-labelledby="pasos-title"><h2 id="pasos-title">Cómo encargar un libro en Amado Libros</h2>
    <ol class="pasos"><li><strong>Elegís el libro.</strong> Cada ficha muestra el precio en pesos, el ISBN y el plazo estimado.</li>
    <li><strong>Nos escribís por WhatsApp.</strong> Te atiende una persona de la librería y te confirma la disponibilidad y la fecha antes de reservar.</li>
    <li><strong>Lo traemos y te lo entregamos.</strong> Coordinamos la entrega en Montevideo, el envío a tu departamento o el retiro en Ciudad Vieja.</li></ol>
    <p class="priority-intro">Si después de tu compra apareciera una falta de stock, te ofrecemos una alternativa o el reembolso total. <a href="/terminos/">Ver condiciones</a>.</p></section>`;

function renderPage({ temas = [], mesas = [], books, pageBooks, priorityBooks = [], currentPage, totalPages, indexable }) {
  const offset = (currentPage - 1) * ORDER_HUB_PAGE_SIZE;
  const canonicalPath = orderHubPath(currentPage);
  const canonicalUrl = `${BASE}${canonicalPath}`;
  const pageTitle = currentPage === 1 ? TITLE : `Libros por encargo en Uruguay — Página ${currentPage} | Amado Libros`;
  const pageDescription = currentPage === 1 ? DESCRIPTION : `Página ${currentPage} de libros agotados, importados y difíciles de conseguir que Amado Libros puede buscar por encargo desde Uruguay.`;
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage', '@id': `${canonicalUrl}#webpage`, url: canonicalUrl,
        name: pageTitle, description: pageDescription, inLanguage: 'es-UY',
        mainEntity: { '@id': `${canonicalUrl}#item-list` },
      },
      {
        '@type': 'ItemList', '@id': `${canonicalUrl}#item-list`,
        name: currentPage === 1 ? 'Libros por encargo' : `Libros por encargo — página ${currentPage}`,
        numberOfItems: pageBooks.length,
        itemListElement: pageBooks.map((book, index) => ({
          '@type': 'ListItem', position: offset + index + 1,
          url: `${BASE}/libro/${book.id}/${book.slug}`, name: book.title,
        })),
      },
      {
        '@type': 'BreadcrumbList', itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` },
          { '@type': 'ListItem', position: 2, name: 'Libros por encargo', item: `${BASE}${ORDER_HUB_PATH}` },
          ...(currentPage > 1 ? [{ '@type': 'ListItem', position: 3, name: `Página ${currentPage}`, item: canonicalUrl }] : []),
        ],
      },
    ],
  };
  const message = buildWhatsAppMessage({
    motive: 'Consulta por un libro por encargo', page: canonicalUrl,
    closing: 'Quisiera consultar por uno de los títulos del catálogo por encargo. Gracias.',
  });
  const pager = pagerHtml(totalPages, currentPage);
  const rangeFrom = offset + 1;
  const rangeTo = offset + pageBooks.length;
  return `<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(pageTitle)}</title><meta name="description" content="${escapeHtml(pageDescription)}"><meta name="robots" content="${indexable ? 'index, follow' : 'noindex, nofollow'}"><link rel="canonical" href="${canonicalUrl}">${currentPage > 1 ? `<link rel="prev" href="${BASE}${orderHubPath(currentPage - 1)}">` : ''}${currentPage < totalPages ? `<link rel="next" href="${BASE}${orderHubPath(currentPage + 1)}">` : ''}${faviconHeadHtml()}<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script><style>${styles}</style></head><body>
    <header class="site-header"><div class="header-inner"><a class="brand-link" href="/"><img src="${BRAND.logoSmall}" alt="" width="48" height="48"><span>Amado Libros</span></a><nav class="header-links" aria-label="Navegación principal"><a href="/catalogo">Catálogo</a><a href="/pedir-libro/">Pedir un libro</a></nav></div></header>
    <nav class="crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › ${currentPage > 1 ? `<a href="${ORDER_HUB_PATH}">Libros por encargo</a> › Página ${currentPage}` : 'Libros por encargo'}</nav>
    <main><section class="hero"><p class="eyebrow">Títulos difíciles de conseguir</p><h1>${currentPage === 1 ? 'Libros por encargo en Uruguay' : `Libros por encargo — página ${currentPage}`}</h1><p class="lead">${currentPage === 1 ? 'Traemos a Uruguay libros importados, agotados y difíciles de conseguir. Miles de títulos ya tienen precio en pesos y plazo publicados: los elegís por tema, nos escribís y nos ocupamos de todo el recorrido hasta entregártelo.' : `Continuá explorando los libros ${rangeFrom} a ${rangeTo} de la colección por encargo.`}</p>${currentPage === 1 ? googleRatingHtml() : ''}</section>
      ${currentPage === 1 ? temasHtml(temas) + mesasHtml(mesas) + PASOS_HTML : ''}
      <p class="truth"><strong>Títulos a cotizar:</strong> los que siguen los buscamos a pedido. Confirmamos edición, precio y plazo con vos antes de aceptar el encargo.</p>
      <div class="collection-meta"><p><strong>${books.length.toLocaleString('es-UY')}</strong> títulos seleccionados</p><p>Mostrando ${rangeFrom}–${rangeTo} · ${ORDER_HUB_PAGE_SIZE} por página</p></div>${pager}
      <section class="book-grid" aria-label="Libros por encargo de la página ${currentPage}">${pageBooks.map(cardHtml).join('\n')}</section>${pager}
      ${currentPage === 1 ? priorityLinksHtml(priorityBooks) : ''}
      <section aria-labelledby="all-pages-title"><h2 id="all-pages-title" style="font-size:1rem;margin-top:1.35rem">Ir directamente a otra página</h2>${pageIndexHtml(totalPages, currentPage)}</section>
      <aside class="service-link"><h2 style="font-size:1rem">¿No aparece el título que buscás?</h2><p>También hacemos búsquedas manuales por título, autor, ISBN o foto de la tapa.</p><a href="/libros-agotados-importados-uruguay">Conocer el servicio de búsqueda por encargo →</a></aside>
    </main>${footerHtml(undefined, canonicalUrl)}${waFloatHtml(message, canonicalUrl)}</body></html>`;
}

export function createOrderHubHandler({ fetchPaused = fetchPausedIndex } = {}) {
  return async function onRequest(ctx) {
    const url = new URL(ctx.request.url);
    const parsed = parseOrderHubPage(url.searchParams.get('page'));
    if (!parsed.valid) return noindexPage({ status: 404, heading: 'Página no encontrada', message: 'La página de libros por encargo que buscás no existe.' });
    if (parsed.present && parsed.page === 1) return Response.redirect(new URL(ORDER_HUB_PATH, url.origin).toString(), 301);

    let pausedIndex;
    try { pausedIndex = await fetchPaused(ctx); } catch { pausedIndex = null; }
    const books = orderHubBooks(pausedIndex);
    if (!Array.isArray(pausedIndex?.items) || books.length === 0) {
      return noindexPage({ status: 503, heading: 'El catálogo por encargo está actualizándose', message: 'Probá nuevamente en unos minutos.', retryAfter: '60' });
    }

    const totalPages = orderHubPageCount(books);
    if (parsed.page > totalPages) return noindexPage({ status: 404, heading: 'Página no encontrada', message: 'La página de libros por encargo que buscás no existe.' });
    const pageBooks = orderHubPageSlice(books, parsed.page);
    const priorityBooks = parsed.page === 1
      ? orderHubDemandBooks(pausedIndex, { excludeIds: pageBooks.map(book => book.id) })
      : [];
    const temas = parsed.page === 1 ? await temasConPrecio(ctx).catch(() => []) : [];
    const mesas = parsed.page === 1 ? await mesasDisponibles(ctx) : [];
    const html = renderPage({
      temas, mesas, books, pageBooks, priorityBooks, currentPage: parsed.page,
      totalPages, indexable: ctx.env?.APP_ENV === 'production',
    });
    return new Response(html, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'public, max-age=300' } });
  };
}

export const onRequest = createOrderHubHandler();
/** Página de un tema: /libros-por-encargo/<tema>. Todos sus libros tienen precio y plazo publicados. */
export async function onTema(ctx, tema) {
  const url = new URL(ctx.request.url), name = TEMAS_ENCARGO.get(tema), parsed = parseOrderHubPage(url.searchParams.get('page'));
  if (!name || !parsed.valid) return noindexPage({ status: 404, heading: 'Página no encontrada', message: 'La página de libros por encargo que buscás no existe.' });
  if (parsed.present && parsed.page === 1) return Response.redirect(new URL(temaEncargoPath(tema), url.origin).toString(), 301);
  const [resumen, memoria, temas] = await Promise.all([resumenDirectos(ctx), encargoEnMemoria(ctx), temasConPrecio(ctx)]);
  const propios = memoria.filter(b => enTema(b, tema)), total = propios.length + cuantosDirectos(resumen, { tema });
  const page = parsed.page, totalPages = Math.ceil(total / ORDER_HUB_PAGE_SIZE), desde = (page - 1) * ORDER_HUB_PAGE_SIZE;
  // Una fuente vacía suele ser la base que no contestó: el total queda corto y una página que existe parecería inexistente. Es pasajero, nunca 404.
  const incompleto = !resumen.total || !memoria.length;
  if (!total || (page > totalPages && incompleto)) return noindexPage({ status: 503, heading: 'El catálogo por encargo está actualizándose', message: 'Probá nuevamente en unos minutos.', retryAfter: '60' });
  if (page > totalPages) return noindexPage({ status: 404, heading: 'Página no encontrada', message: 'La página de libros por encargo que buscás no existe.' });
  const libros = (await paginaConDirectos(ctx, propios, { tema, desde, limite: ORDER_HUB_PAGE_SIZE, precioDe: b => Number(b.price) || null }))
    .map(b => ({ ...b, slug: slugify(b.title) }));
  const camino = n => temaEncargoPath(tema, n), canonicalUrl = `${BASE}${camino(page)}`, cantidad = `${total.toLocaleString('es-UY')} ${total === 1 ? 'libro' : 'libros'}`;
  const h1 = `Libros de ${temaFrase(tema)} por encargo en Uruguay`, title = `${h1}${page > 1 ? ` — Página ${page}` : ''} | Amado Libros`;
  const description = `${page > 1 ? `Página ${page}. ` : ''}${cantidad} de ${temaFrase(tema)} por encargo, con precio en pesos y plazo estimado. Los traemos a Uruguay y coordinamos la entrega con vos.`;
  const schema = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': `${canonicalUrl}#webpage`, url: canonicalUrl, name: title, description, inLanguage: 'es-UY', mainEntity: { '@id': `${canonicalUrl}#item-list` } },
    { '@type': 'ItemList', '@id': `${canonicalUrl}#item-list`, name: h1, numberOfItems: libros.length, itemListElement: libros.map((b, i) => ({ '@type': 'ListItem', position: desde + i + 1, url: `${BASE}/libro/${b.id}/${b.slug}`, name: b.title })) },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` }, { '@type': 'ListItem', position: 2, name: 'Libros por encargo', item: `${BASE}${ORDER_HUB_PATH}` },
      { '@type': 'ListItem', position: 3, name, item: `${BASE}${camino(1)}` }] },
  ] };
  const message = buildWhatsAppMessage({ motive: 'Consulta por un libro por encargo', page: canonicalUrl, closing: `Quisiera consultar por un libro de ${temaFrase(tema)} por encargo. Gracias.` });
  const pager = totalPages > 1 ? pagerHtml(totalPages, page, camino) : '';
  const mesas = page === 1 ? await mesasDisponibles(ctx, mesasDeTema(tema)) : [];
  const html = `<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${ctx.env?.APP_ENV === 'production' ? 'index, follow' : 'noindex, nofollow'}"><link rel="canonical" href="${canonicalUrl}">${faviconHeadHtml()}<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script><style>${styles}</style></head><body>
    <header class="site-header"><div class="header-inner"><a class="brand-link" href="/"><img src="${BRAND.logoSmall}" alt="" width="48" height="48"><span>Amado Libros</span></a><nav class="header-links" aria-label="Navegación principal"><a href="/catalogo">Catálogo</a><a href="/pedir-libro/">Pedir un libro</a></nav></div></header>
    <nav class="crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › <a href="${ORDER_HUB_PATH}">Libros por encargo</a> › ${page > 1 ? `<a href="${camino(1)}">${escapeHtml(name)}</a> › Página ${page}` : escapeHtml(name)}</nav>
    <main><section class="hero"><p class="eyebrow">Con precio y plazo publicados</p><h1>${escapeHtml(h1)}</h1><p class="lead">${page === 1 ? `Reunimos ${cantidad} de ${escapeHtml(temaFrase(tema))} que traemos a Uruguay por encargo. Cada ficha tiene su precio en pesos, el ISBN y el plazo estimado. Te confirmamos la disponibilidad y la fecha antes de reservar.` : `Libros ${desde + 1} a ${desde + libros.length} de ${cantidad}.`}</p>${page === 1 ? googleRatingHtml() : ''}</section>
      ${pager}<section class="book-grid" aria-label="${escapeHtml(h1)}">${libros.map(cardHtml).join('\n')}</section>${pager}
      ${page === 1 ? listaWaHtml(temaFrase(tema), canonicalUrl) + mesasHtml(mesas, `Mesas de ${temaFrase(tema)}`) + PASOS_HTML : ''}${temasHtml(temas, tema)}
    </main>${footerHtml(undefined, canonicalUrl)}${waFloatHtml(message, canonicalUrl)}</body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'public, max-age=300' } });
}

const cabecera = `<header class="site-header"><div class="header-inner"><a class="brand-link" href="/"><img src="${BRAND.logoSmall}" alt="" width="48" height="48"><span>Amado Libros</span></a><nav class="header-links" aria-label="Navegación principal"><a href="/catalogo">Catálogo</a><a href="/pedir-libro/">Pedir un libro</a></nav></div></header>`;
const respuestaHtml = html => new Response(html, { headers: { 'Content-Type': 'text/html;charset=UTF-8', 'Cache-Control': 'public, max-age=300' } });
const ACTUALIZANDO = { status: 503, heading: 'Las mesas se están actualizando', message: 'Probá nuevamente en unos minutos.', retryAfter: '60' };

/** Una mesa: /libros-para/<slug>. Libros elegidos a mano, con precio y fecha estimada. */
export async function onMesa(ctx, slug) {
  const mesa = mesaDe(slug);
  if (!mesa) return noindexPage({ status: 404, heading: 'Página no encontrada', message: 'La mesa que buscás no existe.' });
  const todas = await librosDeMesas(ctx).catch(() => new Map());
  const libros = (todas.get(mesa.slug) || []).map(b => ({ ...b, slug: slugify(b.title) }));
  if (libros.length < MESA_MINIMO) return noindexPage(ACTUALIZANDO);
  const otras = MESAS.filter(m => m.slug !== mesa.slug && (todas.get(m.slug) || []).length >= MESA_MINIMO);
  const canonicalUrl = `${BASE}${mesaPath(mesa)}`, h1 = `Libros para ${mesa.frase}`, title = `${h1} | Por encargo en Uruguay | Amado Libros`;
  const description = `${mesa.bajada} ${libros.length} libros elegidos a mano, con precio en pesos y fecha estimada de llegada. Los traemos a Uruguay por encargo.`;
  const schema = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': `${canonicalUrl}#webpage`, url: canonicalUrl, name: title, description, inLanguage: 'es-UY', mainEntity: { '@id': `${canonicalUrl}#item-list` } },
    { '@type': 'ItemList', '@id': `${canonicalUrl}#item-list`, name: h1, numberOfItems: libros.length, itemListElement: libros.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: `${BASE}/libro/${b.id}/${b.slug}`, name: b.title })) },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` }, { '@type': 'ListItem', position: 2, name: 'Libros por encargo', item: `${BASE}${ORDER_HUB_PATH}` },
      { '@type': 'ListItem', position: 3, name: 'Mesas', item: `${BASE}${MESAS_PATH}` }, { '@type': 'ListItem', position: 4, name: mesa.nombre, item: canonicalUrl }] },
  ] };
  const message = buildWhatsAppMessage({ motive: 'Consulta por un libro por encargo', page: canonicalUrl, closing: `Quisiera consultar por un libro de la mesa «${mesa.nombre}». Gracias.` });
  return respuestaHtml(`<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${ctx.env?.APP_ENV === 'production' ? 'index, follow' : 'noindex, nofollow'}"><link rel="canonical" href="${canonicalUrl}">${faviconHeadHtml()}<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script><style>${styles}</style></head><body>
    ${cabecera}
    <nav class="crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › <a href="${ORDER_HUB_PATH}">Libros por encargo</a> › <a href="${MESAS_PATH}">Mesas</a> › ${escapeHtml(mesa.nombre)}</nav>
    <main><section class="hero"><p class="eyebrow">Elegidos a mano · por encargo</p><h1>${escapeHtml(h1)}</h1><p class="lead">${escapeHtml(mesa.bajada)} Son ${libros.length} libros que traemos a Uruguay por encargo, cada uno con su precio en pesos y la fecha estimada en que lo recibimos.</p></section>
      <section class="book-grid" aria-label="${escapeHtml(h1)}">${libros.map(cardHtml).join('\n')}</section>
      <p class="truth"><a href="${temaEncargoPath(mesa.tema)}">Ver todos los libros de ${escapeHtml(temaFrase(mesa.tema))} por encargo →</a></p>
      ${listaWaHtml(temaFrase(mesa.tema), canonicalUrl)}${PASOS_HTML}${mesasHtml(otras, 'Otras mesas')}
    </main>${footerHtml(undefined, canonicalUrl)}${waFloatHtml(message, canonicalUrl)}</body></html>`);
}

/** Todas las mesas: /libros-para. */
export async function onMesas(ctx) {
  const mesas = await mesasDisponibles(ctx);
  if (!mesas.length) return noindexPage(ACTUALIZANDO);
  const canonicalUrl = `${BASE}${MESAS_PATH}`, h1 = 'Mesas: libros elegidos para cada persona', title = `${h1} | Amado Libros`;
  const description = 'Como la mesa de una librería: libros elegidos a mano para quien empieza terapia, espera un bebé, lee su primer mazo o cocina en casa. Por encargo en Uruguay, con precio y fecha estimada.';
  const schema = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'CollectionPage', '@id': `${canonicalUrl}#webpage`, url: canonicalUrl, name: title, description, inLanguage: 'es-UY' },
    { '@type': 'ItemList', name: h1, numberOfItems: mesas.length, itemListElement: mesas.map((m, i) => ({ '@type': 'ListItem', position: i + 1, url: `${BASE}${mesaPath(m)}`, name: m.nombre })) },
    { '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` }, { '@type': 'ListItem', position: 2, name: 'Libros por encargo', item: `${BASE}${ORDER_HUB_PATH}` },
      { '@type': 'ListItem', position: 3, name: 'Mesas', item: canonicalUrl }] },
  ] };
  const message = buildWhatsAppMessage({ motive: 'Consulta por un libro por encargo', page: canonicalUrl, closing: 'Quisiera que me recomienden un libro. Gracias.' });
  return respuestaHtml(`<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta name="robots" content="${ctx.env?.APP_ENV === 'production' ? 'index, follow' : 'noindex, nofollow'}"><link rel="canonical" href="${canonicalUrl}">${faviconHeadHtml()}<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script><style>${styles}</style></head><body>
    ${cabecera}
    <nav class="crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › <a href="${ORDER_HUB_PATH}">Libros por encargo</a> › Mesas</nav>
    <main><section class="hero"><p class="eyebrow">Elegidos a mano · por encargo</p><h1>${escapeHtml(h1)}</h1><p class="lead">Entre los miles de libros que traemos por encargo, armamos mesas como las de una librería: pocos títulos, elegidos uno por uno para una persona y un momento. Cada libro muestra su precio en pesos y la fecha estimada de llegada.</p>${googleRatingHtml()}</section>
      ${mesasHtml(mesas, 'Elegí una mesa')}${PASOS_HTML}
      <aside class="service-link"><h2 style="font-size:1rem">¿Buscás algo para otra persona?</h2><p>Contanos para quién es y qué le gusta, y te recomendamos tres libros.</p><a href="${escapeHtml(whatsappHref(message))}" target="_blank" rel="noopener noreferrer">Pedir una recomendación por WhatsApp →</a></aside>
    </main>${footerHtml(undefined, canonicalUrl)}${waFloatHtml(message, canonicalUrl)}</body></html>`);
}
