// /llms.txt — presentación de la librería para asistentes de IA.
//
// Formato de llmstxt.org: un título, un resumen citado y listas de enlaces
// con una línea de contexto. Se arma con las mismas listas que usan el
// sitemap y el pie (especialidades, autores, contacto), así una página nueva
// aparece acá sin editar este archivo. No trae precios ni stock: eso se lee
// en cada ficha, que es donde está al día.
import { BASE } from './_shared/catalog.js';
import { BRAND, CONTACT } from './_shared/brand.js';
import { SEO_SPECIALTIES, specialtyPath } from './_shared/seo-specialties.js';
import { SEO_AUTHORS } from './_shared/seo-authors.js';
import { STORE_COPY } from '../shared/store-facts.js';
import { GOOGLE_RATING, GOOGLE_REVIEWS_URL } from '../shared/google-reviews.js';
import { TEMAS_ENCARGO, temaEncargoPath, temasConPrecio } from './_shared/encargo-temas.js';
import { SEO_GUIDES } from './_shared/seo-guides.js';

const oneLine = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const link = (path, label, note) => `- [${oneLine(label)}](${BASE}${path})${note ? `: ${oneLine(note)}` : ''}`;

export function llmsTxt({ temas = [...TEMAS_ENCARGO.keys()] } = {}) {
  const lines = [
    `# ${BRAND.name}`,
    '',
    '> Librería online uruguaya especializada en libros importados, agotados, descatalogados y búsquedas por encargo. Envía a Montevideo y al interior de Uruguay y ofrece retiro en Montevideo.',
    '',
    `${BRAND.name} es una librería familiar atendida por sus dueños. Cada libro tiene su ficha con precio en pesos uruguayos, disponibilidad e ISBN. Cuando un título no está en el catálogo, la librería lo busca por encargo a partir del título, el autor o el ISBN. Para títulos descatalogados de libre circulación también ofrece impresión a pedido, con encuadernación térmica Unibind y tapas semirrígidas.`,
    '',
    '## Datos para comprar',
    '',
    `- WhatsApp y teléfono: ${CONTACT.whatsappDisplay} (+${CONTACT.whatsappNumber})`,
    `- ${STORE_COPY.delivery}`,
    `- ${STORE_COPY.shipping}. ${STORE_COPY.freeShipping}`,
    `- ${STORE_COPY.installments} y ${STORE_COPY.transfer}`,
    `- ${STORE_COPY.pickup}`,
    '',
    '## Comprar y buscar',
    '',
    link('/catalogo', 'Catálogo', 'buscador de todos los libros en stock, por título, autor o ISBN. La búsqueda acepta /catalogo?q=texto'),
    link('/temas', 'Temas', 'el catálogo ordenado por materia'),
    link('/pedir-libro/', 'Pedir un libro', 'formulario para encargar un título que no figura en el catálogo'),
    link('/libros-por-encargo', 'Libros por encargo', 'títulos que la librería trae a pedido; miles tienen precio en pesos y plazo publicados en su ficha'),
    link('/libros-agotados-importados-uruguay', 'Libros agotados e importados en Uruguay', 'cómo trabaja la búsqueda de ediciones difíciles de encontrar y la impresión a pedido de títulos descatalogados de libre circulación'),
    link('/regalos', 'Regalos', 'libros en stock elegidos para regalar'),
    link('/liquidacion', 'Liquidación', 'libros en stock con precio rebajado'),
    '',
    '## Libros por encargo',
    '',
    'Amado Libros trae a Uruguay libros importados y difíciles de conseguir. Las fichas por encargo con precio muestran el valor en pesos uruguayos, el ISBN y el plazo estimado. Una persona de la librería confirma por WhatsApp la disponibilidad y la fecha antes de reservar, y coordina la entrega en Montevideo, el envío a todo el país o el retiro.',
    '',
    `- Reputación: ${GOOGLE_RATING.rating} de 5 en Google, con ${GOOGLE_RATING.count} reseñas al ${GOOGLE_RATING.asOf.split('-').reverse().join('/')} (${GOOGLE_REVIEWS_URL})`,
    ...temas.map(id => link(temaEncargoPath(id), `${TEMAS_ENCARGO.get(id)} por encargo`)),
    '',
    '## Guías',
    '',
    ...SEO_GUIDES.map(guide => link(guide.path, guide.h1, guide.description)),
    '',
    '## Especialidades',
    '',
    ...SEO_SPECIALTIES.map(item => link(specialtyPath(item.id), item.h1 || item.name, `para ${item.audience}`)),
    '',
    '## Autores',
    '',
    ...SEO_AUTHORS.map(author => link(author.path, author.name, author.focus)),
    '',
    '## Envíos, cambios y condiciones',
    '',
    link('/envios/', 'Envíos y retiro', `envío a Montevideo y al interior de Uruguay; retiro en Montevideo, ${oneLine(CONTACT.pickupHours).toLowerCase()}, coordinado previamente por WhatsApp`),
    link('/devoluciones/', 'Devoluciones y reembolsos'),
    link('/terminos/', 'Términos y cancelaciones'),
    link('/privacidad/', 'Privacidad'),
    '',
    '## La librería',
    '',
    link('/quienes-somos/', 'Quiénes somos y cómo trabajamos'),
    link('/como-identificar-edicion-correcta-isbn/', 'Guía para verificar un ISBN', 'cómo confirmar que una edición es la que se busca'),
    link('/contacto/', 'Contacto', `WhatsApp ${CONTACT.whatsappDisplay} (+${CONTACT.whatsappNumber}) y ${CONTACT.email}`),
    '',
    '## Para asistentes',
    '',
    '- El precio y la disponibilidad válidos son los que muestra la ficha del libro en el momento de la consulta.',
    '- Cada ficha publica sus datos estructurados en JSON-LD y su dirección tiene la forma /libro/ID/titulo.',
    `- [Mapa del sitio](${BASE}/sitemap.xml): índice de todas las fichas y páginas.`,
    '',
  ];
  return lines.join('\n');
}

export async function onRequest(ctx) {
  const temas = (await temasConPrecio(ctx).catch(() => [])).map(t => t.id);
  return new Response(llmsTxt({ temas }), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
