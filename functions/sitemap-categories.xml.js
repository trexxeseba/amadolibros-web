import { BASE } from './_shared/catalog.js';
import { SEO_CATEGORIES } from './_shared/seo-categories.js';
import { temaEncargoPath, temasConPrecio } from './_shared/encargo-temas.js';
import { MESAS_PATH, mesaPath } from './_shared/encargo-mesas.js';
import { mesasDisponibles } from './libros-por-encargo.js';
import { urlsetXml, xmlResponse } from './_shared/sitemap.js';

export function categorySitemapEntries() {
  return SEO_CATEGORIES.map(category => ({
    loc: `${BASE}/libros/${category.id}`,
  }));
}

export async function onRequest(ctx) {
  const encargo = (await temasConPrecio(ctx).catch(() => [])).map(t => ({ loc: `${BASE}${temaEncargoPath(t.id)}` }));
  // Las mesas (libros elegidos a mano) entran solo mientras tienen libros a la venta.
  const mesas = await mesasDisponibles(ctx).catch(() => []);
  const deMesas = mesas.length ? [{ loc: `${BASE}${MESAS_PATH}` }, ...mesas.map(m => ({ loc: `${BASE}${mesaPath(m)}` }))] : [];
  return xmlResponse(urlsetXml([...categorySitemapEntries(), ...encargo, ...deMesas]));
}
