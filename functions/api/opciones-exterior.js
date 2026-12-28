/**
 * functions/api/opciones-exterior.js
 *
 * Búsqueda sin resultados en /catalogo: cuando no tenemos lo que la persona
 * buscó, la página le dice "dame unos segundos" y le muestra hasta 5 libros
 * que existen afuera (Open Library, catálogo abierto y sin clave). La persona
 * elige uno y ese título exacto viaja en el pedido de búsqueda.
 *
 * - GET same-origin con ?q= (texto libre, recortado a 100 caracteres).
 * - Nunca precio ni stock: son libros a buscar, no ofertas.
 * - No recibe ni guarda datos personales; respuesta cacheable en el borde.
 * - `ours`: libros nuestros que corresponden a lo buscado aunque el título
 *   esté en otro idioma («The Girl on the Train» → «La chica del tren») o que
 *   son del mismo autor. Salen del índice del catálogo.
 * - Si la fuente falla o tarda, responde { options: [] } y la página sigue
 *   mostrando el formulario de siempre.
 */

import { fetchActiveIndex } from '../_shared/catalog.js';
import { bookCoverUrl } from '../_shared/cloudflare-images.js';
import { itemMatchesQuery, tokenize } from '../_shared/catalog-search.js';
import { deriveBookDisplayTitle } from '../_shared/book-display-title.js';
import { slugify } from '../_shared/slug.js';

const SOURCE_URL = 'https://openlibrary.org/search.json';
const COVER_BASE = 'https://covers.openlibrary.org/b/id/';
const MAX_OPTIONS = 5;
const TIMEOUT_MS = 6000;

function normalize(value = '') {
    return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ').trim();
}

function json(data, status = 200, cacheSeconds = 0) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json;charset=UTF-8',
            'X-Robots-Tag': 'noindex, nofollow',
            'Cache-Control': cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store',
        },
    });
}

/**
 * De los resultados crudos de Open Library elige hasta 5 opciones distintas:
 * respeta el orden de relevancia de la fuente, pero sube los que tienen tapa,
 * edición en español y lo buscado en el título, y saca repetidos (mismo título y mismo autor).
 */
export function pickOptions(docs, limit = MAX_OPTIONS, query = '') {
    const terms = normalize(query).split(' ').filter(t => t.length > 2);
    const seen = new Set();
    const scored = [];
    (Array.isArray(docs) ? docs : []).forEach((doc, index) => {
        const title = String(doc?.title || '').trim();
        if (!title || title.length > 160) return;
        const authors = Array.isArray(doc.author_name) ? doc.author_name.filter(Boolean) : [];
        const author = authors.slice(0, 2).join(', ');
        const key = `${normalize(title)}|${normalize(authors[0] || '')}`;
        if (seen.has(key)) return;
        seen.add(key);
        const languages = Array.isArray(doc.language) ? doc.language : [];
        const hasCover = Number.isInteger(doc.cover_i) && doc.cover_i > 0;
        let score = index;
        if (!hasCover) score += 4;
        if (!languages.includes('spa')) score += 2;
        if (!author) score += 3;
        const normTitle = normalize(title);
        if (terms.length && terms.every(t => normTitle.includes(t))) score -= 3;
        scored.push({
            score,
            option: {
                title,
                author,
                year: Number.isInteger(doc.first_publish_year) ? doc.first_publish_year : null,
                cover: hasCover ? `${COVER_BASE}${doc.cover_i}-M.jpg` : '',
                spanish: languages.includes('spa'),
            },
        });
    });
    return scored.sort((a, b) => a.score - b.score).slice(0, limit).map(s => s.option);
}

const VACIAS = new Set(['the', 'and', 'of', 'a', 'an', 'to', 'in', 'on', 'el', 'la', 'los', 'las', 'de', 'del', 'y', 'en', 'un', 'una']);
const palabras = value => tokenize(value).filter(t => t.length > 1 && !VACIAS.has(t));

/** ¿Este resultado es lo que la persona buscó? Todas sus palabras están en título o autor. */
function esLoBuscado(doc, query) {
    const own = new Set(tokenize(`${doc?.title || ''} ${(doc?.author_name || []).join(' ')}`));
    const asked = palabras(query);
    return asked.length > 0 && asked.every(t => own.has(t));
}

/** El primer resultado también vale si su título completo está en la búsqueda («sapiens a brief history»). */
function tituloIncluido(doc, query) {
    const asked = new Set(tokenize(query));
    const title = palabras(doc?.title);
    return title.length > 0 && title.every(t => asked.has(t));
}

