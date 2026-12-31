import { fetchVintageItem } from './vintage-web.js';
import { fetchDirecto, ID_DIRECTO } from './libros-directos.js';
import { perfNow, recordPerf } from './perf.js';
import { applyWebPromoToCatalog, applyWebPromoToItems } from './web-promo.js';
import { applyLiquidationPrices, applyLiquidationToCatalog } from './liquidacion.js';
import { normalizeStoreCatalog, normalizeStorePrices } from './store-price.js';
import { applyMlWebPrices, applyMlWebPricesToCatalog, mlWebPricingEnabled } from './precio-web-ml.js';

export const R2_BASE = 'https://pub-b2b408811ae24e3da04cda79c6ff084d.r2.dev';
export const CATALOG_URL = `${R2_BASE}/catalog.json`;
// CF-R2-2-BRIDGE: cada entorno tiene su propio manifest, en su propio prefijo
// de R2, publicado por su propio workflow — nunca comparten claves.
export const PAUSED_MANIFEST_URL = `${R2_BASE}/stock1-preview/manifest.json`;
export const PRODUCTION_MANIFEST_URL = `${R2_BASE}/catalog/manifest.json`;
// Precio visible de cada publicación en Mercado Libre (worker-sync/ml-visible-prices.js).
export const ML_VISIBLE_PRICES_URL = `${R2_BASE}/precios-ml/visibles.json`;
export const BASE = 'https://www.amadolibros.com';

export function catalogUrlFor() {
    return CATALOG_URL;
}

// Última copia buena: vive un día, lo que cubre una caída larga de R2 sin
// mostrar un catálogo de varios días. El stock y el precio de una compra se
// validan con la fuente vigente: carrito y cobro no usan esta copia.
export const LAST_GOOD_MAX_AGE = 86400;
export function lastGoodKey(url) {
    return new Request(`${url}?ultima-copia-buena=1`);
}

async function fetchJsonCached(ctx, url, maxAge, timingName = 'catalog_fetch', { lastGood = false } = {}) {
    const readStartedAt = perfNow();
    const cache = caches.default;
    const cacheKey = new Request(url);
    const cacheStartedAt = perfNow();
    let response = await cache.match(cacheKey);
    // Retire a cached response whose lifetime exceeds the current policy,
    // including one-hour catalog entries already stored before this deploy.
    const storedMaxAge = Number(response?.headers.get('cache-control')?.match(/(?:^|[,\s])max-age=(\d+)/i)?.[1] || 0);
    if (storedMaxAge > maxAge) response = null;
    const cacheStatus = response ? 'hit' : 'miss';
    recordPerf(ctx, `${timingName}_cache`, cacheStartedAt, { cache: cacheStatus });
    // Los archivos de vida corta (catalog.json, manifest) dejan además una
    // última copia buena: si R2 falla cuando la copia de 60 segundos venció,
    // el sitio sigue mostrando el catálogo en vez de responder 503.
    const keepsLastGood = maxAge < LAST_GOOD_MAX_AGE;
    let result;
    let hasResult = false;
    if (response) {
        const cached = await readJsonBody(ctx, response, timingName, readStartedAt);
        if (cached.ok) return cached.value;
        return null;
    }
    const originStartedAt = perfNow();
    let fetched = null;
    let fetchError = null;
    try {
        // Con límite de tiempo en los archivos de vida corta: si R2 se cuelga
        // en vez de responder con error, la visita no queda esperando.
        fetched = keepsLastGood
            ? await fetch(url, { signal: AbortSignal.timeout(ORIGIN_TIMEOUT_MS) })
            : await fetch(url);
    } catch (error) {
        fetchError = error;
    }
    recordPerf(ctx, `${timingName}_origin`, originStartedAt);
    if (fetched?.ok) {
        // Se lee y se valida antes de guardar: un 200 con el cuerpo cortado o
        // con una página de error nunca reemplaza una copia que sirve.
        let buffer = null;
        try {
            buffer = await fetched.arrayBuffer();
        } catch (error) {
            fetchError = error;
        }
        const parsed = buffer ? parseJsonBuffer(ctx, buffer, timingName, readStartedAt) : { ok: false };
        if (parsed.ok) {
            result = parsed.value;
            hasResult = true;
            // Un catálogo sin libros no se guarda en ninguna copia: ni pisa
            // la última buena ni deja la vitrina vacía durante un minuto.
            if (typeof ctx?.waitUntil === 'function' && isSoundPayload(result)) {
                const stored = maxAgeSeconds => new Response(buffer, {
                    headers: {
                        'Content-Type': 'application/json',
                        'Cache-Control': `public, max-age=${maxAgeSeconds}`,
                    },
                });
                ctx.waitUntil(cache.put(cacheKey, stored(maxAge)));
                if (keepsLastGood) {
                    ctx.waitUntil(cache.put(lastGoodKey(url), stored(LAST_GOOD_MAX_AGE)));
                }
            }
            if (isSoundPayload(result)) return result;
        }
    }
    // Sin respuesta útil de R2: la vitrina recurre a la última copia buena.
    if (keepsLastGood && lastGood) {
        const lastGoodStartedAt = perfNow();
        const fallback = await cache.match(lastGoodKey(url));
        recordPerf(ctx, `${timingName}_last_good`, lastGoodStartedAt, { cache: fallback ? 'hit' : 'miss' });
        if (fallback) {
            const recovered = await readJsonBody(ctx, fallback, timingName, readStartedAt);
            if (recovered.ok) {
                // Sin datos en el registro: el repo es público.
                console.warn(`catalog: ${timingName} servido desde la última copia buena`);
                if (ctx?.data && typeof ctx.data === 'object') ctx.data.catalogLastGood = true;
                return recovered.value;
            }
        }
    }
    // Sin copia a la que recurrir, la falla se informa igual que antes: lo
    // que haya llegado (aunque venga vacío), null si R2 respondió con error o
    // con un cuerpo ilegible, y el error de red tal cual si fetch lanzó.
    if (hasResult) return result;
    if (fetchError) throw fetchError;
    return null;
}

