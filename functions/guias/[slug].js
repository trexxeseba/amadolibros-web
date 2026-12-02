/**
 * /guias/<slug> — guías por intención de compra (Biblias, Tarot, Oráculos,
 * Desarrollo infantil, Psicología clínica).
 *
 * Una sola plantilla, cinco contenidos (functions/_shared/guias-intencion.js).
 * Todas las opciones se renderizan en el HTML (sirven a Google y a quien no
 * tiene JavaScript); con JavaScript, el selector muestra una opción por vez y
 * cambia el mensaje de WhatsApp del botón principal.
 *
 * Mensaje de WhatsApp: "Hola, estuve en la guía de <tema> de amadolibros.com y
 * quiero consultar por: <opción>", más Libro/Autor/Precio, la dirección de la
 * página y "Código: GUIA-XXXX", para atribuir cada consulta en Airtable.
 */
import { BASE, fetchCatalog } from '../_shared/catalog.js';
import { slugify } from '../_shared/slug.js';
import { faviconHeadHtml, footerHtml, FOOTER_STYLES, waFloatHtml, WA_FLOAT_STYLES } from '../_shared/brand.js';
import { siteHeaderHtml, SITE_HEADER_STYLES, SITE_HEADER_SCRIPT, SITE_FONTS_HEAD } from '../_shared/site-header.js';
import { bookCoverUrl, CARD_IMAGE_SIZES, responsiveImage } from '../_shared/cloudflare-images.js';
import { deriveBookDisplayTitle } from '../_shared/book-display-title.js';
import { promoAwareCacheControl, promoWasHtml } from '../_shared/web-promo.js';
import { transferDisplayPrice } from '../_shared/descuentos.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';
import { displayBookTitle } from '../../shared/book-editorial-identity.js';
import { GUIAS, findGuia, guiaPath, selectGuia } from '../_shared/guias-intencion.js';

const FREE_SHIPPING_THRESHOLD_UYU = 1500;

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function httpsImg(url) {
    return (url || '').replace('http://', 'https://').replace(/-I\.(jpg|jpeg|png|webp)(?=($|\?))/i, '-O.$1');
}

/** Mensaje de WhatsApp de la guía (con o sin libro). Exportado para los tests. */
export function guiaWhatsAppMessage(guia, opcion, book = null) {
    const consulta = opcion?.boton || guia.tema;
    return buildWhatsAppMessage({
        greeting: `Hola, estuve en la guía de ${guia.tema} de amadolibros.com y quiero consultar por: ${consulta}`,
        book: book ? book.title : undefined,
        author: book ? book.author : undefined,
        price: book && Number(book.price) > 0 ? `$${Number(book.price).toLocaleString('es-UY')} UYU` : undefined,
        situation: book ? undefined : (opcion?.soloPedido ? 'Busco un título que no veo en la guía' : undefined),
        page: guiaPath(guia),
        closing: `Código: ${guia.codigo}`,
    });
}

