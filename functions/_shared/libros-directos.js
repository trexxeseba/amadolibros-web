// Libros que la web ofrece por encargo directo desde la lista de un proveedor, sin publicación en Mercado Libre (Seba, 26/12/2026).
//
// Son decenas de miles, así que acá no se carga la lista entera como con vintage-web.js: cada página pide a D1 solo lo que muestra.
// La tabla la arma scripts/vintage-cloud/web-directo.mjs. La web solo lee: si la tabla falta, D1 falla o la lista está vieja, estos
// libros no aparecen y el resto del sitio sigue igual. No entran al carrito ni al cobro.
// La tapa siempre sale por /book-cover/<id>/, nunca con la dirección de origen.
import { normalizeText, onlyDigits, tokenize } from './catalog-search.js';

export const TABLA_DIRECTOS = 'web_directo';
export const ORIGEN_DIRECTO = 'directo';
export const ID_DIRECTO = /^LIB97[89]\d{10}$/;
// Sin una lista buena en este plazo no se ofrece precio (el proveedor se saltea algún día).
export const VIGENCIA_DIRECTO_MS = 72 * 60 * 60 * 1000;
export const TOPE_BUSQUEDA = 300;
const BASE_WEB = 'https://www.amadolibros.com';
const RESUMEN_CACHE_S = 600;

export const ESQUEMA_DIRECTOS = [
    `CREATE TABLE IF NOT EXISTS ${TABLA_DIRECTOS} (id TEXT PRIMARY KEY,isbn TEXT NOT NULL,titulo TEXT NOT NULL,autor TEXT,autor_clave TEXT,busca TEXT NOT NULL,tema TEXT,subtema TEXT,precio_web INTEGER NOT NULL,plazo_dias INTEGER,datos TEXT NOT NULL,indexable INTEGER NOT NULL DEFAULT 0,creado_at INTEGER NOT NULL,visto_at INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ${TABLA_DIRECTOS}_tema ON ${TABLA_DIRECTOS}(tema,precio_web,id)`,
    `CREATE INDEX IF NOT EXISTS ${TABLA_DIRECTOS}_precio ON ${TABLA_DIRECTOS}(precio_web,id)`,
    `CREATE INDEX IF NOT EXISTS ${TABLA_DIRECTOS}_autor ON ${TABLA_DIRECTOS}(autor_clave)`,
];

export const claveAutor = v => tokenize(v).sort().join(' ');
/** Texto de búsqueda guardado: palabras normalizadas con un espacio adelante de cada una, para buscar por comienzo de palabra. */
export const textoBusca = (titulo, autor) => ` ${[...tokenize(titulo), ...tokenize(autor)].join(' ')}`;

const LIVIANO = 'id,isbn,titulo,autor,tema,subtema,precio_web,plazo_dias,indexable,creado_at';

function dbDe(ctx) {
    const db = ctx?.env?.ORDERS_DB;
    return db && typeof db.prepare === 'function' ? db : null;
}

export const tapaDirecta = id => `${BASE_WEB}/book-cover/${id}/cover.jpg`;

function filaAItem(f, vigente = true) {
    if (!ID_DIRECTO.test(String(f?.id)) || !f.titulo) return null;
    const price = vigente && Number(f.precio_web) > 0 ? Number(f.precio_web) : null;
    return {
        id: f.id, title: f.titulo, author: f.autor || null, isbn: f.isbn || null, price, currency: 'UYU', condition: 'new',
        status: 'paused', available_quantity: 0, plazo_dias: Number(f.plazo_dias) || null,
        indexable: price !== null && Number(f.indexable) === 1, origen_web: ORIGEN_DIRECTO, permalink: null,
        thumbnail: tapaDirecta(f.id), creado_at: Number(f.creado_at) || null,
        categorias: f.tema ? [f.subtema ? [f.tema, f.subtema] : [f.tema]] : [],
    };
}

function filtro({ tema, subtema, ahora }) {
    const donde = ['visto_at>?', 'precio_web>0'], p = [ahora - VIGENCIA_DIRECTO_MS];
    if (tema) { donde.push('tema=?'); p.push(tema); }
    if (tema && subtema) { donde.push('subtema=?'); p.push(subtema); }
    return { donde: donde.join(' AND '), p };
}