const ORIGIN_TIMEOUT_MS = 8000;

function isSoundPayload(value) {
    if (!value || typeof value !== 'object') return false;
    return !Array.isArray(value.items) || value.items.length > 0;
}

function parseJsonBuffer(ctx, buffer, timingName, readStartedAt) {
    recordPerf(ctx, `${timingName}_read`, readStartedAt, { bytes: buffer.byteLength });
    try {
        const parseStartedAt = perfNow();
        const value = JSON.parse(new TextDecoder().decode(buffer));
        recordPerf(ctx, `${timingName}_parse`, parseStartedAt);
        return { ok: true, value };
    } catch {
        return { ok: false };
    }
}

async function readJsonBody(ctx, response, timingName, readStartedAt) {
    try {
        const bodyStartedAt = perfNow();
        const buffer = await response.arrayBuffer();
        recordPerf(ctx, `${timingName}_body`, bodyStartedAt, { bytes: buffer.byteLength });
        return parseJsonBuffer(ctx, buffer, timingName, readStartedAt);
    } catch {
        return { ok: false };
    }
}

async function fetchGzipJsonCached(ctx, url, maxAge, timingName) {
    const readStartedAt = perfNow();
    const cache = caches.default;
    const cacheKey = new Request(url);
    const cacheStartedAt = perfNow();
    let response = await cache.match(cacheKey);
    const cacheStatus = response ? 'hit' : 'miss';
    recordPerf(ctx, `${timingName}_cache`, cacheStartedAt, { cache: cacheStatus });
    if (!response) {
        const originStartedAt = perfNow();
        const fetched = await fetch(url, { headers: { 'Accept-Encoding': 'identity' } });
        recordPerf(ctx, `${timingName}_origin`, originStartedAt);
        if (!fetched.ok) return null;
        response = new Response(fetched.body, {
            status: fetched.status,
            headers: {
                'Content-Type': 'application/gzip',
                'Cache-Control': `public, max-age=${maxAge}`,
            },
        });
        if (typeof ctx?.waitUntil === 'function') {
            ctx.waitUntil(cache.put(cacheKey, response.clone()));
        }
    }
    try {
        const bodyStartedAt = perfNow();
        const compressed = new Uint8Array(await response.arrayBuffer());
        recordPerf(ctx, `${timingName}_body`, bodyStartedAt, {
            bytes: compressed.byteLength,
        });
        recordPerf(ctx, `${timingName}_read`, readStartedAt, {
            bytes: compressed.byteLength,
        });
        const decompressStartedAt = perfNow();
        const stream = new Blob([compressed]).stream()
            .pipeThrough(new DecompressionStream('gzip'));
        const decompressed = await new Response(stream).arrayBuffer();
        recordPerf(ctx, `${timingName}_decompress`, decompressStartedAt, {
            compressed_bytes: compressed.byteLength,
            decompressed_bytes: decompressed.byteLength,
        });
        const parseStartedAt = perfNow();
        const result = JSON.parse(new TextDecoder().decode(decompressed));
        recordPerf(ctx, `${timingName}_parse`, parseStartedAt);
        return result;
    } catch {
        return null;
    }
}

