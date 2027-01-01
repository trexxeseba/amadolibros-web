/**
 * functions/catalogo.js
 *
 * Página de índice SSR — vector de descubrimiento para Googlebot y catálogo
 * navegable para compradores.
 *
 * PROPÓSITO SEO:
 *   La home (index.html) carga los libros vía JS client-side (fetch R2 → DOM).
 *   Googlebot puede ejecutar JS, pero lo hace en una segunda pasada con delay.
 *   Esta página sirve HTML estático con <a href="/libro/{id}/{slug}"> para
 *   cada libro, permitiendo descubrimiento en el primer crawl pass. El
 *   listado completo para crawlers vive en sitemap.xml (no tocado acá);
 *   esta página muestra sus primeros 48 resultados como grilla de cards,
 *   igual que cualquier vista filtrada — nunca una lista de texto plano
 *   (CF-CATEGORÍAS-2D punto 4.1: causa raíz del bug reportado).
 *
 *   Es una página visible y accesible para usuarios (no un div oculto).
 *   Linked desde el footer de index.html y listada en el sitemap.
 *
 * DATOS: R2 catalog.json — misma fuente que libro/[[path]].js y sitemap.xml.js.
 *
 * CF-CATEGORÍAS-2C (Preview y producción): filtro por categoría
 * (?categoria=) y subcategoría (?subcategoria=) sobre el catálogo público,
 * usando el artefacto compacto generado por
 * scripts/categorize/export-active-categories.js (mlu -> [categoryId,
 * subcategoryId?], activos + pausados — incluye "otros-productos" para lo
 * que no es un libro, visible, no oculto). Combinable con ?q=, con orden de
 * relevancia (ISBN exacto > título exacto > título empieza con > frase en
 * título > autor exacto > todas las palabras > coincidencia parcial), con
 * el estado comercial (activa antes que pausada) como desempate.
 *
 * CF-CATEGORÍAS-2D (Preview y producción, aprobado en PR #52): las
 * pausadas se muestran públicamente, mezcladas con las activas, con badge
 * "Disponible por encargo" y CTA "Pedir este libro" (WhatsApp) en vez de
 * compra directa — nunca entran al checkout, nunca muestran un precio no
 * garantizado.
 */

import { buscarDirectos, conTemasDirectos, cuantosDirectos, paginaConDirectos, resumenDirectos } from './_shared/libros-directos.js';
import { conTemasDeVintage, esEncargoConPrecio, fetchVintageIndex, sinRepetir } from './_shared/vintage-web.js';
import { isLikelyBot, recordSearchMiss } from './_shared/search-misses.js';
import { isbnInfo, nearMatches, topicSuggestions } from './_shared/search-rescue.js';
import { tituloEnEspanol } from './_shared/titulos-ingles.js';
import { slugify } from './_shared/slug.js';
import { promoAwareCacheControl, promoWasHtml } from './_shared/web-promo.js';
import { transferDisplayPrice } from './_shared/descuentos.js';
// GLOBAL-SHELL-1: mismo favicon que el resto del sitio.
import { faviconHeadHtml, footerHtml, FOOTER_STYLES } from './_shared/brand.js';
import { siteHeaderHtml, SITE_HEADER_STYLES, SITE_HEADER_SCRIPT, SITE_FONTS_HEAD } from './_shared/site-header.js';
import { deliveryBadgeHtml, DELIVERY_BADGE_STYLES } from '../shared/delivery-badge.js';
import { CARD_COVER_FRAMING_STYLES, cardCoverImageOptions } from '../shared/card-cover-framing.js';
import { readyCardVariantSource, cardCanaryRequest } from './_shared/card-variant-delivery.js';
import {
    buildBookWhatsAppMessage,
    buildWhatsAppMessage,
    whatsappHref,
} from '../shared/whatsapp-messages.js';
import {
    BASE,
    fetchActiveIndex,
    fetchCatalog,
    fetchPausedIndex,
} from './_shared/catalog.js';
import {
    ensurePerf,
    perfNow,
    perfSummary,
    recordPerf,
    serverTimingValue,
} from './_shared/perf.js';
import { previewCoverUrl } from './_shared/preview-cover.js';
import {
    bookCoverUrl,
    CARD_IMAGE_SIZES,
    responsiveImage,
} from './_shared/cloudflare-images.js';
import { matchesCategoryPath } from './_shared/category-paths.js';
import { deriveBookDisplayTitle } from './_shared/book-display-title.js';
import {
    RANK,
    matchCatalogQuery,
    relevanceRank,
} from './_shared/catalog-search.js';
import { displayBookTitle, displayBookAuthor } from '../shared/book-editorial-identity.js';
import { dedupeCatalogResults } from './_shared/catalog-dedupe.js';

// Se re-exporta para temas.js y los tests que ya la importan desde acá.
export { dedupeCatalogResults };

const MAX_RESULTS = 48;
const FREE_SHIPPING_THRESHOLD_UYU = 1500;

