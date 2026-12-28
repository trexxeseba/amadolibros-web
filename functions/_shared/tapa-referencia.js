/**
 * Tapa del libro para cuando el ejemplar encontrado no trae foto propia.
 * Sale de Open Library (catálogo abierto): por título y autor, y si no, por
 * ISBN. Siempre se muestra como «imagen de referencia».
 */
import { normalizeText, tokenize } from './catalog-search.js';

const TIMEOUT_MS = 3500;
const limpio = value => normalizeText(value).replace(/[^a-z0-9]+/g, ' ').trim();

export async function tapaDeReferencia({ title, author, isbn }, fetchFn = fetch) {
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const cf = { cacheTtl: 604800, cacheEverything: true };
    const base = String(title || '').split(/[(:/]/)[0].trim();
    if (base && author) {
        try {
            const url = new URL('https://openlibrary.org/search.json');
            url.searchParams.set('title', base);
            url.searchParams.set('author', String(author).split(/[,(;]/)[0].trim());
            url.searchParams.set('limit', '10');
            url.searchParams.set('fields', 'title,cover_i');
            const response = await fetchFn(url.toString(), { signal, cf, headers: { 'User-Agent': 'AmadoLibros/1.0 (+https://amadolibros.com)' } });
            const docs = response.ok ? (await response.json())?.docs : [];
            const withCover = (Array.isArray(docs) ? docs : []).filter(doc => Number.isInteger(doc?.cover_i) && doc.cover_i > 0);
            const words = tokenize(base);
            const hit = withCover.find(doc => limpio(doc.title) === limpio(base))
                || withCover.find(doc => words.every(word => tokenize(doc.title).includes(word)));
            if (hit) return `https://covers.openlibrary.org/b/id/${hit.cover_i}-M.jpg`;
        } catch { /* sigue por ISBN */ }
    }
    const digits = String(isbn || '').replace(/[^\dXx]/g, '');
    if (!/^(\d{13}|\d{9}[\dXx])$/.test(digits)) return '';
    const cover = `https://covers.openlibrary.org/b/isbn/${digits}-M.jpg?default=false`;
    try {
        const response = await fetchFn(cover, { method: 'HEAD', signal, cf });
        return response.ok ? cover : '';
    } catch { return ''; }
}

/**
 * Foto de cada opción y si es de referencia: la tapa general del libro, una
 * imagen por ISBN o la misma foto repetida en varios ejemplares no muestran
 * el ejemplar real.
 */
export function fotosDeOpciones(options, fallback = '') {
    const veces = new Map();
    options.forEach(o => { if (o.image_url) veces.set(o.image_url, (veces.get(o.image_url) || 0) + 1); });
    return options.map(o => {
        const propia = o.image_url || '';
        const image = propia || fallback || '';
        return { image, reference: Boolean(image) && (!propia || propia === fallback || veces.get(propia) > 1 || /\/isbn\//i.test(propia)) };
    });
}
