// Guías que responden una pregunta concreta de un cliente.
//
// Cada guía es una página propia: la respuesta directa va en `answer` (las dos
// primeras líneas visibles), después el detalle, libros en stock tomados del
// catálogo y preguntas frecuentes. El render vive en guide-page.js; acá solo
// están los textos. Sitemap, llms.txt y el pie se arman con esta misma lista.
//
// Reglas del copy: todo dato sale del catálogo, de shared/store-facts.js o
// lo confirmó Seba (plazo desde España: 12 a 18 días, 08/12/2026). El precio
// se explica por lo que ve el cliente, libro y flete; el margen y los costos
// de financiación son internos y no se publican.
import { STORE_COPY } from '../../shared/store-facts.js';

const digits = value => String(value ?? '').replace(/\D/g, '');

/** ISBN del grupo de registro 978-84: libros editados en España. */
export function isSpanishEdition(item) {
  return digits(item?.isbn).startsWith('97884');
}

const PAYMENT_SECTION = Object.freeze({
  title: 'Formas de pago y entrega',
  list: Object.freeze([
    `${STORE_COPY.installments}.`,
    `${STORE_COPY.transfer}.`,
    `${STORE_COPY.freeShipping}. ${STORE_COPY.shipping}.`,
    `${STORE_COPY.delivery}.`,
    `${STORE_COPY.pickup}.`,
  ]),
});

const ORDER_STEPS = Object.freeze([
  'Mandanos el título, el autor o el ISBN. Una foto de la tapa también sirve.',
  'Verificamos que la edición sea la que querés: editorial, año, idioma y formato.',
  'Te pasamos precio y plazo. Vos decidís con todos los datos a la vista.',
  'Cuando el libro llega, coordinamos la entrega o el envío.',
]);

