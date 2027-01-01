import { presentAuthorName } from '../../shared/book-title-presentation.js';
import { displayBookTitle, editorialAuthor } from '../../shared/book-editorial-identity.js';
import { cleanBookDescription, cleanBookFormat, schemaDescription } from '../_shared/book-display-cleanup.js';
import { coverSources } from '../book-cover/[[path]].js';
import { googleReadyImage, googleFutureReadyImage, mlImageIdentity } from '../_shared/image-source-policy.js';
import { NON_BOOK_IMAGE_HASHES, isBookGalleryImage, cleanBookGallery } from '../_shared/book-gallery-policy.js';
import { findPreviewCover } from '../_shared/preview-cover.js';
/**
 * functions/libro/[[path]].js
 *
 * Fichas de producto SSR para amadolibros.com.
 * URLs: /libro/:id/:slug (canonical) | /libro/:id → 301 a canonical
 *
 * Fuente de datos: catalog.json en R2 (via URL pública + CF edge cache).
 * No depende de item:MLU... en KV (esas keys no existen).
 *
 * REGLAS DE SEGURIDAD:
 * - Todos los datos de KV/catálogo se escapan antes de insertarlos en HTML.
 * - JSON-LD generado con JSON.stringify, nunca concatenación manual.
 * - URLs de WhatsApp con encodeURIComponent.
 */

import { slugify } from '../_shared/slug.js';
import { buscarReemplazo, fichaRetiradaResponse, librosParecidos } from '../_shared/ficha-retirada.js';
import { siteHeaderHtml, SITE_HEADER_STYLES, SITE_FONTS_HEAD } from '../_shared/site-header.js';
// FICHAS-QUALITY-GUARD-1: fuente única sobre autoría genérica/ausente.
import { isGenericAuthor, realAuthor, stripGenericAuthorMention } from '../_shared/generic-author.js';
import { BASE, fetchCatalog, fetchPausedItem } from '../_shared/catalog.js';
import { stockPools } from '../_shared/stock-reservations.js';
import { stockLiveHtml } from '../_shared/stock-live.js';
import { delMismoAutor, esEncargoConPrecio, fetchVintageIndex } from '../_shared/vintage-web.js';
import { TEMAS_ENCARGO, temaEncargoPath, temaFrase } from '../_shared/encargo-temas.js';
import { directosDelAutor, ID_DIRECTO } from '../_shared/libros-directos.js';
import { promoAwareCacheControl, promoWasHtml } from '../_shared/web-promo.js';
import { transferDisplayPrice } from '../_shared/descuentos.js';
// QW3A: misma validación de ISBN→GTIN que ya usa el feed de Merchant — nunca
// inventa ni corrige dígitos, sólo evita publicar un ISBN mal formado.
import { isBookProduct, normalizeIsbnToGtin } from '../feed.xml.js';
import { applyBookEnrichment } from '../_shared/book-enrichment-registry.js';
import { previewCoverUrl as resolvePreviewCoverUrl } from '../_shared/preview-cover.js';
import { authorPathForName } from '../_shared/seo-authors.js';
import { PRODUCT_ID_REDIRECTS, PRODUCT_SEO_OVERRIDES } from '../_shared/seo-products.js';
import {
    bookCoverUrl,
    cloudflareImageUrl,
    PRODUCT_IMAGE_SIZES,
    responsiveImage,
} from '../_shared/cloudflare-images.js';
import {
    ensurePerf,
    perfNow,
    perfSummary,
    recordPerf,
    serverTimingValue,
} from '../_shared/perf.js';
// GLOBAL-SHELL-1: shell global compartido con Astro (marca, favicon, footer
// y burbuja de WhatsApp). Ver functions/_shared/brand.js.
import {
    faviconHeadHtml,
    footerHtml,
    FOOTER_STYLES,
    waFloatHtml,
    WA_FLOAT_STYLES,
} from '../_shared/brand.js';
import {
    buildBookWhatsAppMessage,
    whatsappHref,
} from '../../shared/whatsapp-messages.js';
import { isPausedProductInSeoCohort } from '../_shared/paused-seo-cohort.js';
import { deliveryBadgeHtml, DELIVERY_BADGE_STYLES } from '../../shared/delivery-badge.js';
import { googleRatingHtml, googleReviewsHtml } from '../../shared/google-reviews.js';
import { purchaseTrustHtml } from '../../shared/purchase-trust.js';
import { pruebaSocialHtml } from '../../shared/prueba-social.js';
import { familyCrossHtml, familyThemeForBook } from '../../shared/amado-family-cross.js';

