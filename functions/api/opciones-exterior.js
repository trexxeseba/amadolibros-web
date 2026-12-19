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
 * - Si la fuente falla o tarda, responde { options: [] } y la página sigue
 *   mostrando el formulario de siempre.
 */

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

export async function onRequest(ctx) {
    if (ctx.request.method !== 'GET') return json({ error: 'Método no permitido' }, 405);
    const url = new URL(ctx.request.url);
    const query = (url.searchParams.get('q') || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    if (normalize(query).length < 2) return json({ options: [] }, 200, 3600);

    const sourceUrl = new URL(SOURCE_URL);
    sourceUrl.searchParams.set('q', query);
    sourceUrl.searchParams.set('lang', 'es');
    sourceUrl.searchParams.set('limit', '20');
    sourceUrl.searchParams.set('fields', 'title,author_name,first_publish_year,cover_i,language');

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
        return json({ options: pickOptions(body?.docs, MAX_OPTIONS, query) }, 200, 86400);
    } catch {
        return json({ options: [] }, 200, 60);
    } finally {
        clearTimeout(timer);
    }
}
