// shared/store-facts.js — datos de la librería, una sola vez.
//
// La portada, Contacto, Quiénes somos y la página de agotados describían a
// la librería cada una con su propia copia de los datos estructurados, y
// habían divergido: la portada decía "Montevideo" a secas, Contacto traía la
// dirección, ninguna el horario. Un buscador que lee dos versiones distintas
// del mismo negocio no sabe cuál repetir. Estos son los datos que comparten.
//
// JS plano para que lo importen Astro y las Pages Functions. Cada página
// conserva su propio '@type', '@id', descripción y campos extra.

export const STORE_PHONE = '+59899841325';
export const STORE_EMAIL = 'adm@amadolibros.com';

/** Perfiles propios de la librería fuera del sitio. */
export const STORE_PROFILES = Object.freeze([
  'https://www.mercadolibre.com.uy/tienda/amado-libros-libreria-en-linea',
  'https://www.instagram.com/amadolibros.uy/',
]);

/** Ficha de Google de la librería (la misma de las reseñas del sitio). */
export const STORE_GOOGLE_MAP =
  'https://www.google.com/maps/place/?q=place_id:ChIJAXfnf3iBn5URRLLvVAGc26Q';

/** Frases comerciales visibles: el texto del pie, Contacto y llms.txt. */
export const STORE_COPY = Object.freeze({
  // Nombra el stock a propósito: el pie también aparece en fichas por encargo,
  // donde la entrega en el día no corresponde.
  delivery: 'Libros en stock con entrega en el día en Montevideo, coordinada por WhatsApp',
  shipping: 'Envíos a todo el país',
  freeShipping: 'Envío gratis desde $1.500',
  installments: '12 cuotas sin recargo',
  transfer: '12% de descuento pagando por transferencia',
  // Sin la dirección exacta: se entrega por WhatsApp cuando el pedido está
  // pronto, para que nadie venga antes. La dirección comercial vive en /contacto.
  pickup: 'Retiro en Ciudad Vieja, Montevideo, de lunes a viernes de 8 a 17 h, coordinado previamente por WhatsApp',
});

/** Campos de schema.org comunes a toda descripción de la librería. */
export const STORE_FACTS = Object.freeze({
  telephone: STORE_PHONE,
  email: STORE_EMAIL,
  sameAs: STORE_PROFILES,
  hasMap: STORE_GOOGLE_MAP,
  areaServed: [
    { '@type': 'Country', name: 'Uruguay' },
    { '@type': 'City', name: 'Montevideo' },
  ],
  address: {
    '@type': 'PostalAddress',
    addressLocality: 'Ciudad Vieja, Montevideo',
    addressRegion: 'Montevideo',
    addressCountry: 'UY',
  },
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    telephone: STORE_PHONE,
    email: STORE_EMAIL,
    url: 'https://wa.me/59899841325',
    availableLanguage: 'Spanish',
    areaServed: 'UY',
    hoursAvailable: {
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      opens: '08:00',
      closes: '17:00',
    },
  },
});
