/**
 * functions/_shared/busquedas-stock.js
 *
 * Cruces que usa /panel/busquedas:
 *   - qué pedidos de la web ya se pueden atender porque el libro entró en
 *     stock (aviso de «ya lo tenemos»);
 *   - la lista de compra: lo que más se buscó sin encontrar, sumando las
 *     búsquedas vacías del catálogo y los pedidos con contacto.
 */
import { matchCatalogQuery } from './catalog-search.js';
import { normalizeSearchMiss } from './search-misses.js';
import { EXTERIOR_TYPES } from '../api/_book_request_handler.js';

export const STOCK_MATCH_DAYS = 180;
// Más coincidencias que esto quiere decir que la búsqueda es un tema
// («biblia», «tarot»), no un libro: ahí el aviso no sirve.
export const STOCK_MATCH_MAX = 3;

const EXTERIOR = new Set(EXTERIOR_TYPES);

function inStock(book) {
    return book?.status === 'active' && Number(book.available_quantity) > 0;
}

/**
 * Map de request id → libros en stock que coinciden con lo pedido. Solo
 * pedidos de libros, de los últimos STOCK_MATCH_DAYS días, a los que todavía
 * no se les avisó y con contacto para avisarles.
 */
export function stockMatches(rows, items, { now = new Date() } = {}) {
    const out = new Map();
    const available = (Array.isArray(items) ? items : []).filter(inStock);
    if (available.length === 0) return out;
    const since = new Date(now.getTime() - STOCK_MATCH_DAYS * 86400000).toISOString();
    for (const row of rows || []) {
        if (!row?.id || !row.query || EXTERIOR.has(row.request_type)) continue;
        if (row.stock_notified_at || row.status === 'closed' || !row.contact_value) continue;
        if (String(row.created_at || '') < since) continue;
        const { matches, usedFuzzy } = matchCatalogQuery(available, row.query);
        if (usedFuzzy || matches.length === 0 || matches.length > STOCK_MATCH_MAX) continue;
        out.set(row.id, matches);
    }
    return out;
}

/**
 * Lista de compra: une las búsquedas vacías (search_misses agrupadas) con los
 * pedidos de libros (book_requests) por el mismo texto normalizado. Ordena
 * por pedidos con contacto primero (hay alguien esperando) y después por
 * cantidad de búsquedas.
 */
export function buyList({ misses = [], requests = [], identified = new Map() } = {}, { limit = 60 } = {}) {
    const byKey = new Map();
    const entry = key => {
        let current = byKey.get(key);
        if (!current) {
            current = { query: key, searches: 0, days: 0, last_seen: '', requests: 0, identified: null };
            byKey.set(key, current);
        }
        return current;
    };
    for (const miss of misses) {
        const key = normalizeSearchMiss(miss.query);
        if (!key) continue;
        const current = entry(key);
        current.searches += Number(miss.total) || 0;
        current.days = Math.max(current.days, Number(miss.days) || 0);
        if (String(miss.last_seen || '') > current.last_seen) current.last_seen = String(miss.last_seen);
    }
    for (const request of requests) {
        if (EXTERIOR.has(request.request_type)) continue;
        const key = normalizeSearchMiss(request.query);
        if (!key) continue;
        const current = entry(key);
        current.requests += 1;
        if (String(request.created_at || '') > current.last_seen) current.last_seen = String(request.created_at);
        const found = identified.get(request.id);
        if (found && !current.identified) current.identified = found;
    }
    return [...byKey.values()]
        .sort((a, b) => (b.requests - a.requests) || (b.searches - a.searches) || b.last_seen.localeCompare(a.last_seen))
        .slice(0, limit);
}

function csvCell(value) {
    const text = String(value ?? '');
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV de la lista de compra, para abrir en Sheets o Excel. */
export function buyListCsv(list) {
    const header = ['busqueda', 'veces_buscado', 'dias', 'pedidos_con_contacto', 'ultima_vez', 'titulo', 'autor', 'isbn'];
    const lines = list.map(item => [
        item.query, item.searches, item.days, item.requests, item.last_seen.slice(0, 10),
        item.identified?.title || '', item.identified?.author || '', item.identified?.isbn || '',
    ].map(csvCell).join(','));
    return `${header.join(',')}\n${lines.join('\n')}\n`;
}
