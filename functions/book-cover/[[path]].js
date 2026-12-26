import { fetchCatalog, fetchPausedItem } from '../_shared/catalog.js';
import { findPreviewCover } from '../_shared/preview-cover.js';
import { imageVariant, readImageVariant } from '../../shared/image-variants.js';

const PRODUCT_ID_RE = /^(?:MLU\d+|LIB97[89]\d{10})$/;
// Tapas de los libros directos de proveedor (libros-directos.js): se sirven por acá, nunca con su dirección de origen.
const TAPA_DIRECTA_HOSTS = new Set(['sbslibreria.vteximg.com.br', 'sbslibreria.vtexassets.com']);
const COVER_FILE_RE = /^cover(?:-([2-9]|1[0-6]))?\.jpg$/;
const MAX_GALLERY_IMAGES = 16;

function largeMlImage(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const url = new URL(raw.trim());
    const hostname = url.hostname.toLowerCase();
    if (url.protocol === 'https:' && TAPA_DIRECTA_HOSTS.has(hostname) && url.pathname.startsWith('/arquivos/ids/')) return url.toString();
    if (!(hostname === 'mlstatic.com' || hostname.endsWith('.mlstatic.com')) ||
        !['http:', 'https:'].includes(url.protocol)) return '';
    url.protocol = 'https:';
    url.hash = '';
    url.pathname = url.pathname.replace(/-I\.(jpg|jpeg|png|webp)$/i, '-O.$1');
    return url.toString();
  } catch {
    return '';
  }
}

export function primaryCoverSource(item) {
  return coverSource(item, 0);
}

export function coverSources(item) {
  const pictures = Array.isArray(item?.pictures) ? item.pictures : [];
  const candidates = pictures.length > 0 ? pictures : [item?.thumbnail];
  return [...new Set(candidates.map(largeMlImage).filter(Boolean))]
    .slice(0, MAX_GALLERY_IMAGES);
}

export function coverSource(item, position = 0) {
  if (!Number.isInteger(position) || position < 0 || position >= MAX_GALLERY_IMAGES) return '';
  return coverSources(item)[position] || '';
}

function responseHeaders(source, contentType, etag = null) {
  return {
    'content-type': contentType?.startsWith('image/') ? contentType : 'image/jpeg',
    'cache-control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=300',
    'x-content-type-options': 'nosniff',
    'access-control-allow-origin': '*',
    ...(etag ? { etag } : {}),
    'x-cover-source': source,
  };
}

async function r2CoverResponse(ctx, cover) {
  const bucket = ctx.env?.COVER_R2;
  if (!cover || !bucket || typeof bucket.get !== 'function') return null;
  const object = await bucket.get(cover.objectKey);
  if (!object?.body) return null;
  return new Response(object.body, {
    status: 200,
    headers: responseHeaders(
      ctx.env?.APP_ENV === 'production' ? 'r2-production' : 'r2-preview',
      cover.mime,
      `"${cover.sha256}"`,
    ),
  });
}

function withIndexStatus(ctx, response) {
  const headers = new Headers(response.headers);
  // Recompute on cache hits too: a cached image must not conceal a fallback
  // performed by this request while resolving its current master.
  headers.set('x-cover-index', ctx.data?.coverIndex?.mode || 'not-used');
  return new Response(ctx.request.method === 'HEAD' ? null : response.body, { status: response.status, headers });
}

export async function onRequest(ctx) {
  if (!['GET', 'HEAD'].includes(ctx.request.method)) {
    return new Response('Method Not Allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const variantId = new URL(ctx.request.url).searchParams.get('variant');
  if (variantId !== null && !imageVariant(variantId)) {
    return new Response('Invalid variant', { status: 400, headers: { 'cache-control': 'no-store' } });
  }
  const parts = Array.isArray(ctx.params.path) ? ctx.params.path : [ctx.params.path].filter(Boolean);
  const id = String(parts[0] || '').toUpperCase();
  const coverMatch = COVER_FILE_RE.exec(String(parts[1] || ''));
  const position = coverMatch ? Math.max(0, Number(coverMatch[1] || 1) - 1) : -1;
  if (!PRODUCT_ID_RE.test(id) || parts.length !== 2 || position < 0) {
    return new Response('Not Found', { status: 404, headers: { 'cache-control': 'public,max-age=300' } });
  }

  const cache = caches.default;
  const filename = position === 0 ? 'cover.jpg' : `cover-${position + 1}.jpg`;
  const catalog = await fetchCatalog(ctx);
  let item = Array.isArray(catalog?.items) ? catalog.items.find(candidate => candidate.id === id) : null;
  if (!item && ['preview', 'production'].includes(ctx.env?.APP_ENV)) item = await fetchPausedItem(ctx, id);
  const source = coverSource(item, position);
  const storedCover = await findPreviewCover(ctx, id, position, source || null);
  // Content-aware cache: a new R2 master automatically stops using old cached bytes.
  const cacheUrl = new URL(`/book-cover/${id}/${filename}`, ctx.request.url);
  cacheUrl.searchParams.set('delivery', ctx.env?.IMAGE_VARIANTS_READ_ENABLED === 'true' ? 'variants' : 'original');
  cacheUrl.searchParams.set('master', storedCover?.sha256 || source || 'missing');
  if (variantId) cacheUrl.searchParams.set('variant', variantId);
  const cacheKey = new Request(cacheUrl);
  const cached = await cache.match(cacheKey);
  if (cached) return withIndexStatus(ctx, cached);
  const derived = ctx.env?.IMAGE_VARIANTS_READ_ENABLED === 'true' && variantId && storedCover
    ? await readImageVariant(ctx.env.COVER_R2, storedCover.sha256, variantId) : null;
  let response = derived ? new Response(derived.body, { headers: {
    ...responseHeaders('r2-variant', 'image/webp', `"${derived.customMetadata.sha256}"`),
    'x-cover-variant': variantId,
  } }) : await r2CoverResponse(ctx, storedCover);

  if (!response && source) {
    const imageResponse = await fetch(source, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; AmadoLibrosCover/1.0)' },
    }).catch(() => null);
    if (imageResponse?.ok && String(imageResponse.headers.get('content-type') || '').startsWith('image/')) {
      response = new Response(imageResponse.body, {
        status: 200,
        headers: responseHeaders(id.startsWith('LIB') ? 'externa' : 'mercadolibre', imageResponse.headers.get('content-type')),
      });
    }
  }

  // No se disfraza una portada rota con el logo: Merchant y el auditor deben
  // poder detectar la falla real y reintentarla desde el mirror.
  if (!response) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'cache-control': 'public, max-age=300', 'x-cover-source': 'missing' },
    });
  }
  if (variantId && !derived) {
    response.headers.set('x-cover-variant', 'original-fallback');
  }
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(cache.put(cacheKey, response.clone()));
  return withIndexStatus(ctx, response);
}