function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g,  '&amp;')
        .replace(/</g,  '&lt;')
        .replace(/>/g,  '&gt;')
        .replace(/"/g,  '&quot;')
        .replace(/'/g,  '&#39;');
}

// Selector de categorías: orden alfabético para encontrar un tema de un
// vistazo; «Otros productos» va al final y las categorías sin libros no se
// ofrecen. «Otros libros» no es un tema: no se ofrece salvo que ya venga
// elegido en la URL (sus libros siguen en «Todos» y en la búsqueda).
const CATCH_ALL_CATEGORY_IDS = new Set(['otros-libros', 'otros-productos']);
const HIDDEN_FROM_SELECT_IDS = new Set(['otros-libros']);
export function sortCategoriesForSelect(categories, selectedId = '') {
    return categories
        .filter(c => Number(c.count) > 0)
        .filter(c => !HIDDEN_FROM_SELECT_IDS.has(c.id) || c.id === selectedId)
        .slice()
        .sort((a, b) => {
            const catchAll = Number(CATCH_ALL_CATEGORY_IDS.has(a.id)) - Number(CATCH_ALL_CATEGORY_IDS.has(b.id));
            if (catchAll !== 0) return catchAll;
            return String(a.name).localeCompare(String(b.name), 'es');
        });
}

// CF-CATEGORÍAS-2D punto 3.4: el estado comercial solo desempata — a
// relevancia equivalente, activa antes que pausada. Dentro de "activa",
// con stock disponible antes que sin stock (comportamiento previo,
// CF-STOCK-1). Nunca gana contra una diferencia real de relevancia: el
// sort principal es por `rank`, esto solo decide entre empates.
function commercialTier(b) {
    if (b.status === 'active' && Number(b.available_quantity) > 0) return 0;
    if (b.status === 'active') return 1;
    if (b.status === 'paused') return 2;
    return 3;
}

// Tapas primero: una publicación sin imagen, o cuya primera imagen es
// horizontal (banner, collage, estuche; ver scripts/ux/cover-shape-audit.mjs),
// no debería abrir el catálogo. Solo desempata: nunca gana contra relevancia
// ni contra disponibilidad.
export function coverTier(book, landscapeIds) {
    const hasImage = Boolean(book.thumbnail || book.image || (Array.isArray(book.pictures) && book.pictures.length));
    if (!hasImage) return 2;
    if (landscapeIds && landscapeIds.has(book.id)) return 1;
    return 0;
}

export const SORT_OPTIONS = Object.freeze([
    { value: '', label: 'Recomendados' },
    { value: 'precio-asc', label: 'Precio: menor a mayor' },
    { value: 'precio-desc', label: 'Precio: mayor a menor' },
]);
const SORT_VALUES = new Set(SORT_OPTIONS.map(o => o.value).filter(Boolean));

export function sortSelectHtml({ q, categoria, subcategoria, disponibilidad, orden }) {
    const hidden = Object.entries({ q, categoria, subcategoria, disponibilidad })
        .filter(([, v]) => v)
        .map(([k, v]) => `<input type="hidden" name="${k}" value="${escapeHtml(v)}">`)
        .join('');
    const options = SORT_OPTIONS.map(o =>
        `<option value="${o.value}"${o.value === (orden || '') ? ' selected' : ''}>${o.label}</option>`
    ).join('');
    return `<form class="sort-form" action="/catalogo" method="get">
    ${hidden}
    <label for="sort-select">Ordenar</label>
    <select id="sort-select" name="orden" onchange="this.form.submit()">${options}</select>
    <noscript><button type="submit">Aplicar</button></noscript>
  </form>`;
}

function numericPrice(book) {
    const n = Number(book.price);
    return Number.isFinite(n) && n > 0 ? n : null;
}

// Mismo patrón de caché que active-categories: opcional, nunca rompe.
async function fetchCoverFlags(ctx) {
    try {
        const url = new URL('/data/cover-flags.json', ctx.request.url).toString();
        const cache = caches.default;
        const cacheKey = new Request(url);
        let response = await cache.match(cacheKey);
        if (!response) {
            const fetched = await fetch(url);
            if (!fetched.ok) return new Set();
            response = new Response(fetched.body, {
                status: fetched.status,
                headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
            });
            if (typeof ctx?.waitUntil === 'function') ctx.waitUntil(cache.put(cacheKey, response.clone()));
        }
        const data = await response.json();
        return new Set(Array.isArray(data?.landscape) ? data.landscape : []);
    } catch {
        return new Set();
    }
}

function httpsImg(url) {
    return (url || '')
        .replace('http://', 'https://')
        .replace(/-I\.(jpg|jpeg|png|webp)(?=($|\?))/i, '-O.$1');
}

// CF-CATEGORÍAS-2 — artefacto compacto mlu->[categoryId,subcategoryId?],
// Preview y producción. Mismo patrón de cache de borde que fetchCatalog/
// fetchActiveIndex (functions/_shared/catalog.js), pero deliberadamente
// separado: este archivo es propio de este lote (no pertenece al catálogo
// de MELI) y no debe volverse una dependencia de _shared/catalog.js sin
// necesidad real.
// Página sin resultados: secciones del tema y libros parecidos que sí
// tenemos (reglas en _shared/search-rescue.js).
function rescueHtml({ rawQ, categories, items, previewBase }) {
    const topics = topicSuggestions(rawQ, categories);
    const near = nearMatches(items, rawQ, { limit: 6 });
    const parts = [];
    if (topics.length) {
        parts.push(`<div class="rescue"><h2>Mirá estas secciones</h2><nav class="rescue-topics" aria-label="Secciones relacionadas">${
            topics.map(t => `<a href="${escapeHtml(t.href)}">${escapeHtml(t.name)}</a>`).join('')}</nav></div>`);
    }
    if (near.length) {
        parts.push(`<div class="rescue"><h2>Parecidos que tenemos</h2><ul class="rescue-near">${near.map(b => {
            const display = deriveBookDisplayTitle(b);
            const title = displayBookTitle(b, display.removedParts.length ? display.title : b.title);
            const href = `${previewBase}/libro/${b.id}/${slugify(b.title)}`;
            const author = b.author ? ` <span>· ${escapeHtml(displayBookAuthor(b))}</span>` : '';
            return `<li><a href="${escapeHtml(href)}">${escapeHtml(title)}</a>${author}</li>`;
        }).join('')}</ul></div>`);
    }
    return parts.join('\n');
}

function rescueIsbnLine(rawQ) {
    const info = isbnInfo(rawQ);
    if (!info) return '';
    return 'Con el ISBN ubicamos la edición exacta. ';
}

async function fetchActiveCategories(ctx) {
    // Nunca debe romper /catalogo: si el artefacto no existe todavía (por
    // ejemplo en tests, o antes del primer deploy que lo incluya), el
    // selector de categoría simplemente no aparece — mismo criterio que
    // fetchActiveIndex/fetchPausedIndex en _shared/catalog.js.
    try {
        const url = new URL('/data/active-categories.json', ctx.request.url).toString();
        const readStartedAt = perfNow();
        const cache = caches.default;
        const cacheKey = new Request(url);
        const cacheStartedAt = perfNow();
        let response = await cache.match(cacheKey);
        recordPerf(ctx, 'categories_cache', cacheStartedAt, {
            cache: response ? 'hit' : 'miss',
        });
        if (!response) {
            const originStartedAt = perfNow();
            const fetched = await fetch(url);
            recordPerf(ctx, 'categories_origin', originStartedAt);
            if (!fetched.ok) return null;
            response = new Response(fetched.body, {
                status: fetched.status,
                headers: {
                    'Content-Type': 'application/json',
                    'Cache-Control': 'public, max-age=300',
                },
            });
            if (typeof ctx?.waitUntil === 'function') {
                ctx.waitUntil(cache.put(cacheKey, response.clone()));
            }
        }
        const bodyStartedAt = perfNow();
        const body = await response.arrayBuffer();
        recordPerf(ctx, 'categories_body', bodyStartedAt, {
            bytes: body.byteLength,
        });
        recordPerf(ctx, 'categories_read', readStartedAt, {
            bytes: body.byteLength,
        });
        const parseStartedAt = perfNow();
        const parsed = JSON.parse(new TextDecoder().decode(body));
        recordPerf(ctx, 'categories_parse', parseStartedAt);
        return parsed;
    } catch {
        return null;
    }
}

function filtersBarHtml({ categories, categoria, subcategoria, disponibilidad, orden, rawQ, safeQ, selectedCategory }) {
    const sortInput = orden ? `<input type="hidden" name="orden" value="${escapeHtml(orden)}">` : '';
    const availabilityInput = disponibilidad
        ? `<input type="hidden" name="disponibilidad" value="${escapeHtml(disponibilidad)}">`
        : '';
    if (!categories || categories.length === 0) {
        return `<form class="filters-bar" action="/catalogo" method="get">
    ${availabilityInput}${sortInput}
    <input type="search" name="q" value="${safeQ}" placeholder="Buscar por título, autor o ISBN" aria-label="Buscar libros" autocomplete="off" data-search-autocomplete>
    <button type="submit">Buscar</button>
  </form>`;
    }
    const catOptions = [`<option value=""${categoria ? '' : ' selected'}>Todos</option>`]
        .concat(sortCategoriesForSelect(categories, categoria).map(c => {
            const sel = c.id === categoria ? ' selected' : '';
            return `<option value="${escapeHtml(c.id)}"${sel}>${escapeHtml(c.name)} (${c.count})</option>`;
        })).join('\n      ');

    // Compacto en mobile: la subcategoría solo se renderiza cuando ya hay
    // una categoría elegida con subcategorías reales — nunca se muestran
    // las 19 categorías y todas las subcategorías a la vez.
    const subOptionsHtml = (selectedCategory?.subcategories?.length)
        ? `<label class="cat-select-wrap">
      <span class="sr-only">Subcategoría</span>
      <select name="subcategoria" id="subcat-select" onchange="this.form.submit()">
      ${[`<option value=""${subcategoria ? '' : ' selected'}>Todas</option>`]
            .concat(selectedCategory.subcategories.map(s => {
                const sel = s.id === subcategoria ? ' selected' : '';
                return `<option value="${escapeHtml(s.id)}"${sel}>${escapeHtml(s.name)} (${s.count})</option>`;
            })).join('\n      ')}
      </select>
    </label>`
        : '';

    const hasAnyFilter = Boolean(rawQ) || Boolean(categoria) || Boolean(subcategoria);
    const clearHref = catalogPath({
        q: rawQ,
        categoria: '',
        subcategoria: '',
        disponibilidad,
        orden,
        page: 1,
    });
    const clearLink = hasAnyFilter && (categoria || subcategoria)
        ? `<a class="clear-filters" href="${escapeHtml(clearHref)}">Limpiar filtros ✕</a>`
        : '';

    return `<form class="filters-bar" action="/catalogo" method="get">
    ${availabilityInput}${sortInput}
    <input type="search" name="q" value="${safeQ}" placeholder="Buscar por título, autor o ISBN" aria-label="Buscar libros" autocomplete="off" data-search-autocomplete>
    <label class="cat-select-wrap">
      <span class="sr-only">Categoría</span>
      <select name="categoria" id="cat-select" onchange="this.form.submit()">
      ${catOptions}
      </select>
    </label>
    ${subOptionsHtml}
    <button type="submit">Buscar</button>
  </form>
  ${clearLink}`;
}

function availabilityTabsHtml({ disponibilidad, orden, rawQ, categoria, subcategoria, availableCount, orderCount }) {
    const options = [
        { value: '', label: 'Todos', count: availableCount + orderCount },
        { value: 'disponibles', label: 'Disponibles ahora', count: availableCount },
        { value: 'encargo', label: 'Por encargo', count: orderCount },
    ];
    const links = options.map(option => {
        const current = option.value === disponibilidad;
        const href = catalogPath({ orden,
            q: rawQ,
            categoria,
            subcategoria,
            disponibilidad: option.value,
            page: 1,
        });
        return `<a class="availability-tab${current ? ' is-current' : ''}" href="${escapeHtml(href)}"${current ? ' aria-current="page"' : ''}>${option.label} <span>${option.count}</span></a>`;
    }).join('');
    return `<nav class="availability-tabs" aria-label="Filtrar por disponibilidad">${links}</nav>`;
}

const CAT_SELECT_STYLES = `
    .filters-bar{display:flex;flex-wrap:wrap;gap:.5rem;margin-bottom:.6rem}
    .filters-bar input[type=search]{flex:1;min-width:180px;min-height:44px;padding:.55rem .85rem;
                      border:1px solid #d1c8be;border-radius:.5rem;font-size:.95rem;background:#fff;color:#1e293b}
    .filters-bar input[type=search]:focus{outline:none;border-color:#a8957e;box-shadow:0 0 0 3px rgba(168,149,126,.15)}
    .filters-bar button[type=submit]{min-height:44px;padding:.55rem 1.1rem;border:0;border-radius:.5rem;
                      background:#18120e;color:#fff;font-size:.9rem;font-weight:700;cursor:pointer}
    .filters-bar button[type=submit]:hover{background:#3a302a}
    .cat-select-wrap{display:flex}
    .cat-select-wrap select{min-height:44px;padding:.55rem .75rem;border:1px solid #d1c8be;border-radius:.5rem;
                      font-size:.85rem;color:#1e293b;background:#fff;outline:none;max-width:100%}
    .cat-select-wrap select:focus{border-color:#a8957e;box-shadow:0 0 0 3px rgba(168,149,126,.15)}
    .clear-filters{display:inline-block;margin-bottom:1.25rem;font-size:.82rem;
                    color:#a94e3d;text-decoration:none;font-weight:600}
    .clear-filters:hover{text-decoration:underline}
    .active-filters a{min-height:32px;display:inline-flex;align-items:center}.active-filters a:focus-visible{outline:3px solid #86422a;outline-offset:3px}.active-filters{display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.75rem}
    .filter-chip{display:inline-flex;align-items:center;gap:.3rem;padding:.25rem .65rem;
                 background:#efe6db;border-radius:999px;font-size:.75rem;color:#4a3d30;font-weight:600}
    .sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;
             clip:rect(0,0,0,0);white-space:nowrap;border:0}
    .availability-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.45rem;
                       margin:0 0 1rem}
    .availability-tab{display:flex;align-items:center;justify-content:center;gap:.35rem;
                      min-height:44px;padding:.55rem .65rem;border:1px solid #d1c8be;
                      border-radius:.65rem;background:#fff;color:#4a3d30;font-size:.78rem;
                      font-weight:700;text-align:center;text-decoration:none}
    .availability-tab span{color:#7c6b59;font-size:.7rem;font-weight:600}
    .availability-tab:hover{background:#f5efe6}
    .availability-tab.is-current{border-color:#18120e;background:#18120e;color:#fff}
    .availability-tab.is-current span{color:#e8ded3}
    .availability-tab:focus-visible{outline:2px solid #a94e3d;outline-offset:2px}
    /* El buscador conserva su propia fila: los filtros no lo pueden encoger. */
    @media (max-width: 700px){
      .filters-bar{display:grid;grid-template-columns:minmax(0,1fr) auto}
      .filters-bar input[type=search]{grid-column:1/-1;min-width:0;width:100%;font-size:1rem}
      .filters-bar button[type=submit]{grid-column:2;grid-row:2}
      .filters-bar .cat-select-wrap{display:flex;min-width:0;grid-column:1}
      .filters-bar .cat-select-wrap select{width:100%;min-width:0;font-size:1rem}
      .filters-bar .clear-filters{grid-column:1/-1;margin-bottom:0}
      .availability-tab{min-height:40px;padding:.4rem .5rem;font-size:.74rem}
    }
`;

// CF-CATEGORÍAS-2D punto 3.1: mensaje de WhatsApp autocompletado para pedir
// una pausada por encargo — título, autor (si existe), MLU siempre, y la
// URL de la ficha cuando existe. Nunca se muestra "pausado"/"paused" en el
// texto visible.
function buildOrderWaMessage(book, href) {
    const encargoConPrecio = esEncargoConPrecio(book);
    return buildBookWhatsAppMessage({
        ...(encargoConPrecio ? { encargoConPrecio, price: `$${Number(book.price).toLocaleString('es-UY')} UYU` } : {}),
        title: book.title,
        author: book.author,
        page: href,
        available: false,
    });
}

// ── CATALOGO-PAGINACION-1 ────────────────────────────────────────────────────
// Antes de este lote la página truncaba en MAX_RESULTS sin forma de continuar:
// `/catalogo` mostraba 48 de 17.142 y no existía ningún parámetro de página.
// Los títulos restantes seguían siendo alcanzables con una búsqueda ?q=
// suficientemente específica, pero no se podían *navegar*. Acá se agrega esa
// navegación server-side, con enlaces HTML reales y sin depender de JS.

// `page` se valida como cadena, no con parseInt: parseInt('2abc') daría 2 y
// parseInt('2.9') daría 2, aceptando URLs que no queremos tratar como válidas.
// Tope de 7 dígitos para que Number() nunca reciba algo desbordado.
const PAGE_PARAM_RE = /^[1-9][0-9]{0,6}$/;

function parsePageParam(raw) {
    if (raw === null || raw === undefined) return { present: false, valid: true, page: 1 };
    const trimmed = String(raw).trim();
    if (!PAGE_PARAM_RE.test(trimmed)) return { present: true, valid: false, page: 1 };
    return { present: true, valid: true, page: Number(trimmed) };
}

// Forma canónica de una URL del catálogo: siempre el mismo orden de
// parámetros y sin `page` cuando es la primera. Se usa para el canonical y
// para cada enlace de paginación, así una misma vista tiene una sola URL.
function catalogPath({ q, categoria, subcategoria, disponibilidad, orden, page }) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (categoria) params.set('categoria', categoria);
    if (subcategoria) params.set('subcategoria', subcategoria);
    if (disponibilidad) params.set('disponibilidad', disponibilidad);
    if (orden) params.set('orden', orden);
    if (page && page > 1) params.set('page', String(page));
    const qs = params.toString();
    return qs ? `/catalogo?${qs}` : '/catalogo';
}