/** Cuántos hay en total y por tema. Nunca lanza: ante cualquier falla, cero. */
export async function resumenDirectos(ctx, { now = Date.now() } = {}) {
    const vacio = { total: 0, temas: {}, subtemas: {} }, db = dbDe(ctx);
    if (!db) return vacio;
    if (!ctx.data || typeof ctx.data !== 'object') ctx.data = {};
    ctx.data.__directosResumen ??= (async () => {
        try {
            const cache = globalThis.caches?.default;
            const key = new Request(`${BASE_WEB}/__interno/web-directo-v1-${ctx.env.APP_ENV || 'dev'}.json`);
            const guardada = await cache?.match(key);
            if (guardada) return await guardada.json();
            const { donde, p } = filtro({ ahora: now });
            const r = await db.prepare(`SELECT tema,subtema,COUNT(*) n FROM ${TABLA_DIRECTOS} WHERE ${donde} GROUP BY tema,subtema`).bind(...p).all();
            const res = { total: 0, temas: {}, subtemas: {} };
            for (const f of r?.results || []) {
                const n = Number(f.n) || 0;
                res.total += n;
                if (f.tema) res.temas[f.tema] = (res.temas[f.tema] || 0) + n;
                if (f.tema && f.subtema) res.subtemas[`${f.tema}/${f.subtema}`] = n;
            }
            if (res.total && cache && typeof ctx.waitUntil === 'function') {
                ctx.waitUntil(cache.put(key, Response.json(res, { headers: { 'cache-control': `public, max-age=${RESUMEN_CACHE_S}` } })));
            }
            return res;
        } catch { return vacio; }
    })();
    return ctx.data.__directosResumen;
}

export function cuantosDirectos(resumen, { tema = '', subtema = '' } = {}) {
    if (!tema) return resumen.total;
    return (subtema ? resumen.subtemas[`${tema}/${subtema}`] : resumen.temas[tema]) || 0;
}

/** Suma los directos a los contadores de los temas que el catálogo ya muestra. */
export function conTemasDirectos(categories, resumen) {
    if (!resumen.total) return categories;
    return categories.map(c => ({
        ...c,
        count: Number(c.count) + (resumen.temas[c.id] || 0),
        subcategories: (c.subcategories || []).map(s => ({ ...s, count: Number(s.count) + (resumen.subtemas[`${c.id}/${s.id}`] || 0) })),
    }));
}

/** Los que coinciden con una búsqueda, con la misma regla estricta de catalog-search.js. Nunca lanza. */
export async function buscarDirectos(ctx, consulta, { limite = TOPE_BUSQUEDA, now = Date.now() } = {}) {
    const db = dbDe(ctx), palabras = tokenize(consulta).slice(0, 12), digitos = onlyDigits(normalizeText(consulta));
    if (!db || (!palabras.length && digitos.length < 3)) return [];
    try {
        const { donde, p } = filtro({ ahora: now }), o = [];
        if (palabras.length) { o.push(`(${palabras.map(() => 'instr(busca,?)>0').join(' AND ')})`); p.push(...palabras.map(t => ` ${t}`)); }
        if (digitos.length >= 3) { o.push('instr(isbn,?)>0'); p.push(digitos); }
        const r = await db.prepare(`SELECT ${LIVIANO} FROM ${TABLA_DIRECTOS} WHERE ${donde} AND (${o.join(' OR ')}) ORDER BY length(titulo),id LIMIT ?`).bind(...p, limite).all();
        return (r?.results || []).map(f => filaAItem(f)).filter(Boolean);
    } catch { return []; }
}

/**
 * Una página del catálogo sin búsqueda: primero los libros propios ya ordenados y después los directos; si se ordena por precio,
 * los dos juntos. `propios` viene ordenado, con los que no tienen precio al final. Si D1 falla, devuelve solo los propios.
 */
