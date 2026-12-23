import { BASE } from './_shared/catalog.js';
import { fetchVintageIndex } from './_shared/vintage-web.js';
import { slugify } from './_shared/slug.js';
import { urlsetXml, xmlResponse } from './_shared/sitemap.js';

// Libros por encargo con precio (vintage-web.js). Van en su propio sitemap para medir la tanda aparte en Search Console.
// lastmod es el día en que el libro entró a la web: el precio se relee varias veces por día y no cuenta como cambio.
export function encargoSitemapEntries(items) {
  return items.filter(item => item.indexable && item.price > 0).map(item => ({
    loc: `${BASE}/libro/${item.id}/${slugify(item.title)}`,
    ...(item.creado_at ? { lastmod: new Date(item.creado_at).toISOString().slice(0, 10) } : {}),
  }));
}

export async function onRequest(ctx) {
  return xmlResponse(urlsetXml(encargoSitemapEntries(await fetchVintageIndex(ctx))), 300);
}
