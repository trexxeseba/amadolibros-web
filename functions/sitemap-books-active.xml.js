import { BASE, fetchCatalog } from './_shared/catalog.js';
import { slugify } from './_shared/slug.js';
import { urlsetXml, xmlResponse } from './_shared/sitemap.js';

export function activeBookSitemapEntries(catalog) {
  if (!catalog || !Array.isArray(catalog.items)) return [];
  return catalog.items
    .filter(item => item?.status === 'active' && Number(item.available_quantity) > 0 && item.id && item.title)
    .map(item => ({ loc: `${BASE}/libro/${item.id}/${slugify(item.title)}` }));
}

export async function onRequest(ctx) {
  const catalog = await fetchCatalog(ctx).catch(() => null);
  const entries = activeBookSitemapEntries(catalog);
  // Sin catálogo no se publica un sitemap vacío: le diría a los buscadores
  // que la librería se quedó sin fichas. Un 503 les pide volver más tarde.
  if (entries.length === 0) {
    return new Response('Catálogo temporalmente no disponible', {
      status: 503,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'retry-after': '120' },
    });
  }
  return xmlResponse(urlsetXml(entries));
}