export async function paginaConDirectos(ctx, propios, { tema = '', subtema = '', orden = '', desde, limite, precioDe, now = Date.now() }) {
    const db = dbDe(ctx), solos = propios.slice(desde, desde + limite);
    if (!db) return solos;
    const { donde, p } = filtro({ tema, subtema, ahora: now });
    try {
        if (!orden) {
            const faltan = limite - solos.length;
            if (faltan <= 0) return solos;
            const r = await db.prepare(`SELECT ${LIVIANO} FROM ${TABLA_DIRECTOS} WHERE ${donde} ORDER BY id LIMIT ? OFFSET ?`)
                .bind(...p, faltan, Math.max(0, desde - propios.length)).all();
            return [...solos, ...(r?.results || []).map(f => filaAItem(f)).filter(Boolean)];
        }
        const dir = orden === 'precio-asc' ? 'ASC' : 'DESC', hasta = desde + limite;
        const claves = (await db.prepare(`SELECT id,precio_web FROM ${TABLA_DIRECTOS} WHERE ${donde} ORDER BY precio_web ${dir},id LIMIT ?`).bind(...p, hasta).all())?.results || [];
        const conPrecio = propios.filter(b => precioDe(b) !== null), sinPrecio = propios.slice(conPrecio.length), mezcla = [];
        for (let i = 0, j = 0; mezcla.length < hasta && (i < conPrecio.length || j < claves.length);) {
            const a = conPrecio[i], b = claves[j];
            const propio = a && (!b || (orden === 'precio-asc' ? precioDe(a) <= b.precio_web : precioDe(a) >= b.precio_web));
            mezcla.push(propio ? conPrecio[i++] : claves[j++]);
        }
        const pagina = [...mezcla, ...sinPrecio].slice(desde, hasta), ids = pagina.filter(x => 'precio_web' in x).map(x => x.id);
        if (!ids.length) return pagina;
        const r = await db.prepare(`SELECT ${LIVIANO} FROM ${TABLA_DIRECTOS} WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
        const m = new Map((r?.results || []).map(f => [f.id, filaAItem(f)]));
        return pagina.map(x => ('precio_web' in x ? m.get(x.id) : x)).filter(Boolean);
    } catch { return solos; }
}

/** Un libro completo para la ficha y la tapa. Nunca lanza; una falla pasajera queda anotada en ctx.data para responder 503 y no 404. */
export async function fetchDirecto(ctx, id, { now = Date.now() } = {}) {
    const db = dbDe(ctx);
    if (!db || !ID_DIRECTO.test(String(id || ''))) return null;
    try {
        const f = await db.prepare(`SELECT * FROM ${TABLA_DIRECTOS} WHERE id=?`).bind(id).first();
        const item = f && filaAItem(f, Number(f.visto_at) > now - VIGENCIA_DIRECTO_MS);
        if (!item) return null;
        let datos = {};
        try { datos = JSON.parse(f.datos || '{}') || {}; } catch { /* la ficha sale con lo básico */ }
        return { ...datos, ...item };
    } catch (error) {
        if (!/no such table/i.test(String(error?.message || error))) {
            if (!ctx.data || typeof ctx.data !== 'object') ctx.data = {};
            ctx.data.vintageWebFalla = true;
        }
        return null;
    }
}

/** Otros directos del mismo autor, para enlazarlos desde la ficha. */
export async function directosDelAutor(ctx, item, limite, { now = Date.now() } = {}) {
    const db = dbDe(ctx), clave = claveAutor(item?.author);
    if (!db || !clave || limite <= 0) return [];
    try {
        const { donde, p } = filtro({ ahora: now });
        const r = await db.prepare(`SELECT ${LIVIANO} FROM ${TABLA_DIRECTOS} WHERE autor_clave=? AND id<>? AND ${donde} ORDER BY id LIMIT ?`).bind(clave, String(item.id), ...p, limite).all();
        return (r?.results || []).map(f => filaAItem(f)).filter(Boolean);
    } catch { return []; }
}

/** Los de una lista de ISBN que hoy tienen precio vigente, para las mesas (encargo-mesas.js). De a 90 por consulta. */
export async function directosPorIsbn(ctx, isbns, { now = Date.now() } = {}) {
    const db = dbDe(ctx), ids = [...new Set((isbns || []).map(x => `LIB${String(x).replace(/\D/g, '')}`))].filter(id => ID_DIRECTO.test(id));
    if (!db || !ids.length) return [];
    try {
        const { donde, p } = filtro({ ahora: now }), out = [];
        for (let i = 0; i < ids.length; i += 90) {
            const lote = ids.slice(i, i + 90);
            const r = await db.prepare(`SELECT ${LIVIANO} FROM ${TABLA_DIRECTOS} WHERE ${donde} AND id IN (${lote.map(() => '?').join(',')})`).bind(...p, ...lote).all();
            out.push(...(r?.results || []).map(f => filaAItem(f)).filter(Boolean));
        }
        return out;
    } catch { return []; }
}

/** Los que se ofrecen a Google: solo los que tienen algo propio que decir. */
export async function directosParaGoogle(ctx, { now = Date.now(), limite = 40000 } = {}) {
    const db = dbDe(ctx);
    if (!db) return [];
    try {
        const { donde, p } = filtro({ ahora: now });
        const r = await db.prepare(`SELECT ${LIVIANO} FROM ${TABLA_DIRECTOS} WHERE ${donde} AND indexable=1 ORDER BY id LIMIT ?`).bind(...p, limite).all();
        return (r?.results || []).map(f => filaAItem(f)).filter(Boolean);
    } catch { return []; }
}