function cardHtml(guia, opcion, book, idx, env) {
    const href = `/libro/${book.id}/${slugify(book.title)}`;
    const source = env?.APP_ENV === 'production'
        ? bookCoverUrl(book.id)
        : httpsImg(book.pictures?.[0] || book.thumbnail || '');
    const image = responsiveImage(source, { widths: [240, 360, 480], defaultWidth: 360, sizes: CARD_IMAGE_SIZES });
    const display = deriveBookDisplayTitle(book);
    const title = escapeHtml(display.removedParts.length ? display.title : book.title);
    const visibleTitle = escapeHtml(displayBookTitle(book, display.removedParts.length ? display.title : book.title));
    const price = Number(book.price) || 0;
    const priceStr = price.toLocaleString('es-UY');
    const transferValue = transferDisplayPrice(book);
    const transfer = transferValue === null ? '' : transferValue.toLocaleString('es-UY');
    const responsive = image.srcset ? ` srcset="${escapeHtml(image.srcset)}" sizes="${escapeHtml(image.sizes)}"` : '';
    const img = image.src
        ? `<img src="${escapeHtml(image.src)}"${responsive} alt="${title}" loading="${idx < 4 ? 'eager' : 'lazy'}" decoding="async" width="280" height="373">`
        : '<div class="rc-no-img" aria-hidden="true"></div>';
    const wa = whatsappHref(guiaWhatsAppMessage(guia, opcion, book));
    const qty = Number(book.available_quantity) || 0;
    return `<article class="rc-card">
  <a href="${escapeHtml(href)}" class="rc-img">${img}</a>
  <div class="rc-body">
    ${qty === 1 ? '<span class="gi-badge">Último ejemplar</span>' : ''}
    <a href="${escapeHtml(href)}" class="rc-title-link"><p class="rc-title">${visibleTitle}</p></a>
    ${book.author ? `<p class="rc-author">${escapeHtml(book.author)}</p>` : ''}
    <div class="rc-prices">
      <span class="rc-base">$${escapeHtml(priceStr)} UYU</span>
      ${promoWasHtml(book)}
      ${transfer ? `<span class="rc-transfer">12% menos por transferencia: $${escapeHtml(transfer)} UYU</span>` : ''}
      ${price >= FREE_SHIPPING_THRESHOLD_UYU ? '<span class="rc-free-shipping">Envío gratis</span>' : ''}
    </div>
    <div class="rc-actions">
      <a href="${escapeHtml(wa)}" class="rc-cta rc-wa" target="_blank" rel="noopener noreferrer" data-cta-location="guia_card" data-guia="${escapeHtml(guia.codigo)}" data-opcion="${escapeHtml(opcion.id)}" data-mlu="${escapeHtml(book.id)}">Consultar por WhatsApp</a>
      <a href="${escapeHtml(href)}" class="rc-cta">Ver ficha</a>
    </div>
  </div>
</article>`;
}

function opcionHtml(guia, opcion, idx, env) {
    const wa = whatsappHref(guiaWhatsAppMessage(guia, opcion));
    if (opcion.soloPedido) {
        return `<section class="gi-opcion" id="${escapeHtml(opcion.id)}" data-opcion="${escapeHtml(opcion.id)}">
    <h2>${escapeHtml(opcion.boton)}</h2>
    <p class="gi-pedido">${escapeHtml(guia.noLoVeo)} Escribinos y te pasamos precio y plazo antes de que decidas.</p>
    <a class="gi-btn" href="${escapeHtml(wa)}" target="_blank" rel="noopener noreferrer" data-cta-location="guia_pedido" data-guia="${escapeHtml(guia.codigo)}" data-opcion="${escapeHtml(opcion.id)}">Pedir un libro por WhatsApp</a>
  </section>`;
    }
    const cuerpo = opcion.items.length
        ? `<div class="grid">${opcion.items.map((b, i) => cardHtml(guia, opcion, b, idx === 0 ? i : 99, env)).join('\n')}</div>`
        : `<p class="gi-vacio">Por ahora no tenemos libros de esta opción en stock. ${escapeHtml(guia.noLoVeo)}</p>`;
    return `<section class="gi-opcion" id="${escapeHtml(opcion.id)}" data-opcion="${escapeHtml(opcion.id)}">
    <h2>${escapeHtml(opcion.boton)}${opcion.total ? ` <span class="gi-count">(${opcion.total})</span>` : ''}</h2>
    ${cuerpo}
    <a class="gi-btn gi-btn-sec" href="${escapeHtml(wa)}" target="_blank" rel="noopener noreferrer" data-cta-location="guia_opcion" data-guia="${escapeHtml(guia.codigo)}" data-opcion="${escapeHtml(opcion.id)}">Consultar por ${escapeHtml(opcion.boton.toLowerCase())}</a>
  </section>`;
}

function faqHtml(guia) {
    return `<section class="gi-faq" aria-label="Preguntas frecuentes">
    <h2>Preguntas frecuentes</h2>
    ${guia.preguntas.map(q => `<details><summary>${escapeHtml(q.p)}</summary><p>${escapeHtml(q.r)}</p></details>`).join('\n    ')}
  </section>`;
}