// Temas a la vista: sin categoría elegida, una fila con todos los temas
// (los más grandes primero) y el acceso a /temas; con categoría, sus
// subtemas. Antes quedaban escondidos dentro del desplegable «Todos».
// Los más grandes a la vista; el resto, a un toque en /temas.
const TOPIC_NAV_LIMIT = 12;
export function topicNavHtml({ categories = [], categoria = '', subcategoria = '', disponibilidad = '', q = '', orden = '' }) {
    if (!categories.length) return '';
    if (!categoria) {
        const topics = categories
            .filter(c => Number(c.count) > 0 && c.id !== 'otros-libros' && c.id !== 'otros-productos')
            .slice()
            .sort((a, b) => Number(b.count) - Number(a.count))
            .slice(0, TOPIC_NAV_LIMIT);
        if (!topics.length) return '';
        const links = topics.map(c =>
            `<a class="topic-chip" href="${escapeHtml(catalogPath({ q, orden, categoria: c.id, disponibilidad }))}">${escapeHtml(c.name)}</a>`
        ).join('');
        return `<nav class="topic-nav" aria-label="Explorar por tema">
    <p class="topic-nav-title">Explorá por tema</p>
    <div class="topic-chips">${links}<a class="topic-chip topic-chip-all" href="#cat-select">Todos los temas →</a></div>
  </nav>`;
    }
    const selected = categories.find(c => c.id === categoria);
    const subs = (selected?.subcategories || []).filter(s => Number(s.count) > 0);
    const back = `<a class="topic-chip topic-chip-back" href="${escapeHtml(catalogPath({ q, orden, disponibilidad }))}">← Todos los temas</a>`;
    const all = `<a class="topic-chip${subcategoria ? '' : ' is-current'}" href="${escapeHtml(catalogPath({ q, orden, categoria, disponibilidad }))}"${subcategoria ? '' : ' aria-current="page"'}>Todo ${escapeHtml(selected?.name || '')}</a>`;
    const subLinks = subs.map(sub => {
        const current = sub.id === subcategoria;
        return `<a class="topic-chip${current ? ' is-current' : ''}" href="${escapeHtml(catalogPath({ q, orden, categoria, subcategoria: sub.id, disponibilidad }))}"${current ? ' aria-current="page"' : ''}>${escapeHtml(sub.name)}</a>`;
    }).join('');
    return `<nav class="topic-nav" aria-label="Subtemas">
    <div class="topic-chips">${back}${all}${subLinks}</div>
  </nav>`;
}

// Ventana de páginas: primera, última, actual y sus vecinas inmediatas.
// Como máximo 7 celdas (1 … n-1 [n] n+1 … M), que es lo que entra en una
// fila a 390 px sin desbordar.
function paginationWindow(page, totalPages) {
    const wanted = new Set([1, totalPages, page, page - 1, page + 1]);
    const sorted = [...wanted]
        .filter(p => Number.isInteger(p) && p >= 1 && p <= totalPages)
        .sort((a, b) => a - b);
    const cells = [];
    let previous = 0;
    for (const p of sorted) {
        if (previous && p - previous > 1) cells.push('gap');
        cells.push(p);
        previous = p;
    }
    return cells;
}

// Atajos editoriales para que el catálogo completo no dependa de recorrer
// cientos de veces “Siguiente”. Repartimos 16 puntos de entrada de forma
// uniforme entre la primera y la última página. En un catálogo de 400
// páginas, cualquier tramo queda a no más de ~14 pasos de uno de estos
// accesos, en vez de quedar a casi 200 desde un extremo.
//
// Los enlaces viven en un <details> visible y usable: en mobile ocupa una
// sola línea hasta que la persona decide abrirlo, pero siguen siendo anchors
// HTML server-side (sin JavaScript ni contenido exclusivo para crawlers).
const CATALOG_SHORTCUT_COUNT = 16;

function paginationShortcuts(totalPages) {
    if (totalPages <= 9) return [];
    const count = Math.min(CATALOG_SHORTCUT_COUNT, totalPages);
    const pages = new Set();
    for (let index = 0; index < count; index += 1) {
        pages.add(1 + Math.round(index * (totalPages - 1) / (count - 1)));
    }
    return [...pages].sort((a, b) => a - b);
}

// Dos filas, pensadas para mobile primero:
//   fila 1 → ‹ Anterior · Página N de M · Siguiente ›
//   fila 2 → 1 … n-1 [n] n+1 … M
// Todo son <a href> reales: la navegación funciona sin JavaScript. Los
// extremos deshabilitados se renderizan como <span>, nunca como enlaces a
// una página inexistente.
function paginationHtml({ page, totalPages, hrefFor, showCatalogShortcuts = false }) {
    if (totalPages <= 1) return '';

    const prevControl = page > 1
        ? `<a class="pg-ctl" rel="prev" href="${escapeHtml(hrefFor(page - 1))}" aria-label="Ir a la página anterior">‹ Anterior</a>`
        : `<span class="pg-ctl is-off" aria-disabled="true">‹ Anterior</span>`;
    const nextControl = page < totalPages
        ? `<a class="pg-ctl" rel="next" href="${escapeHtml(hrefFor(page + 1))}" aria-label="Ir a la página siguiente">Siguiente ›</a>`
        : `<span class="pg-ctl is-off" aria-disabled="true">Siguiente ›</span>`;

    const numbers = paginationWindow(page, totalPages).map(cell => {
        if (cell === 'gap') return '<span class="pg-gap" aria-hidden="true">…</span>';
        if (cell === page) return `<span class="pg-num is-current" aria-current="page">${cell}</span>`;
        const label = cell === 1
            ? 'Ir a la primera página'
            : cell === totalPages
                ? `Ir a la última página, ${cell}`
                : `Ir a la página ${cell}`;
        return `<a class="pg-num" href="${escapeHtml(hrefFor(cell))}" aria-label="${label}">${cell}</a>`;
    }).join('');

    const shortcutPages = showCatalogShortcuts ? paginationShortcuts(totalPages) : [];
    const shortcuts = shortcutPages.length > 0
        ? `<details class="pg-shortcuts">
    <summary>Ir a otra parte del catálogo</summary>
    <div class="pg-shortcut-links" aria-label="Accesos a tramos del catálogo">
      ${shortcutPages.map(target => target === page
            ? `<span class="pg-shortcut is-current" aria-current="page">Página ${target}</span>`
            : `<a class="pg-shortcut" href="${escapeHtml(hrefFor(target))}">Página ${target}</a>`
        ).join('')}
    </div>
  </details>`
        : '';

    return `<nav class="pg" aria-label="Paginación de resultados">
  <div class="pg-row pg-main">
    ${prevControl}
    <span class="pg-status">Página ${page} de ${totalPages}</span>
    ${nextControl}
  </div>
  <div class="pg-row pg-nums">${numbers}</div>
  ${shortcuts}
</nav>`;
}

const PAGINATION_STYLES = `
    .pg{margin-top:1.75rem;display:flex;flex-direction:column;gap:.5rem}
    .pg-row{display:flex;align-items:center;gap:.3rem}
    .pg-main{justify-content:space-between}
    .pg-nums{justify-content:center;flex-wrap:wrap}
    .pg-ctl,.pg-num,.pg-gap{min-width:44px;min-height:44px;
        display:inline-flex;align-items:center;justify-content:center;
        padding:0 .55rem;border-radius:.5rem;font-size:.85rem;
        text-decoration:none;line-height:1}
    .pg-ctl,.pg-num{border:1px solid #e2dbd0;background:#fff;color:#18120e}
    .pg-ctl{font-weight:600;white-space:nowrap}
    .pg-ctl:hover,.pg-num:hover{background:#f5efe6}
    .pg-ctl.is-off{color:#b3aaa0;background:#f5f2ee;border-color:#eee7dd}
    .pg-num.is-current{background:#18120e;color:#fff;border-color:#18120e;
        font-weight:800}
    .pg-gap{border:0;background:none;color:#94a3b8;min-width:24px}
    .pg-status{flex:1;text-align:center;font-size:.8rem;color:#64748b}
    .pg-ctl:focus-visible,.pg-num:focus-visible{outline:2px solid #a94e3d;
        outline-offset:2px}
    .pg-shortcuts{margin-top:.25rem;border-top:1px solid #e2dbd0;padding-top:.65rem}
    .pg-shortcuts summary{width:max-content;max-width:100%;margin:0 auto;cursor:pointer;
        color:#4a3d30;font-size:.8rem;font-weight:700;list-style-position:inside}
    .pg-shortcut-links{display:flex;flex-wrap:wrap;justify-content:center;gap:.35rem;
        margin-top:.65rem}
    .pg-shortcut{display:inline-flex;align-items:center;justify-content:center;
        min-height:44px;padding:.35rem .6rem;border:1px solid #e2dbd0;border-radius:999px;
        background:#fff;color:#4a3d30;font-size:.75rem;text-decoration:none}
    .pg-shortcut:hover{background:#f5efe6}
    .pg-shortcut.is-current{background:#18120e;color:#fff;border-color:#18120e}
    .pg-shortcut:focus-visible,.pg-shortcuts summary:focus-visible{outline:2px solid #a94e3d;
        outline-offset:2px}
`;

