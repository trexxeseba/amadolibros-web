// Libros de Amado Vintage en amadolibros.com (Seba, 23/12/2026): se muestran "por encargo", con precio, y se piden por WhatsApp.
//
// La lista la arma scripts/vintage-cloud/web.mjs y vive en D1 (tabla vintage_web). La web solo lee: si la tabla falta, D1 falla o la
// lista está vieja, estos libros dejan de mostrarse y el resto del sitio sigue igual. No entran al carrito ni al cobro, que leen
// solo el catálogo de Amado Libros (fetchCheckoutCatalog).
import { slugify } from './slug.js';
import { ORIGEN_DIRECTO } from './libros-directos.js';

export const TABLA_WEB = 'vintage_web';
// Sin una lectura buena de Mercado Libre en este plazo no se ofrece precio: sale del buscador y del sitemap, y su ficha queda como
// un libro por encargo a consultar (precio_web 0 = dejó de estar a la venta). Así una página que Google ya conoce no da error.
export const VIGENCIA_MS = 36 * 60 * 60 * 1000;
export const ORIGEN = 'vintage';
const CACHE_S = 300;

function dbDe(ctx) {
    const db = ctx?.env?.ORDERS_DB;
    return db && typeof db.prepare === 'function' ? db : null;
}

export function esEncargoConPrecio(item) {
    return [ORIGEN, ORIGEN_DIRECTO].includes(item?.origen_web) && item.status === 'paused' && Number(item.price) > 0;
}

// Temas del libro ([[categoría, subcategoría?], ...]) guardados por web.mjs. Un dato roto o ausente es "sin tema", nunca un error.
function rutasDe(texto) {
    try {
        const v = typeof texto === 'string' ? JSON.parse(texto) : texto;
        return Array.isArray(v) ? v.filter(r => Array.isArray(r) && typeof r[0] === 'string') : [];
    } catch { return []; }
}

/**
 * Suma los libros de Vintage a los temas del catálogo: devuelve el mapa id -> rutas y los contadores con ellos incluidos.
 * Solo cuenta temas que el catálogo ya muestra; no crea temas nuevos.
 */
export function conTemasDeVintage(categories, categoryItems, vintage) {
    const propios = vintage.filter(b => b.categorias?.length && !categoryItems[b.id]);
    if (!propios.length) return { categories, categoryItems };
    const items = { ...categoryItems }, cuenta = new Map(), sub = new Map();
    for (const b of propios) {
        items[b.id] = b.categorias;
        if (b.origen_web === ORIGEN_DIRECTO) continue; // los directos se cuentan todos juntos en conTemasDirectos
        for (const c of new Set(b.categorias.map(r => r[0]))) cuenta.set(c, (cuenta.get(c) || 0) + 1);
        for (const k of new Set(b.categorias.filter(r => r[1]).map(r => `${r[0]}/${r[1]}`))) sub.set(k, (sub.get(k) || 0) + 1);
    }
    return {
        categoryItems: items,
        categories: categories.map(c => ({
            ...c,
            count: Number(c.count) + (cuenta.get(c.id) || 0),
            subcategories: (c.subcategories || []).map(s => ({ ...s, count: Number(s.count) + (sub.get(`${c.id}/${s.id}`) || 0) })),
        })),
    };
}

function filaAItem(fila, vigente = true) {
    let datos;
    try { datos = JSON.parse(fila.datos || '{}'); } catch { return null; }
    if (!/^MLU\d+$/.test(String(fila.item_id)) || !fila.titulo) return null;
    const price = vigente && Number(fila.precio_web) > 0 ? Number(fila.precio_web) : null;
    return {
        ...datos,
        id: String(fila.item_id),
        title: fila.titulo,
        isbn: fila.isbn || null,
        price,
        currency: 'UYU',
        condition: 'new',
        // 'paused' es el estado que el sitio ya muestra como "por encargo": sin stock y fuera del carrito.
        status: 'paused',
        available_quantity: 0,
        plazo_dias: Number(fila.plazo_dias) || null,
        indexable: price !== null && Number(fila.indexable) === 1,
        origen_web: ORIGEN,
        permalink: null,
    };
}

/** Lista liviana para el buscador y el catálogo. Nunca lanza: ante cualquier falla devuelve []. */
export async function fetchVintageIndex(ctx, { now = Date.now() } = {}) {
    const db = dbDe(ctx);
    if (!db) return [];
    if (!ctx.data || typeof ctx.data !== 'object') ctx.data = {};
    ctx.data.__vintageWeb ??= (async () => {
        try {
            const cache = globalThis.caches?.default;
            const key = new Request(`https://www.amadolibros.com/__interno/vintage-web-v2-${ctx.env.APP_ENV || 'dev'}.json`);
            const guardada = await cache?.match(key);
            if (guardada) return await guardada.json();
            const r = await db.prepare(
                `SELECT item_id,isbn,titulo,autor,tapa,precio_web,plazo_dias,indexable,creado_at,json_extract(datos,'$.categorias') AS categorias FROM ${TABLA_WEB} WHERE visto_at>? AND precio_web>0 ORDER BY item_id`,
            ).bind(now - VIGENCIA_MS).all();
            const items = (r?.results || []).map(f => {
                const item = filaAItem({ ...f, datos: '{}' });
                return item && { ...item, author: f.autor || null, thumbnail: f.tapa || null, slug: slugify(f.titulo), creado_at: Number(f.creado_at) || null, categorias: rutasDe(f.categorias) };
            }).filter(Boolean);
            // Una lista vacía no se guarda: puede ser la tabla a medio cargar.
            if (items.length && cache && typeof ctx.waitUntil === 'function') {
                ctx.waitUntil(cache.put(key, Response.json(items, { headers: { 'cache-control': `public, max-age=${CACHE_S}` } })));
            }
            return items;
        } catch {
            return [];
        }
    })();
    return ctx.data.__vintageWeb;
}

/** Un libro completo para la ficha y la tapa. Nunca lanza: null si no está. Una falla de la base queda anotada en ctx.data. */
export async function fetchVintageItem(ctx, id, { now = Date.now() } = {}) {
    const db = dbDe(ctx);
    if (!db || !/^MLU\d+$/.test(String(id || ''))) return null;
    try {
        const fila = await db.prepare(`SELECT * FROM ${TABLA_WEB} WHERE item_id=?`).bind(id).first();
        return fila ? filaAItem(fila, Number(fila.visto_at) > now - VIGENCIA_MS) : null;
    } catch (error) {
        // Sin la tabla (Preview, desarrollo) no hay nada que mostrar; otra falla es pasajera y la ficha responde 503, no 404.
        if (!/no such table/i.test(String(error?.message || error)) && ctx) {
            if (!ctx.data || typeof ctx.data !== 'object') ctx.data = {};
            ctx.data.vintageWebFalla = true;
        }
        return null;
    }
}

/** Quita los que ya están en la web (activos o por encargo) con el mismo ISBN. */
export function sinRepetir(vintage, propios) {
    const isbn = v => String(v ?? '').replace(/[^0-9Xx]/g, '').toUpperCase();
    const vistos = new Set(propios.map(b => isbn(b.isbn)).filter(x => x.length >= 10));
    return vintage.filter(b => !vistos.has(isbn(b.isbn)));
}

/** Otros libros por encargo del mismo autor, para enlazarlos desde la ficha. */
export function delMismoAutor(vintage, item, limite) {
    const clave = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
        .split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ');
    const autor = clave(item?.author);
    if (!autor || limite <= 0) return [];
    return vintage.filter(b => b.id !== item.id && clave(b.author) === autor).slice(0, limite);
}
