import { BASE, fetchPausedIndex } from './_shared/catalog.js';
import { urlsetXml, xmlResponse } from './_shared/sitemap.js';
import { SEO_SPECIALTIES, specialtyPath } from './_shared/seo-specialties.js';
import { SEO_AUTHORS } from './_shared/seo-authors.js';
import { orderHubPaginationEntries } from './_shared/order-hub.js';
import { SEO_GUIDES } from './_shared/seo-guides.js';
import { TRAEMOS_AUTHORS, TRAEMOS_PATH, TRAEMOS_UPDATED, traemosAuthorPath } from './_shared/te-lo-traemos.js';

const TRAEMOS_PAGES = [`${BASE}${TRAEMOS_PATH}`, ...TRAEMOS_AUTHORS.filter(author => author.ready).map(author => `${BASE}${traemosAuthorPath(author)}`)];

export const STATIC_SITEMAP_PAGES = Object.freeze([
  `${BASE}/`,
  `${BASE}/catalogo`,
  `${BASE}/temas`,
  `${BASE}/pedir-libro/`,
  `${BASE}/encargos-del-exterior/`,
  `${BASE}/como-identificar-edicion-correcta-isbn/`,
  `${BASE}/libros-agotados-importados-uruguay`,
  `${BASE}/libros-por-encargo`,
  `${BASE}/liquidacion`,
  `${BASE}/regalos`,
  `${BASE}/oraculos/`,
  `${BASE}/cotizaciones/dexter-el-oscuro-pasajero-jeff-lindsay/`,
  ...SEO_GUIDES.map(guide => `${BASE}${guide.path}`),
  ...TRAEMOS_PAGES,
  ...SEO_AUTHORS.map(author => `${BASE}${author.path}`),
  `${BASE}/politicas/`,
  `${BASE}/envios/`,
  `${BASE}/devoluciones/`,
  `${BASE}/terminos/`,
  `${BASE}/privacidad/`,
  `${BASE}/contacto/`,
  `${BASE}/quienes-somos/`,
  ...SEO_SPECIALTIES.map(item => `${BASE}${specialtyPath(item.id)}`),
]);

const SIGNIFICANT_PAGE_UPDATES = Object.freeze({
  [`${BASE}/`]: '2026-11-24',
  [`${BASE}/pedir-libro/`]: '2026-12-13',
  [`${BASE}/encargos-del-exterior/`]: '2026-12-13',
  [`${BASE}/como-identificar-edicion-correcta-isbn/`]: '2026-08-12',
  [`${BASE}/libros-agotados-importados-uruguay`]: '2026-12-08',
  [`${BASE}/libros-por-encargo`]: '2026-08-17',
  [`${BASE}/liquidacion`]: '2026-11-04',
  [`${BASE}/regalos`]: '2026-11-21',
  [`${BASE}/quienes-somos/`]: '2026-12-26',
  ...Object.fromEntries(SEO_GUIDES.map(guide => [`${BASE}${guide.path}`, guide.updated])),
  ...Object.fromEntries(TRAEMOS_PAGES.map(loc => [loc, TRAEMOS_UPDATED])),
  ...Object.fromEntries(SEO_AUTHORS.map(author => [`${BASE}${author.path}`, '2026-08-14'])),
});

export const STATIC_SITEMAP_ENTRIES = Object.freeze(
  STATIC_SITEMAP_PAGES.map(loc => Object.freeze({
    loc,
    ...(SIGNIFICANT_PAGE_UPDATES[loc] ? { lastmod: SIGNIFICANT_PAGE_UPDATES[loc] } : {}),
  })),
);

export async function pageSitemapEntries(ctx, { loadPausedIndex = fetchPausedIndex } = {}) {
  let paginatedOrderHubEntries = [];
  try {
    const pausedIndex = await loadPausedIndex(ctx);
    paginatedOrderHubEntries = orderHubPaginationEntries(pausedIndex, BASE);
  } catch {
    // El sitemap institucional sigue disponible aunque R2 tenga una caída
    // temporal. La raíz del hub queda publicada y las páginas 2+ vuelven en
    // el siguiente request cuando el índice pausado se recupere.
  }
  return [
    ...STATIC_SITEMAP_ENTRIES,
    ...paginatedOrderHubEntries,
  ];
}

export async function onRequest(ctx) {
  return xmlResponse(urlsetXml(await pageSitemapEntries(ctx)));
}