// OPS-CATALOG-DEGRADATION-1 (issue #85): catalog.json es imprescindible para
// las vistas que no pueden resolverse sólo con el índice activo compacto
// (ver catalogNeeded en onRequest). Si fetchCatalog() falla o devuelve una
// estructura sin `items` como array, la respuesta correcta es un 503
// temporal explícito — nunca una grilla vacía con HTTP 200 (falsea "no hay
// libros" ante compradores y arriesga que Google indexe un catálogo vacío
// como si fuera real) ni un 404/410 (la URL sigue siendo válida; la falla
// es de origen, no de contenido). Mismas cabeceras que noindexPage() en
// libros-por-encargo.js para el mismo tipo de falla en esa otra vista.
function catalogUnavailableResponse() {
    const html = `<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Catálogo no disponible — Amado Libros</title>${faviconHeadHtml()}</head><body style="font-family:system-ui,sans-serif;max-width:680px;margin:4rem auto;padding:1rem;line-height:1.6"><main><h1>El catálogo está actualizándose</h1><p>No pudimos cargar el catálogo en este momento. Es una falla temporal — probá de nuevo en unos minutos.</p><p><a href="/">Volver al inicio</a></p></main></body></html>`;
    return new Response(html, {
        status: 503,
        headers: {
            'content-type': 'text/html;charset=UTF-8',
            'cache-control': 'no-store',
            'x-robots-tag': 'noindex, nofollow',
            'retry-after': '60',
        },
    });
}

// CATALOGO-EDGE-HTML-1: la página armada se guarda en la caché de Cloudflare.
// Antes cada visita a /catalogo volvía a leer el catálogo y a armar el HTML
// (0,5 a 0,7 s de servidor, medido con Server-Timing): Cloudflare lo servía
// como DYNAMIC. Ahora una copia de la página vive como máximo 60 segundos,
// la misma regla que ya tienen las cachés mutables del catálogo (ver
// ESTADO-ACTUAL: copias de una hora mostraban ofertas retiradas y precios
// viejos). Las lecturas internas ya vencen a los 60 s, así que lo más viejo que
// puede verse es una página armada con datos de hace 60 s, guardada otros 60 s.
//
// Sólo se guarda lo que es seguro compartir entre visitantes:
//   - GET en el dominio de producción (Preview nunca);
//   - sólo los parámetros de navegación conocidos: cualquier otro (búsqueda
//     ?q=, utm_*, fbclid, el canary ?_card_variants) arma la página normal;
//   - sólo respuestas 200 con max-age. El max-age ya viene recortado al
//     próximo cambio de promo (promoAwareCacheControl), y nunca se pasa de 60 s;
//   - sin Set-Cookie ni no-store.
// Apagado de emergencia: CATALOGO_PAGE_CACHE_OFF=1.
export const EDGE_HTML_MAX_TTL_SECONDS = 60;
const EDGE_HTML_HOSTS = new Set(['amadolibros.com', 'www.amadolibros.com']);
const EDGE_HTML_PARAMS = new Set(['categoria', 'subcategoria', 'disponibilidad', 'orden', 'page']);

export function edgeHtmlCacheKey(request, env = {}) {
    if (!request || request.method !== 'GET') return null;
    if (String(env?.CATALOGO_PAGE_CACHE_OFF || '') === '1') return null;
    const url = new URL(request.url);
    if (!EDGE_HTML_HOSTS.has(url.hostname)) return null;
    const pairs = [];
    for (const [name, value] of url.searchParams) {
        if (!EDGE_HTML_PARAMS.has(name)) return null;
        pairs.push([name, value]);
    }
    pairs.sort((a, b) => (a[0] + '=' + a[1]).localeCompare(b[0] + '=' + b[1]));
    const qs = pairs.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join('&');
    return new Request(`https://${url.hostname}/__edge-html/catalogo${qs ? `?${qs}` : ''}`);
}

export function edgeHtmlTtlSeconds(response) {
    if (!response || response.status !== 200) return 0;
    if (response.headers.get('set-cookie')) return 0;
    const cc = response.headers.get('cache-control') || '';
    if (/no-store|no-cache|private/i.test(cc)) return 0;
    const max = Number(cc.match(/(?:^|[,\s])max-age=(\d+)/i)?.[1] || 0);
    return Math.max(0, Math.min(max, EDGE_HTML_MAX_TTL_SECONDS));
}

export async function onRequest(ctx) {
    const key = edgeHtmlCacheKey(ctx.request, ctx.env);
    const cache = key && typeof caches !== 'undefined' ? caches.default : null;
    if (cache) {
        try {
            const hit = await cache.match(key);
            if (hit) {
                const response = new Response(hit.body, hit);
                response.headers.set('x-edge-html-cache', 'HIT');
                return response;
            }
        } catch { /* si la caché falla, se arma la página como siempre */ }
    }
    const response = await renderCatalogo(ctx);
    if (!cache) return response;
    const ttl = edgeHtmlTtlSeconds(response);
    if (!ttl) {
        response.headers.set('x-edge-html-cache', 'BYPASS');
        return response;
    }
    try {
        const stored = new Response(response.clone().body, response);
        // La copia vence a los ttl segundos aunque el navegador reciba otro max-age.
        stored.headers.set('cache-control', `public, max-age=${ttl}`);
        if (typeof ctx.waitUntil === 'function') ctx.waitUntil(cache.put(key, stored));
    } catch { /* guardar es opcional */ }
    response.headers.set('x-edge-html-cache', 'MISS');
    return response;
}