function otrasGuiasHtml(guia) {
    const otras = GUIAS.filter(g => g.slug !== guia.slug);
    return `<nav class="gi-otras" aria-label="Otras guías">
    <h2>Otras guías</h2>
    <ul>${otras.map(g => `<li><a href="${escapeHtml(guiaPath(g))}">${escapeHtml(g.tema)}</a></li>`).join('')}<li><a href="/catalogo">Todo el catálogo</a></li><li><a href="/pedir-libro/">Pedir un libro</a></li></ul>
  </nav>`;
}

function notFound() {
    return new Response('<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="robots" content="noindex"><title>Guía no encontrada | Amado Libros</title></head><body style="font-family:system-ui,sans-serif;max-width:640px;margin:4rem auto;padding:1rem"><h1>No encontramos esa guía</h1><p>Podés ver <a href="/catalogo">todo el catálogo</a> o <a href="/pedir-libro/">pedir un libro</a>.</p></body></html>', {
        status: 404,
        headers: { 'content-type': 'text/html;charset=UTF-8', 'cache-control': 'public, max-age=300' },
    });
}

function unavailable() {
    return new Response('<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="robots" content="noindex"><title>Guías | Amado Libros</title></head><body style="font-family:system-ui,sans-serif;max-width:640px;margin:4rem auto;padding:1rem"><h1>Estamos actualizando la guía</h1><p>Volvé en unos minutos. Mientras tanto podés ver <a href="/catalogo">todo el catálogo</a>.</p></body></html>', {
        status: 503,
        headers: { 'content-type': 'text/html;charset=UTF-8', 'cache-control': 'no-store', 'retry-after': '120' },
    });
}

