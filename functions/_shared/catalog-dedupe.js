// Deduplicación pública del catálogo. Vive acá para que el catálogo, los temas
// y las guías cuenten exactamente el mismo conjunto de libros.
import { normalizeText, onlyDigits } from './catalog-search.js';

function validIsbnKey(value = '') {
    const digits = onlyDigits(value);
    return digits.length === 10 || digits.length === 13 ? digits : '';
}

/**
 * Evita repetir la misma obra/edición en la grilla pública sin confundir
 * variantes reales. ISBN identifica edición y formato; el estado comercial
 * mantiene separadas una oferta disponible y otra que solo puede encargarse.
 * Cuando falta ISBN, solo agrupamos coincidencias exactas de título+autor.
 * El array ya llega ordenado por relevancia/criterio comercial, por eso se
 * conserva siempre el primer representante.
 */
export function dedupeCatalogResults(items) {
    const seen = new Set();
    return items.filter(item => {
        const isbn = validIsbnKey(item.isbn);
        const status = item.status === 'paused' ? 'paused' : 'active';
        const condition = normalizeText(item.condition || 'unknown');
        let key = '';
        if (isbn) {
            key = `isbn:${isbn}|${status}|${condition}`;
        } else {
            const title = normalizeText(item.title).replace(/[^a-z0-9]+/g, ' ').trim();
            const author = normalizeText(item.author).replace(/[^a-z0-9]+/g, ' ').trim();
            if (title && author) key = `title-author:${title}|${author}|${status}|${condition}`;
        }
        if (!key) return true;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}