const GUIDES = [
  {
    id: 'importados-espana',
    path: '/libros-importados-de-espana-uruguay',
    updated: '2026-12-08',
    label: 'Libros importados de España en Uruguay',
    h1: 'Dónde comprar libros importados de España en Uruguay',
    title: 'Libros importados de España en Uruguay',
    description: 'Comprá libros importados de España desde Uruguay: ediciones españolas en stock con entrega en el día en Montevideo y búsqueda por encargo. WhatsApp 099 841 325.',
    answer: 'En Amado Libros comprás libros importados de España desde Uruguay: tenemos ediciones españolas en stock con entrega en el día en Montevideo, y buscamos por encargo las que todavía no llegaron al país. Escribinos por WhatsApp al 099 841 325 con el título, el autor o el ISBN y te respondemos con disponibilidad y precio.',
    stockLine: count => `Hoy hay ${count} títulos con ISBN de España en stock en nuestro catálogo.`,
    sections: [
      {
        title: 'Dos formas de conseguir una edición española',
        paragraphs: [
          'En stock, hoy. Nuestro catálogo reúne libros importados de España, Argentina y Estados Unidos que ya están en Montevideo. Cada ficha muestra el precio en pesos uruguayos, la disponibilidad y el ISBN. Si el libro figura "En stock", coordinamos la entrega en el día en Montevideo o lo enviamos a cualquier punto del país.',
          'Por encargo. Si la edición que buscás no está en el catálogo, una persona de la librería la busca con editoriales y proveedores de España y, cuando hace falta, de Estados Unidos, Argentina, Francia y otros países. Antes de que reserves, te confirmamos la edición exacta, el precio final en pesos y el plazo de llegada.',
        ],
      },
      { title: 'Cómo pedir un libro de España', steps: ORDER_STEPS },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Ediciones españolas en stock ahora',
    selectBooks: isSpanishEdition,
    faqs: [
      ['¿Tienen libros de editoriales españolas en stock en Uruguay?', 'Sí. El catálogo muestra los que están disponibles ahora, con su precio en pesos uruguayos y su ISBN.'],
      ['¿Pueden traer un libro que se vende en España y acá no se consigue?', 'Sí. Lo buscamos por encargo en España y también en Estados Unidos, Argentina, Francia y otros países, y te confirmamos edición, precio y plazo antes de reservar.'],
      ['¿Cuánto demora un libro por encargo desde España?', 'Entre 12 y 18 días desde que confirmás el encargo. Te pasamos el plazo de tu pedido junto con el precio.'],
      ['¿Necesito el ISBN?', 'Ayuda, pero alcanza con el título y el autor. Con eso identificamos la edición.'],
      ['¿Hacen envíos al interior?', 'Sí, a todo el país, con envío gratis desde $1.500.'],
      ['¿Cómo los contacto?', 'Por WhatsApp al 099 841 325 o desde el formulario "Pedir un libro" del sitio.'],
    ],
    whatsapp: {
      motive: 'Libro importado de España',
      closing: 'Estoy buscando una edición española. ¿Me confirman disponibilidad y precio? Gracias.',
    },
    cta: 'Consultar por un libro de España',
  },
  {
    id: 'encargo-montevideo',
    path: '/librerias-libros-por-encargo-montevideo',
    updated: '2026-12-08',
    label: 'Libros por encargo en Montevideo',
    h1: 'Librerías que consiguen libros por encargo en Montevideo',
    title: 'Libros por encargo en Montevideo',
    description: 'Amado Libros consigue libros por encargo en Montevideo y todo Uruguay: importados, agotados y difíciles de conseguir. Precio y plazo confirmados antes de reservar.',
    answer: 'Amado Libros es una librería online uruguaya que consigue libros por encargo para Montevideo y todo el país: importados, agotados y difíciles de conseguir. Mandanos el título, el autor o el ISBN por WhatsApp al 099 841 325 y una persona de la librería busca la edición y te confirma precio y plazo antes de que reserves.',
    stockLine: count => `Además del servicio por encargo, hoy hay ${count} títulos en stock con entrega en el día en Montevideo.`,
    sections: [
      {
        title: 'Qué libros buscamos por encargo',
        list: [
          'Ediciones importadas de España, Estados Unidos, Argentina, Francia y otros países.',
          'Títulos agotados o descatalogados en Uruguay.',
          'Bibliografía técnica, académica y profesional.',
          'Una edición puntual: una traducción, un año o un formato determinado.',
        ],
      },
      { title: 'Cómo funciona el encargo', steps: ORDER_STEPS },
      {
        title: 'Qué te confirmamos antes de reservar',
        paragraphs: [
          'Cada encargo lo atiende una persona de la librería, que es familiar y está atendida por sus dueños. Antes de que te comprometas, te informamos la edición exacta encontrada, su estado, el precio final en pesos uruguayos y el plazo estimado de llegada. La consulta es gratuita.',
          'Si el libro ya está en nuestro catálogo, lo ves con precio y disponibilidad en su ficha, y si figura "En stock" lo recibís en el día en Montevideo.',
        ],
      },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Libros en stock ahora',
    selectBooks: () => true,
    faqs: [
      ['¿Qué datos necesito para encargar un libro?', 'Con el título y el autor alcanza para empezar. El ISBN o una foto de la tapa ayudan a identificar la edición exacta.'],
      ['¿La consulta tiene costo?', 'La consulta es gratuita. Te pasamos edición, precio y plazo, y vos decidís si reservás.'],
      ['¿De qué países traen libros?', 'De España, Estados Unidos, Argentina, Francia y otros países, según dónde esté disponible la edición.'],
      ['¿Entregan en el interior?', 'Sí, hacemos envíos a todo el país, con envío gratis desde $1.500.'],
      ['¿Puedo retirar el pedido en Montevideo?', 'Sí, en Ciudad Vieja, de lunes a viernes de 8 a 17 h, coordinando previamente por WhatsApp.'],
    ],
    whatsapp: {
      motive: 'Encargar un libro',
      closing: 'Quisiera encargar un libro. Les paso los datos para que me confirmen precio y plazo. Gracias.',
    },
    cta: 'Encargar un libro por WhatsApp',
  },
  {
    id: 'entrega-hoy-montevideo',
    path: '/libros-entrega-en-el-dia-montevideo',
    updated: '2026-12-08',
    label: 'Libros con entrega en el día en Montevideo',
    h1: 'Dónde conseguir un libro hoy en Montevideo',
    title: 'Libros con entrega en el día en Montevideo',
    description: 'Libros en stock con entrega en el día en Montevideo, coordinada por WhatsApp al 099 841 325. Catálogo con precio y disponibilidad, 12 cuotas sin recargo.',
    answer: 'En Amado Libros los libros que figuran "En stock" se entregan en el día en Montevideo, coordinando la hora por WhatsApp al 099 841 325. Elegís el libro en el catálogo, pagás online y lo recibís hoy en tu casa o en tu trabajo.',
    stockLine: count => `Hoy hay ${count} títulos en stock listos para entregar.`,
    catalogLink: {
      href: '/catalogo?disponibilidad=disponibles',
      label: 'Ver libros disponibles para entrega hoy',
      allLabel: 'Ver todos los disponibles para entrega hoy',
    },
    sections: [
      {
        title: 'Cómo recibir un libro hoy',
        steps: [
          'Buscá el libro en el catálogo por título, autor o ISBN.',
          'Confirmá que la ficha diga "En stock": esos son los libros que están en Montevideo.',
          'Comprá online o escribinos por WhatsApp para coordinar.',
          'Acordamos la hora y la zona de entrega, y te lo llevamos en el día.',
        ],
      },
      {
        title: 'Qué hay en stock',
        paragraphs: [
          'El catálogo reúne libros importados de España, Argentina y Estados Unidos que ya están en Montevideo: psicología, Biblias, tarot y oráculos, infantiles, literatura, medicina y más. Cada ficha muestra el precio en pesos uruguayos y la disponibilidad al momento.',
          'La entrega en el día se coordina según la zona y el horario del pedido. Para el interior hacemos envíos a todo el país.',
        ],
      },
      {
        title: 'Para un regalo o una urgencia',
        paragraphs: [
          'Si necesitás el libro para un cumpleaños, una clase o una consulta de mañana, escribinos apenas lo sepas: cuanto antes coordinamos, más margen hay para elegir la hora. Decinos el barrio y hasta qué hora podés recibirlo, y te confirmamos por WhatsApp.',
          'También podés pedirnos una recomendación. Contanos para quién es el libro y qué le gusta leer, y te sugerimos opciones que estén en stock para entregar hoy.',
        ],
      },
      {
        title: 'Si el libro que buscás figura por encargo',
        paragraphs: [
          'Las fichas que dicen "Disponible por encargo" corresponden a títulos que traemos a pedido. En ese caso te confirmamos precio y plazo antes de reservar, y mientras tanto podemos sugerirte una edición parecida que esté en stock.',
        ],
      },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Algunos libros en stock para recibir hoy',
    selectBooks: () => true,
    faqs: [
      ['¿Qué libros se entregan en el día?', 'Los que figuran "En stock" en su ficha. Son libros que ya están en Montevideo.'],
      ['¿Cómo coordino la entrega?', 'Por WhatsApp al 099 841 325. Acordamos la hora y la zona después de la compra.'],
      ['¿Puedo retirar el libro?', 'Sí, en Ciudad Vieja, de lunes a viernes de 8 a 17 h, coordinando previamente por WhatsApp.'],
      ['¿Y si el libro que busco figura por encargo?', 'Lo buscamos para vos y te confirmamos precio y plazo antes de reservar.'],
      ['¿Cómo puedo pagar?', 'Con 12 cuotas sin recargo o con 12% de descuento pagando por transferencia.'],
    ],
    whatsapp: {
      motive: 'Entrega en el día en Montevideo',
      closing: 'Necesito un libro para hoy en Montevideo. ¿Me confirman si lo tienen en stock? Gracias.',
    },
    cta: 'Coordinar una entrega para hoy',
  },
  {
    id: 'plazo-costo-espana',
    path: '/cuanto-demora-traer-libro-de-espana-uruguay',
    updated: '2026-12-09',
    label: 'Cuánto demora traer un libro de España',
    h1: 'Cuánto demora y cuánto cuesta traer un libro de España a Uruguay',
    title: 'Cuánto demora y cuesta traer un libro de España a Uruguay',
    description: 'Un libro por encargo desde España llega a Uruguay entre 12 y 18 días. Amado Libros te pasa un precio final en pesos, con el envío incluido, antes de reservar.',
    answer: 'Con Amado Libros, un libro por encargo desde España llega a Uruguay entre 12 y 18 días. El precio depende del libro y del flete: te pasamos un precio final en pesos uruguayos, con el flete incluido, antes de que reserves. Escribinos por WhatsApp al 099 841 325 con el título, el autor o el ISBN.',
    stockLine: count => `Antes de encargar, revisá el catálogo: hoy hay ${count} títulos con ISBN de España en stock, con entrega en el día en Montevideo.`,
    sections: [
      {
        title: 'Cuánto demora',
        paragraphs: [
          'El plazo habitual de un encargo desde España es de 12 a 18 días, contados desde que confirmás el pedido. En ese tiempo ubicamos el ejemplar, lo traemos a Montevideo y coordinamos la entrega o el envío.',
          'Junto con el precio te informamos el plazo de tu pedido. Si una edición está agotada en la editorial y hay que buscar otro proveedor, te lo avisamos antes de que reserves, para que decidas con ese dato.',
        ],
      },
      {
        title: 'Cuánto cuesta',
        paragraphs: [
          'El precio de un libro traído de España se arma con dos cosas: el precio del libro en España y el flete hasta Uruguay, que cambia con el peso y el tamaño. Un libro de bolsillo y un manual de tapa dura de mil páginas tienen fletes distintos.',
          'Te pasamos un precio final en pesos uruguayos, con el flete internacional incluido. Es el precio que pagás: lo conocés antes de reservar y la consulta es gratuita.',
        ],
      },
      {
        title: 'Qué datos mandar para cotizar',
        list: [
          'El título y el autor. Con eso alcanza para empezar.',
          'El ISBN, si lo tenés: identifica la edición exacta.',
          'Una foto de la tapa o el enlace donde viste el libro.',
          'Si buscás una edición puntual: editorial, año, idioma o formato.',
        ],
      },
      {
        title: 'Enviar un libro de España a Uruguay por tu cuenta o encargarlo',
        paragraphs: [
          'Si comprás el libro directo en una librería de España, al precio del libro se le suma el envío internacional, que cambia con el peso, el tamaño y el servicio que elijas, y el seguimiento del paquete queda a tu cargo hasta que llega.',
          'Con el encargo nos ocupamos nosotros de todo el recorrido: ubicamos el ejemplar, lo traemos a Montevideo y te lo entregamos o te lo enviamos a tu departamento. Pagás en pesos uruguayos un precio final que conocés de antemano.',
        ],
      },
      { title: 'Cómo es el encargo, paso a paso', steps: ORDER_STEPS },
      {
        title: 'Si lo necesitás antes',
        paragraphs: [
          'Muchas ediciones españolas ya están en Montevideo. Si el libro figura "En stock" en el catálogo, lo recibís en el día en Montevideo o te lo enviamos a cualquier punto del país, sin esperar el encargo.',
        ],
      },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Ediciones españolas que ya están en stock',
    selectBooks: isSpanishEdition,
    faqs: [
      ['¿Cuánto demora en llegar un libro de España a Uruguay?', 'Entre 12 y 18 días desde que confirmás el encargo.'],
      ['¿Cuánto cuesta enviar un libro de España a Uruguay?', 'El envío internacional cambia con el peso y el tamaño del libro. En un encargo con Amado Libros ese costo ya viene dentro del precio final en pesos uruguayos que te pasamos antes de reservar.'],
      ['¿El precio incluye el flete desde España?', 'Sí. Te pasamos un precio final en pesos uruguayos con el flete internacional incluido.'],
      ['¿De qué depende el precio?', 'Del precio del libro en España y del flete, que cambia con el peso y el tamaño del libro.'],
      ['¿Tengo que pagar para que me coticen?', 'La consulta es gratuita. Te pasamos precio y plazo, y vos decidís si reservás.'],
      ['¿Puedo pagar en cuotas un libro por encargo?', 'Sí, con 12 cuotas sin recargo, o con 12% de descuento pagando por transferencia.'],
      ['¿También traen libros de otros países?', 'Sí, de Estados Unidos, Argentina, Francia y otros países. Te confirmamos el plazo y el precio de cada caso.'],
    ],
    whatsapp: {
      motive: 'Cotizar un libro de España',
      closing: 'Quisiera saber cuánto demora y cuánto cuesta traer un libro de España. Les paso los datos. Gracias.',
    },
    cta: 'Pedir precio y plazo por WhatsApp',
  },
];

export const SEO_GUIDES = Object.freeze(GUIDES.map(guide => Object.freeze({ ...guide })));

export function guideById(id) {
  return SEO_GUIDES.find(guide => guide.id === id) || null;
}

/** Texto visible de una guía, para contar palabras y revisar el copy. */
export function guidePlainText(guide) {
  const parts = [guide.h1, guide.answer];
  for (const section of guide.sections) {
    parts.push(section.title, ...(section.paragraphs || []), ...(section.list || []), ...(section.steps || []));
  }
  for (const [question, reply] of guide.faqs) parts.push(question, reply);
  return parts.join(' ');
}