// Catálogo tal como lo publica Mercado Libre, sin promo web. Para el panel y
// los análisis internos de margen: ahí el precio tiene que ser el real.
export async function fetchCatalogRaw(ctx, { lastGood = false } = {}) {
    // Price/stock updates must reach the feed and product pages promptly.
    // Existing one-hour entries are retired by fetchJsonCached above.
    return fetchJsonCached(ctx, CATALOG_URL, 60, 'catalog', { lastGood });
}

// Precio visible en Mercado Libre de cada publicación, para la regla de
// precio-web-ml.js. Cinco minutos de caché y última copia buena; si no se
// puede leer devuelve null y la web queda con el precio de lista.
export function fetchMlVisiblePrices(ctx) {
    if (!mlWebPricingEnabled(ctx?.env)) return Promise.resolve(null);
    const data = ctx?.data && typeof ctx.data === 'object' ? ctx.data : null;
    if (data?.__mlVisiblePricesPromise) return data.__mlVisiblePricesPromise;
    const promise = fetchJsonCached(ctx, ML_VISIBLE_PRICES_URL, 300, 'ml_prices', { lastGood: true })
        .catch(() => null);
    if (data) data.__mlVisiblePricesPromise = promise;
    return promise;
}

// Catálogo de cara al cliente: aplica la promo web vigente (si hay una), el
// precio atado al descuento de Mercado Libre (precio-web-ml.js) y el precio de
// liquidación (descuentos.js). Entre los tres queda siempre el mejor precio.
// Si R2 falla, la vitrina sigue con la última copia buena (hasta un día).
export async function fetchCatalog(ctx, { lastGood = true } = {}) {
    const [catalog, mlPrices] = await Promise.all([
        fetchCatalogRaw(ctx, { lastGood }),
        fetchMlVisiblePrices(ctx),
    ]);
    const options = { env: ctx?.env };
    return normalizeStoreCatalog(applyLiquidationToCatalog(
        applyMlWebPricesToCatalog(applyWebPromoToCatalog(catalog, options), { ...options, prices: mlPrices }),
        options,
    ));
}

// Mismos precios de cara al cliente para el índice activo (carrito y cobro).
function storeItems(items, ctx, mlPrices = null) {
    const options = { env: ctx?.env };
    return normalizeStorePrices(applyLiquidationPrices(
        applyMlWebPrices(applyWebPromoToItems(items, options), { ...options, prices: mlPrices }),
        options,
    ));
}

// CF-R2-2-BRIDGE: única fuente de verdad de "qué manifest le corresponde a
// esta request". Preview y producción jamás comparten el mismo valor —
// cualquier otro APP_ENV (tests, dev local) devuelve null y el catálogo
// pausado queda deshabilitado ahí, sin fetch alguno.
function manifestUrlFor(ctx) {
    const appEnv = ctx?.env?.APP_ENV;
    if (appEnv === 'preview') return PAUSED_MANIFEST_URL;
    if (appEnv === 'production') return PRODUCTION_MANIFEST_URL;
    return null;
}

function validDescriptor(value) {
    return value &&
        typeof value === 'object' &&
        typeof value.version === 'string' &&
        typeof value.index_key === 'string' &&
        typeof value.block_prefix === 'string' &&
        Number.isInteger(value.block_count) &&
        value.block_count >= 1;
}