/** El libro buscado dentro de los resultados de la fuente, o null. */
export function elegirObra(docs, query) {
    const list = Array.isArray(docs) ? docs : [];
    const exact = list.find(doc => esLoBuscado(doc, query));
    if (exact) return { doc: exact, exact: true };
    return list[0] && tituloIncluido(list[0], query) ? { doc: list[0], exact: false } : null;
}

/**
 * Libros nuestros en stock para lo buscado: primero el mismo libro con su
 * título en español (`spanishTitles`), después otros del mismo autor.
 */
export function pickOurs(items, { doc, exact }, spanishTitles, limit = 4) {
    const stock = (Array.isArray(items) ? items : []).filter(b => b.status === 'active' && Number(b.available_quantity) > 0);
    const out = new Map();
    const add = (list, same) => list.forEach(b => { if (out.size < limit && !out.has(b.id)) out.set(b.id, { book: b, same }); });
    // Un autor escrito en otro alfabeto queda sin palabras: ahí decide el título.
    const author = tokenize(String(doc.author_name?.[0] || '')).filter(t => t.length > 2);
    for (const spanish of spanishTitles) {
        const title = palabras(String(spanish).split(/[(:/.]/)[0]);
        if (author.length ? title.length : title.length > 1) {
            add(stock.filter(b => itemMatchesQuery(b, [...title, ...author.slice(-1)], '')), true);
        }
    }
    if (exact && author.length > 1) add(stock.filter(b => itemMatchesQuery(b, author, '')), false);
    return [...out.values()].map(({ book, same }) => ({
        title: deriveBookDisplayTitle(book).title || book.title,
        price: Number(book.price) || null,
        href: `/libro/${book.id}/${slugify(book.title)}`,
        cover: bookCoverUrl(book.id),
        same,
    }));
}

/** Títulos de las ediciones en español de una obra. */
async function titulosEnEspanol(key, signal) {
    if (!/^\/works\/OL\d+W$/.test(String(key || ''))) return [];
    const response = await fetch(`https://openlibrary.org${key}/editions.json?limit=300`, {
        signal,
        headers: { 'User-Agent': 'AmadoLibros/1.0 (+https://amadolibros.com)', Accept: 'application/json' },
        cf: { cacheTtl: 604800, cacheEverything: true },
    });
    const entries = response.ok ? (await response.json())?.entries : [];
    return [...new Set((Array.isArray(entries) ? entries : [])
        .filter(e => (e.languages || []).some(l => l?.key === '/languages/spa'))
        .map(e => String(e.title || '').trim()).filter(Boolean))].slice(0, 12);
}

/** Nunca frena las opciones por encargo: ante cualquier falla, lista vacía. */
async function nuestros(ctx, query, signal, docs) {
    const obra = elegirObra(docs, query);
    if (!obra) return [];
    try {
        const [index, titles] = await Promise.all([fetchActiveIndex(ctx), titulosEnEspanol(obra.doc.key, signal).catch(() => [])]);
        return pickOurs(index?.items, obra, titles);
    } catch { return []; }
}

export async function onRequest(ctx) {
    if (ctx.request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);
    const url = new URL(ctx.request.url);
    const query = (url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (normalize(query).length < 2) return json({ options: [] }, 200, 3600);

    const sourceUrl = new URL(SOURCE_URL);
    sourceUrl.searchParams.set('q', query);
    sourceUrl.searchParams.set('lang', 'es');
    sourceUrl.searchParams.set('limit', '20');
    sourceUrl.searchParams.set('fields', 'key,title,author_name,first_publish_year,cover_i,language');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        const response = await fetch(sourceUrl.toString(), {
            signal: controller.signal,
            headers: { 'User-Agent': 'AmadoLibros/1.0 (+https://amadolibros.com)', Accept: 'application/json' },
            cf: { cacheTtl: 86400, cacheEverything: true },
        });
        if (!response.ok) return json({ options: [] }, 200, 60);
        const body = await response.json();
        const options = pickOptions(body?.docs, MAX_OPTIONS, query);
        const ours = ctx.env ? await nuestros(ctx, query, controller.signal, body?.docs) : [];
        // El stock cambia: con libros nuestros la respuesta dura una hora.
        return json({ options, ours }, 200, ours.length ? 3600 : 86400);
    } catch {
        return json({ options: [] }, 200, 60);
    } finally {
        clearTimeout(timer);
    }
}
