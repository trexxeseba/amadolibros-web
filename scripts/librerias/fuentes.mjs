// Librerías especializadas de España que alimentan Amado Vintage y la web (Seba, 23/12/2026: "quiero un sistema").
// Sumar una librería es agregar una entrada acá: el lector, el peso, el filtro y el precio son comunes.
//   lector: programa de tienda que usa la web ('trevenque' o 'pons'); espera_s: pausa entre pedidos (nunca menos que su robots.txt);
//   envio_eur: lo que cobra por mandar un libro dentro de España; activa: false la saca de la lectura sin borrar lo leído;
//   publica: true deja que sus libros vayan a la lista de altas; excluir: temas o títulos que no sirven en Uruguay;
//   serie: para una web sin mapa del sitio, con fichas numeradas: {novedades: página con lo último, patron, cuantas} lee las últimas N referencias;
//   peso: regla para estimar el peso de los libros que no lo traen (precio.mjs); sin regla, esos libros no se publican;
//   listado: para una web sin mapa del sitio ni fichas numeradas: {camino, max_paginas} recorre su listado general página por página;
//   usados: true marca que cada ficha es un solo ejemplar usado.
//   tapa: true deja publicar con la tapa de la librería los libros sin ficha (hace falta tener arreglado el permiso; lo lleva Seba).
export const FUENTES = {
  marcialpons: {nombre: 'Marcial Pons', host: 'www.marcialpons.es', lector: 'pons', espera_s: 10, envio_eur: 5, activa: true, publica: true, tapa: true,
    // Derecho español de uso práctico: no se vende en Uruguay (teoría del derecho, economía, empresa y humanidades sí).
    excluir: /\b(oposici[oó]n|oposiciones|temario|memento|c[oó]digos? (civil|penal|de comercio|tributario|laboral|electr[oó]nico)|legislaci[oó]n|ley org[aá]nica|real decreto|leyes? (de|del|sobre) |formularios?|convenio colectivo|estatuto de los trabajadores|practicum|esquemas de)\b/i,
    mapa: /sitemap_libros_\d+\.xml/, ficha: /\/libros\/[^/]+\/[\dXx-]{8,}\/$/, max_mapa: 30000},
  sanz: {nombre: 'Librería Deportiva Esteban Sanz', host: 'www.libreriadeportiva.com', lector: 'trevenque', espera_s: 10, envio_eur: 7, activa: true, publica: true, peso: {base: 150, gPag: 1.6, dura: 200, minimo: 300}, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/},
  gestalt: {nombre: 'Librería de Gestalt', host: 'www.degestalt.com', lector: 'trevenque', espera_s: 10, envio_eur: 3.5, activa: true, publica: true, peso: {base: 150, gPag: 1.6, dura: 200, minimo: 300}, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/},
  // Usados (Seba, 24/12/2026: "Sumar Desván del Libro", primero solo leyendo). No publica: falta decidir cómo se venden los usados y de dónde sale el peso.
  desvan: {nombre: 'Desván del Libro', host: 'desvandellibro.es', lector: 'desvan', espera_s: 10, envio_eur: 4.99, activa: true, publica: false, usados: true,
    serie: {novedades: '/ultimas-adquisiciones', patron: /\/libro\/DV(\d{7})\b/g, prefijo: '/libro/DV', cifras: 7, cuantas: 20000}},
  // Librerías de Argentina (Seba, 24/12/2026: "avancemos con las argentinas también"). Solo lectura: precio en pesos argentinos, y falta decidir
  // por dónde vienen los libros y cómo se calcula el precio. mapa_directo: su mapa del sitio es una sola lista, sin índice.
  paidos: {nombre: 'Paidós Librería', host: 'www.paidoslibreria.com.ar', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  psi: {nombre: 'Librería PSI', host: 'www.libreriapsi.com.ar', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  guadalquivir: {nombre: 'Guadalquivir', host: 'www.libreriaguadalquivir.com.ar', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  mandragora: {nombre: 'Mandrágora', host: 'mandragora.com.ar', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  galerna: {nombre: 'Galerna', host: 'www.galernaweb.com', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  pasaje: {nombre: 'Libros del Pasaje', host: 'www.librosdelpasaje.com.ar', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  kier: {nombre: 'Kier', host: 'www.kier.com.ar', pais: 'AR', lector: 'tiendanube', espera_s: 10, moneda: 'ARS', activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/, max_mapa: 30000},
  // Librerías de nicho con stock claro (Seba, 24/12/2026: "arrancar ya con las 4 mejores"; Marcial Pons y Esteban Sanz ya estaban).
  // Solo lectura: falta saber qué cobra cada una por el envío dentro de España antes de dejarlas publicar.
  argonauta: {nombre: 'El Argonauta', host: 'www.elargonauta.com', lector: 'fichatecnica', espera_s: 10, activa: true, publica: false, mapa: /sitemap_libros_\d+\.xml/, ficha: /\/libros\/[^/]+\/[\dXx-]{8,}\/$/, max_mapa: 30000},
  robinson: {nombre: 'Náutica Robinson', host: 'www.nauticarobinson.com', lector: 'fichatecnica', espera_s: 10, activa: true, publica: false, ficha: /\/libros\/[^/]+\/\d{13}\/$/,
    listado: {camino: '/libros/?page=', max_paginas: 1500}},
  libromotor: {nombre: 'Libro Motor', host: 'www.libromotor.com', lector: 'trevenque', espera_s: 10, envio_eur: 7.5, activa: true, publica: true, peso: {base: 150, gPag: 2.5, dura: 200, minimo: 300}, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/},
};