async function renderCatalogo(ctx) {
    const requestStartedAt = perfNow();
    ensurePerf(ctx);
    const url  = new URL(ctx.request.url);
    const rawQ = url.searchParams.get('q')?.trim() ?? '';
    const rawDisponibilidad = url.searchParams.get('disponibilidad')?.trim() ?? '';
    const disponibilidad = ['disponibles', 'encargo'].includes(rawDisponibilidad)
        ? rawDisponibilidad
        : '';

    if (rawDisponibilidad && !disponibilidad) {
        const clean = new URL(url);
        clean.searchParams.delete('disponibilidad');
        return new Response(null, {
            status: 301,
            headers: { Location: `${clean.pathname}${clean.search}` },
        });
    }

    // Una sola URL por vista: `?page=1` y cualquier `page` inválido redirigen
    // a la forma limpia. Va antes de tocar R2 — no hace falta el catálogo
    // para saber que la URL no es canónica.
    const pageParam = parsePageParam(url.searchParams.get('page'));
    if (pageParam.present && (!pageParam.valid || pageParam.page === 1)) {
        const clean = new URL(url);
        clean.searchParams.delete('page');
        return new Response(null, {
            status: 301,
            headers: { Location: `${clean.pathname}${clean.search}` },
        });
    }
    const rawOrden = url.searchParams.get('orden')?.trim() ?? '';
    const orden = SORT_VALUES.has(rawOrden) ? rawOrden : '';
    const rawCategoria = url.searchParams.get('categoria')?.trim() ?? '';
    const rawSubcategoria = url.searchParams.get('subcategoria')?.trim() ?? '';

    // CF-CATEGORÍAS-2C/2D: el filtro de categoría/subcategoría y la
    // inclusión pública de pausadas están habilitados en Preview y en
    // producción (aprobado explícitamente para producción — ver PR #52).
    // Cualquier otro entorno (tests, dev local sin APP_ENV) los deja
    // deshabilitados, catálogo sin cambios.
    const categoryFeaturesEnabled = ['preview', 'production'].includes(ctx.env?.APP_ENV);
    const categoryData = categoryFeaturesEnabled ? await fetchActiveCategories(ctx) : null;
    let categories = categoryData?.categories || [];
    let categoryItems = categoryData?.items || {}; // v1 [cat,sub?] o v2 [[cat,sub?],...]
    const validCategoryIds = new Set(categories.map(c => c.id));
    // Categoría inválida vuelve a "Todos" — nunca 404, nunca error.
    const categoria = rawCategoria && validCategoryIds.has(rawCategoria) ? rawCategoria : '';
    let selectedCategory = categoria ? categories.find(c => c.id === categoria) : null;
    const validSubcategoryIds = new Set((selectedCategory?.subcategories || []).map(s => s.id));
    // Subcategoría inválida (o sin categoría elegida) vuelve a "Todas".
    const subcategoria = categoria && rawSubcategoria && validSubcategoryIds.has(rawSubcategoria) ? rawSubcategoria : '';
    const selectedSubcategoryName = subcategoria
        ? (selectedCategory.subcategories.find(s => s.id === subcategoria)?.name || '')
        : '';

    // CF-R2-2-BRIDGE: habilitado explícitamente en Preview y producción — cada
    // uno con su propio manifest (ver manifestUrlFor en _shared/catalog.js).
    // Si el manifest del entorno falta o es inválido, fetchActiveIndex/
    // fetchPausedIndex devuelven null y el fallback de abajo usa
    // fetchCatalog() igual que antes — nunca 500 por esto.
    const useCompactSearch = Boolean(rawQ) &&
        ['preview', 'production'].includes(ctx.env?.APP_ENV);
    // CF-CATEGORÍAS-2D: las pausadas participan de "Todos" incluso sin
    // búsqueda, en Preview y en producción — se piden siempre que la
    // funcionalidad de categorías esté habilitada, no solo cuando hay ?q=.
    const needPausedIndex = categoryFeaturesEnabled || useCompactSearch;
    const [activeIndex, pausedIndex, vintageBase, directosHallados, directosResumen] = await Promise.all([
        useCompactSearch ? fetchActiveIndex(ctx) : Promise.resolve(null),
        needPausedIndex ? fetchPausedIndex(ctx) : Promise.resolve(null),
        needPausedIndex ? fetchVintageIndex(ctx) : Promise.resolve([]),
        // Directos de proveedor: con búsqueda entran los que coinciden; sin búsqueda se piden por página, más abajo.
        needPausedIndex && rawQ ? buscarDirectos(ctx, rawQ) : Promise.resolve([]),
        needPausedIndex ? resumenDirectos(ctx) : Promise.resolve({ total: 0, temas: {}, subtemas: {} }),
    ]);
    const vintageItems = directosHallados.length ? [...vintageBase, ...sinRepetir(directosHallados, vintageBase)] : vintageBase;
    // El catálogo completo sólo se necesita para el índice sin compactar,
    // producción o fallback de una versión compacta ausente/corrupta. Una
    // búsqueda que ya resolvió por completo con el índice activo compacto
    // (useCompactSearch true y activeIndex válido) nunca llega a pedirlo.
    const catalogNeeded = !useCompactSearch || !Array.isArray(activeIndex?.items);
    // fetchCatalog() ya devuelve null ante un `!ok` o un JSON no parseable
    // (ver fetchJsonCached en _shared/catalog.js), pero no atrapa una
    // excepción real del `fetch()` de origen (por ejemplo R2 inalcanzable).
    // El try/catch acá — local a esta vista, sin tocar el helper compartido
    // con fichas/feed/sitemap — trata ese caso igual que cualquier otra
    // falla de catalog.json: degrada a 503, nunca deja crashear la request.
    let catalog = null;
    if (catalogNeeded) {
        try {
            catalog = await fetchCatalog(ctx);
        } catch {
            catalog = null;
        }
    }
    if (catalogNeeded && !(catalog && Array.isArray(catalog.items))) {
        return catalogUnavailableResponse();
    }
    const items = (catalog && Array.isArray(catalog.items)) ? catalog.items : [];
    const ownPausedItems = Array.isArray(pausedIndex?.items) ? pausedIndex.items : [];
    const previewBase = ctx.env?.APP_ENV === 'preview'
        ? new URL(ctx.request.url).origin
        : BASE;

    const activeItems = Array.isArray(activeIndex?.items)
        ? activeIndex.items
        : items.filter(b => b.status === 'active' && Number(b.available_quantity) > 0);
    // Los de Amado Vintage se suman a los de encargo, sin repetir ISBN.
    const vintageVisibles = vintageItems.length ? sinRepetir(vintageItems, [...activeItems, ...ownPausedItems]) : [];
    const pausedItems = vintageVisibles.length ? [...ownPausedItems, ...vintageVisibles] : ownPausedItems;
    // Los de Vintage traen su tema guardado: entran a los filtros por tema y a sus contadores.
    if (vintageVisibles.length && categories.length) {
        ({ categories, categoryItems } = conTemasDeVintage(categories, categoryItems, vintageVisibles));
    }
    categories = conTemasDirectos(categories, directosResumen);
    if (categoria) selectedCategory = categories.find(c => c.id === categoria) || selectedCategory;
    // "Todos" (CF-CATEGORÍAS-2C/2D) = activas visibles + pausadas visibles,
    // exactamente — ninguna exclusión por confianza, ninguna cerrada o
    // eliminada (esas nunca llegan a activeIndex/pausedIndex).
    const eligibleItemsRaw = [...activeItems, ...pausedItems];
    // Nunca duplicar un MLU en la grilla — red de seguridad aunque
    // activos/pausados deberían ser conjuntos disjuntos por construcción.
    const seenIds = new Set();
    const eligibleItems = eligibleItemsRaw.filter(b => {
        if (seenIds.has(b.id)) return false;
        seenIds.add(b.id);
        return true;
    });
    const safeQ = escapeHtml(rawQ);
    const hasFilter = Boolean(rawQ) || Boolean(categoria) || Boolean(disponibilidad);

    // ── Pipeline único de filtrado + orden — usado tanto para "Todos" (sin
    // filtro) como para búsqueda/categoría. CF-CATEGORÍAS-2D punto 4.1: la
    // versión anterior tenía una rama separada de solo-texto para "sin
    // filtro" — esa rama, no la herramienta de captura, era la causa de la
    // "lista textual en dos columnas" que vio Seba. Unificado: siempre
    // cards.
    const searchStartedAt = perfNow();
    // Búsqueda estricta y, solo si no encontró nada, tolerante a errores de
    // tipeo e iniciales: las reglas viven en _shared/catalog-search.js.
    let catalogMatch = matchCatalogQuery(eligibleItems, rawQ);
    // Buscó en inglés un libro que tenemos en español: se muestra el nuestro.
    const spanishTitle = rawQ && catalogMatch.matches.length === 0 ? tituloEnEspanol(rawQ) : '';
    const spanishMatch = spanishTitle ? matchCatalogQuery(eligibleItems, spanishTitle) : null;
    const translated = Boolean(spanishMatch && spanishMatch.matches.length > 0 && !spanishMatch.usedFuzzy);
    if (translated) catalogMatch = spanishMatch;
    const { matches: strictMatches, usedFuzzy, context: rankCtx } = catalogMatch;
    const scopedMatches = strictMatches
        .filter(b => (categoria ? matchesCategoryPath(categoryItems[b.id], categoria, subcategoria) : true));
    // Los contadores de pestañas deben medir el mismo universo visible que
    // la grilla. Si se calculan antes de deduplicar, “Todos 9” puede terminar
    // mostrando “7 resultados”, contradicción directa para el comprador.
    const dedupedScopedMatches = dedupeCatalogResults(scopedMatches);
    const availableCount = dedupedScopedMatches.filter(b =>
        b.status === 'active' && Number(b.available_quantity) > 0
    ).length;
    const directosNav = rawQ ? 0 : cuantosDirectos(directosResumen, { tema: categoria, subtema: subcategoria });
    const orderCount = dedupedScopedMatches.filter(b => b.status === 'paused').length + directosNav;
    const availabilityMatches = dedupedScopedMatches.filter(b => {
        if (disponibilidad === 'disponibles') {
            return b.status === 'active' && Number(b.available_quantity) > 0;
        }
        if (disponibilidad === 'encargo') return b.status === 'paused';
        return true;
    });
    const landscapeIds = categoryFeaturesEnabled ? await fetchCoverFlags(ctx) : new Set();
    const ranked = availabilityMatches
        .map(b => ({ book: b, rank: usedFuzzy ? RANK.FUZZY : relevanceRank(b, rankCtx) }))
        .sort((a, b) => {
            if (orden) {
                // Por precio: los que no tienen precio (encargo a cotizar) al final.
                const pa = numericPrice(a.book);
                const pb = numericPrice(b.book);
                if (pa === null || pb === null) {
                    if (pa !== pb) return pa === null ? 1 : -1;
                } else if (pa !== pb) {
                    return orden === 'precio-asc' ? pa - pb : pb - pa;
                }
            } else if (a.rank !== b.rank) {
                return a.rank - b.rank;
            }
            const tier = commercialTier(a.book) - commercialTier(b.book);
            if (tier !== 0) return tier;
            const cover = coverTier(a.book, landscapeIds) - coverTier(b.book, landscapeIds);
            if (cover !== 0) return cover;
            // CATALOGO-PAGINACION-1: desempate final por id. Sin esto el orden
            // de los empatados depende de la posición en el JSON de R2, que el
            // cron regenera a diario: al paginar, un mismo libro podría
            // repetirse entre páginas o no aparecer en ninguna. `id` (MLU…) es
            // único y estable, así que la secuencia es reproducible.
            return String(a.book.id).localeCompare(String(b.book.id));
        })
        .map(x => x.book);
    const filtered = dedupeCatalogResults(ranked);
    recordPerf(ctx, 'search', searchStartedAt);

    const directosEnLista = disponibilidad === 'disponibles' ? 0 : directosNav;
    const totalResults = filtered.length + directosEnLista;
    const totalPages   = Math.max(1, Math.ceil(totalResults / MAX_RESULTS));
    // Página inexistente: 404 real. No redirigimos a la última página porque
    // el tamaño del catálogo cambia y esa normalización convertiría una URL
    // inexistente en contenido distinto según el sync.
    if (pageParam.page > totalPages) {
        return new Response('<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="robots" content="noindex, nofollow"><title>Página no encontrada — Amado Libros</title></head><body><main><h1>Página no encontrada</h1><p>La página del catálogo que buscás no existe.</p><p><a href="/catalogo">Volver al catálogo</a></p></main></body></html>', {
            status: 404,
            headers: {
                'Content-Type': 'text/html;charset=UTF-8',
                'Cache-Control': 'public, max-age=300',
                'X-Robots-Tag': 'noindex, nofollow',
            },
        });
    }

    const page      = pageParam.page;
    // INFORME-ANALITICO: una búsqueda sin filtros que no encontró nada es
    // demanda sin atender. Sólo la primera página, sólo personas, sólo donde
    // hay base de pedidos; nunca demora ni rompe la respuesta.
    if (rawQ && totalResults === 0 && !categoria && !subcategoria && !disponibilidad
        && ctx.env?.ORDERS_DB && typeof ctx.waitUntil === 'function'
        && !isLikelyBot(ctx.request.headers.get('user-agent'))) {
        ctx.waitUntil(recordSearchMiss({ db: ctx.env.ORDERS_DB, query: rawQ }));
    }
    const offset    = (page - 1) * MAX_RESULTS;
    const limited   = directosEnLista
        ? await paginaConDirectos(ctx, filtered, { tema: categoria, subtema: subcategoria, orden, desde: offset, limite: MAX_RESULTS, precioDe: numericPrice })
        : filtered.slice(offset, offset + MAX_RESULTS);
    const rangeFrom = totalResults === 0 ? 0 : offset + 1;
    const rangeTo   = offset + limited.length;

    // COVER-R2-PRODUCTION-1: una sola lectura memoizada del manifest por
    // request. Con catálogo completo exigimos coincidencia de la URL origen;
    // el índice compacto no conserva pictures[] y pasa null explícitamente.
    const r2Covers = ['preview', 'production'].includes(ctx.env?.APP_ENV)
        ? await Promise.all(limited.map(b => {
            const hasFullPictures = Array.isArray(b.pictures);
            const source = hasFullPictures
                ? httpsImg(b.pictures[0] || b.thumbnail || '')
                : null;
            return previewCoverUrl(ctx, b.id, 0, source);
        }))
        : Array(limited.length).fill(null);

    const readyCards = await Promise.all(limited.map((b, idx) => readyCardVariantSource(ctx, b, r2Covers[idx])));
    const cards = limited.map((b, idx) => {
        const slug  = slugify(b.title);
        const rawHref = `${previewBase}/libro/${b.id}/${slug}`;
        const href  = escapeHtml(rawHref);
        const fallbackImage = ctx.env?.APP_ENV === 'production'
            ? bookCoverUrl(b.id)
            : httpsImg(b.pictures?.[0] || b.thumbnail || '');
        const image = responsiveImage(readyCards[idx] || r2Covers[idx] || fallbackImage, {
            widths: [240, 360, 480],
            defaultWidth: 360,
            sizes: CARD_IMAGE_SIZES,
            ...cardCoverImageOptions(b.id),
            permanent: Boolean(readyCards[idx]),
        });
        const img = escapeHtml(image.src);
        // Título limpio para leer (sin «De Autor. Editorial X, Tapa Blanda»);
        // el título fuente, el slug y la búsqueda no cambian.
        const display = deriveBookDisplayTitle(b);
        const title = escapeHtml(display.removedParts.length ? display.title : b.title);
        const visibleTitle = escapeHtml(displayBookTitle(b, display.removedParts.length ? display.title : b.title));
        const author = b.author
            ? `<p class="rc-author">${escapeHtml(displayBookAuthor(b))}</p>`
            : '';
        const available = b.status === 'active' && Number(b.available_quantity) > 0;
        // Tratamiento "Disponible por encargo"/"Pedir este libro"
        // (CF-CATEGORÍAS-2D) — habilitado en Preview y producción.
        const isPaused   = b.status === 'paused' && categoryFeaturesEnabled;
        const price     = Number(b.price) || 0;
        const transferValue = transferDisplayPrice(b);
        const transfer  = transferValue === null ? '' : transferValue.toLocaleString('es-UY');
        const priceStr  = price.toLocaleString('es-UY');
        const installment = Math.round(price / 12).toLocaleString('es-UY');
        const hasFreeShipping = price >= FREE_SHIPPING_THRESHOLD_UYU;
        const loading  = idx < 4 ? 'eager' : 'lazy';
        // Las dos primeras tapas son lo más grande que se ve al abrir en el
        // celular (dos columnas): se piden antes que tipografías y scripts.
        const priority = idx < 2 ? ' fetchpriority="high"' : '';
        const orderWaHref = whatsappHref(buildOrderWaMessage(b, rawHref));
        const responsiveAttrs = image.srcset
            ? ` srcset="${escapeHtml(image.srcset)}" sizes="${escapeHtml(image.sizes)}"`
            : '';
        const imgTag = img
            ? `<img src="${img}"${responsiveAttrs} alt="${title}" loading="${loading}"${priority} decoding="async" width="280" height="373">`
            : `<div class="rc-no-img" aria-hidden="true"></div>`;

        const badge = available
            ? deliveryBadgeHtml(true)
            : isPaused
                ? `<span class="rc-badge order">Disponible por encargo</span>`
                : `<span class="rc-badge order">No disponible</span>`;

        const bodyCta = available
            ? `<div class="rc-prices">
      <span class="rc-base"><span class="rc-lbl">Precio web/tarjeta:</span> $${escapeHtml(priceStr)} UYU</span>
      ${promoWasHtml(b)}
      <span class="rc-installment">Hasta 12 cuotas de aprox. $${escapeHtml(installment)} UYU</span>
      ${transfer ? `<span class="rc-transfer">12% menos por transferencia: $${escapeHtml(transfer)} UYU</span>` : ''}
      ${hasFreeShipping ? '<span class="rc-free-shipping">Envío gratis</span>' : ''}
    </div>
    <a href="${href}" class="rc-cta">Ver ficha →</a>`
            : isPaused
                ? `<div class="rc-order-info">
      ${esEncargoConPrecio(b)
          ? `<strong>$${escapeHtml(priceStr)} UYU</strong>
      <span>${b.plazo_dias ? `Lo recibimos en unos ${b.plazo_dias} días.` : 'Te confirmamos la fecha de entrega.'}</span>`
          : `<strong>Disponible por encargo</strong>
      <span>Precio y disponibilidad a confirmar.</span>`}
    </div>
    <a href="${escapeHtml(orderWaHref)}" class="rc-cta rc-wa" target="_blank" rel="noopener noreferrer">Pedir este libro</a>`
                : `<div class="rc-order-info">
      <strong>No disponible por el momento</strong>
      <span>Podés pedir que te avisemos cuando vuelva.</span>
    </div>
    <a href="${href}#aviso-stock" class="rc-cta">Avisame cuando llegue</a>
    <a href="${escapeHtml(waHref)}" class="rc-cta rc-wa" target="_blank" rel="noopener noreferrer">Buscarlo por encargo</a>`;

        return `<article class="rc-card${available ? '' : ' is-order'}">
  <a href="${href}" class="rc-img">${imgTag}</a>
  <div class="rc-body">
    ${badge}
    <a href="${href}" class="rc-title-link"><p class="rc-title">${visibleTitle}</p></a>
    ${author}
    ${bodyCta}
  </div>
</article>`;
    }).join('\n');

    const resultLabel = totalResults === 1 ? 'resultado' : 'resultados';
    const subText = totalResults === 0
        ? 'No encontramos resultados.'
        : totalPages > 1
            ? `Mostrando ${rangeFrom}–${rangeTo} de ${totalResults} ${resultLabel}.`
            : `${totalResults} ${resultLabel}.`;

    const filterLabelParts = [];
    if (categoria) filterLabelParts.push(escapeHtml(selectedCategory.name));
    if (subcategoria) filterLabelParts.push(escapeHtml(selectedSubcategoryName));
    const filterLabel = filterLabelParts.join(' › ');
    const availabilityLabel = disponibilidad === 'disponibles'
        ? 'Disponibles ahora'
        : disponibilidad === 'encargo'
            ? 'Libros por encargo'
            : '';

    const heading = rawQ && filterLabel
        ? `Resultados para &ldquo;${safeQ}&rdquo; en ${filterLabel}`
        : rawQ
            ? `Resultados para &ldquo;${safeQ}&rdquo;`
            : filterLabel || availabilityLabel || (page > 1
                ? `Libros disponibles y por encargo — Página ${page}`
                : 'Libros disponibles y por encargo');
    const pageTitle = rawQ && filterLabel
        ? `${safeQ} en ${filterLabel} — Amado Libros`
        : rawQ
            ? `Resultados para &ldquo;${safeQ}&rdquo; — Amado Libros`
            : filterLabel
                ? `${filterLabel} — Amado Libros`
                : page > 1
                    ? `Catálogo de libros — Página ${page} | Amado Libros`
                    : 'Comprar libros disponibles y por encargo | Amado Libros';
    // Búsqueda sin filtros y sin resultados: lo primero que se lee es que lo conseguimos.
    const rescueView = Boolean(rawQ) && totalResults === 0 && !categoria && !disponibilidad;
    const translatedNote = translated && totalResults > 0
        ? `<p class="translated-note">Esta es la edición en español de &ldquo;${safeQ}&rdquo;. ¿Lo querés en su idioma original? <a href="/pedir-libro/?tipo=sin-resultados&amp;q=${encodeURIComponent(rawQ)}">Te lo conseguimos por encargo</a>.</p>`
        : '';
    const emptyMessage = rawQ
        ? `<section class="manual-request" id="lo-buscamos" aria-label="Pedir que lo busquemos">
      ${rescueView ? '' : `<h2 class="manual-request-title">En stock no tenemos &ldquo;${safeQ}&rdquo;${filterLabel ? ` en ${filterLabel}` : ''}, pero podemos conseguirlo.</h2>`}
      <div class="abroad" data-query="${escapeHtml(rawQ)}" hidden>
        <p class="abroad-wait"><span class="abroad-spinner" aria-hidden="true"></span>Dame unos segundos que te muestro opciones de &ldquo;${safeQ}&rdquo;.</p>
        <div class="ours" hidden><p class="ours-title"></p><ul class="ours-list"></ul></div>
        <p class="abroad-title" hidden>Estas son opciones que podemos conseguirte por encargo. Tocá la que te interesa.</p>
        <ul class="abroad-list" aria-live="polite"></ul>
      </div>
      <p class="abroad-picked" role="status" aria-live="polite" hidden></p>
      <p class="manual-request-lead">${rescueIsbnLine(rawQ)}Lo traemos por encargo. Te pasamos precio y plazo en menos de 48 horas, antes de que decidas.</p>
      <form class="rescue-form" data-query="${escapeHtml(rawQ)}" novalidate>
        <label class="rescue-field"><span>¿Cómo te llamás?</span><input name="contact_name" type="text" maxlength="80" required autocomplete="given-name" placeholder="Tu nombre"></label>
        <label class="rescue-field"><span>WhatsApp o correo</span><input name="reply_contact" type="text" maxlength="254" required autocomplete="tel" inputmode="email" placeholder="099 123 456"></label>
        <input class="rescue-trap" name="website" type="text" tabindex="-1" autocomplete="off" aria-hidden="true">
        <label class="rescue-urgent"><input name="urgent" type="checkbox" value="1"><span>Es urgente, lo necesito cuanto antes</span></label>
        <button class="manual-request-primary" type="submit">Buscámelo</button>
        <p class="rescue-status" role="status" aria-live="polite"></p>
      </form>
      <p class="manual-request-note">Sin compromiso. Te escribimos con las opciones que encontremos y, si entra en stock, también te avisamos.</p>
      <div class="manual-request-actions">
        <a class="manual-request-secondary" href="/pedir-libro/?tipo=sin-resultados&amp;q=${encodeURIComponent(rawQ)}">Hacer un pedido con más detalles</a>
        <a class="wa-link" href="${escapeHtml(whatsappHref(buildWhatsAppMessage({
            greeting: 'Hola, busqué un libro en Amado Libros y quisiera que me ayudaran',
            motive: 'Búsqueda sin resultados',
            book: rawQ,
            situation: 'No apareció en el catálogo',
            page: url.toString(),
            closing: 'Quisiera saber si pueden conseguirlo y cuánto demoraría. Gracias.',
        })))}" target="_blank" rel="noopener noreferrer">Ir directo a WhatsApp</a>
      </div>
    </section>
    ${rescueHtml({ rawQ, categories, items: totalResults === 0 && !categoria ? eligibleItems : [], previewBase })}`
        : `<p>Todavía no hay resultados en esta categoría. <a href="/catalogo">Volvé a Todos los libros</a>.</p>`;

    // Chips de filtros activos — visibilidad clara de qué está aplicado.
    const chips = [];
    if (rawQ) chips.push(`<a class="filter-chip" href="${escapeHtml(catalogPath({ categoria, subcategoria, disponibilidad, orden }))}" aria-label="Quitar búsqueda">“${safeQ}” ×</a>`);
    if (categoria) chips.push(`<a class="filter-chip" href="${escapeHtml(catalogPath({ q: rawQ, disponibilidad, orden }))}" aria-label="Quitar categoría">${escapeHtml(selectedCategory.name)} ×</a>`);
    if (subcategoria) chips.push(`<a class="filter-chip" href="${escapeHtml(catalogPath({ q: rawQ, categoria, disponibilidad, orden }))}" aria-label="Quitar subcategoría">${escapeHtml(selectedSubcategoryName)} ×</a>`);
    if (availabilityLabel) chips.push(`<a class="filter-chip" href="${escapeHtml(catalogPath({ q: rawQ, categoria, subcategoria, orden }))}" aria-label="Quitar disponibilidad">${availabilityLabel} ×</a>`);
    const chipsHtml = chips.length > 0 ? `<div class="active-filters">${chips.join('')}</div>` : '';

    // Sin filtro: página de índice, indexable, con metadatos/JSON-LD ricos
    // para SEO (comportamiento previo). Con filtro: noindex, evita
    // contenido delgado/duplicado en resultados de búsqueda/categoría.
    // Un orden distinto al recomendado es otra vista de la misma lista: no se
    // indexa y canonicaliza al catálogo limpio.
    const isIndex = !hasFilter && !orden;
    const metaDescription = isIndex
        ? page > 1
            ? `Página ${page} de ${totalPages} del catálogo de Amado Libros: títulos disponibles y por encargo, con envíos a todo Uruguay.`
            : `${activeItems.length} libros disponibles y ${pausedItems.length + directosEnLista} por encargo en Uruguay; ediciones agotadas e importadas de Europa; envío gratis desde $1.500.`
        : 'Resultados en Amado Libros.';
    // Las búsquedas internas no se indexan, pero sí se siguen: `follow` deja
    // que el crawler descubra las fichas enlazadas desde los resultados.
    // Las páginas que solo tienen directos de proveedor se navegan pero no se ofrecen a Google.
    const soloDirectos = directosEnLista > 0 && page > Math.max(1, Math.ceil(filtered.length / MAX_RESULTS));
    const robotsMeta = isIndex
        ? (soloDirectos ? 'noindex, follow' : 'index, follow')
        : (rawQ || disponibilidad || orden) ? 'noindex, follow' : 'noindex';
    // La secuencia limpia /catalogo?page=N tiene canonical propio. Las vistas
    // con búsqueda/categoría/subcategoría siguen noindex y canonicalizan al
    // catálogo limpio: no abrimos un segundo espacio SEO de filtros.
    const canonicalHref = isIndex
        ? `${BASE}${catalogPath({ q: '', categoria: '', subcategoria: '', disponibilidad: '', page })}`
        : `${BASE}/catalogo`;
    const paginationBlock = paginationHtml({
        page,
        totalPages,
        showCatalogShortcuts: isIndex,
        hrefFor: target => catalogPath({
            q: rawQ, categoria, subcategoria, disponibilidad, orden, page: target,
        }),
    });
    const jsonLd = isIndex
        ? `<script type="application/ld+json">${JSON.stringify({
            '@context':   'https://schema.org',
            '@type':      'CollectionPage',
            'name':       page > 1
                ? `Catálogo de libros importados y por encargo — Página ${page}`
                : 'Catálogo de libros importados y por encargo en Uruguay',
            'url':        canonicalHref,
            'description': metaDescription,
            'isPartOf':   { '@type': 'WebSite', 'name': 'Amado Libros', 'url': BASE },
            'publisher':  { '@type': 'OnlineStore', '@id': `${BASE}/#bookstore`, 'name': 'Amado Libros', 'url': `${BASE}/` },
          })}</script>`
        : '';

    const renderStartedAt = perfNow();
    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${pageTitle}</title>
  <meta name="description" content="${metaDescription}">
  <link rel="canonical" href="${escapeHtml(canonicalHref)}">
  <meta name="robots" content="${robotsMeta}">
  <meta property="og:type" content="website">
  <meta property="og:locale" content="es_UY">
  <meta property="og:site_name" content="Amado Libros">
  <meta property="og:title" content="${pageTitle}">
  <meta property="og:description" content="${metaDescription}">
  <meta property="og:url" content="${escapeHtml(canonicalHref)}">
  <meta property="og:image" content="${BASE}/images/compartir-amado-libros.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="Amado Libros, librería uruguaya">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${pageTitle}">
  <meta name="twitter:description" content="${metaDescription}">
  <meta name="twitter:image" content="${BASE}/images/compartir-amado-libros.jpg">
  ${faviconHeadHtml()}
  ${SITE_FONTS_HEAD}
  ${jsonLd}
  <style>
    ${DELIVERY_BADGE_STYLES}
    ${CARD_COVER_FRAMING_STYLES}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;
         background:#faf7f2;color:#1e293b;line-height:1.5}
    .wrap{max-width:1100px;margin:0 auto;padding:1.25rem 1rem 3rem}
    ${SITE_HEADER_STYLES}
    .topic-nav{margin:0 0 .75rem}
    .topic-nav-title{margin-bottom:.45rem;color:#a94e3d;font-size:.72rem;font-weight:800;letter-spacing:.08em;text-transform:uppercase}
    .topic-chips{display:flex;gap:.45rem;overflow-x:auto;padding-bottom:.35rem;scrollbar-width:thin;-webkit-overflow-scrolling:touch}
    .topic-chip{flex:0 0 auto;display:inline-flex;align-items:center;min-height:40px;padding:.45rem .85rem;border:1px solid #d1c8be;border-radius:999px;background:#fff;color:#18120e;font-size:.84rem;font-weight:700;text-decoration:none;white-space:nowrap}
    .topic-chip:hover{background:#f5efe6}
    .topic-chip.is-current{border-color:#18120e;background:#18120e;color:#fff}
    .topic-chip-all{border-color:#18120e}
    .topic-chip-back{color:#a94e3d}
    @media(min-width:900px){.topic-chips{flex-wrap:wrap;overflow:visible}}
    h1{font-size:1.35rem;font-weight:800;margin-bottom:.3rem}
    .sub{color:#5f6b7d;font-size:.875rem;margin-bottom:.75rem}
    .results-bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.25rem 1rem;margin-bottom:.5rem}
    .results-bar .sub{margin-bottom:0}
    .sort-form{display:flex;align-items:center;gap:.45rem;font-size:.84rem;color:#4a3d30}
    .sort-form label{font-weight:700}
    .sort-form select{min-height:40px;padding:.4rem .6rem;border:1px solid #d1c8be;border-radius:.5rem;background:#fff;font-size:.84rem;color:#1e293b}
    .grid{display:grid;gap:1rem;
          grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}
    @media(min-width:500px){.grid{grid-template-columns:repeat(auto-fill,minmax(180px,1fr))}}
    @media(min-width:900px){.grid{grid-template-columns:repeat(4,1fr)}}
    .rc-card{display:flex;flex-direction:column;background:#fff;
             border:1px solid #e2dbd0;border-radius:.75rem;overflow:hidden;
             color:inherit;
             transition:box-shadow .15s}
    .rc-card:hover{box-shadow:0 4px 16px rgba(24,18,14,.1)}
    .rc-card.is-order{border-color:#e8c9a0}
    .rc-img{display:block;aspect-ratio:3/4;background:#ede9e1;overflow:hidden;padding:.35rem}
    .rc-img img{width:100%;height:100%;object-fit:contain;display:block;
                transition:transform .25s}
    .rc-card:hover .rc-img img{transform:scale(1.04)}
    .rc-no-img::before{content:"";width:40px;height:40px;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238f493b' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 19.5V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2'/%3E%3Cpath d='M8 7h7'/%3E%3C/svg%3E") center/contain no-repeat;opacity:.55}
    .rc-no-img{width:100%;height:100%;display:flex;align-items:center;
               justify-content:center;font-size:2.5rem;color:#c4b9ad}
    .rc-body{padding:.875rem 1rem;display:flex;flex-direction:column;gap:.45rem;flex:1}
    .rc-card .delivery-today{padding:.2rem .5rem;font-size:.72rem;border-radius:.4rem}
    .rc-card .delivery-today span{display:block;font-size:.875rem;line-height:1.3}
    .rc-title{font-size:.95rem;font-weight:700;color:#18120e;line-height:1.25;
              display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    .rc-title-link{text-decoration:none;color:inherit}
    .rc-title-link:hover .rc-title{color:#a94e3d}
    .rc-author{font-size:.82rem;color:#6b6157;
               white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .rc-prices{display:flex;flex-direction:column;gap:.2rem;margin-top:.35rem}
    .rc-base,.rc-installment,.rc-transfer,.rc-free-shipping{line-height:1.3}
    .rc-base{font-size:.95rem;color:#18120e;font-weight:700}
    .rc-installment{font-size:.82rem;color:#374151;font-weight:600}
    .rc-transfer{font-size:.78rem;color:#a94e3d;font-weight:600}
    .rc-free-shipping{font-size:.78rem;color:#267a42;font-weight:700}
    .rc-lbl{font-weight:700}
    .wa-link{color:#15803d;font-weight:500}
    .rc-badge{display:inline-flex;align-self:flex-start;padding:.18rem .55rem;
              border-radius:999px;font-size:.68rem;font-weight:800;
              letter-spacing:.05em;text-transform:uppercase}
    .rc-badge.available{color:#267a42;background:#eaf7ee}
    .rc-badge.order{color:#8a4b08;background:#fff2dc}
    .rc-order-info{display:flex;flex-direction:column;gap:.15rem;margin-top:.35rem;
                   color:#6b4b2a;font-size:.8rem;line-height:1.4}
    .rc-order-info span{color:#7c6b59;font-size:.75rem}
    .rc-cta{display:inline-block;margin-top:auto;padding:.3rem .75rem;
            border:1px solid #e2dbd0;border-radius:2rem;font-size:.78rem;
            font-weight:600;color:#18120e;background:#f5f0ea;align-self:flex-start;
            text-decoration:none}
    .rc-card:hover .rc-cta{background:#e2dbd0}
    .rc-cta.rc-wa{color:#117a37;border-color:#b9dfc7;background:#effaf3}
    .rc-card:hover .rc-cta.rc-wa{background:#dcf5e5}
    .empty{padding:2rem 0;color:#64748b;font-size:.95rem}
    .manual-request{max-width:720px;margin-top:1.1rem;padding:1.4rem 1.4rem 1.2rem;border:1px solid #e2cbbd;border-left:5px solid #9c3d24;border-radius:1rem;background:#fffaf6;color:#1f1b18}
    .manual-request-title{margin:0;font-size:1.25rem;line-height:1.3;color:#1f1b18;font-weight:800}
    .manual-request-lead{margin:.55rem 0 0;font-size:1rem;line-height:1.5;color:#2b2622}
    .manual-request-note{margin:.75rem 0 0;font-size:.9rem;line-height:1.45;color:#4a413a}
    .manual-request-actions{display:flex;flex-wrap:wrap;gap:.7rem;margin-top:1rem}
    .manual-request-actions a{display:inline-flex;min-height:46px;align-items:center;justify-content:center;padding:.7rem 1rem;border-radius:.65rem;font-weight:800;text-decoration:none}
    .manual-request-primary{background:#9c3d24;color:#fff}
    .manual-request-primary:hover,.manual-request-primary:focus-visible{background:#7f3019}
    .manual-request-secondary{border:1px solid #cdb3a3;background:#fff;color:#1f1b18}
    .rescue-form{display:grid;grid-template-columns:1fr 1fr;gap:.6rem;align-items:end;margin-top:1rem}
    .rescue-field{display:flex;flex-direction:column;gap:.3rem;font-size:.85rem;font-weight:700;color:#1f1b18}
    .rescue-field span{margin:0;color:#1f1b18;font-size:.85rem}
    .rescue-field input{min-height:46px;padding:.6rem .75rem;border:1px solid #a8907f;border-radius:.6rem;font:inherit;font-weight:400;background:#fff}
    .rescue-form button{grid-column:1/-1;min-height:46px;padding:.7rem 1.1rem;border:0;border-radius:.65rem;font:inherit;font-weight:800;cursor:pointer}
    .rescue-form button[disabled]{opacity:.7;cursor:wait}
    .rescue-urgent{grid-column:1/-1;display:flex;align-items:center;gap:.6rem;min-height:44px;font-weight:600;color:#1f1b18;cursor:pointer}
    .rescue-urgent input{width:22px;height:22px;accent-color:#9c3d24;flex:none}
    .rescue-save{display:inline-flex;align-items:center;justify-content:center;min-height:46px;margin-top:.8rem;padding:.7rem 1rem;border-radius:.65rem;background:#1a7a48;color:#fff;font-weight:800;text-decoration:none}
    .rescue-form.is-done .rescue-urgent{display:none}
    .translated-note{max-width:720px;margin:.2rem 0 1rem;padding:.8rem 1rem;border:1px solid #e2cbbd;border-radius:.7rem;background:#fffaf6;color:#1f1b18}
    .ours{margin-bottom:1.1rem}
    .ours-title{margin:0 0 .6rem;font-weight:800;color:#1e1a16}
    .ours-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:.6rem}
    .ours-list a{display:flex;flex-direction:column;gap:.35rem;height:100%;padding:.6rem;border:1px solid #1a7a48;border-radius:.65rem;background:#fff;color:#1e1a16;text-decoration:none}
    .ours-list img{width:100%;aspect-ratio:2/3;object-fit:contain;background:#f3ede6;border-radius:.4rem}
    .ours-list strong{font-size:.88rem;line-height:1.25}
    .ours-list span{margin-top:auto;font-weight:800;color:#1a7a48}
    .rescue-trap{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
    .rescue-status{grid-column:1/-1;margin:0;font-size:.9rem;color:#117a37;font-weight:700}
    .rescue-status.is-error{color:#b4442a}
    .rescue-form.is-done .rescue-field,.rescue-form.is-done button{display:none}
    .rescue{max-width:720px;margin-top:1.1rem;color:#1e293b}
    .rescue h2{margin:0 0 .5rem;font-size:1rem}
    .rescue-topics{display:flex;flex-wrap:wrap;gap:.5rem}
    .rescue-topics a{display:inline-flex;min-height:40px;align-items:center;padding:.4rem .9rem;border:1px solid #ead8cc;border-radius:999px;background:#fff;color:#1e293b;font-weight:700;text-decoration:none}
    .rescue-near{margin:0;padding-left:1.1rem}
    .rescue-near li{margin:.3rem 0}
    .rescue-near a{color:#1e293b;font-weight:700}
    .rescue-near span{color:#64748b}
    @media (max-width:640px){.rescue-form{grid-template-columns:1fr}}
    .live{margin-top:1rem}
    .live-wait{display:flex;align-items:flex-start;gap:.6rem;font-weight:700;color:#2b2622;margin:0}
    .live-spinner{width:18px;height:18px;margin-top:.15rem;border:3px solid #e6ddd3;border-top-color:#9c3d24;border-radius:50%;animation:abroad-spin .8s linear infinite;flex:none}
    .live-title{margin:.4rem 0 .7rem;font-size:1.15rem;font-weight:800;color:#1f1b18}
    .live-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:.6rem}
    .live-card{display:flex;flex-direction:column;border:1px solid #e6ddd3;border-radius:.7rem;background:#fff;overflow:hidden}
    .live-card img{width:100%;aspect-ratio:3/4;object-fit:cover;background:#f3ede6}
    .live-info{display:flex;flex-direction:column;gap:.3rem;padding:.65rem;flex:1}
    .live-name{font-size:.95rem;color:#1f1b18;line-height:1.25}
    .live-meta{font-size:.85rem;color:#4a413a}
    .live-ref{padding:.3rem .65rem 0;font-size:.8rem;color:#4a413a}
    .live-want{margin-top:auto;display:block;text-align:center;padding:.55rem .6rem;border-radius:.5rem;background:#1a7a48;color:#fff;font-weight:700;text-decoration:none}
    .live-want:hover{background:#14603a}
    .live-note{margin:.8rem 0 .3rem;color:#2b2622}
    .live-keep{color:#9c3d24;font-weight:700}
    .abroad{margin-top:1rem}
    .abroad [hidden],.abroad-picked[hidden]{display:none}
    .abroad-wait{display:flex;align-items:center;gap:.6rem;font-weight:700;color:#4a3d30}
    .abroad-spinner{width:18px;height:18px;border:3px solid #e6ddd3;border-top-color:#a94e3d;border-radius:50%;animation:abroad-spin .8s linear infinite;flex:none}
    @keyframes abroad-spin{to{transform:rotate(360deg)}}
    @media (prefers-reduced-motion:reduce){.abroad-spinner{animation:none}}
    .abroad-title{font-weight:800;color:#1e1a16;margin:.2rem 0 .7rem}
    .abroad-list{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:.6rem}
    .abroad-list li{display:flex;flex-direction:column;gap:.35rem;padding:.6rem;border:1px solid #e6ddd3;border-radius:.65rem;background:#fff}
    .abroad-list li.is-picked{border-color:#a94e3d;box-shadow:0 0 0 2px #a94e3d inset}
    .abroad-cover{aspect-ratio:2/3;background:#f3ede6;border-radius:.4rem;overflow:hidden;display:flex;align-items:center;justify-content:center;color:#8a7a6a;font-size:.75rem;text-align:center;padding:.3rem}
    .abroad-cover img{width:100%;height:100%;object-fit:cover}
    .abroad-name{font-weight:800;font-size:.88rem;line-height:1.25;color:#1e1a16}
    .abroad-meta{font-size:.78rem;color:#6b5d50}
    .abroad-pick{margin-top:auto;min-height:40px;border:1px solid #1e1a16;border-radius:.55rem;background:#fff;font:inherit;font-size:.84rem;font-weight:800;cursor:pointer}
    .abroad-list li.is-picked .abroad-pick{background:#1e1a16;color:#fff}
    .abroad-picked{margin:.9rem 0 0;font-weight:700;color:#1e1a16}
    .manual-request-actions .wa-link{border:1px solid #b9dfc7;background:#effaf3;color:#117a37}
    ${FOOTER_STYLES}
    ${CAT_SELECT_STYLES}
    ${PAGINATION_STYLES}
  </style>
</head>
<body>
${siteHeaderHtml({ current: 'libros', showSearch: false })}
<main class="wrap">
  ${rescueView ? '' : topicNavHtml({ categories, categoria, subcategoria, disponibilidad, q: rawQ, orden })}
  ${filtersBarHtml({ categories, categoria, subcategoria, disponibilidad, orden, rawQ, safeQ, selectedCategory })}
  ${rescueView ? '' : availabilityTabsHtml({ disponibilidad, orden, rawQ, categoria, subcategoria, availableCount, orderCount })}
  ${chipsHtml}
  <h1>${rescueView ? 'Te lo conseguimos' : heading}</h1>
  <div class="results-bar">
    <p class="sub">${rescueView ? `Hoy &ldquo;${safeQ}&rdquo; no está en nuestra estantería. Lo buscamos afuera para vos.` : subText}</p>
    ${totalResults > 1 ? sortSelectHtml({ q: rawQ, categoria, subcategoria, disponibilidad, orden }) : ''}
  </div>
  ${translatedNote}
  ${totalResults > 0
    ? `<div class="grid">\n${cards}\n</div>\n${paginationBlock}`
    : `<div class="empty"${rescueView ? ' style="padding-top:0"' : ''}>${emptyMessage}</div>`
  }
</main>
${footerHtml(undefined, ctx.request.url)}
<script src="/search-autocomplete.js" defer></script>
${totalResults === 0 && rawQ ? '<script src="/sin-resultados.js" defer></script>' : ''}
${SITE_HEADER_SCRIPT}
</body>
</html>`;

    recordPerf(ctx, 'render', renderStartedAt);
    const totalDuration = Math.round((perfNow() - requestStartedAt) * 100) / 100;
    const serverTiming = serverTimingValue(ctx, [{
        name: 'route_total',
        duration_ms: totalDuration,
    }]);
    const cacheStatus = ctx.data.perf.cache.miss > 0 ? 'MISS' : 'HIT';
    console.log(JSON.stringify(perfSummary(ctx, {
        route: '/catalogo',
        mode: useCompactSearch ? 'compact' : 'full',
        result_count: filtered.length,
        total_ms: totalDuration,
    })));

    return new Response(html, {
        headers: {
            'content-type':  'text/html;charset=UTF-8',
            'cache-control': cardCanaryRequest(ctx) ? 'no-store' : promoAwareCacheControl(isIndex ? 3600 : 300, new Date(), ctx.env),
            'x-card-variants-ready': String(readyCards.filter(Boolean).length),
            'x-card-variants-mode': cardCanaryRequest(ctx) ? 'explicit-canary' : 'legacy',
            'server-timing': serverTiming,
            'x-cache-status': cacheStatus,
            'x-perf-cache-hits': String(ctx.data.perf.cache.hit),
            'x-perf-cache-misses': String(ctx.data.perf.cache.miss),
        },
    });
}