const FREE_SHIPPING_THRESHOLD_UYU = 1500;

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g,  '&amp;')
        .replace(/</g,  '&lt;')
        .replace(/>/g,  '&gt;')
        .replace(/"/g,  '&quot;')
        .replace(/'/g,  '&#39;');
}

function safeJson(value) {
    return JSON.stringify(value).replace(/</g, '\\u003c');
}


function httpsImg(url) {
    return (url || '')
        .replace('http://', 'https://')
        .replace(/-I\.(jpg|jpeg|png|webp)(?=($|\?))/i, '-O.$1');
}

export function normalizeImages(item, previewCoverSrc = '') {
    const NON_BOOK_IMAGE_ASSETS = new Set([
        'D_768794-MLU78243849622_082024-O.jpg',
        'D_823347-MLU78243898758_082024-O.jpg',
        // Carteles de entrega, embalaje y logo verificados el 25/11/2026.
        'D_884143-MLU71032024881_082023-O.jpg',
        'D_838339-MLU70995270338_082023-O.jpg',
        'D_779639-MLU70995173764_082023-O.jpg',
    ]);
    const pictures = [];
    // Dos copias visualmente idénticas de portada/interior, con otros IDs ML.
    // Se excluyen solo en esta ficha; no se eliminan fotos de otros libros.
    const duplicates = item.id === 'MLU633445690' ? new Set([
        'D_NQ_NP_952436-MLA99508947388_112025-F.jpg',
        'D_NQ_NP_785404-MLA99992928035_112025-F.jpg',
    ]) : new Set();
    const seenAssets = new Set();

    if (Array.isArray(item.pictures)) {
        for (const picture of item.pictures) {
            if (typeof picture !== 'string') continue;
            const normalized = httpsImg(picture);
            const asset = normalized.split('/').pop()?.split('?')[0] || '';
            const identity = mlImageIdentity(normalized) || normalized;
            if (!NON_BOOK_IMAGE_ASSETS.has(asset) && isBookGalleryImage(normalized) && !duplicates.has(asset) && !seenAssets.has(identity)) {
                seenAssets.add(identity);
                pictures.push(normalized);
            }
        }
    }

    // `thumbnail` es una versión -I de la primera portada y no una foto
    // adicional. Solo se usa como fallback si ML no entregó pictures[].
    if (pictures.length === 0 && item.thumbnail) pictures.push(httpsImg(item.thumbnail));
    // Mercado Libre suele entregar menos, pero se preserva la galería oficial
    // completa con una guarda amplia y coherente con el proxy 0..15.
    const normalized = cleanBookGallery(pictures).slice(0, 16);
    if (previewCoverSrc && normalized.length > 0) normalized[0] = previewCoverSrc;
    if (previewCoverSrc && normalized.length === 0) normalized.push(previewCoverSrc);
    return normalized;
}

function formatCondition(condition) {
    const normalized = String(condition || '').toLowerCase();
    if (normalized === 'new') return 'Nuevo';
    if (normalized === 'used') return 'Usado';
    if (normalized === 'not_specified') return 'No especificada';
    return condition ? String(condition) : null;
}

function isValidDimensionValue(v) {
    if (v == null) return false;
    const s = String(v).trim();
    return s !== '' && s !== '-1' && !s.startsWith('-1 ');
}

const NON_BOOK_SCHEMA_DROP = Object.freeze([
    'isbn', 'author', 'publisher', 'numberOfPages', 'inLanguage', 'bookFormat',
    'bookEdition', 'datePublished', 'genre', 'translator', 'illustrator',
]);

function normalizePublisher(publisher) {
    if (!publisher) return null;
    const s = String(publisher).trim();
    if (!s || s.toUpperCase() === 'AMADO LIBROS') return null;
    return s;
}

function formatDimensions(dimensions) {
    if (!dimensions || typeof dimensions !== 'object') return null;

    const rows = [];
    if (isValidDimensionValue(dimensions.width))  rows.push(`Ancho ${dimensions.width}`);
    if (isValidDimensionValue(dimensions.height)) rows.push(`Alto ${dimensions.height}`);
    if (isValidDimensionValue(dimensions.length)) rows.push(`Largo ${dimensions.length}`);
    if (isValidDimensionValue(dimensions.weight)) rows.push(`Peso ${dimensions.weight}`);

    return rows.length ? rows.join(' · ') : null;
}

function detailRow(label, value) {
    if (value == null || value === '') return '';
    return `<div class="detail-row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

function renderGallery(images, safeTitle) {
    if (!images.length) return '';

    const displayImages = images.map(source => {
        const main = responsiveImage(source, {
            widths: [320, 480, 768, 1024],
            defaultWidth: 480,
            sizes: PRODUCT_IMAGE_SIZES,
        });
        return {
            src: main.src,
            srcset: main.srcset,
            sizes: main.sizes,
            thumb: cloudflareImageUrl(source, { width: 96, quality: 82 }),
            lightbox: cloudflareImageUrl(source, { width: 1024, quality: 88 }),
        };
    });
    const mainImage = displayImages[0];
    const multi = images.length > 1;
    const imagesJson = JSON.stringify(displayImages).replace(/</g, '\\u003c');
    const mainResponsiveAttrs = mainImage.srcset
        ? ` srcset="${escapeHtml(mainImage.srcset)}" sizes="${escapeHtml(mainImage.sizes)}"`
        : '';

    const thumbsHtml = multi
        ? `<div class="thumbs" role="group" aria-label="Más imágenes del libro">
${displayImages.map((image, i) => `    <button type="button" class="thumb-btn" data-idx="${i}" aria-label="${safeTitle} — imagen ${i + 1}" aria-current="${i === 0 ? 'true' : 'false'}"><img src="${escapeHtml(image.thumb)}" alt="${safeTitle} — imagen ${i + 1}" loading="lazy" decoding="async" width="56" height="56"></button>`).join('\n')}
  </div>`
        : '';

    const navBtns = multi
        ? `<button type="button" class="lb-btn lb-prev" aria-label="Imagen anterior">&#8592;</button>
      <button type="button" class="lb-btn lb-next" aria-label="Imagen siguiente">&#8594;</button>`
        : '';

    return `<div class="cover${multi ? ' has-thumbs' : ''}">
  <button type="button" class="cover-btn" id="gMainBtn" data-current-index="0" aria-label="Ampliar imagen de ${safeTitle}">
    <img class="cover-main" id="gMainImg" src="${escapeHtml(mainImage.src)}"${mainResponsiveAttrs} alt="${safeTitle}" loading="eager" decoding="async" fetchpriority="high" width="360" height="540" data-title="${safeTitle}">
  </button>
  ${thumbsHtml}
  <div id="glb" class="lb" role="dialog" aria-modal="true" aria-label="Galería de imágenes" tabindex="-1" hidden>
    <div class="lb-inner">
      <button type="button" class="lb-close" id="glbClose" aria-label="Cerrar galería">&#10005;</button>
      <img class="lb-img" id="glbImg" alt="${safeTitle}" decoding="async">
      <p class="lb-counter" id="glbCounter" aria-live="polite" aria-atomic="true">Imagen 1 de ${images.length}</p>
      <div class="lb-nav">${navBtns}</div>
    </div>
  </div>
</div>
<script>(function(){
  var imgs=${imagesJson},n=imgs.length,cur=0,opener=null;
  var lb=document.getElementById('glb');
  var lbImg=document.getElementById('glbImg');
  var lbCtr=document.getElementById('glbCounter');
  var mainBtn=document.getElementById('gMainBtn');
  var mainImg=document.getElementById('gMainImg');
  var title=mainImg.getAttribute('data-title')||'';
  lbImg.setAttribute('data-title',title);
  var thumbBtns=[].slice.call(document.querySelectorAll('.thumb-btn'));

  function selectThumb(idx){
    cur=idx;
    mainImg.src=imgs[idx].src;
    if(imgs[idx].srcset){
      mainImg.srcset=imgs[idx].srcset;
      mainImg.sizes=imgs[idx].sizes||'';
    }else{
      mainImg.removeAttribute('srcset');
      mainImg.removeAttribute('sizes');
    }
    mainImg.alt=title+' — imagen '+(idx+1);
    mainBtn.setAttribute('data-current-index',String(idx));
    thumbBtns.forEach(function(b,i){b.setAttribute('aria-current',i===idx?'true':'false');});
  }

  function openLb(idx,trigger){
    cur=idx;opener=trigger||mainBtn;
    lb.removeAttribute('hidden');
    document.body.style.overflow='hidden';
    updateLb();lb.focus();
  }

  function closeLb(){
    lb.setAttribute('hidden','');
    document.body.style.overflow='';
    if(opener){opener.focus();opener=null;}
  }

  function updateLb(){
    lbImg.src=imgs[cur].lightbox;
    lbImg.alt=title+' — imagen '+(cur+1);
    if(lbCtr)lbCtr.textContent='Imagen '+(cur+1)+' de '+n;
  }

  function prev(){cur=(cur-1+n)%n;updateLb();}
  function next(){cur=(cur+1)%n;updateLb();}

  mainBtn.addEventListener('click',function(){
    openLb(parseInt(mainBtn.getAttribute('data-current-index')||'0',10),mainBtn);
  });
  thumbBtns.forEach(function(btn,i){
    btn.addEventListener('click',function(){selectThumb(i);});
  });
  document.getElementById('glbClose').addEventListener('click',closeLb);
  lb.addEventListener('click',function(e){if(e.target===lb)closeLb();});
  var pB=document.querySelector('.lb-prev');
  var nB=document.querySelector('.lb-next');
  if(pB)pB.addEventListener('click',prev);
  if(nB)nB.addEventListener('click',next);
  document.addEventListener('keydown',function(e){
    if(lb.hasAttribute('hidden'))return;
    if(e.key==='Escape')closeLb();
    if(e.key==='ArrowLeft')prev();
    if(e.key==='ArrowRight')next();
  });
})();<\/script>`;
}

// FICHAS-QUALITY-GUARD-1: la lista local de autores genéricos se eliminó.
// Ahora se usa isGenericAuthor() de _shared/generic-author.js — una sola lista
// para ficha, relacionados, WhatsApp, JSON-LD y feed.

function authorKey(author) {
    return String(author || '').trim().toLocaleLowerCase('es').replace(/\s+/g, ' ');
}

/**
 * SEO-AUTOR: el catálogo activo ya está en memoria cuando se renderiza una
 * ficha. Reutilizarlo evita otra lectura de R2 y permite crear enlaces HTML
 * rastreables hacia otros títulos del mismo autor.
 */
export function selectRelatedBooks(catalogItems, item, limit = 4) {
    if (!Array.isArray(catalogItems) || !item) return [];

    const currentAuthor = authorKey(item.author);
    const requestedLimit = Math.min(4, Math.max(0, Number(limit) || 0));
    if (!currentAuthor || isGenericAuthor(currentAuthor) || requestedLimit === 0) return [];

    const seen = new Set([String(item.id || '')]);
    const related = [];
    for (const candidate of catalogItems) {
        const candidateId = String(candidate?.id || '');
        if (!candidateId || seen.has(candidateId)) continue;
        if (!candidate?.title || candidate.status !== 'active') continue;
        if ((Number(candidate.available_quantity) || 0) <= 0) continue;
        if (isGenericAuthor(candidate.author)) continue;
        if (authorKey(candidate.author) !== currentAuthor) continue;

        seen.add(candidateId);
        related.push(candidate);
        if (related.length === requestedLimit) break;
    }
    return related;
}

function renderRelatedBooks(relatedBooks, author, useCloudflareImages = true) {
    if (!Array.isArray(relatedBooks) || relatedBooks.length === 0) return '';

    const cards = relatedBooks.map((book) => {
        // FICHAS-QUALITY-GUARD-1: se limpia sólo el fragmento explícito
        // «de <autor genérico>» del texto VISIBLE (título de tarjeta y alt).
        // El título comercial almacenado no se modifica.
        const title = escapeHtml(stripGenericAuthorMention(book.title) || book.title);
        const visibleTitle = escapeHtml(displayBookTitle(book, stripGenericAuthorMention(book.title) || book.title));
        const href = `/libro/${encodeURIComponent(book.id)}/${slugify(book.title)}`;
        const source = useCloudflareImages
            ? bookCoverUrl(book.id)
            : normalizeImages(book)[0] || '';
        const image = responsiveImage(source, {
            widths: [120, 180, 240],
            defaultWidth: 180,
            sizes: '(max-width: 759px) calc(50vw - 40px), 180px',
        });
        const responsiveAttrs = image.srcset
            ? ` srcset="${escapeHtml(image.srcset)}" sizes="${escapeHtml(image.sizes)}"`
            : '';
        return `<li class="related-book">
      <a class="related-book-link" href="${escapeHtml(href)}">
        ${image.src ? `<img class="related-book-cover" src="${escapeHtml(image.src)}"${responsiveAttrs} alt="Portada de ${title}" loading="lazy" width="120" height="180" decoding="async">` : ''}
        <span class="related-book-title">${visibleTitle}</span>
      </a>
    </li>`;
    }).join('\n');

    // FICHAS-QUALITY-GUARD-1: sin autoría real no se puede decir "Otros libros
    // de X". El bloque conserva su valor de navegación con un heading neutro.
    const realName = realAuthor(author);
    const authorPath = realName ? authorPathForName(realName) : null;
    const heading = !realName
        ? 'Libros relacionados'
        : authorPath
            ? `Otros libros de <a href="${escapeHtml(authorPath)}">${escapeHtml(realName)}</a>`
            : `Otros libros de ${escapeHtml(realName)}`;
    return `<section class="related-books" aria-labelledby="related-books-title">
    <h2 id="related-books-title">${heading}</h2>
    <ul class="related-books-grid">${cards}</ul>
  </section>`;
}

function renderEditorialEnrichment(editorial) {
    if (!editorial || typeof editorial !== 'object') return '';
    const paragraphs = Array.isArray(editorial.paragraphs)
        ? editorial.paragraphs.map(value => String(value || '').trim()).filter(Boolean)
        : [];
    if (!paragraphs.length || !editorial.heading) return '';

    const highlights = Array.isArray(editorial.highlights)
        ? editorial.highlights.map(value => String(value || '').trim()).filter(Boolean)
        : [];
    const links = Array.isArray(editorial.links)
        ? editorial.links.filter(link =>
            link && typeof link.href === 'string' && link.href.startsWith('/') && link.label
          )
        : [];

    return `<section class="editorial-enrichment" aria-labelledby="editorial-enrichment-heading">
      ${editorial.eyebrow ? `<p class="editorial-eyebrow">${escapeHtml(editorial.eyebrow)}</p>` : ''}
      <h2 id="editorial-enrichment-heading">${escapeHtml(editorial.heading)}</h2>
      ${paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join('\n')}
      ${highlights.length ? `<h3>${escapeHtml(editorial.highlights_heading || 'Características comprobadas')}</h3>
      <ul>${highlights.map(value => `<li>${escapeHtml(value)}</li>`).join('')}</ul>` : ''}
      ${editorial.decision_heading && editorial.decision_copy ? `<div class="editorial-decision">
        <h3>${escapeHtml(editorial.decision_heading)}</h3>
        <p>${escapeHtml(editorial.decision_copy)}</p>
      </div>` : ''}
      ${links.length ? `<div class="editorial-links">${links.map(link =>
        `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)} →</a>`
      ).join('')}</div>` : ''}
    </section>`;
}

// ---------------------------------------------------------------------------
// Respuestas de error
// ---------------------------------------------------------------------------

function notFound() {
    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Libro no encontrado — Amado Libros</title>
  <meta name="robots" content="noindex">
  ${faviconHeadHtml()}
  <style>
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
         max-width:600px;margin:4rem auto;padding:1rem;text-align:center;color:#1e293b}
    a{color:#3b82f6}
  </style>
</head>
<body>
  <h1 style="font-size:1.5rem;margin-bottom:1rem">Libro no encontrado</h1>
  <p style="color:#64748b;margin-bottom:1.5rem">
    Este libro no está disponible en el catálogo.
  </p>
  <a href="/">← Volver al catálogo</a>
</body>
</html>`;
    return new Response(html, {
        status: 404,
        headers: { 'content-type': 'text/html;charset=UTF-8' },
    });
}

// ---------------------------------------------------------------------------
// Render HTML completo de la ficha
// ---------------------------------------------------------------------------

export function renderPage(item, slug, isPreview, waitlistSiteKey, previewCoverSrc = '', relatedBooks = [], googleImages = null, permanentSources = null, stockLive = null) {
    const canonicalUrl = `${BASE}/libro/${item.id}/${slug}`;
    const safeTitle    = escapeHtml(item.title);
    // Título para leer en pantalla (h1 y miga): conectores en minúscula.
    // <title>, meta, JSON-LD y alt siguen con el título fuente.
    // Cuando el ISBN tiene título editorial verificado, se muestra ese.
    const visibleTitle = displayBookTitle(item);
    const safeVisibleTitle = escapeHtml(visibleTitle);
    // B11: los textos alternativos describen la portada sin arrastrar una
    // autoría genérica del título comercial. El título almacenado, el slug,
    // el canonical y la identidad de carrito permanecen intactos.
    const safeImageTitle = escapeHtml(stripGenericAuthorMention(item.title) || item.title);
    // FICHAS-QUALITY-GUARD-1: 'Desconocido', 'Unknown', 'Varios autores'… no
    // son autoría. displayAuthor queda null y TODA superficie que dependa de
    // él (fila Autor, JSON-LD, WhatsApp, relacionados, meta description) omite
    // el dato en vez de imprimir un nombre falso. Nunca se sustituye.
    const displayAuthor = realAuthor(item.author);
    const safeAuthor   = displayAuthor ? escapeHtml(displayAuthor) : null;
    const editorial = item._amadoEditorial && typeof item._amadoEditorial === 'object'
        ? item._amadoEditorial
        : null;
    const enrichmentSchema = item._amadoSchema && typeof item._amadoSchema === 'object'
        ? item._amadoSchema
        : null;
    const seoOverride  = PRODUCT_SEO_OVERRIDES[item.id] || null;
    // Libro que traemos por encargo con precio publicado (vintage-web.js).
    const encargo = esEncargoConPrecio(item);
    const autorTitulo = encargo && displayAuthor && item.title.length + displayAuthor.length <= 70 ? `, ${displayAuthor}` : '';
    const documentTitle = escapeHtml(seoOverride?.title || editorial?.seo_title || (encargo ? `${item.title}${autorTitulo} | Por encargo en Uruguay` : item.title));
    const temaEncargo = encargo ? (item.categorias || []).map(ruta => ruta[0]).find(t => TEMAS_ENCARGO.has(t)) || '' : '';
    const plazoEncargo = encargo && Number(item.plazo_dias) > 0 ? Number(item.plazo_dias) : null;
    const indexWhenPaused = seoOverride?.indexWhenPaused === true ||
        isPausedProductInSeoCohort(item.id) || (encargo && item.indexable === true);
    const originalSources = normalizeImages(item);
    const catalogSources = coverSources(item);
    const sourceImages = normalizeImages(item, previewCoverSrc);
    const images       = cleanBookGallery(permanentSources || (isPreview
        ? sourceImages
        : sourceImages.map((source, position) => {
            const catalogPosition = catalogSources.indexOf(originalSources[position]);
            return catalogPosition >= 0 ? bookCoverUrl(item.id, catalogPosition) : source;
        })));
    const img          = images[0] || '';
    const cartThumbnail = responsiveImage(img, {
        widths: [240],
        defaultWidth: 240,
        sizes: '240px',
    }).src;
    // Las redes sociales suelen bloquear imágenes servidas directamente por
    // mlstatic. La portada social sale desde nuestro dominio y el proxy valida
    // el MLU antes de obtenerla, para que WhatsApp/Facebook reciban HTTP 200.
    const socialImage  = `${BASE}/book-cover/${encodeURIComponent(item.id)}/cover.jpg`;
    const price         = Number(item.price) || 0;
    const currency      = String(item.currency || item.currency_id || 'UYU').trim().toUpperCase() || 'UYU';
    const checkoutCurrencySupported = currency === 'UYU';
    const priceUY       = price.toLocaleString('es-UY');
    // Con el tope de 25 % (descuentos.js), un libro ya en liquidación no suma
    // el 12 % por transferencia: se muestra un único precio final.
    const transferAmount = transferDisplayPrice(item);
    const transferPrice = transferAmount === null ? '' : transferAmount.toLocaleString('es-UY');
    const transferSaving = transferAmount === null ? '' : (price - transferAmount).toLocaleString('es-UY');
    const installment   = Math.round(price / 12).toLocaleString('es-UY');
    const stockQty      = Number(item.available_quantity) || 0;
    const inStock       = item.status === 'active' && stockQty > 0;
    const sellableInCheckout = inStock && checkoutCurrencySupported;
    const hasFreeShipping = sellableInCheckout && price >= FREE_SHIPPING_THRESHOLD_UYU;
    const condition     = formatCondition(item.condition);
    const dimensions    = item.dimensions_text || formatDimensions(item.dimensions);
    const bibliographic = item.bibliographic && typeof item.bibliographic === 'object'
        ? item.bibliographic
        : {};
    const editorialHtml = renderEditorialEnrichment(editorial);
    const rawDescription = cleanBookDescription(item.description);
    const description = item.id === 'MLU640785075'
        ? rawDescription.replace('universidadá Morrieá Schwartz', 'universidad, Morrie Schwartz')
            .replace(/\bdespues\b/g, 'después').replace(/\btraves\b/g, 'través')
        : rawDescription;
    const descriptionHtml = description && (!editorial || editorial.show_original_description)
        ? `<div class="book-description"><h2>Descripción</h2><p>${escapeHtml(description)}</p></div>`
        : '';
    const waMessage = buildBookWhatsAppMessage({
        title: item.title,
        author: displayAuthor,
        page: canonicalUrl,
        available: inStock,
        unsupportedCurrency: inStock && !checkoutCurrencySupported,
        ...(encargo ? { encargoConPrecio: true, price: `$${priceUY} UYU` } : {}),
    });
    const waLink = whatsappHref(waMessage);
    const relatedBooksHtml = renderRelatedBooks(relatedBooks, displayAuthor, !isPreview);
    // Cruce con Amado Vintage por tema (tango -> Discos y música, etc.).
    const familyCross = familyCrossHtml(familyThemeForBook({
        title: item.title,
        genre: bibliographic.genre,
        subjects: bibliographic.subjects,
    }));
    const viewItemAnalytics = {
        dedupeKey: `view_item_${item.id}`,
        ...(sellableInCheckout ? { value: price } : {}),
        items: [{
            item_id: item.id,
            item_name: item.title,
            ...(sellableInCheckout ? { price } : {}),
            quantity: 1,
        }],
    };

    // Meta ViewContent: mismo libro y precio que view_item de GA4.
    const viewContentMeta = {
        ...(sellableInCheckout ? { value: price } : {}),
        items: [{ id: item.id, quantity: 1, ...(sellableInCheckout ? { price } : {}) }],
    };

    const essentialRows = [
        displayAuthor ? detailRow('Autor', editorialAuthor(item) || presentAuthorName(displayAuthor)) : '',
        detailRow('ISBN', item.isbn),
        detailRow('Idioma', bibliographic.language),
        detailRow('Formato', cleanBookFormat(bibliographic.format)),
        detailRow('Condición', condition),
    ].filter(Boolean).join('\n');
    const essentialHtml = essentialRows ? `<dl class="details book-essentials" aria-label="Datos del libro">${essentialRows}</dl>` : '';
    const detailRows = [
        detailRow('Editorial', normalizePublisher(item.publisher)),
        item.pages ? detailRow('Páginas', `${item.pages}`) : '',
        detailRow('Edición', bibliographic.edition),
        detailRow('Año', bibliographic.publication_year),
        detailRow('Fecha de publicación', bibliographic.publication_date),
        detailRow('Género', bibliographic.genre),
        detailRow('Temas', Array.isArray(bibliographic.subjects)
            ? bibliographic.subjects.map(value => String(value || '').trim()).filter(Boolean).join(' · ')
            : ''),
        detailRow('Colección', bibliographic.collection),
        detailRow('Traductor/a', bibliographic.translator),
        detailRow('Ilustrador/a', bibliographic.illustrator),
        detailRow('Subtítulo', bibliographic.subtitle),
        detailRow('Medidas', dimensions),
        // CF-STOCK-1-UX-FIX: la fila "Disponibilidad" solo tiene sentido
        // cuando hay stock que mostrar. Para no disponibles, la jerarquía
        // comercial (ver más abajo) ya cubre el mensaje — repetirlo acá
        // sería la tercera vez que la ficha dice "no disponible".
        inStock
            ? detailRow('Disponibilidad', `${stockQty} disponible${stockQty === 1 ? '' : 's'}`)
            : '',
    ].filter(Boolean).join('\n');
    const moreDetailsHtml = detailRows || descriptionHtml
        ? `<details class="book-more">
      <summary>Ver más sobre este libro</summary>
      ${descriptionHtml}
      ${detailRows ? `<dl class="details">${detailRows}</dl>` : ''}
    </details>`
        : '';

    const defaultMetaDesc = sellableInCheckout
        ? (safeAuthor
            ? `Comprá &quot;${safeTitle}&quot; de ${safeAuthor} en Amado Libros. Transferencia: $${transferPrice} UYU. Envíos a todo Uruguay.`
            : `Comprá &quot;${safeTitle}&quot; en Amado Libros. Transferencia: $${transferPrice} UYU. Envíos a todo Uruguay.`)
        : inStock
          ? `Consultá precio y forma de pago de &quot;${safeTitle}&quot;, publicado en ${escapeHtml(currency)}, en Amado Libros.`
        : encargo
          ? `&quot;${safeTitle}&quot;${safeAuthor ? ` de ${safeAuthor}` : ''} por encargo en Uruguay: $${priceUY} UYU.${plazoEncargo ? ` Lo recibimos en unos ${plazoEncargo} días.` : ''} Pedilo por WhatsApp en Amado Libros.`
        : indexWhenPaused
          ? (safeAuthor
              ? `Buscamos &quot;${safeTitle}&quot; de ${safeAuthor} por encargo en Uruguay. Consultá disponibilidad, edición, precio y demora.`
              : `Buscamos &quot;${safeTitle}&quot; por encargo en Uruguay. Consultá disponibilidad, edición, precio y demora.`)
          : `Pedí un aviso cuando &quot;${safeTitle}&quot; vuelva a estar disponible en Amado Libros. También podemos buscarlo por encargo.`;
    const metaDesc = seoOverride?.description
        ? escapeHtml(seoOverride.description)
        : editorial?.meta_description
          ? escapeHtml(editorial.meta_description)
          : defaultMetaDesc;
    const seoOpportunityHtml = seoOverride?.heading && seoOverride?.copy
        ? `<section class="seo-opportunity" aria-labelledby="seo-opportunity-heading">
      <h2 id="seo-opportunity-heading">${escapeHtml(seoOverride.heading)}</h2>
      <p>${escapeHtml(seoOverride.copy)}</p>
      ${seoOverride.link ? `<a href="/catalogo?q=${encodeURIComponent(seoOverride.link.query)}">${escapeHtml(seoOverride.link.text)}</a>` : ''}
    </section>`
        : '';

    // JSON-LD — generado con JSON.stringify, nunca concatenación
    // SCHEMA-NON-BOOK-1: el catálogo también publica discos, revistas,
    // mazos y antigüedades. Declararlos `Book` es un dato estructurado falso,
    // así que se reusa la misma regla que ya deja fuera de Merchant a lo que
    // no es libro. Sin oferta vendible un `Product` pelado dispara el error
    // "falta offers, review o aggregateRating" en Search Console, por eso en
    // ese caso queda como `Thing`. Los pausados no traen `domain_id`: sin
    // dominio no hay evidencia de que no sea un libro y se mantiene `Book`.
    const isBook = !String(item?.domain_id || '').trim() || isBookProduct(item);
    const schemaProduct = {
        '@context': 'https://schema.org',
        '@type':    isBook ? ['Product', 'Book'] : (sellableInCheckout ? 'Product' : 'Thing'),
        'name':     item.title,
        ...(seoOverride?.alternateName ? { alternateName: seoOverride.alternateName } : {}),
        ...(images.length ? { image: images } : {}),
        'description': schemaDescription(description) || (displayAuthor ? `${item.title} — ${displayAuthor}` : item.title),
        'sku':      item.id,
    };
    // La calidad determina la preferencia, no la existencia de la foto.
    // [] también puede significar que falló la lectura del índice de R2.
    // Conservamos la primera portada real de la galería en ambos casos;
    // si no existe ninguna, no inventamos una ni usamos el logo.
    if (googleImages?.length) schemaProduct.image = googleImages;
    else if (googleImages !== null && images.length) schemaProduct.image = images.slice(0, 1);
    if (sellableInCheckout) {
        schemaProduct.offers = {
            '@type':        'Offer',
            'url':          canonicalUrl,
            'priceCurrency': currency,
            'price':        String(price),
            'availability': 'https://schema.org/InStock',
            'seller': {
                '@type': 'OnlineStore',
                '@id': `${BASE}/#bookstore`,
                'name': 'Amado Libros',
                'url': `${BASE}/`,
            },
            'shippingDetails': {
                '@type': 'OfferShippingDetails',
                'hasShippingService': {
                    '@id': `${BASE}/envios#shipping-service`,
                },
            },
            'hasMerchantReturnPolicy': {
                '@id': `${BASE}/devoluciones#merchant-return-policy`,
            },
        };
    }
    // Por encargo con precio: BackOrder es el valor que Google define para lo que se pide hoy y se despacha cuando llega.
    if (encargo) {
        schemaProduct.offers = {
            '@type': 'Offer',
            'url': canonicalUrl,
            'priceCurrency': 'UYU',
            'price': String(price),
            'availability': 'https://schema.org/BackOrder',
            'itemCondition': 'https://schema.org/NewCondition',
            'eligibleRegion': { '@type': 'Country', 'name': 'UY' },
            ...(plazoEncargo ? { 'deliveryLeadTime': { '@type': 'QuantitativeValue', 'value': plazoEncargo, 'unitCode': 'DAY' } } : {}),
            'seller': { '@type': 'OnlineStore', '@id': `${BASE}/#bookstore`, 'name': 'Amado Libros', 'url': `${BASE}/` },
        };
    }
    // FICHAS-QUALITY-GUARD-1: sin autoría real no se declara `author` en el
    // JSON-LD. Un Person llamado "Desconocido" es un dato estructurado falso.
    if (displayAuthor) {
        schemaProduct.author = { '@type': 'Person', 'name': displayAuthor };
    }
    // QW3A: sólo se publica un ISBN que valide como ISBN-13/ISBN-10 real (la
    // misma regla que ya usa Merchant); si además valida, se suma `gtin`
    // (ISBN-13) como identificador adicional — dato que ya existe, sin
    // inventar ni corregir dígitos.
    const isbnResult = normalizeIsbnToGtin(item.isbn);
    if (isbnResult.valid) {
        schemaProduct.isbn = isbnResult.gtin;
        schemaProduct.gtin = isbnResult.gtin;
    }
    const realPublisher = normalizePublisher(item.publisher);
    if (realPublisher) {
        schemaProduct.publisher = { '@type': 'Organization', 'name': realPublisher };
    }
    if (item.pages) {
        schemaProduct.numberOfPages = Number(item.pages);
    }
    if (bibliographic.language) {
        schemaProduct.inLanguage = bibliographic.language;
    }
    if (cleanBookFormat(bibliographic.format)) {
        schemaProduct.bookFormat = cleanBookFormat(bibliographic.format);
    }
    if (bibliographic.edition) {
        schemaProduct.bookEdition = bibliographic.edition;
    }
    if (bibliographic.publication_year) {
        schemaProduct.datePublished = String(bibliographic.publication_year);
    }
    if (bibliographic.genre) {
        schemaProduct.genre = bibliographic.genre;
    }
    if (Array.isArray(bibliographic.subjects) && bibliographic.subjects.length) {
        schemaProduct.keywords = bibliographic.subjects.map(value => String(value || '').trim()).filter(Boolean).slice(0, 6);
    }
    if (bibliographic.translator) {
        schemaProduct.translator = { '@type': 'Person', 'name': bibliographic.translator };
    }
    if (bibliographic.illustrator) {
        schemaProduct.illustrator = { '@type': 'Person', 'name': bibliographic.illustrator };
    }
    if (enrichmentSchema?.inLanguage) schemaProduct.inLanguage = enrichmentSchema.inLanguage;
    if (enrichmentSchema?.bookFormat) schemaProduct.bookFormat = enrichmentSchema.bookFormat;
    if (enrichmentSchema?.bookEdition) schemaProduct.bookEdition = enrichmentSchema.bookEdition;
    if (enrichmentSchema?.datePublished) schemaProduct.datePublished = enrichmentSchema.datePublished;
    if (enrichmentSchema?.genre) schemaProduct.genre = enrichmentSchema.genre;
    if (!isBook) {
        // Propiedades que sólo existen para `Book`/`CreativeWork`. El `gtin`
        // validado se conserva: es un identificador de producto, no de libro.
        for (const key of NON_BOOK_SCHEMA_DROP) delete schemaProduct[key];
    }
    if (schemaProduct.offers && item.condition === 'new') {
        schemaProduct.offers.itemCondition = 'https://schema.org/NewCondition';
    } else if (schemaProduct.offers && item.condition === 'used') {
        schemaProduct.offers.itemCondition = 'https://schema.org/UsedCondition';
    }

    const promoNoteHtml = sellableInCheckout ? promoWasHtml(item) : '';

    const priceHtml = sellableInCheckout
        ? `<div class="price-box">
      <div class="price-main">
        <span class="price-main-label">Precio web/tarjeta:</span>
        <strong>$${priceUY} UYU</strong>
        ${promoNoteHtml}
      </div>
      <div class="price-installment">Hasta 12 cuotas de aprox. $${installment} UYU</div>
      ${transferAmount === null ? '' : `<div class="price-transfer">
        <span class="price-transfer-line">12% menos por transferencia: <strong>$${transferPrice} UYU</strong></span>
        <span class="price-saving">Ahorrás $${transferSaving} UYU</span>
      </div>`}
      ${hasFreeShipping ? '<div class="price-free-shipping">Envío gratis</div>' : ''}
    </div>`
        : inStock
          ? `<div class="order-box">
      <strong>Precio publicado: ${escapeHtml(currency)} ${escapeHtml(priceUY)}</strong>
      <span>Esta publicación no se convierte automáticamente a UYU. Consultanos para confirmar precio y forma de pago, o comprala directamente en MercadoLibre.</span>
    </div>`
        : encargo
          ? `<div class="price-box">
      <div class="price-main">
        <span class="price-main-label">Precio por encargo:</span>
        <strong>$${priceUY} UYU</strong>
      </div>
      <div class="price-installment">${plazoEncargo ? `Lo recibimos en unos ${plazoEncargo} días y coordinamos la entrega con vos.` : 'Te confirmamos la fecha de entrega.'}</div>
    </div>`
        : `<div class="order-box">
      <strong>¿Buscás este libro?</strong>
      <span>Podemos intentar conseguirlo por encargo. Consultanos y verificamos disponibilidad, edición y precio.</span>
    </div>`;

    const trustHtml = inStock ? purchaseTrustHtml({ compact: true }) : '';

    // Quien prefiere comprar por Mercado Libre tiene que llegar a NUESTRA
    // publicación: si el enlace queda chico al pie, la persona busca el libro
    // por su cuenta en Mercado Libre y puede terminar comprándole a otro
    // vendedor. Por eso va como botón, junto a la compra, y abre la
    // publicación exacta de este libro. Lleva el amarillo, el logo y la
    // letra de Mercado Libre (pedido de Seba) para que se reconozca al toque.
    // En publicaciones de catálogo el enlace puede abrir la página del
    // producto, donde vende quien gana la posición principal: ahí queda el
    // aviso chico al pie, para no mandar la venta a otro vendedor.
    const mlCatalogListing = item.catalog_listing === true
        || /\/(?:p|up)\/MLU/i.test(String(item.permalink || ''));
    const showMlChannel = sellableInCheckout && Boolean(item.permalink);
    const otherChannelHtml = showMlChannel && !mlCatalogListing
        ? `<div class="other-channel">
      <span class="other-channel-label">¿Preferís comprarlo por MercadoLibre?</span>
      <a class="btn btn-ml-own" data-cta-location="ficha_boton" href="${escapeHtml(item.permalink)}" target="_blank" rel="noopener noreferrer">
        <img class="btn-ml-own-logo" src="/images/mercadolibre-logo.webp" alt="" width="134" height="34" loading="lazy" decoding="async">
        <span class="btn-ml-own-text">Comprar en MercadoLibre</span>
        <span class="btn-ml-own-store">tienda Amado Libros</span>
      </a>
    </div>`
        : '';
    const otherChannelFootHtml = showMlChannel && mlCatalogListing
        ? `<p class="other-channel-foot">Este libro también está en nuestra tienda de MercadoLibre: <a data-cta-location="ficha_enlace" href="${escapeHtml(item.permalink)}" target="_blank" rel="noopener noreferrer">
        Comprar en MercadoLibre
      </a></p>`
        : '';
    const actionHtml = sellableInCheckout
        ? `<button
        type="button"
        class="btn btn-cart"
        data-action="add-to-cart"
        data-id="${escapeHtml(item.id)}"
        data-title="${escapeHtml(item.title)}"
        data-price="${price}"
        data-thumbnail="${escapeHtml(cartThumbnail)}"
        data-max-qty="${stockQty}"
      >
        <span data-cart-label>Agregar al carrito</span>
      </button>
      <div class="purchase-alternatives" aria-label="Ayuda con este libro">
      <a class="btn btn-wa" href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer">
        Consultar sobre el libro o la entrega
      </a>
      </div>
      ${otherChannelHtml}`
        : inStock
          ? `<a class="btn btn-wa" href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer">
        Consultar precio y forma de pago
      </a>
      <a class="btn btn-ml" href="${escapeHtml(item.permalink)}" target="_blank" rel="noopener noreferrer">
        Comprar en MercadoLibre
      </a>`
        : `<a class="btn btn-wa" href="${escapeHtml(waLink)}" target="_blank" rel="noopener noreferrer">
        ${encargo ? 'Encargar por WhatsApp' : 'Consultar si podemos conseguirlo'}
      </a>
      ${waitlistSiteKey && !encargo ? `<form class="waitlist-form" id="aviso-stock" novalidate>
        <label for="waitlist-email">O dejanos tu WhatsApp o correo y te avisamos</label>
        <div class="waitlist-row">
          <input id="waitlist-email" name="email" type="text" inputmode="email"
                 autocomplete="email" maxlength="254" required
                 placeholder="099 123 456 o tu@email.com">
          <button class="btn btn-waitlist" type="submit">Avisame cuando llegue</button>
        </div>
        <div class="waitlist-hp" aria-hidden="true">
          <label>Empresa <input name="company" type="text" tabindex="-1" autocomplete="off"></label>
        </div>
        <div class="cf-turnstile" data-sitekey="${escapeHtml(waitlistSiteKey)}"
             data-action="stock_waitlist" data-theme="light"></div>
        <p class="waitlist-status" id="waitlist-status" role="status" aria-live="polite"></p>
      </form>` : ''}`;

    // Por encargo con precio: respuesta corta y verificable a «¿cómo consigo este libro en Uruguay?», con la reputación de la librería.
    const encargoHtml = encargo ? `<section class="encargo-como" aria-labelledby="encargo-como">
      <h2 id="encargo-como">Cómo conseguir este libro en Uruguay</h2>
      <p>En Amado Libros traemos «${safeVisibleTitle}» a Uruguay por encargo. Cuesta $${priceUY}${plazoEncargo ? ` y lo recibimos en unos ${plazoEncargo} días` : ''}. Nos escribís por WhatsApp, te confirmamos la disponibilidad y la fecha antes de reservar, y coordinamos la entrega en Montevideo o el envío a todo el país.</p>
      ${googleRatingHtml()}
      <p><a href="${temaEncargo ? temaEncargoPath(temaEncargo) : '/libros-por-encargo'}">${temaEncargo ? `Más libros de ${escapeHtml(temaFrase(temaEncargo))} por encargo` : 'Más libros por encargo'}</a></p>
    </section>` : '';

    const schemaBreadcrumb = {
        '@context': 'https://schema.org',
        '@type':    'BreadcrumbList',
        'itemListElement': [
            { '@type': 'ListItem', 'position': 1, 'name': 'Inicio', 'item': `${BASE}/` },
            // Mismo camino que se ve en la página. En las fichas sin precio lo suma el middleware.
            ...(encargo ? [{ '@type': 'ListItem', 'position': 2, 'name': 'Libros por encargo', 'item': `${BASE}/libros-por-encargo` }] : []),
            { '@type': 'ListItem', 'position': encargo ? 3 : 2, 'name': item.title.substring(0, 80) },
        ],
    };

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${documentTitle} | Amado Libros</title>
  <meta name="description" content="${metaDesc}">
  <meta name="robots" content="${isPreview || (!inStock && !indexWhenPaused) ? 'noindex, follow' : 'index, follow'}">
  <link rel="canonical" href="${canonicalUrl}">
  ${faviconHeadHtml()}

  <meta property="og:type"        content="product">
  <meta property="og:url"         content="${canonicalUrl}">
  <meta property="og:title"       content="${documentTitle} | Amado Libros">
  <meta property="og:description" content="${metaDesc}">
  <meta property="og:image"       content="${escapeHtml(socialImage)}">
  <meta property="og:image:secure_url" content="${escapeHtml(socialImage)}">
  <meta property="og:image:alt"   content="Portada de ${safeImageTitle}">
  <meta property="og:locale"      content="es_UY">
  <meta property="og:site_name"   content="Amado Libros">

  <meta name="twitter:card"        content="summary_large_image">
  <meta name="twitter:title"       content="${documentTitle} | Amado Libros">
  <meta name="twitter:description" content="${metaDesc}">
  <meta name="twitter:image"       content="${escapeHtml(socialImage)}">
  <meta name="twitter:image:alt"   content="Portada de ${safeImageTitle}">

  <script type="application/ld+json">${safeJson(schemaProduct)}</script>
  <script type="application/ld+json">${safeJson(schemaBreadcrumb)}</script>
  <script src="/cart.js" defer></script>
  <script src="/search-autocomplete.js" defer></script>

  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
         background:#faf7f2;color:#1e293b;line-height:1.6}
    a{color:#a94e3d}
    ${SITE_HEADER_STYLES}
    nav{background:white;padding:.5rem 1.25rem;font-size:.85rem;
        border-bottom:1px solid #e2e8f0;color:#64748b}
    nav a{color:#a94e3d;text-decoration:none}
    /* Migas de pan: subrayadas para distinguirse del texto gris (link-in-text-block). */
    body>nav a{text-decoration:underline;text-underline-offset:.18em}
    main{max-width:940px;margin:1.5rem auto;padding:0 1rem;
         display:grid;grid-template-columns:minmax(0,1fr);gap:1.75rem}
    .cover,.info{min-width:0}
    @media(min-width:640px){main{grid-template-columns:minmax(0,380px) minmax(0,1fr)}
      /* La columna de datos es mucho más larga que la tapa: la tapa acompaña
         al bajar en vez de dejar media pantalla vacía. La celda ocupa el alto
         de la fila y lo fijo son la tapa y las miniaturas: así frenan al
         terminar la fila y no se montan sobre las secciones de abajo. */
      main>.cover{align-self:stretch}
      main>.cover>.cover-btn,main>.cover>.thumbs{position:sticky;top:9.75rem;align-self:flex-start}}
    /* Celular: la tapa ocupaba toda la primera pantalla y el precio quedaba
       dos pantallas abajo. Tapa centrada y contenida, miniaturas en una fila. */
    @media(max-width:639px){
      main{margin-top:1rem;gap:1.1rem}
      main .cover-main{width:auto;height:auto;max-width:100%;max-height:38vh;margin:0 auto;object-fit:contain}
      .cover-btn{text-align:center}
      main .thumbs{width:100%;max-width:100%;justify-content:flex-start;flex-wrap:nowrap;overflow-x:auto;
                   scrollbar-width:none;padding-bottom:.2rem}
      main .thumbs::-webkit-scrollbar{display:none}
      main .thumb-btn{width:48px;height:48px}
      main .thumb-btn img{width:48px;height:48px}
    }
    /* height:auto es lo que mantiene la proporción real de la foto: sin eso
       el alto del atributo (540) quedaba fijo y, al angostarse el ancho, la
       tapa salía aplastada de costado. object-fit:contain cubre el caso en
       que el máximo de alto recorta: se encoge entera, nunca se deforma. */
    .cover-main{width:100%;height:auto;max-width:300px;max-height:min(70vh,520px);object-fit:contain;
                border-radius:.5rem;box-shadow:0 4px 20px rgba(0,0,0,.12);display:block;background:white}
    .cover-btn{background:none;border:none;padding:0;cursor:pointer;display:block;width:100%;text-align:left}
    .cover-btn:focus-visible{outline:2px solid #3b82f6;outline-offset:2px;border-radius:.5rem}
    .thumbs{display:flex;flex-wrap:wrap;gap:.45rem;margin-top:.75rem;max-width:260px}
    .thumb-btn{background:none;border:1px solid #e2e8f0;border-radius:.35rem;padding:0;cursor:pointer;overflow:hidden;width:56px;height:56px;flex-shrink:0}
    .thumb-btn[aria-current="true"]{border:2px solid #18120e}
    .thumb-btn:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
    .thumb-btn img{width:56px;height:56px;object-fit:contain;display:block;background:white}
    /* Computadora: las miniaturas en una columna a la izquierda de la tapa,
       a la vista sin bajar. Debajo quedaban en dos filas y no se notaba que
       había más fotos. En el celular siguen en una tira debajo (arriba). */
    @media(min-width:640px){
      .cover.has-thumbs{display:flex;align-items:flex-start;gap:.6rem}
      .cover.has-thumbs .cover-btn{flex:1;min-width:0}
      .cover.has-thumbs .thumbs{order:-1;flex-direction:column;flex-wrap:nowrap;margin-top:0;
              max-width:none;max-height:min(70vh,540px);overflow-y:auto;scrollbar-width:thin;
              padding:2px;flex-shrink:0}
    }
    .lb{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:1rem}
    .lb[hidden]{display:none}
    @media(prefers-reduced-motion:no-preference){.lb{animation:_lbi .15s ease}@keyframes _lbi{from{opacity:0}to{opacity:1}}}
    .lb-inner{position:relative;max-width:min(90vw,860px);width:100%;display:flex;flex-direction:column;align-items:center;gap:.75rem}
    .lb-img{max-width:100%;max-height:75vh;object-fit:contain;border-radius:.35rem;display:block}
    .lb-counter{color:rgba(255,255,255,.75);font-size:.82rem}
    .lb-nav{display:flex;align-items:center;gap:.75rem;min-height:44px}
    .lb-btn{background:rgba(255,255,255,.15);border:none;color:white;border-radius:.5rem;cursor:pointer;min-width:44px;height:44px;font-size:1.25rem;display:flex;align-items:center;justify-content:center;padding:0 .75rem}
    .lb-btn:hover{background:rgba(255,255,255,.25)}
    .lb-btn:focus-visible{outline:2px solid white;outline-offset:2px}
    .lb-close{position:absolute;top:-.5rem;right:-.5rem;background:rgba(0,0,0,.6);border:none;color:white;border-radius:50%;cursor:pointer;width:44px;height:44px;font-size:1rem;display:flex;align-items:center;justify-content:center;flex-shrink:0}
    .lb-close:hover{background:rgba(0,0,0,.85)}
    .lb-close:focus-visible{outline:2px solid white;outline-offset:2px}
    @media(max-width:480px){.lb-img{max-height:60vh}}
    .info h1{font-size:1.25rem;font-weight:700;line-height:1.35;
             margin-bottom:.75rem;color:#0f172a}
    .meta{font-size:.875rem;color:#475569;margin-bottom:.4rem}
    .meta strong{color:#1e293b}
    .badge{display:inline-block;padding:.2rem .7rem;border-radius:2rem;
           font-size:.75rem;font-weight:600;margin-bottom:.875rem}
    .in-stock{background:#dcfce7;color:#166534}
    .details{background:white;border:1px solid #e2e8f0;border-radius:.5rem;
             margin:.65rem 0 0;overflow:hidden}
    .detail-row{display:grid;grid-template-columns:94px 1fr;gap:.75rem;
                padding:.55rem .75rem;border-bottom:1px solid #f1f5f9;font-size:.84rem}
    .detail-row:last-child{border-bottom:0}
    .detail-row dt{font-weight:700;color:#334155}
    .detail-row dd{color:#475569}
    .book-more{margin:.25rem 0 .875rem;background:#fff;border:1px solid #e2e8f0;
               border-radius:.5rem;overflow:hidden}
    .book-more summary{cursor:pointer;min-height:44px;display:flex;align-items:center;
                       padding:.65rem .8rem;font-size:.86rem;font-weight:750;color:#334155}
    .book-more summary:hover{background:#f8fafc}
    .book-more summary:focus-visible{outline:2px solid #3b82f6;outline-offset:-2px}
    .book-more[open] summary{border-bottom:1px solid #e2e8f0}
    .book-more .details{border:0;border-radius:0;margin:0}
    .book-description{padding:.8rem;border-bottom:1px solid #e2e8f0}
    .book-description h2{font-size:.9rem;margin:0 0 .35rem;color:#334155}
    .book-description p{white-space:pre-line;font-size:.84rem;color:#475569;line-height:1.55}
    .price-box{background:#fff;border:1px solid #d8d1c7;border-radius:.65rem;
               padding:1rem 1.25rem;margin:.875rem 0}
    .price-main{display:flex;flex-direction:column;align-items:flex-start;gap:.12rem}
    .price-main-label{font-size:.82rem;font-weight:700;color:#334155}
    .price-main strong{font-size:1.55rem;font-weight:850;color:#18120e;line-height:1.25}
    .price-installment{font-size:.88rem;font-weight:600;color:#475569;margin-top:.15rem}
    .price-transfer{display:flex;flex-direction:column;align-items:flex-start;gap:.12rem;
                    margin-top:.75rem;padding-top:.7rem;border-top:1px solid #e2e8f0}
    .price-transfer-line{font-size:.88rem;font-weight:700;color:#a94e3d;line-height:1.35}
    .price-transfer-line strong{font-size:1rem;font-weight:850;color:#8f4436}
    .price-saving{font-size:.78rem;font-weight:650;color:#64748b}
    .price-free-shipping{font-size:.86rem;font-weight:750;color:#267a42;margin-top:.5rem}
    .order-box{display:flex;flex-direction:column;gap:.25rem;background:#fff7e8;
               border:1px solid #efd2a6;border-radius:.5rem;padding:1rem 1.25rem;
               margin:.875rem 0;color:#6b4218}
    .order-box strong{text-transform:uppercase;letter-spacing:.05em;font-size:.82rem}
    .order-box span{font-weight:700;color:#3f2b17}
    .order-box small{font-size:.78rem;color:#7c6b59}
    .cta{display:flex;flex-direction:column;gap:.75rem;margin-top:1rem}
    .btn{display:block;padding:.875rem 1.25rem;border-radius:.5rem;font-size:.95rem;
         font-weight:700;text-align:center;text-decoration:none;transition:opacity .15s}
    .btn:hover{opacity:.85}
    .book-essentials{margin:.75rem 0;font-size:.9rem}
    .purchase-alternatives{display:flex;flex-wrap:wrap;gap:.25rem 1rem;align-items:center}
    .purchase-alternatives .btn{background:transparent;border:0;padding:.6rem .25rem;min-height:44px;box-sizing:border-box;text-align:left;font-size:.875rem;font-weight:600;text-decoration:underline;text-underline-offset:3px}
    .purchase-alternatives .btn-wa{color:#176637}
    .purchase-alternatives .btn-ml{color:#635225}
    .other-channel{margin-top:.35rem;padding-top:.75rem;border-top:1px solid #e6dfd4;display:grid;gap:.4rem}
    .other-channel-label{font-size:.85rem;font-weight:700;color:#3a342c}
    .other-channel-foot{font-size:.8rem;color:#64748b;margin-top:.6rem;padding:0 .25rem}
    .other-channel-foot a{color:#635225;font-weight:600;text-underline-offset:3px;display:inline-block;padding:.5rem 0}
    .btn-ml-own{background:#ffe600;color:#2d3277;border:0;font-family:"Proxima Nova",-apple-system,Roboto,Arial,sans-serif;font-weight:600;text-align:center;text-decoration:none;display:flex;flex-direction:column;align-items:center;gap:.3rem;padding:.8rem 1rem}
    .btn-ml-own-logo{display:block;width:134px;height:34px}
    .btn-ml-own-text{font-size:1rem}
    .btn-ml-own-store{font-size:.8rem;font-weight:400;color:#2d3277}
    .btn-ml-own:hover{background:#ffec2e;opacity:1}
    .btn-ml-own:focus-visible{outline:3px solid #1f2a44;outline-offset:2px}
    .purchase-alternatives .btn:focus-visible{outline:3px solid #b4442a;outline-offset:2px}
    /* Jerarquía de compra: el carrito es la acción principal (sólido, alto
       contraste); WhatsApp acompaña con contorno verde; Mercado Libre queda
       tercero. Antes el carrito salmón claro parecía deshabilitado al lado
       del verde de WhatsApp. */
    .btn-wa{background:#fff;color:#117a37;border:1.5px solid #25d366}
    .btn-wa:hover{background:#effaf3;opacity:1}
    .btn-cart{background:#b4442a;color:#fff;border:none;font-family:inherit;
              cursor:pointer;width:100%;font-size:1.02rem;padding:1rem 1.25rem}
    .btn-cart:hover{background:#9a3a23;opacity:1}
    .btn-cart:disabled{opacity:.7;cursor:default}
    /* AL-WEB: Mercado Libre queda tercero y subordinado — sin relleno
       amarillo dominante, fuente más chica y peso menor que carrito/WhatsApp.
       Sigue siendo un enlace funcional, solo pierde peso visual. */
    .buy-bar{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;align-items:center;
             justify-content:space-between;gap:.75rem;padding:.6rem .9rem calc(.6rem + env(safe-area-inset-bottom,0px));
             background:#fffcf6;border-top:1px solid #e6dccf;box-shadow:0 -6px 20px rgba(24,18,14,.12)}
    .buy-bar[hidden]{display:none}
    .buy-bar-price{display:flex;flex-direction:column;line-height:1.2}
    .buy-bar-price strong{font-size:1.1rem;color:#18120e}
    .buy-bar-price small{font-size:.72rem;color:#a94e3d;font-weight:700}
    .buy-bar-btn{flex:0 0 auto;min-height:46px;padding:.7rem 1.1rem;border:0;border-radius:.6rem;
                 background:#b4442a;color:#fff;font:inherit;font-size:.95rem;font-weight:800;cursor:pointer}
    body.has-buy-bar{padding-bottom:78px}
    body.has-buy-bar #amado-consent{bottom:calc(88px + env(safe-area-inset-bottom,0px))!important}
    body.has-buy-bar .wa-float{bottom:calc(88px + env(safe-area-inset-bottom,0px))}
    .btn-ml{background:#fff;color:#7a6a1f;border:1.5px solid #e8dfa0;
            font-size:.82rem;font-weight:600;padding:.65rem 1.25rem}
    .btn-ml:hover{background:#fdf9e8;opacity:1}
    .waitlist-form{background:#fff;border:1px solid #d8d1c7;border-radius:.65rem;
                   padding:1rem;scroll-margin-top:1rem}
    .waitlist-form label{display:block;font-size:.82rem;font-weight:700;color:#334155;
                         margin-bottom:.35rem}
    .waitlist-row{display:flex;gap:.55rem;align-items:stretch}
    .waitlist-row input{min-width:0;flex:1;border:1px solid #cbd5e1;border-radius:.5rem;
                        padding:.75rem;font:inherit;color:#1e293b}
    .waitlist-row input:focus{outline:2px solid #a94e3d;outline-offset:1px}
    .btn-waitlist{background:#a94e3d;color:#fff;border:0;font-family:inherit;
                  cursor:pointer;white-space:nowrap;padding:.75rem 1rem}
    .btn-waitlist:disabled{opacity:.65;cursor:wait}
    .waitlist-hp{position:absolute!important;left:-10000px!important;width:1px!important;
                 height:1px!important;overflow:hidden!important}
    .cf-turnstile{margin-top:.75rem;min-height:65px}
    .waitlist-status{font-size:.84rem;color:#475569;margin-top:.45rem;min-height:1.3em}
    .waitlist-status.is-error{color:#b42318}
    .waitlist-status.is-ok{color:#16733a;font-weight:700}
    .waitlist-unavailable{font-size:.85rem;color:#64748b}
    @media(max-width:520px){.waitlist-row{flex-direction:column}.btn-waitlist{width:100%}}
    .editorial-enrichment{margin-top:1.1rem;padding:1.15rem;background:#fff;
                            border:1px solid #dbe3ec;border-radius:.7rem}
    .editorial-enrichment h2{font-size:1.22rem;line-height:1.3;color:#0f172a;margin-bottom:.75rem}
    .editorial-enrichment h3{font-size:1rem;line-height:1.35;color:#1e293b;margin:1rem 0 .45rem}
    .editorial-enrichment p{font-size:.92rem;color:#334155;margin-top:.65rem}
    .editorial-eyebrow{font-size:.76rem!important;font-weight:800;text-transform:uppercase;
                       letter-spacing:.055em;color:#9a3412!important;margin:0 0 .4rem!important}
    .editorial-enrichment ul{padding-left:1.15rem;margin-top:.45rem;color:#334155}
    .editorial-enrichment li{margin:.3rem 0;font-size:.9rem}
    .editorial-decision{margin-top:1rem;padding-top:.15rem;border-top:1px solid #e2e8f0}
    .editorial-links{display:flex;flex-wrap:wrap;gap:.65rem 1rem;margin-top:1rem}
    .editorial-links a{font-size:.86rem;font-weight:700;color:#9a3412}
    .trust-box{margin-top:1rem;padding:.85rem 1rem;background:#f8fafc;border:1px solid #e2e8f0;border-radius:.5rem}
    .trust-box h2{font-size:.9rem;line-height:1.3;color:#0f172a;margin-bottom:.45rem}
    .trust-box ul{list-style:none;padding:0;margin:0;display:grid;gap:.4rem}
    .trust-box li{font-size:.84rem;color:#334155;padding-left:1.25rem;position:relative}
    .trust-box li::before{content:"\\2713";position:absolute;left:0;color:#15803d;font-weight:700}
    .trust-box a{color:#9a3412;font-weight:600}
    .encargo-como{margin-top:1.25rem;display:grid;gap:.75rem;justify-items:start}
    .encargo-como h2{font-size:1.1rem}
    .shipping{font-size:.82rem;color:#64748b;margin-top:1rem;padding:.75rem 1rem;
              background:white;border:1px solid #e2e8f0;border-radius:.5rem}
    .seo-opportunity{margin-top:1rem;padding:1rem;background:#fff7ed;
                     border:1px solid #fdba74;border-radius:.65rem;color:#7c2d12}
    .seo-opportunity h2{font-size:1rem;line-height:1.35;margin-bottom:.4rem;color:#431407}
    .seo-opportunity p{font-size:.88rem;margin-bottom:.45rem}
    .seo-opportunity a{font-size:.85rem;font-weight:700;color:#9a3412}
    .related-books{grid-column:1/-1;border-top:1px solid #e2e8f0;padding-top:1.25rem}
    .related-books h2{font-size:1.05rem;line-height:1.35;color:#0f172a;margin-bottom:.85rem}
    .related-books-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));
                        gap:.8rem;list-style:none}
    .related-book{min-width:0}
    .related-book-link{height:100%;display:flex;flex-direction:column;gap:.55rem;
                       padding:.65rem;background:#fff;border:1px solid #e2e8f0;
                       border-radius:.55rem;color:#334155;text-decoration:none}
    .related-book-link:hover{border-color:#94a3b8;color:#0f172a}
    .related-book-link:focus-visible{outline:2px solid #3b82f6;outline-offset:2px}
    .related-book-cover{display:block;width:100%;aspect-ratio:2/3;height:auto;max-height:180px;
                        object-fit:contain;background:#f8fafc;border-radius:.3rem}
    .related-book-title{font-size:.82rem;font-weight:700;line-height:1.35}
    @media(min-width:760px){.related-books-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}
    ${DELIVERY_BADGE_STYLES}
    ${FOOTER_STYLES}
    ${WA_FLOAT_STYLES}
  </style>
  ${SITE_FONTS_HEAD}
</head>
<body>

${siteHeaderHtml()}

<nav>
  <a href="/">Inicio</a> ›
  ${encargo ? '<a href="/libros-por-encargo">Libros por encargo</a> ›\n  ' : ''}<span>${safeVisibleTitle.substring(0, 70)}${item.title.length > 70 ? '…' : ''}</span>
</nav>

<main>
  ${renderGallery(images, safeImageTitle)}
  <div class="info">
    <h1>${safeVisibleTitle}</h1>
    ${inStock ? `<span class="badge in-stock">✓ En stock</span>` : ''}
    ${deliveryBadgeHtml(inStock)}
    ${priceHtml}
    <div class="cta">
      ${actionHtml}
    </div>
    ${trustHtml}
    ${essentialHtml}
    ${inStock ? moreDetailsHtml : ''}
    ${inStock ? googleReviewsHtml({ limit: 3, seed: item.id, columns: 1, title: 'Lo que cuentan quienes ya compraron' }) : ''}
    ${encargoHtml}
    ${editorialHtml}
    ${!inStock ? moreDetailsHtml : ''}
    ${seoOpportunityHtml}
    <p class="shipping">${inStock
      ? 'Disponible en Uruguay: en stock, con entrega en el día en Montevideo según zona, horario y confirmación · Envíos a todo el país · Envío $250 · Gratis desde $1.500 · Atención personalizada.'
      : encargo
        ? 'Libro nuevo que traemos por encargo. Te confirmamos la disponibilidad y la fecha de entrega antes de reservar.'
        : 'Podemos buscarlo por encargo. Te confirmamos disponibilidad, precio y plazo antes de reservar.'
    } <a href="/politicas/#envios">Ver política de envíos</a>.</p>
    ${otherChannelFootHtml}
  </div>
  ${familyCross}
  ${relatedBooksHtml}
</main>

<script>(function(){
  if(window.AmadoAnalytics&&typeof window.AmadoAnalytics.trackCommerce==='function'){
    window.AmadoAnalytics.trackCommerce('view_item',${safeJson(viewItemAnalytics)});
  }
  (window.AmadoMetaQueue=window.AmadoMetaQueue||[]).push(['ViewContent',${safeJson(viewContentMeta)}]);
}());<\/script>

${footerHtml(undefined, canonicalUrl)}
${sellableInCheckout ? `<div class="buy-bar" id="buy-bar" role="region" aria-label="Compra rápida" hidden>
  <div class="buy-bar-price"><strong>$${priceUY}</strong><small>o $${transferPrice} por transferencia</small></div>
  <button type="button" class="buy-bar-btn" data-buy-bar>Agregar al carrito</button>
</div>` : ''}
${sellableInCheckout ? '' : waFloatHtml(waMessage, canonicalUrl)}
${sellableInCheckout ? stockLiveHtml(stockLive) : ''}

<script>(function(){
  // Barra de compra fija en el celular: aparece cuando el botón principal
  // sale de la pantalla y lo dispara (misma lógica de carrito, sin duplicarla).
  var bar=document.getElementById('buy-bar');
  var main=document.querySelector('button.btn-cart[data-id]');
  if(!bar||!main||!('IntersectionObserver' in window))return;
  var mq=window.matchMedia('(max-width:760px)');
  var mainVisible=true;
  function sync(){
    var show=mq.matches&&!mainVisible&&main.isConnected;
    bar.hidden=!show;
    document.body.classList.toggle('has-buy-bar',show);
  }
  new IntersectionObserver(function(entries){
    mainVisible=entries[0].isIntersecting;
    sync();
  }).observe(main);
  if(mq.addEventListener)mq.addEventListener('change',sync);
  var barButton=bar.querySelector('[data-buy-bar]');
  var initialLabel=barButton.textContent;
  function syncLabel(){
    barButton.textContent=main.dataset.goCart?'Ver carrito':initialLabel;
  }
  new MutationObserver(syncLabel).observe(main,{attributes:true,attributeFilter:['data-go-cart']});
  syncLabel();
  barButton.addEventListener('click',function(){main.click();});
})();</script>
<script>(function(){
  function updateBadge(n){
    var badge=document.getElementById('ssr-cart-badge');
    var link=document.getElementById('ssr-cart-link');
    if(!badge||!link)return;
    if(n>0){
      badge.textContent=n>99?'99+':String(n);
      badge.hidden=false;
      link.setAttribute('aria-label','Ver carrito ('+(n===1?'1 artículo':n+' artículos')+')');
    }else{
      badge.hidden=true;
      link.setAttribute('aria-label','Ver carrito');
    }
  }
  document.addEventListener('DOMContentLoaded',function(){
    if(window.AmadoCart)updateBadge(window.AmadoCart.count());
    document.addEventListener('amado:cart-updated',function(e){
      var items=e.detail&&Array.isArray(e.detail.items)?e.detail.items:[];
      updateBadge(items.reduce(function(s,i){return s+(i.quantity||0);},0));
    });
  });
}());<\/script>
${!inStock && waitlistSiteKey && !encargo ? `
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer><\/script>
<script>(function(){
  var form=document.getElementById('aviso-stock');
  if(!form)return;
  var status=document.getElementById('waitlist-status');
  var button=form.querySelector('button[type="submit"]');
  function show(message,kind){
    status.textContent=message;
    status.className='waitlist-status '+(kind||'');
  }
  form.addEventListener('submit',async function(event){
    event.preventDefault();
    var email=form.elements.email.value.trim();
    var tokenInput=form.querySelector('input[name="cf-turnstile-response"]');
    var token=tokenInput?tokenInput.value:'';
    if(!email){show('Ingresá tu WhatsApp o correo.','is-error');form.elements.email.focus();return;}
    if(!token){show('Completá la verificación antes de continuar.','is-error');return;}
    button.disabled=true;
    button.textContent='Guardando…';
    show('','');
    try{
      var response=await fetch('/api/stock-waitlist',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          product_id:${JSON.stringify(item.id)},
          email:email,
          company:form.elements.company.value,
          source_path:window.location.pathname,
          cf_turnstile_response:token
        })
      });
      var data={};
      try{data=await response.json();}catch(_error){}
      if(!response.ok)throw new Error(data.error||'No pudimos guardar el aviso.');
      show(data.already_registered
        ? 'Ya teníamos registrado este correo para este libro.'
        : 'Pronto. Te avisaremos cuando vuelva a estar disponible.','is-ok');
      form.elements.email.value='';
    }catch(error){
      show(error&&error.message?error.message:'No pudimos guardar el aviso. Intentá nuevamente.','is-error');
    }finally{
      button.disabled=false;
      button.textContent='Avisame cuando llegue';
      if(window.turnstile)window.turnstile.reset();
    }
  });
}());<\/script>` : ''}
${pruebaSocialHtml()}
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Normalización de URL canónica de producto
// ---------------------------------------------------------------------------

export function canonicalProductRedirectUrl({
    requestUrl,
    navigationBase,
    id,
    providedSlug,
    canonicalSlug,
}) {
    if (providedSlug && providedSlug === canonicalSlug) return null;

    const currentUrl = new URL(requestUrl);
    // layout es un parámetro histórico de presentación: no debe sobrevivir
    // al salto canónico. El resto de la query se conserva.
    currentUrl.searchParams.delete('layout');
    return `${navigationBase}/libro/${id}/${canonicalSlug}${currentUrl.search}`;
}

// ---------------------------------------------------------------------------
// Handler principal
// ---------------------------------------------------------------------------

export async function onRequest(context) {
    const requestStartedAt = perfNow();
    ensurePerf(context);
    const pathParts = Array.isArray(context.params.path)
        ? context.params.path
        : [context.params.path].filter(Boolean);

    const id           = (pathParts[0] || '').toUpperCase();
    const providedSlug = pathParts[1] || null;

    // Validar formato ID
    if (!id || !(/^MLU\d+$/.test(id) || ID_DIRECTO.test(id))) {
        return notFound();
    }

    const productRedirect = PRODUCT_ID_REDIRECTS[id];
    if (productRedirect) {
        const currentUrl = new URL(context.request.url);
        const destination = new URL(productRedirect.path, BASE);
        destination.search = currentUrl.search;
        destination.searchParams.delete('layout');
        return Response.redirect(destination.toString(), 301);
    }

    // Cargar catálogo (con edge cache)
    const catalog = await fetchCatalog(context);
    const activeCatalogAvailable = catalog && Array.isArray(catalog.items);
    const activeLookupStartedAt = perfNow();
    let item = activeCatalogAvailable
        ? catalog.items.find(b => b.id === id)
        : null;
    recordPerf(context, 'active_lookup', activeLookupStartedAt, {
        found: Boolean(item),
    });
    // CF-R2-2-BRIDGE: habilitado en Preview y producción — cada uno resuelve
    // contra su propio manifest (fetchPausedItem -> manifestUrlFor en
    // _shared/catalog.js). Si el manifest de ese entorno falta o es
    // inválido, fetchPausedItem devuelve null y el flujo sigue igual que
    // hoy (notFound), sin 500.
    if (!item && ['preview', 'production'].includes(context.env?.APP_ENV)) {
        const pausedLookupStartedAt = perfNow();
        item = await fetchPausedItem(context, id);
        recordPerf(context, 'paused_lookup', pausedLookupStartedAt, {
            found: Boolean(item),
        });
    }
    if (!item && (!activeCatalogAvailable || context.data?.vintageWebFalla)) {
        return new Response('Error al cargar el catálogo. Intentá de nuevo en unos segundos.', {
            status: 503,
            headers: { 'content-type': 'text/plain;charset=UTF-8' },
        });
    }
    if (!item) {
        // Publicación finalizada: ni activa ni pausada. Si el mismo libro tiene
        // otra publicación activa, se redirige; si no, ficha de "se agotó".
        const items = activeCatalogAvailable ? catalog.items : [];
        const reemplazo = providedSlug ? buscarReemplazo(items, providedSlug, id) : null;
        if (reemplazo) {
            const destination = new URL(`/libro/${reemplazo.id}/${slugify(reemplazo.title)}`, BASE);
            return Response.redirect(destination.toString(), 301);
        }
        return fichaRetiradaResponse({
            slug: providedSlug,
            parecidos: providedSlug ? librosParecidos(items, providedSlug) : [],
            useCloudflareImages: context.env?.APP_ENV === 'production',
        });
    }

    // La ficha queda guardada en Cloudflare hasta 4 horas: al abrirse consulta
    // si el ejemplar se vendió después de esta foto (_shared/stock-live.js).
    const stockLive = item.status === 'active' && activeCatalogAvailable
        ? { ids: stockPools(catalog.items, [item.id]).get(item.id), desde: catalog.updated_at, stock: Number(item.available_quantity) || 0 }
        : null;

    // El enriquecimiento sólo agrega datos bibliográficos verificados. El
    // título permanece intacto, por lo que el slug/canonical conserva la URL
    // comercial existente.
    item = applyBookEnrichment(item);
    const slug = slugify(item.title);
    const isPreview = context.env?.APP_ENV === 'preview';
    const navigationBase = isPreview
        ? new URL(context.request.url).origin
        : BASE;

    // Una sola URL por entidad: slug faltante o incorrecto -> 301 canónico.
    const canonicalRedirect = canonicalProductRedirectUrl({
        requestUrl: context.request.url,
        navigationBase,
        id,
        providedSlug,
        canonicalSlug: slug,
    });
    if (canonicalRedirect) {
        return Response.redirect(canonicalRedirect, 301);
    }

    const waitlistSiteKey = typeof context.env?.STOCK_WAITLIST_TURNSTILE_SITE_KEY === 'string'
        ? context.env.STOCK_WAITLIST_TURNSTILE_SITE_KEY.trim()
        : '';

    const originalImages = normalizeImages(item);
    const coversEnabled = ['preview', 'production'].includes(context.env?.APP_ENV);
    const coverResolveStartedAt = perfNow();
    const previewCoverSrc = coversEnabled && originalImages[0]
        ? await resolvePreviewCoverUrl(context, item.id, coverSources(item).indexOf(originalImages[0]), originalImages[0])
        : null;
    recordPerf(context, 'cover_resolve', coverResolveStartedAt, {
        found: Boolean(previewCoverSrc),
    });

    const relatedBooks = activeCatalogAvailable
        ? selectRelatedBooks(catalog.items, item)
        : [];
    // Se completa con libros por encargo del mismo autor: enlaces entre fichas para el lector y para Google.
    if (realAuthor(item.author) && relatedBooks.length < 4) {
        relatedBooks.push(...delMismoAutor(await fetchVintageIndex(context), item, 4 - relatedBooks.length));
        if (relatedBooks.length < 4) relatedBooks.push(...await directosDelAutor(context, item, 4 - relatedBooks.length));
    }

    const positions = originalImages.map(source => coverSources(item).indexOf(source));
    const copies = coversEnabled
        ? await Promise.all(originalImages.map((source, index) => findPreviewCover(context, item.id, positions[index], source)))
        : [];
    const permanentSources = originalImages.map((source, index) => {
        const copy = copies[index];
        if (copy) return new URL(`/preview-cover/${item.id}/${positions[index]}/${copy.sha256}.${copy.extension}`, navigationBase).toString();
        if (positions[index] >= 0) return new URL(`/book-cover/${item.id}/${positions[index] === 0 ? 'cover.jpg' : `cover-${positions[index] + 1}.jpg`}`, navigationBase).toString();
        return source;
    });
    let googleImages = null;
    if (context.env?.COVER_GOOGLE_QUALITY_GATE === 'true') {
        googleImages = copies
            .map((copy, index) => ({ current: copy?.entry?.current, index }))
            .filter(candidate => googleReadyImage(candidate.current) && !NON_BOOK_IMAGE_HASHES.has(copies[candidate.index]?.sha256))
            // La primera de la lista es la que Google toma como principal. Las
            // que ya cumplen el mínimo de 2027 van adelante: sirven hoy, van a
            // seguir sirviendo y no arrastran el aviso de resolución. Las que
            // sólo cumplen el mínimo vigente quedan detrás, pero NO se
            // descartan — descartarlas era lo que dejaba miles de libros fuera
            // del feed. El orden dentro de cada grupo se conserva.
            .sort((left, right) =>
                (googleFutureReadyImage(right.current) ? 1 : 0) -
                (googleFutureReadyImage(left.current) ? 1 : 0))
            .map(candidate => new URL(
                `/book-cover/${item.id}/${positions[candidate.index] === 0 ? 'cover.jpg' : `cover-${positions[candidate.index] + 1}.jpg`}`,
                navigationBase).toString());
    }
    const renderStartedAt = perfNow();
    const html = renderPage(item, slug, isPreview, waitlistSiteKey, previewCoverSrc || '', relatedBooks, googleImages, permanentSources, stockLive);
    recordPerf(context, 'render', renderStartedAt);

    const totalDuration = Math.round((perfNow() - requestStartedAt) * 100) / 100;
    const serverTiming = serverTimingValue(context, [{
        name: 'route_total',
        duration_ms: totalDuration,
    }]);
    const cacheStatus = context.data.perf.cache.miss > 0 ? 'MISS' : 'HIT';
    console.log(JSON.stringify(perfSummary(context, {
        event: 'product_page_perf',
        route: '/libro/:id/:slug',
        availability: item.status === 'paused' ? 'paused' : 'active',
        cover_r2: Boolean(previewCoverSrc),
        total_ms: totalDuration,
    })));

    return new Response(html, {
        headers: {
            'content-type':  'text/html;charset=UTF-8',
            'cache-control': promoAwareCacheControl(3600, new Date(), context.env),
            'server-timing': serverTiming,
            'x-cache-status': cacheStatus,
            'x-perf-cache-hits': String(context.data.perf.cache.hit),
            'x-perf-cache-misses': String(context.data.perf.cache.miss),
        },
    });
}
