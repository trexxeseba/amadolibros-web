import { BASE } from './_shared/catalog.js';
import { SEO_CATEGORIES } from './_shared/seo-categories.js';
import { temaEncargoPath, temasConPrecio } from './_shared/encargo-temas.js';
import { urlsetXml, xmlResponse } from './_shared/sitemap.js';

export function categorySitemapEntries() {
  return SEO_CATEGORIES.map(category => ({
    loc: `${BASE}/libros/${category.id}`,
  }));
}

export async function onRequest(ctx) {
  const encargo = (await temasConPrecio(ctx).catch(() => [])).map(t => ({ loc: `${BASE}${temaEncargoPath(t.id)}` }));
  return xmlResponse(urlsetXml([...categorySitemapEntries(), ...encargo]));
}