function validActiveDescriptor(value) {
    return validDescriptor(value) &&
        typeof value.active_index_key === 'string' &&
        value.active_index_key.endsWith('/active-index.json');
}

function validGzipKey(value, field, suffix) {
    return typeof value?.[field] === 'string' && value[field].endsWith(suffix);
}

async function fetchPausedManifest(ctx) {
    const manifestUrl = manifestUrlFor(ctx);
    if (!manifestUrl) return null;
    // CF-R2-2B: fetchActiveIndex() y fetchPausedIndex() llaman a esta función
    // cada una, y catalogo.js las corre en paralelo (Promise.all) — sin
    // memoizar, un MISS dispara dos fetches simultáneos e idénticos del
    // mismo manifest.json a origen. Se memoiza la promesa en ctx.data,
    // atada a esta request (mismo patrón que ensurePerf en perf.js), para
    // que ambas ramas compartan una única llamada a origen. Reduce trabajo
    // y solicitudes a origen; el efecto sobre el tiempo total se mide
    // aparte, no se asume acá. La URL ya es la correcta por entorno
    // (manifestUrlFor), así que memoizar por ctx.data nunca mezcla Preview
    // con producción — cada request tiene su propio ctx.
    if (!ctx.data || typeof ctx.data !== 'object') ctx.data = {};
    if (!ctx.data.__pausedManifestPromise) {
        ctx.data.__pausedManifestPromise = fetchJsonCached(ctx, manifestUrl, 60, 'manifest', { lastGood: true });
    }
    const manifest = await ctx.data.__pausedManifestPromise;
    if (!manifest || manifest.schema_version !== 1 || !validDescriptor(manifest.current)) {
        return null;
    }
    return manifest;
}

function descriptorCandidates(manifest) {
    return [manifest?.current, manifest?.previous].filter(validDescriptor);
}

function expandPausedIndex(index) {
    const expectedFields = ['id', 'title', 'author', 'isbn', 'image'];
    if (!index || index.schema_version !== 1 || !Array.isArray(index.items)) return null;
    if (JSON.stringify(index.fields) !== JSON.stringify(expectedFields)) return null;
    if (index.derived_fields?.slug !== 'slugify-v1' ||
        index.derived_fields?.status !== 'paused' ||
        index.derived_fields?.block !== 'numeric-id-mod-block-count' ||
        !Number.isInteger(index.block_count)) return null;
    const items = [];
    for (const row of index.items) {
        if (!Array.isArray(row) || row.length !== expectedFields.length) return null;
        const [id, title, author, isbn, thumbnail] = row;
        if (!/^MLU\d+$/.test(id) || !title) return null;
        items.push({
            id,
            title,
            author: author || null,
            isbn: isbn || null,
            thumbnail: thumbnail || null,
            slug: slugify(title),
            status: 'paused',
            available_quantity: 0,
            paused_block: pausedBlockNumberForId(id, index.block_count),
        });
    }
    return items;
}

function expandActiveIndex(index) {
    const expectedFields = [
        'id',
        'title',
        'author',
        'isbn',
        'image',
        'price',
        'available_quantity',
    ];
    if (!index || index.schema_version !== 1 || !Array.isArray(index.items)) return null;
    if (JSON.stringify(index.fields) !== JSON.stringify(expectedFields)) return null;
    if (index.derived_fields?.slug !== 'slugify-v1' ||
        index.derived_fields?.status !== 'active') return null;
    const items = [];
    for (const row of index.items) {
        if (!Array.isArray(row) || row.length !== expectedFields.length) return null;
        const [id, title, author, isbn, thumbnail, price, availableQuantity] = row;
        if (!/^MLU\d+$/.test(id) || !title ||
            !Number.isFinite(Number(price)) ||
            !Number.isFinite(Number(availableQuantity)) ||
            Number(availableQuantity) <= 0) return null;
        items.push({
            id,
            title,
            author: author || null,
            isbn: isbn || null,
            thumbnail: thumbnail || null,
            price: Number(price),
            status: 'active',
            available_quantity: Number(availableQuantity),
            slug: slugify(title),
        });
    }
    return items;
}

