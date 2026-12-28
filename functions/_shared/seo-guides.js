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
import { isStephenKingBook, kingPacksHtml, kingTraemosHtml, KING_PACK_STYLES, KING_TRAEMOS_STYLES } from './stephen-king.js';
import { SHELF_PHOTO_HTML, SHELF_PHOTO_STYLES } from './shelf-photo.js';

const digits = value => String(value ?? '').replace(/\D/g, '');

/** ISBN del grupo de registro 978-84: libros editados en España. */
export function isSpanishEdition(item) {
  return digits(item?.isbn).startsWith('97884');
}

/** ISBN de los grupos 978-0 y 978-1: libros en inglés (Estados Unidos, Reino Unido y otros). */
export function isEnglishEdition(item) {
  const isbn = digits(item?.isbn);
  return isbn.length === 13 && (isbn.startsWith('9780') || isbn.startsWith('9781'));
}

// Francés (978-2), alemán (978-3), italiano (978-88) y portugués (978-85 Brasil, 978-972 Portugal).
const OTHER_LANGUAGE_PREFIXES = ['9782', '9783', '97888', '97885', '978972'];

/** Ediciones en francés, alemán, italiano o portugués, según el grupo del ISBN. */
export function isOtherLanguageEdition(item) {
  const isbn = digits(item?.isbn);
  return isbn.length === 13 && OTHER_LANGUAGE_PREFIXES.some(prefix => isbn.startsWith(prefix));
}