export async function onRequest(ctx) {
    const guia = findGuia(String(ctx.params?.slug || '').replace(/\/$/, ''));
    if (!guia) return notFound();

    let catalog;
    try { catalog = await fetchCatalog(ctx); } catch { catalog = null; }
    if (!catalog || !Array.isArray(catalog.items)) return unavailable();

    const now = Date.now();
    const { totalPool, opciones } = selectGuia(guia, catalog.items);
    const path = guiaPath(guia);
    const canonical = `${BASE}${path}`;
    const description = guia.descripcion;
    const generalWa = whatsappHref(guiaWhatsAppMessage(guia, null));
    const primera = opciones.find(o => !o.soloPedido) || opciones[0];

    const jsonLd = [
        {
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: guia.h1,
            url: canonical,
            description,
            isPartOf: { '@type': 'WebSite', name: 'Amado Libros', url: BASE },
        },
        {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: guia.preguntas.map(q => ({
                '@type': 'Question',
                name: q.p,
                acceptedAnswer: { '@type': 'Answer', text: q.r },
            })),
        },
    ];

    const chips = opciones.map((o, i) => `<button type="button" class="gi-chip${i === 0 ? ' is-active' : ''}" data-target="${escapeHtml(o.id)}" data-wa="${escapeHtml(whatsappHref(guiaWhatsAppMessage(guia, o)))}" aria-pressed="${i === 0 ? 'true' : 'false'}">${escapeHtml(o.boton)}${o.total ? ` (${o.total})` : ''}</button>`).join('');

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(guia.title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta name="robots" content="index, follow">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="es_UY">
  <meta property="og:site_name" content="Amado Libros">
  <meta property="og:title" content="${escapeHtml(guia.title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:image" content="${BASE}/images/logo-amado.webp">
  ${faviconHeadHtml()}
  ${SITE_FONTS_HEAD}
  ${jsonLd.map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n  ')}
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#faf7f2;color:#1e293b;line-height:1.5}
    ${SITE_HEADER_STYLES}
    ${FOOTER_STYLES}
    ${WA_FLOAT_STYLES}
    .wrap{max-width:1100px;margin:0 auto;padding:1.25rem 1rem 3rem}
    .gi-hero{margin:0 0 1rem;padding:1.5rem 1.25rem;border-radius:1rem;background:#1f2a1f;color:#fff8f0}
    .gi-eyebrow{color:#e6b36a;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
    .gi-hero h1{font-family:"Playfair Display",Georgia,serif;font-size:1.65rem;line-height:1.2;margin:.3rem 0 .5rem}
    .gi-hero p{color:rgba(255,248,240,.85);font-size:.95rem;max-width:720px}
    .gi-hero a,.gi-btn{display:inline-flex;margin-top:.9rem;min-height:44px;align-items:center;padding:.6rem 1rem;border-radius:.6rem;background:#25d366;color:#0b2b17;font-weight:800;text-decoration:none}
    .gi-btn{background:#1a9e4b;color:#fff}
    .gi-btn-sec{background:#f5f0ea;color:#18120e;border:1px solid #d1c8be;margin-top:1rem}
    .gi-selector{margin:0 0 .5rem}
    .gi-selector h2{font-family:"Playfair Display",Georgia,serif;font-size:1.15rem;color:#1f2a1f;margin-bottom:.5rem}
    .gi-chips{display:flex;gap:.45rem;overflow-x:auto;padding-bottom:.4rem;-webkit-overflow-scrolling:touch}
    @media(min-width:900px){.gi-chips{flex-wrap:wrap;overflow:visible}}
    .gi-chip{flex:0 0 auto;display:inline-flex;align-items:center;min-height:44px;padding:.45rem .95rem;border:1px solid #d1c8be;border-radius:999px;background:#fff;color:#18120e;font-size:.88rem;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap}
    .gi-chip.is-active{background:#1f2a1f;color:#fff8f0;border-color:#1f2a1f}
    .gi-opcion{margin:1.5rem 0 0;scroll-margin-top:5rem}
    .gi-opcion h2{font-family:"Playfair Display",Georgia,serif;font-size:1.35rem;color:#1f2a1f;margin-bottom:.75rem}
    .gi-count{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;font-size:.85rem;color:#6b6157;font-weight:600}
    .gi-pedido,.gi-vacio{font-size:.95rem;color:#3f3a35;max-width:720px}
    .js-guia .gi-opcion[hidden]{display:none}
    .grid{display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
    @media(min-width:500px){.grid{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}}
    @media(min-width:900px){.grid{grid-template-columns:repeat(4,1fr)}}
    .rc-card{display:flex;flex-direction:column;background:#fff;border:1px solid #e2dbd0;border-radius:.75rem;overflow:hidden}
    .rc-img{display:block;aspect-ratio:3/4;background:#ede9e1;overflow:hidden;padding:.35rem}
    .rc-img img{width:100%;height:100%;object-fit:contain;display:block}
    .rc-no-img{width:100%;height:100%}
    .rc-body{padding:.875rem 1rem;display:flex;flex-direction:column;gap:.4rem;flex:1}
    .gi-badge{align-self:flex-start;padding:.18rem .55rem;border-radius:999px;background:#fff3dc;color:#8a5a0a;font-size:.68rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase}
    .rc-title{font-size:.95rem;font-weight:700;color:#18120e;line-height:1.25;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    .rc-title-link{text-decoration:none;color:inherit}
    .rc-author{font-size:.82rem;color:#6b6157;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .rc-prices{display:flex;flex-direction:column;gap:.2rem;margin-top:.2rem}
    .rc-base{font-size:1.05rem;color:#18120e;font-weight:800}
    .rc-transfer{font-size:.78rem;color:#a94e3d;font-weight:600}
    .rc-free-shipping{font-size:.78rem;color:#267a42;font-weight:700}
    .rc-actions{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:auto;padding-top:.4rem}
    .rc-cta{display:inline-flex;align-items:center;min-height:40px;padding:.35rem .85rem;border:1px solid #e2dbd0;border-radius:2rem;font-size:.82rem;font-weight:700;color:#18120e;background:#f5f0ea;text-decoration:none}
    .rc-cta.rc-wa{color:#fff;border-color:#1a9e4b;background:#1a9e4b}
    .gi-faq{margin:2rem 0 0;padding:1.25rem;border-radius:1rem;background:#fff;border:1px solid #e2dbd0}
    .gi-faq h2,.gi-help h2,.gi-otras h2{font-family:"Playfair Display",Georgia,serif;font-size:1.2rem;margin-bottom:.5rem;color:#1f2a1f}
    .gi-faq details{border-top:1px solid #eee6da;padding:.6rem 0}
    .gi-faq summary{cursor:pointer;font-weight:700;font-size:.95rem}
    .gi-faq p{margin-top:.4rem;font-size:.92rem;color:#3f3a35;max-width:720px}
    .gi-help{margin:2rem 0 0;padding:1.25rem;border-radius:1rem;background:#fff9ec;border:1px solid #e0d2b4}
    .gi-help p{font-size:.95rem;color:#3f3a35;max-width:720px}
    .gi-otras{margin:2rem 0 0}
    .gi-otras ul{list-style:none;display:flex;flex-wrap:wrap;gap:.5rem}
    .gi-otras a{display:inline-flex;align-items:center;min-height:40px;padding:.4rem .85rem;border:1px solid #d1c8be;border-radius:999px;background:#fff;color:#18120e;font-size:.85rem;font-weight:700;text-decoration:none}
  </style>
</head>
<body>
${siteHeaderHtml({ current: '' })}
<main class="wrap" id="guia" data-guia="${escapeHtml(guia.codigo)}">
  <section class="gi-hero">
    <p class="gi-eyebrow">${escapeHtml(guia.eyebrow)}</p>
    <h1>${escapeHtml(guia.h1)}</h1>
    <p>${escapeHtml(guia.intro)}</p>
    <a id="gi-hero-wa" href="${escapeHtml(whatsappHref(guiaWhatsAppMessage(guia, primera)))}" target="_blank" rel="noopener noreferrer" data-cta-location="guia_hero" data-guia="${escapeHtml(guia.codigo)}">Consultanos por WhatsApp</a>
  </section>
  <section class="gi-selector" aria-label="Qué estás buscando">
    <h2>¿Qué estás buscando?</h2>
    <div class="gi-chips" role="group" aria-label="Opciones">${chips}</div>
  </section>
  ${opciones.map((o, i) => opcionHtml(guia, o, i, ctx.env)).join('\n  ')}
  ${faqHtml(guia)}
  <section class="gi-help">
    <h2>${escapeHtml(guia.noLoVeo)}</h2>
    <p>Buscamos ediciones difíciles en España, Argentina y Estados Unidos. Escribinos el título, el autor o el ISBN y te pasamos precio y plazo antes de que decidas.</p>
    <a class="gi-btn" href="${escapeHtml(whatsappHref(guiaWhatsAppMessage(guia, { boton: 'un libro que no veo en la guía', soloPedido: true })))}" target="_blank" rel="noopener noreferrer" data-cta-location="guia_help" data-guia="${escapeHtml(guia.codigo)}">Pedirlo por WhatsApp</a>
  </section>
  ${otrasGuiasHtml(guia)}
</main>
${footerHtml(new Date(now).getFullYear(), path)}
${waFloatHtml(null, path)}
${SITE_HEADER_SCRIPT}
<script>
(function(){
  var main=document.getElementById('guia');
  if(!main||!document.querySelectorAll)return;
  var chips=Array.prototype.slice.call(main.querySelectorAll('.gi-chip'));
  var secciones=Array.prototype.slice.call(main.querySelectorAll('.gi-opcion'));
  var hero=document.getElementById('gi-hero-wa');
  if(!chips.length||!secciones.length)return;
  document.documentElement.className+=' js-guia';
  function mostrar(id,desplazar){
    chips.forEach(function(c){var on=c.getAttribute('data-target')===id;c.classList.toggle('is-active',on);c.setAttribute('aria-pressed',on?'true':'false');if(on&&hero&&c.getAttribute('data-wa'))hero.setAttribute('href',c.getAttribute('data-wa'));});
    secciones.forEach(function(s){if(s.getAttribute('data-opcion')===id)s.removeAttribute('hidden');else s.setAttribute('hidden','');});
    if(desplazar){var t=document.getElementById(id);if(t&&t.scrollIntoView)t.scrollIntoView({behavior:'smooth',block:'start'});}
  }
  chips.forEach(function(c){c.addEventListener('click',function(){mostrar(c.getAttribute('data-target'),true);});});
  mostrar(chips[0].getAttribute('data-target'),false);
})();
</script>
</body>
</html>`;

    return new Response(html, {
        headers: {
            'content-type': 'text/html;charset=UTF-8',
            'cache-control': promoAwareCacheControl(900, new Date(now), ctx.env),
            'x-guia-total': String(totalPool),
        },
    });
}