function slugify(text) {
    return (text || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .substring(0, 60);
}

export async function fetchPausedIndex(ctx) {
    const manifest = await fetchPausedManifest(ctx);
    for (const descriptor of descriptorCandidates(manifest)) {
        if (validGzipKey(descriptor, 'index_gzip_key', '/index.json.gz')) {
            const gzipUrl = `${R2_BASE}/${descriptor.index_gzip_key}`;
            const gzipIndex = await fetchGzipJsonCached(
                ctx,
                gzipUrl,
                31536000,
                'paused_index_gzip',
            );
            const gzipItems = expandPausedIndex(gzipIndex);
            if (gzipItems) return { version: descriptor.version, items: gzipItems };
        }
        const url = `${R2_BASE}/${descriptor.index_key}`;
        const index = await fetchJsonCached(ctx, url, 31536000, 'paused_index');
        const items = expandPausedIndex(index);
        if (items) return { version: descriptor.version, items };
    }
    return null;
}

export async function fetchActiveIndex(ctx) {
    const manifest = await fetchPausedManifest(ctx);
    for (const descriptor of descriptorCandidates(manifest).filter(validActiveDescriptor)) {
        if (validGzipKey(
            descriptor,
            'active_index_gzip_key',
            '/active-index.json.gz',
        )) {
            const gzipUrl = `${R2_BASE}/${descriptor.active_index_gzip_key}`;
            const gzipIndex = await fetchGzipJsonCached(
                ctx,
                gzipUrl,
                31536000,
                'active_index_gzip',
            );
            const gzipItems = expandActiveIndex(gzipIndex);
            if (gzipItems) {
                return {
                    version: descriptor.version,
                    items: storeItems(gzipItems, ctx, await fetchMlVisiblePrices(ctx)),
                };
            }
        }
        const url = `${R2_BASE}/${descriptor.active_index_key}`;
        const index = await fetchJsonCached(ctx, url, 31536000, 'active_index');
        const items = expandActiveIndex(index);
        if (items) {
            return {
                version: descriptor.version,
                items: storeItems(items, ctx, await fetchMlVisiblePrices(ctx)),
            };
        }
    }
    return null;
}

// Carrito y cobro validan contra el mismo catálogo que la ficha, actualizado
// por el sync regular y con caché de 60 s. El manifest de pausadas se publica
// aparte: su índice activo puede tener varios días y omitir altas recientes.
// Si la fuente vigente falla, no se recupera stock de ese índice histórico.
export async function fetchCheckoutCatalog(ctx) {
    const catalog = await fetchCatalog(ctx, { lastGood: false });
    return catalog && Array.isArray(catalog.items) ? catalog : null;
}

export function pausedBlockNumberForId(id, blockCount) {
    const digits = String(id || '').replace(/\D/g, '');
    if (!digits || !Number.isInteger(blockCount) || blockCount < 1) return 0;
    let remainder = 0;
    for (const digit of digits) remainder = ((remainder * 10) + Number(digit)) % blockCount;
    return remainder;
}

function blockFilename(block) {
    return `block-${String(block).padStart(3, '0')}.json`;
}

export async function fetchPausedItem(ctx, id) {
    const productId = String(id || '').toUpperCase();
    // Libros directos de proveedor (libros-directos.js): no están en ningún índice de Mercado Libre.
    if (ID_DIRECTO.test(productId)) return fetchDirecto(ctx, productId);
    if (!manifestUrlFor(ctx) || !/^MLU\d+$/.test(productId)) return null;
    const manifest = await fetchPausedManifest(ctx);
    for (const descriptor of descriptorCandidates(manifest)) {
        const block = pausedBlockNumberForId(productId, descriptor.block_count);
        const url = `${R2_BASE}/${descriptor.block_prefix}/${blockFilename(block)}`;
        const payload = await fetchJsonCached(ctx, url, 31536000, 'paused_block');
        if (!payload || payload.schema_version !== 1 || !Array.isArray(payload.items)) continue;
        const item = payload.items.find(candidate => candidate?.id === productId);
        if (item?.status === 'paused') return item;
    }
    // Libros de Amado Vintage que la web ofrece por encargo (vintage-web.js).
    return fetchVintageItem(ctx, productId);
}
