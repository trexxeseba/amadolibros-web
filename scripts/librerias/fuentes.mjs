// Librerías especializadas de España que alimentan Amado Vintage y la web (Seba, 23/12/2026: "quiero un sistema").
// Sumar una librería es agregar una entrada acá: el lector, el peso, el filtro y el precio son comunes.
//   lector: programa de tienda que usa la web ('trevenque' o 'pons'); espera_s: pausa entre pedidos (nunca menos que su robots.txt);
//   envio_eur: lo que cobra por mandar un libro dentro de España; activa: false la saca de la lectura sin borrar lo leído.
export const FUENTES = {
  marcialpons: {nombre: 'Marcial Pons', host: 'www.marcialpons.es', lector: 'pons', espera_s: 6, envio_eur: 5, activa: true, mapa: /sitemap_libros_\d+\.xml/, ficha: /\/libros\/[^/]+\/[\dXx-]{8,}\/$/, max_mapa: 30000},
  sanz: {nombre: 'Librería Deportiva Esteban Sanz', host: 'www.libreriadeportiva.com', lector: 'trevenque', espera_s: 10, envio_eur: 7, activa: true, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/},
  gestalt: {nombre: 'Librería de Gestalt', host: 'www.degestalt.com', lector: 'trevenque', espera_s: 10, envio_eur: 3.5, activa: true, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/},
  libromotor: {nombre: 'Libro Motor', host: 'www.libromotor.com', lector: 'trevenque', espera_s: 10, envio_eur: 7.5, activa: true, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/},
};