const plainTitle = item => String(item?.title ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const PSYCHOLOGY_TITLE = /psicolog|psicoanal|psicoter|psicopatolog|psicodiagn|neuropsic|terapia (cognitiv|dialectic|de aceptacion|familiar|de pareja|sistemica)|cognitivo.?conductual|\bdbt\b|\bemdr\b|freud|lacan|winnicott|melanie klein/;
// Novelas, historietas y divulgación de otros temas que llevan la palabra en el título.
const NOT_PSYCHOLOGY_TITLE = /novela|manhwa|anime|stephen king|exito personal|economi|freud de la vil/;

/** Libros de psicología, psicoanálisis y psicoterapias, según el título. */
export function isPsychologyBook(item) {
  const title = plainTitle(item);
  return PSYCHOLOGY_TITLE.test(title) && !NOT_PSYCHOLOGY_TITLE.test(title);
}

/** Tarot Rider-Waite o de Marsella: las dos tradiciones con las que se suele empezar. */
export function isClassicTarot(item) {
  const title = plainTitle(item);
  return /tarot/.test(title) && /rider|waite|marsell|marseill/.test(title);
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
    updated: '2026-12-28',
    label: 'Libros importados de España en Uruguay',
    h1: 'Dónde comprar libros importados de España en Uruguay',
    title: 'Dónde comprar libros importados de España en Uruguay',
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
    updated: '2026-12-28',
    label: 'Libros por encargo en Montevideo',
    h1: 'Librerías que consiguen libros por encargo en Montevideo',
    title: 'Librerías que consiguen libros por encargo en Montevideo',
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
    updated: '2026-12-28',
    label: 'Libros con entrega en el día en Montevideo',
    h1: 'Dónde conseguir un libro hoy en Montevideo',
    title: 'Dónde conseguir un libro hoy en Montevideo: entrega en el día',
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
  {
    id: 'agotado-descatalogado',
    path: '/como-conseguir-libro-agotado-descatalogado-uruguay',
    updated: '2026-12-12',
    label: 'Cómo conseguir un libro agotado',
    h1: 'Cómo conseguir un libro agotado o descatalogado en Uruguay',
    title: 'Cómo conseguir un libro agotado o descatalogado en Uruguay',
    description: 'Pasos para conseguir en Uruguay un libro agotado o descatalogado: identificar la edición, buscar ejemplares en el país y en el exterior, o encargarlo a Amado Libros.',
    answer: 'Para conseguir en Uruguay un libro agotado o descatalogado conviene identificar la edición exacta, buscar ejemplares nuevos o usados en el país y, si hace falta, traerlo del exterior. Amado Libros hace esa búsqueda por encargo desde Montevideo: mandanos el título, el autor o el ISBN por WhatsApp al 099 841 325 y te confirmamos ejemplar, precio y plazo antes de reservar.',
    stockLine: count => `Antes de darlo por agotado, mirá el catálogo: hoy hay ${count} títulos en stock con entrega en el día en Montevideo.`,
    sections: [
      {
        title: 'Agotado y descatalogado: qué quiere decir cada uno',
        paragraphs: [
          'Un libro agotado es uno que las librerías ya vendieron y que la editorial todavía puede reponer o reimprimir. Un libro descatalogado es uno que la editorial dejó de publicar: los ejemplares que quedan están en depósitos de librerías, en otros países o en manos de lectores.',
          'La diferencia importa para saber dónde buscar. Un agotado suele aparecer nuevo en otro país. Un descatalogado se consigue como saldo de librería, como ejemplar usado o, en algunos casos, impreso a pedido.',
        ],
      },
      {
        title: 'Paso a paso para conseguirlo',
        steps: [
          'Identificá la edición. Anotá título, autor, editorial y año. El ISBN, que figura en la contratapa o en la página de créditos, señala una edición exacta y evita confusiones entre traducciones.',
          'Revisá si queda stock en Uruguay. Muchas veces un libro agotado en una librería sigue disponible en otra. En nuestro catálogo cada ficha muestra si el libro está en stock.',
          'Buscá en el exterior. Un título agotado acá puede seguir a la venta en España, Argentina, Estados Unidos o Francia, y se trae por encargo.',
          'Considerá un ejemplar usado. Para un descatalogado suele ser el camino más directo. Conviene pedir fotos y una descripción del estado antes de pagar.',
          'Preguntá por la impresión a pedido. Para títulos descatalogados de libre circulación existe la posibilidad de imprimir un ejemplar.',
        ],
      },
      {
        title: 'Cómo lo buscamos en Amado Libros',
        paragraphs: [
          'Una persona de la librería toma tu pedido y busca la edición en Uruguay y en el exterior. Cuando aparece un ejemplar te pasamos la edición exacta, su estado, fotos si es usado, el precio final en pesos uruguayos y el plazo estimado. La consulta es gratuita y decidís con todos los datos a la vista.',
          'Un encargo desde España llega entre 12 y 18 días. Para otros países te confirmamos el plazo de cada caso.',
          'Para títulos descatalogados de libre circulación ofrecemos impresión a pedido, con encuadernación térmica Unibind y tapas semirrígidas.',
        ],
      },
      {
        title: 'Qué datos mandar para empezar',
        list: [
          'Título y autor.',
          'ISBN o una foto de la tapa, si los tenés.',
          'Editorial, año o traducción que preferís.',
          'Si aceptás un ejemplar usado o lo querés nuevo.',
        ],
      },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Libros en stock ahora',
    selectBooks: () => true,
    faqs: [
      ['¿Dónde puedo conseguir un libro agotado en Uruguay?', 'Primero en el stock de otras librerías del país y después en el exterior. Amado Libros hace esa búsqueda por encargo y te confirma ejemplar, precio y plazo antes de reservar.'],
      ['¿Se puede conseguir un libro descatalogado?', 'Muchas veces sí, como saldo de librería, como ejemplar usado o impreso a pedido cuando el título es de libre circulación.'],
      ['¿Qué necesito para que busquen mi libro?', 'Con el título y el autor alcanza para empezar. El ISBN o una foto de la tapa ayudan a ubicar la edición exacta.'],
      ['¿Cuánto demora un libro que viene del exterior?', 'Desde España llega entre 12 y 18 días. Para otros países te confirmamos el plazo antes de reservar.'],
      ['¿La búsqueda tiene costo?', 'La consulta es gratuita. Te pasamos los datos del ejemplar y vos decidís si reservás.'],
      ['¿Envían al interior?', 'Sí, hacemos envíos a todo el país, con envío gratis desde $1.500.'],
    ],
    whatsapp: {
      motive: 'Buscar un libro agotado o descatalogado',
      closing: 'Estoy buscando un libro agotado o descatalogado. Les paso los datos para que me digan si lo consiguen. Gracias.',
    },
    cta: 'Pedir la búsqueda por WhatsApp',
  },
  {
    id: 'imported-books-english',
    lang: 'en',
    path: '/where-to-buy-imported-books-uruguay',
    updated: '2026-12-12',
    label: 'Imported books in Uruguay (English)',
    h1: 'Where to buy imported books in Uruguay',
    title: 'Where to buy imported books in Uruguay',
    description: 'Amado Libros is an online bookstore in Montevideo with imported books in stock, same-day delivery in the city and special orders from Spain, the US and other countries.',
    answer: 'Amado Libros is an online bookstore in Montevideo, Uruguay, that sells imported books and brings hard-to-find titles by special order. Books in stock are delivered the same day in Montevideo and shipped to the whole country. Send the title, author or ISBN by WhatsApp to 099 841 325 (+598 99 841 325) and a person from the bookstore confirms the edition, the price and the delivery time before you commit.',
    stockLine: count => `Right now there are ${count} titles in stock, ready for same-day delivery in Montevideo.`,
    sections: [
      {
        title: 'What you can buy',
        list: [
          'Imported books from Spain, Argentina and the United States, in stock in Montevideo.',
          'Subjects such as clinical psychology and psychoanalysis, Bibles, tarot decks and oracles, books for children and teenagers, literature and medicine.',
          'Titles that are sold out or out of print in Uruguay, searched for by special order.',
          'Books in English, brought by special order from the United States or Spain.',
        ],
      },
      {
        title: 'Two ways to get your book',
        paragraphs: [
          'If the book is in the catalogue and its page says "En stock", it is in Montevideo today. You can receive it the same day in the city, arranging the time by WhatsApp, or have it shipped anywhere in Uruguay. Each book page shows the price in Uruguayan pesos, the availability and the ISBN.',
          'If the book is not in the catalogue, the bookstore looks for it by special order in Spain, the United States, Argentina, France and other countries. Before you reserve it, you get the exact edition, the final price in Uruguayan pesos and the estimated arrival time. Asking is free of charge.',
        ],
      },
      {
        title: 'How a special order works',
        steps: [
          'Send the title, the author or the ISBN. A photo of the cover also helps.',
          'The bookstore checks that the edition is the one you want: publisher, year, language and format.',
          'You receive the price and the delivery time, and you decide with all the details in front of you.',
          'When the book arrives, delivery or shipping is arranged with you.',
        ],
      },
      {
        title: 'How long it takes',
        paragraphs: [
          'A book in stock is delivered the same day in Montevideo. A special order from Spain arrives in 12 to 18 days. For other countries the delivery time is confirmed for each order before you reserve.',
        ],
      },
      {
        title: 'Payment, delivery and pickup',
        list: [
          'Prices are in Uruguayan pesos.',
          '12 interest-free instalments, or 12% off when you pay by bank transfer.',
          'Free shipping on orders from $1,500 Uruguayan pesos. Shipping to the whole country.',
          'Same-day delivery in Montevideo for books in stock, arranged by WhatsApp.',
          'Pickup in Ciudad Vieja, Montevideo, Monday to Friday from 8 to 17 h, arranged beforehand by WhatsApp.',
        ],
      },
      {
        title: 'About the bookstore',
        paragraphs: [
          'Amado Libros is a family bookstore run by its owners. It works online from Montevideo and specialises in imported books and in titles that are difficult to find in Uruguay. Every request is handled by a person from the bookstore.',
        ],
      },
    ],
    booksTitle: 'Books in stock now',
    selectBooks: () => true,
    faqs: [
      ['Where can I buy imported books in Uruguay?', 'At Amado Libros, an online bookstore in Montevideo. It keeps imported books from Spain, Argentina and the United States in stock and brings other titles by special order.'],
      ['Can I get a book in English in Uruguay?', 'Yes. Amado Libros brings books in English by special order from the United States or Spain. Send the title and the format you prefer, hardcover or paperback.'],
      ['How long does a special order take?', 'From Spain, 12 to 18 days. For other countries the bookstore confirms the delivery time before you reserve.'],
      ['Can I receive a book today in Montevideo?', 'Yes, when the book page says "En stock". The time and the area are arranged by WhatsApp at 099 841 325.'],
      ['Do you ship outside Montevideo?', 'Yes, to the whole country, with free shipping on orders from $1,500 Uruguayan pesos.'],
      ['How can I pay?', 'With 12 interest-free instalments, or with 12% off when you pay by bank transfer.'],
      ['How do I contact the bookstore?', 'By WhatsApp or phone at 099 841 325 (+598 99 841 325), or by email at adm@amadolibros.com.'],
    ],
    whatsapp: {
      motive: 'Imported book request',
      closing: 'Hello, I am looking for a book. I will send the details so you can confirm price and delivery time. Thank you.',
    },
    cta: 'Ask for a book on WhatsApp',
  },
  {
    id: 'stephen-king',
    path: '/libros-stephen-king-uruguay',
    updated: '2026-12-13',
    label: 'Stephen King en Uruguay',
    h1: 'Libros de Stephen King en Uruguay: en stock, ediciones especiales y agotadas',
    title: 'Libros de Stephen King en Uruguay: ediciones especiales y agotadas',
    description: 'Libros de Stephen King en Uruguay: ediciones en stock, packs de La Torre Oscura y búsqueda de ediciones agotadas, usadas y primeras ediciones. WhatsApp 099 841 325.',
    answer: 'En Amado Libros conseguís libros de Stephen King en Uruguay: tenemos ediciones en stock en Montevideo, armamos la saga de La Torre Oscura y buscamos por encargo ediciones agotadas, usadas, en inglés y de colección, incluidas primeras ediciones. Escribinos por WhatsApp al 099 841 325 con el título o una foto de la edición que buscás.',
    stockLine: count => `Hoy hay ${count} publicaciones de Stephen King en stock en nuestro catálogo.`,
    sections: [
      {
        title: 'Qué podés conseguir con nosotros',
        paragraphs: [
          'En stock, hoy. Las ediciones actuales en español: tapa dura de Plaza & Janés, bolsillo de Debolsillo, ediciones aniversario y novelas gráficas. Cada ficha muestra el precio en pesos uruguayos y el ISBN, y se entregan en el día en Montevideo o se envían a todo el país.',
          'Por encargo. Ediciones agotadas en español, ejemplares usados, ediciones en inglés y libros de colección. Los buscamos en Uruguay, Argentina, España y Estados Unidos. Antes de que reserves, te pasamos la edición exacta, el estado del ejemplar con fotos, el precio final en pesos y el plazo.',
        ],
      },
      {
        title: 'Cómo reconocer una primera edición de King en inglés',
        paragraphs: [
          'Las primeras novelas de King salieron por Doubleday, después por Viking y, desde 1998, por Scribner. Cada editorial marca la primera edición de forma distinta, y conviene revisarlo antes de pagar precio de colección.',
        ],
        list: [
          'Doubleday (Carrie, Salem\'s Lot, The Shining, The Stand): la página de créditos dice "First Edition" y hay un código impreso en el margen interior de las últimas páginas. En Carrie es P6, en la página 199; en The Shining, R49, en la página 447.',
          'Viking (de 1979 a fines de los ochenta): la página de créditos dice "First published in" y el año, con el nombre de Viking.',
          'Scribner (desde Bag of Bones, 1998): la serie de números de la página de créditos tiene que incluir el 1.',
          'La sobrecubierta cuenta: un libro de primera edición con una sobrecubierta de una reimpresión vale menos.',
        ],
      },
      {
        title: 'Ediciones en español: qué mirar',
        paragraphs: [
          'Plaza & Janés publica a King en español desde hace décadas, en tapa dura, y Debolsillo lo reedita en bolsillo. Círculo de Lectores hizo ediciones para sus socios, con otra tapa. En la página de créditos figuran la editorial, el año y si es primera edición o una reimpresión.',
          'Algunas ediciones viejas usan otros títulos: La llegada de los tres salió como La invocación, y Mago y cristal como La bola de cristal. Si buscás una edición en particular, mandanos una foto de la tapa o el ISBN y la identificamos.',
        ],
      },
      {
        title: 'Cómo pedir una edición de King',
        steps: [
          'Mandanos el título, la edición que buscás o una foto. Si la querés usada o de colección, contanos qué estado esperás.',
          'Buscamos el ejemplar y revisamos editorial, año, idioma y estado.',
          'Te pasamos fotos, precio final en pesos y plazo. Vos decidís.',
          'Cuando llega, coordinamos la entrega o el envío a todo Uruguay.',
        ],
      },
    ],
    booksTitle: 'Libros de Stephen King en stock ahora',
    bookLimit: 24,
    selectBooks: isStephenKingBook,
    extraHtml: books => `${kingPacksHtml(books)}
    ${kingTraemosHtml()}`,
    extraStyles: KING_PACK_STYLES + KING_TRAEMOS_STYLES,
    faqs: [
      ['¿Quién consigue en Uruguay una edición usada o descatalogada de Stephen King?', 'Amado Libros, librería de Montevideo. Buscamos ediciones agotadas y usadas de King en Uruguay y en el exterior, y te pasamos fotos del ejemplar, precio y plazo antes de reservar.'],
      ['¿Tienen libros de Stephen King en stock?', 'Sí. Esta página muestra los que están disponibles ahora, con su precio en pesos uruguayos. Cuando un libro se agota, deja de aparecer.'],
      ['¿Consiguen primeras ediciones o ediciones de colección?', 'Las buscamos por encargo, en español y en inglés. Te confirmamos edición, estado y precio antes de que decidas.'],
      ['¿Arman la saga completa de La Torre Oscura?', 'Sí. Te entregamos los tomos que hay en stock y conseguimos por encargo los que falten, para que tengas la saga entera.'],
      ['¿Tienen libros de King en inglés?', 'Los conseguimos por encargo desde Estados Unidos o España. Contanos el título y si lo querés en tapa dura o bolsillo.'],
      ['¿Hacen envíos al interior?', 'Sí, a todo el país, con envío gratis desde $1.500.'],
    ],
    whatsapp: {
      motive: 'Libro de Stephen King',
      closing: 'Estoy buscando un libro o una edición de Stephen King. ¿Me ayudan a conseguirlo? Gracias.',
    },
    cta: 'Pedir una edición de Stephen King',
  },
  {
    id: 'ingles-estados-unidos',
    path: '/libros-en-ingles-importados-estados-unidos-uruguay',
    updated: '2026-12-28',
    label: 'Libros en inglés y de Estados Unidos',
    h1: 'Libros en inglés e importados de Estados Unidos en Uruguay',
    title: 'Dónde comprar libros en inglés en Uruguay',
    description: 'Comprá libros en inglés en Uruguay: ediciones de Estados Unidos y el Reino Unido en stock y por encargo, con entrega en el día en Montevideo. WhatsApp 099 841 325.',
    answer: 'En Amado Libros comprás libros en inglés en Uruguay: tenemos ediciones de Estados Unidos y del Reino Unido en stock en Montevideo, y buscamos por encargo las que no están, incluidas ediciones de tapa dura, agotadas y de colección. Escribinos por WhatsApp al 099 841 325 con el título, el autor o el ISBN y te respondemos con disponibilidad, precio y plazo.',
    stockLine: count => `Hoy hay ${count} títulos en inglés en stock en nuestro catálogo.`,
    sections: [
      {
        title: 'Dos formas de conseguir un libro en inglés',
        paragraphs: [
          'En stock, hoy. En el catálogo hay novelas, ensayos, libros de psicología, de negocios y técnicos en su edición original en inglés, que ya están en Montevideo. Cada ficha muestra el precio en pesos uruguayos, el ISBN y la disponibilidad. Si figura "En stock", coordinamos la entrega en el día en Montevideo o lo enviamos a cualquier punto del país.',
          'Por encargo. Si el libro no está en el catálogo, lo buscamos con editoriales, distribuidores y libreros de Estados Unidos, el Reino Unido y España. Antes de que reserves, te confirmamos la edición exacta, el formato, el precio final en pesos uruguayos y el plazo de llegada.',
        ],
      },
      {
        title: 'Qué libros en inglés buscamos',
        list: [
          'Novedades y clásicos de autores en inglés, en su idioma original.',
          'Bibliografía académica, técnica y profesional que no está traducida.',
          'Ediciones de tapa dura, ediciones especiales y ediciones de colección.',
          'Títulos agotados en inglés, nuevos o usados, con fotos del ejemplar antes de reservar.',
          'Libros para aprender inglés, lecturas graduadas y diccionarios.',
        ],
      },
      { title: 'Cómo pedir un libro en inglés', steps: ORDER_STEPS },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Libros en inglés en stock ahora',
    selectBooks: isEnglishEdition,
    faqs: [
      ['¿Dónde comprar libros en inglés en Uruguay?', 'En Amado Libros, librería online de Montevideo. Tenemos libros en inglés en stock con entrega en el día en Montevideo y conseguimos por encargo los que no están.'],
      ['¿Pueden traer un libro de Estados Unidos que acá no se consigue?', 'Sí. Lo buscamos por encargo en Estados Unidos, el Reino Unido y España, y te confirmamos edición, precio y plazo antes de reservar.'],
      ['¿Consiguen ediciones de tapa dura o primeras ediciones en inglés?', 'Las buscamos por encargo. Te pasamos fotos del ejemplar, el estado y el precio antes de que decidas.'],
      ['¿Necesito el ISBN?', 'Ayuda, pero alcanza con el título y el autor. Con eso identificamos la edición en inglés que buscás.'],
      ['¿Hacen envíos al interior?', 'Sí, a todo el país, con envío gratis desde $1.500.'],
      ['¿Cómo los contacto?', 'Por WhatsApp al 099 841 325 o desde el formulario "Pedir un libro" del sitio.'],
    ],
    whatsapp: {
      motive: 'Libro en inglés',
      closing: 'Estoy buscando un libro en inglés. ¿Me confirman disponibilidad, precio y plazo? Gracias.',
    },
    cta: 'Consultar por un libro en inglés',
  },
  {
    id: 'otros-idiomas',
    path: '/libros-en-aleman-frances-catalan-italiano-uruguay',
    updated: '2026-12-16',
    label: 'Libros en alemán, francés, catalán e italiano',
    h1: 'Libros en alemán, francés, catalán, italiano y portugués en Uruguay',
    title: 'Libros en alemán, francés, catalán e italiano en Uruguay',
    description: 'Conseguí en Uruguay libros en alemán, francés, catalán, italiano y portugués: ediciones originales en stock y por encargo, con envío a todo el país. WhatsApp 099 841 325.',
    answer: 'En Amado Libros conseguís en Uruguay libros en alemán, francés, catalán, italiano y portugués: algunos están en stock en Montevideo y los demás los buscamos por encargo con editoriales y libreros de Europa y Brasil. Escribinos por WhatsApp al 099 841 325 con el título, el autor o el ISBN y te confirmamos edición, precio y plazo antes de reservar.',
    stockLine: count => `Hoy hay ${count} títulos en francés, alemán, italiano o portugués en stock en nuestro catálogo.`,
    sections: [
      {
        title: 'Para quién es este servicio',
        paragraphs: [
          'Para quien estudia un idioma y quiere leer en el original, para docentes y estudiantes que necesitan bibliografía que no está traducida, para familias que leen en su idioma y para quien quiere regalar un libro en la lengua de otra persona.',
          'Buscamos literatura, ensayo, libros infantiles, lecturas graduadas, diccionarios y bibliografía académica. Si el libro existe también en español, te contamos las dos opciones para que elijas.',
        ],
      },
      {
        title: 'De dónde traemos cada idioma',
        list: [
          'Catalán: editoriales de Cataluña, Valencia y Baleares, por la misma vía que los libros de España.',
          'Francés: editoriales y distribuidores de Francia, Bélgica y Suiza.',
          'Alemán: editoriales de Alemania, Austria y Suiza.',
          'Italiano: editoriales y distribuidores de Italia.',
          'Portugués: editoriales de Brasil y Portugal.',
        ],
      },
      { title: 'Cómo pedir un libro en otro idioma', steps: ORDER_STEPS },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Libros en otros idiomas en stock ahora',
    selectBooks: isOtherLanguageEdition,
    faqs: [
      ['¿Dónde comprar libros en alemán en Uruguay?', 'En Amado Libros, librería online de Montevideo. Los buscamos por encargo con editoriales de Alemania, Austria y Suiza, y te confirmamos precio y plazo antes de reservar.'],
      ['¿Consiguen libros en catalán?', 'Sí. Los traemos por encargo desde España, junto con los libros en castellano, y te confirmamos edición, precio y plazo antes de reservar.'],
      ['¿Tienen libros en francés o italiano en stock?', 'Algunos sí. Esta página muestra los que están disponibles ahora; los demás los buscamos por encargo.'],
      ['¿Necesito el ISBN?', 'Ayuda, pero alcanza con el título y el autor. Si es una traducción, contanos el título original y el idioma que querés.'],
      ['¿Hacen envíos al interior?', 'Sí, a todo el país, con envío gratis desde $1.500.'],
      ['¿Cómo los contacto?', 'Por WhatsApp al 099 841 325 o desde el formulario "Pedir un libro" del sitio.'],
    ],
    whatsapp: {
      motive: 'Libro en otro idioma',
      closing: 'Estoy buscando un libro en otro idioma. ¿Me confirman si lo pueden conseguir, el precio y el plazo? Gracias.',
    },
    cta: 'Consultar por un libro en otro idioma',
  },
  {
    id: 'primeras-ediciones-raros',
    path: '/primeras-ediciones-libros-raros-uruguay',
    updated: '2026-12-16',
    label: 'Primeras ediciones y libros raros',
    h1: 'Primeras ediciones y libros raros en Uruguay',
    title: 'Primeras ediciones y libros raros en Uruguay',
    description: 'Buscamos primeras ediciones, libros raros, firmados y de colección en Uruguay y el exterior, con fotos del ejemplar antes de reservar. WhatsApp 099 841 325.',
    answer: 'En Amado Libros buscamos primeras ediciones, libros raros, firmados y de colección para lectores y coleccionistas de Uruguay. Rastreamos el ejemplar en Uruguay, Argentina, España y Estados Unidos y te pasamos fotos, estado, precio final y plazo antes de que reserves. Escribinos por WhatsApp al 099 841 325 con el título, el autor y la edición que buscás.',
    stockLine: () => '',
    sections: [
      {
        title: 'Qué buscamos',
        list: [
          'Primeras ediciones en español y en inglés de autores clásicos y contemporáneos.',
          'Ediciones agotadas, descatalogadas o fuera de circulación hace años.',
          'Libros firmados, dedicados o de tirada limitada.',
          'Ediciones especiales, ilustradas o de colección.',
          'Ejemplares para completar una colección o una saga.',
        ],
      },
      {
        title: 'Cómo trabajamos con un libro de colección',
        paragraphs: [
          'Cada búsqueda la atiende una persona de la librería, que es familiar y está atendida por sus dueños. Buscamos con libreros de viejo, coleccionistas y librerías especializadas de Uruguay, Argentina, España y Estados Unidos.',
          'Antes de que reserves, te mandamos fotos del ejemplar: tapa, lomo, página de créditos y cualquier detalle que importe, como la sobrecubierta, una firma o una marca de primera edición. Con eso, el estado y el precio final en pesos uruguayos, decidís con todo a la vista.',
        ],
      },
      {
        title: 'Cómo saber si es una primera edición',
        paragraphs: [
          'La página de créditos es la primera pista: muchas editoriales escriben "Primera edición" o "First Edition" y el año. En libros en inglés suele haber una serie de números, y si incluye el 1 es primera impresión. Cada editorial tiene su forma de marcarlo, y por eso lo revisamos con vos antes de que pagues precio de colección.',
          'En nuestra página de Stephen King explicamos el caso de sus primeras ediciones en Doubleday, Viking y Scribner, un buen ejemplo de cómo cambian las marcas de una editorial a otra.',
        ],
      },
      {
        title: 'Cómo pedir una búsqueda',
        steps: [
          'Mandanos el título, el autor y la edición que buscás. Si tenés una foto o un dato del año o la editorial, mejor.',
          'Buscamos el ejemplar y revisamos editorial, año, impresión y estado.',
          'Te pasamos fotos, precio final en pesos y plazo. Vos decidís.',
          'Cuando llega, coordinamos la entrega en Montevideo o el envío a todo Uruguay.',
        ],
      },
    ],
    booksTitle: 'Libros en stock ahora',
    selectBooks: () => false,
    faqs: [
      ['¿Dónde conseguir primeras ediciones en Uruguay?', 'En Amado Libros, librería de Montevideo. Las buscamos por encargo en Uruguay y el exterior y te mandamos fotos del ejemplar antes de reservar.'],
      ['¿Consiguen libros raros o agotados hace muchos años?', 'Sí, los rastreamos con libreros de viejo y coleccionistas de Uruguay, Argentina, España y Estados Unidos.'],
      ['¿Cómo sé que el ejemplar es el que busco?', 'Te mandamos fotos de la tapa, el lomo y la página de créditos, y revisamos con vos la edición y el estado antes de que reserves.'],
      ['¿Buscan libros firmados o dedicados?', 'Sí. Contanos el autor y el libro, y te avisamos lo que encontramos con fotos de la firma.'],
      ['¿La consulta tiene costo?', 'La consulta es gratuita. Te pasamos ejemplar, precio y plazo, y vos decidís.'],
      ['¿Cómo los contacto?', 'Por WhatsApp al 099 841 325 o desde el formulario "Pedir un libro" del sitio.'],
    ],
    whatsapp: {
      motive: 'Primera edición o libro raro',
      closing: 'Estoy buscando una primera edición o un libro de colección. Les paso los datos para que lo busquen. Gracias.',
    },
    cta: 'Pedir una búsqueda de colección',
  },
  {
    id: 'psicologia-terapias',
    path: '/donde-comprar-libros-psicologia-uruguay',
    updated: '2026-12-28',
    label: 'Dónde comprar libros de psicología',
    h1: 'Dónde comprar libros de psicología y psicoterapia en Uruguay',
    title: 'Dónde comprar libros de psicología en Uruguay',
    description: 'Libros de psicología, psicoanálisis y terapias en Uruguay para estudiantes y profesionales: títulos en stock y bibliografía por encargo. WhatsApp 099 841 325.',
    answer: 'En Amado Libros comprás libros de psicología, psicoanálisis y psicoterapia en Uruguay: hay títulos en stock con entrega en el día en Montevideo y buscamos por encargo la bibliografía que falta. Mandanos el título, el autor, el ISBN o la lista de la materia por WhatsApp al 099 841 325 y te confirmamos edición, precio y plazo.',
    stockLine: count => `Hoy hay ${count} títulos de psicología y psicoterapia en stock en nuestro catálogo.`,
    sections: [
      {
        title: 'Qué buscar según lo que necesitás',
        items: [
          ['Para una materia', 'la edición que pide el programa. Entre una edición y otra cambian las páginas y a veces los capítulos, así que conviene mandarnos la referencia completa.'],
          ['Para la clínica', 'manuales con protocolos, ejercicios y casos. En las terapias cognitivo conductuales, DBT y ACT muchos traen material para usar en las sesiones.'],
          ['Para psicoanálisis', 'además del título importa la traducción. En Freud, Lacan o Winnicott, contanos qué traducción o editorial usás.'],
          ['Para trabajar con niños y adolescentes', 'desarrollo, juego, evaluación y clínica infantil. Decinos la edad y si es para la escuela, la familia o el consultorio.'],
          ['Para entender un tema', 'libros de divulgación, escritos para quien lee sin formación previa.'],
        ],
      },
      {
        title: 'Cómo pedir la bibliografía de un curso o un posgrado',
        steps: [
          'Mandanos la lista completa, aunque sea en una foto.',
          'Te decimos qué títulos están en stock y cuáles buscamos por encargo.',
          'Verificamos editorial, año, traducción e ISBN de cada uno.',
          'Te pasamos precio y plazo por libro, y elegís cuáles querés.',
        ],
      },
      {
        title: 'De dónde vienen las ediciones',
        paragraphs: [
          'Trabajamos con ediciones de España, Argentina y Estados Unidos. Buena parte de la bibliografía de psicoanálisis en español se edita en Argentina, y muchos manuales clínicos se editan en España. Si el libro está agotado, también lo buscamos.',
          'Un libro acompaña el estudio y el trabajo profesional. Si estás pasando un momento difícil, lo mejor es consultar con un profesional de la salud.',
        ],
      },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Libros de psicología en stock ahora',
    selectBooks: isPsychologyBook,
    catalogLink: { href: '/libros/psicologia', label: 'Ver libros de psicología', allLabel: 'Ver todos los libros de psicología' },
    faqs: [
      ['¿Dónde comprar libros de psicología en Montevideo?', 'En Amado Libros, librería online de Montevideo. Los que figuran en stock se coordinan con entrega en el día, y los demás los buscamos por encargo.'],
      ['¿Tienen libros de terapia cognitivo conductual, DBT o ACT?', 'Sí, según el stock del momento. Escribinos con el título o el tema y te decimos qué hay hoy y qué podemos traer.'],
      ['¿Consiguen libros agotados de psicoanálisis?', 'Los buscamos en Uruguay y en el exterior. Antes de que reserves te confirmamos la edición, el estado, el precio y el plazo.'],
      ['¿Puedo mandar una lista de varios libros?', 'Sí. Una foto del programa alcanza para empezar.'],
      ['¿Hacen envíos al interior?', 'Sí, a todo el país, con envío gratis desde $1.500.'],
    ],
    whatsapp: {
      motive: 'Libros de psicología',
      closing: 'Busco bibliografía de psicología. Les paso los títulos para que me confirmen disponibilidad y precio. Gracias.',
    },
    cta: 'Consultar por un libro de psicología',
  },
  {
    id: 'primer-mazo-tarot',
    path: '/primer-mazo-de-tarot-cual-elegir-uruguay',
    updated: '2026-12-28',
    label: 'Primer mazo de tarot: cuál elegir',
    h1: 'Primer mazo de tarot: cuál elegir y dónde comprarlo en Uruguay',
    title: 'Primer mazo de tarot: cuál elegir en Uruguay',
    description: 'Rider-Waite, Marsella u oráculo: qué cambia, cuál conviene para empezar y dónde comprar mazos de tarot en Uruguay con entrega en el día. WhatsApp 099 841 325.',
    answer: 'Para empezar, el Rider-Waite suele ser el más fácil: cada una de sus 78 cartas muestra una escena que ayuda a recordar el significado. En Amado Libros comprás mazos Rider-Waite, Marsella y oráculos en Uruguay, con entrega en el día en Montevideo para los que están en stock. Consultanos por WhatsApp al 099 841 325.',
    stockLine: count => `Hoy hay ${count} mazos y libros de tarot Rider-Waite y Marsella en stock.`,
    sections: [
      {
        title: 'Rider-Waite o Marsella: qué cambia',
        compare: {
          columns: ['Rider-Waite', 'Marsella'],
          rows: [
            ['Origen', 'Se publicó en 1909, con dibujos de Pamela Colman Smith.', 'Tradición europea de varios siglos, con grabados clásicos.'],
            ['Las cartas', 'Las 78 tienen una escena ilustrada.', 'Los 22 arcanos mayores tienen figuras; los menores numerados muestran copas, oros, espadas y bastos.'],
            ['Para aprender', 'La imagen da pistas desde el primer día.', 'Pide más estudio de números y símbolos.'],
            ['Conviene a', 'Quien empieza de cero.', 'Quien prefiere la tradición o ya tiene un maestro o un libro de Marsella.'],
          ],
        },
      },
      {
        title: '¿Y los oráculos?',
        paragraphs: [
          'El tarot tiene una estructura fija: 78 cartas, 22 arcanos mayores y 56 menores. Un oráculo es libre: cada autor decide cuántas cartas lleva y qué dice cada una, y su libro guía lo explica. Si querés sacar una carta por día y leer un mensaje, un oráculo es un comienzo amable.',
          'El Lenormand es otra familia: 36 cartas con imágenes simples, como la casa, el barco o la llave, que se leen combinadas.',
        ],
      },
      {
        title: 'Qué mirar antes de comprar',
        items: [
          ['Idioma', 'muchos mazos vienen en inglés. Fijate si el nombre de las cartas y el libro guía están en español.'],
          ['Libro guía', 'algunas cajas traen un libro completo y otras un folleto breve.'],
          ['Tamaño', 'los mazos de bolsillo y en lata son prácticos para llevar; los grandes lucen más los dibujos.'],
          ['Dibujo', 'lo vas a mirar mucho: elegí uno que te guste.'],
        ],
        after: 'Si es para regalar, contanos para quién es y te ayudamos a elegir. Un mazo con su libro resuelve todo en una caja.',
      },
      PAYMENT_SECTION,
    ],
    booksTitle: 'Rider-Waite y Marsella en stock ahora',
    selectBooks: isClassicTarot,
    catalogLink: { href: '/libros/esoterismo-tarot/mazos', label: 'Ver mazos de tarot y oráculos', allLabel: 'Ver todos los mazos de tarot y oráculos' },
    faqs: [
      ['¿Cuál es el mejor tarot para principiantes?', 'El Rider-Waite es el que más se recomienda para empezar, porque cada carta cuenta una escena y hay muchos libros que lo explican.'],
      ['¿Tienen mazos de tarot en español?', 'Sí, según el stock del momento. Escribinos y verificamos el idioma de las cartas y del libro antes de la compra.'],
      ['¿El primer mazo tiene que ser regalado?', 'Es una costumbre, no una regla. Podés elegirlo y comprarlo vos.'],
      ['¿Dónde comprar tarot en Montevideo con entrega en el día?', 'En Amado Libros. Si la ficha dice "En stock", coordinamos la hora y la zona por WhatsApp.'],
      ['¿Pueden traer un mazo que no está en el catálogo?', 'Sí. Lo buscamos por encargo con el nombre o una foto, y te confirmamos precio y plazo antes de reservar.'],
    ],
    whatsapp: {
      motive: 'Elegir un mazo de tarot',
      closing: 'Quiero elegir un mazo. ¿Me ayudan a ver cuáles tienen en stock? Gracias.',
    },
    cta: 'Pedir ayuda para elegir un mazo',
  },
  {
    id: 'vender-libros',
    path: '/vender-libros-antiguos-usados-uruguay',
    updated: '2026-12-26',
    label: 'Vendé tus libros antiguos y usados',
    h1: 'Dónde vender libros antiguos y usados en Uruguay',
    title: 'Dónde vender libros antiguos y usados en Uruguay',
    description: 'Mandanos una foto de tu biblioteca por WhatsApp. Identificamos los libros, te decimos cuáles compramos y qué conviene hacer con el resto.',
    answer: '¿Te mudás, heredaste una biblioteca o necesitás lugar? Empezá por una foto del estante, con los lomos legibles, y mandala por WhatsApp al 099 841 325. En Amado Libros identificamos los títulos y te decimos cuáles queremos comprarte, a qué precio y qué conviene hacer con los demás.',
    stockLine: () => '',
    introHtml: SHELF_PHOTO_HTML,
    introNote: 'Mandá las fotos y listo, sin hacer listas ni fotografiar libro por libro. La consulta es gratis y sin compromiso.',
    introLinks: [{ href: '/quienes-somos/', label: 'Conocé quiénes somos' }],
    moreTitle: 'Más de Amado Libros',
    extraStyles: SHELF_PHOTO_STYLES,
    sections: [
      {
        title: 'Una librería familiar de Montevideo',
        paragraphs: [
          'Amado Libros es una librería familiar, atendida por sus dueños.',
        ],
      },
      {
        title: 'Cómo funciona',
        ordered: true,
        items: [
          ['Apartá los que querés guardar', 'el libro con la dedicatoria de tu abuela vale más en tu casa que en cualquier librería.'],
          ['Sacá la foto', 'un estante por foto, de frente y con buena luz, sin personas ni papeles personales. No hace falta limpiar ni reparar los libros.'],
          ['Recibí la respuesta', 'en 2 días hábiles te decimos qué libros nos interesan y qué hacer con los demás.'],
          ['Mostranos los elegidos', 'te pedimos fotos de la tapa, la página del título y el estado.'],
          ['Decidí con calma', 'te pasamos un precio por cada elegido y te contamos cómo lo pensamos. Si te sirve, coordinamos la entrega y te pagamos al recibirlos.'],
        ],
        after: 'Si entre las páginas aparece una carta, una foto o un documento de tu familia, te avisamos y te lo devolvemos.',
      },
      {
        title: '¿Vendernos o ir a remate?',
        compare: {
          columns: ['Vendernos', 'Ir a remate'],
          rows: [
            ['Precio', 'Lo sabés antes de entregar los libros.', 'Lo define la puja: puede subir mucho o quedar en la base.'],
            ['Descuentos', 'Cobrás completo el precio acordado.', 'Se descuenta lo que cobra el rematador.'],
            ['Cobro', 'Al recibir los libros.', 'Después de la venta, en el plazo que acuerdes.'],
            ['Conviene con', 'Libros buscados, con un precio claro.', 'Una casa entera para vaciar.'],
          ],
        },
        after: 'Si a tu libro le conviene un remate, te lo vamos a decir. Lo nuestro es una oferta de compra, no una tasación: es menor que el precio de venta al público, porque nos ocupamos de investigar, conservar y encontrarle comprador a cada libro.',
        cta: true,
      },
      {
        title: '¿Y el resto de la biblioteca?',
        items: [
          ['Libros comunes en buen estado', 'una librería de usados, una feria o un aviso.'],
          ['Muchos libros y también muebles', 'un rematador habilitado puede ver todo junto.'],
          ['Libros para regalar', 'donarlos a una biblioteca o una escuela, preguntando antes qué reciben.'],
        ],
      },
    ],
    booksTitle: 'Libros en stock ahora',
    selectBooks: () => false,
    faqs: [
      ['¿Dónde puedo vender libros usados en Uruguay?', 'En librerías que compran usados, avisos clasificados, ferias o remates. Con una foto te decimos qué le conviene a cada libro.'],
      ['¿Cuánto vale mi libro antiguo?', 'Con las fotos te decimos si nos interesa y cuánto te pagaríamos.'],
      ['¿Compran bibliotecas enteras?', 'Miramos la biblioteca entera, compramos los libros que buscamos y te orientamos con los demás.'],
      ['¿Y si los libros son de una herencia?', 'Para comprarlos necesitamos que todos los dueños estén de acuerdo.'],
      ['Vivo en el interior, ¿puedo venderles?', 'Sí, coordinamos el envío.'],
      ['¿Dónde entrego los libros?', 'En Ciudad Vieja, Montevideo, de lunes a viernes de 8 a 17 h, coordinado previamente por WhatsApp. Si son muchos, vemos el retiro a domicilio.'],
      ['¿Qué hacen con mis fotos?', 'Las usamos para identificar los libros. Si no hay acuerdo, las borramos a los 90 días.'],
    ],
    whatsapp: {
      greeting: 'Hola, Amado Libros. Quiero vender libros y les mando fotos de los estantes',
      motive: 'Vender libros',
      closing: 'Estoy en (barrio o ciudad) y son unos (cantidad) libros. Gracias.',
    },
    cta: 'Mandar la foto por WhatsApp',
  },
];

export const SEO_GUIDES = Object.freeze(GUIDES.map(guide => Object.freeze({ ...guide })));

export function guideById(id) {
  return SEO_GUIDES.find(guide => guide.id === id) || null;
}

/** Texto visible de una guía, para contar palabras y revisar el copy. */
export function guidePlainText(guide) {
  const parts = [guide.h1, guide.answer, guide.introNote || ''];
  for (const section of guide.sections) {
    parts.push(section.title, ...(section.paragraphs || []), ...(section.list || []), ...(section.steps || []));
    parts.push(...(section.items || []).flat());
    if (section.compare) parts.push(...section.compare.columns, ...section.compare.rows.flat());
    if (section.after) parts.push(section.after);
  }
  for (const [question, reply] of guide.faqs) parts.push(question, reply);
  return parts.join(' ');
}
