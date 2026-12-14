// "Te lo traemos": páginas por autor con ejemplares que hoy están a la venta
// en el exterior y que Amado Libros trae por encargo. Cada página explica qué
// ediciones conviene buscar, muestra los ejemplares con foto y un botón de
// consulta por WhatsApp, y lleva al costado el índice con los demás autores.
//
// No figura precio: disponibilidad, precio final en pesos y plazo se
// confirman en cada consulta. Un autor con `ready: false` aparece en el
// índice y lleva al pedido de libro con su nombre ya escrito.
import { BASE } from './catalog.js';
import {
  BRAND,
  faviconHeadHtml,
  footerHtml,
  FOOTER_STYLES,
  waFloatHtml,
  WA_FLOAT_STYLES,
} from './brand.js';
import { siteHeaderHtml, SITE_HEADER_STYLES, SITE_HEADER_SCRIPT, SITE_FONTS_HEAD } from './site-header.js';
import { buildWhatsAppMessage, whatsappHref } from '../../shared/whatsapp-messages.js';

export const TRAEMOS_PATH = '/te-lo-traemos';
export const TRAEMOS_UPDATED = '2026-12-14';

const ONETTI_IMG = '/images/te-lo-traemos/onetti';

const editionsOf = (folder, rows) => rows.map(([id, title, edition, tag]) => ({
  id, title, edition, tag, image: `/images/te-lo-traemos/${folder}/${id}.webp`,
}));

const defaultFaqs = author => [
  ['¿Los ejemplares de la página están disponibles?', 'Son ejemplares que hoy están a la venta en el exterior. Antes de pasarte el precio confirmamos que el tuyo siga disponible; si ya se vendió, te buscamos otro de la misma edición.'],
  [`¿Cuánto sale traer un libro de ${author.short}?`, 'Depende de la edición y del estado. Te pasamos el precio final en pesos uruguayos, con el traslado incluido, antes de que reserves.'],
  [`¿Consiguen primeras ediciones de ${author.short}?`, 'Sí, las buscamos por encargo. Te confirmamos editorial, año y estado del ejemplar con fotos.'],
  ['¿Puedo pedir un título que no está en la página?', 'Claro. Contanos el título y la edición que buscás y lo buscamos para vos.'],
];

export const TRAEMOS_AUTHORS = Object.freeze([
  {
    slug: 'juan-carlos-onetti',
    name: 'Juan Carlos Onetti',
    short: 'Onetti',
    note: 'Montevideo, 1909 · Madrid, 1994',
    ready: true,
    h1: 'Libros de Juan Carlos Onetti: ediciones que traemos para vos',
    title: 'Libros de Juan Carlos Onetti en Uruguay: ediciones difíciles de conseguir',
    description: 'Ediciones de Juan Carlos Onetti que traemos por encargo: La vida breve de 1950, El astillero, Juntacadáveres, cuentos y obras completas. Consultá por WhatsApp al 099 841 325.',
    lead: 'Onetti recibió el Premio Cervantes en 1980 y su obra se publicó en decenas de ediciones que en Uruguay cuesta encontrar. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de Onetti conviene buscar',
        paragraphs: [
          'Las primeras ediciones salieron en el Río de la Plata: La vida breve por Sudamericana en 1950, El astillero por la Compañía General Fabril Editora en 1961 y Juntacadáveres por Alfa, en Montevideo, en 1964. Son las piezas que busca quien colecciona.',
          'Las ediciones que más aparecen y mejor se conservan son las de Seix Barral, Bruguera, Círculo de Lectores y Alfaguara, además de la edición anotada de El astillero en Cátedra y las Obras completas de Galaxia Gutenberg.',
        ],
        list: [
          'Para leer: Seix Barral, Bruguera y Alfaguara, en bolsillo o tapa blanda.',
          'Para regalar: Círculo de Lectores en tapa dura y las ediciones del Premio Cervantes.',
          'Para estudiar: Cátedra, con introducción y notas, y las Obras completas.',
          'Para coleccionar: primeras ediciones de Sudamericana, Fabril y Alfa.',
        ],
      },
    ],
    editions: [
      ['la-vida-breve-1950', 'La vida breve', 'Sudamericana, 1950', 'Primera edición'],
      ['novelas-obras-completas', 'Novelas I (1939-1954)', 'Obras completas, tomo I. Galaxia Gutenberg', 'Tapa dura'],
      ['cuentos-completos-circulo', 'Cuentos completos', 'Círculo de Lectores, 1975', 'Tapa dura'],
      ['el-astillero-catedra', 'El astillero', 'Cátedra, Letras Hispánicas', 'Edición anotada'],
      ['juntacadaveres-premio-cervantes', 'Juntacadáveres', 'Colección Premio Cervantes', 'Tapa dura'],
      ['cuando-ya-no-importe', 'Cuando ya no importe', 'Círculo de Lectores', 'Tapa dura'],
      ['el-astillero-bruguera', 'El astillero', 'Club Bruguera, 1980', 'Tapa dura'],
      ['dejemos-hablar-al-viento', 'Dejemos hablar al viento', 'Seix Barral, Literatura Contemporánea', ''],
      ['cuentos-completos-alfaguara', 'Cuentos completos', 'Alfaguara', ''],
      ['tan-triste-como-ella', 'Tan triste como ella y otros cuentos', 'Grijalbo Mondadori', ''],
      ['cinco-novelas-cortas', 'Cinco novelas cortas', 'Monte Ávila', ''],
      ['la-muerte-y-la-nina', 'La muerte y la niña', 'Edición de bolsillo', ''],
    ].map(([id, title, edition, tag]) => ({ id, title, edition, tag, image: `${ONETTI_IMG}/${id}.webp` })),
    faqs: [
      ['¿Los ejemplares de la página están disponibles?', 'Son ejemplares que hoy están a la venta en el exterior. Antes de pasarte el precio confirmamos que el tuyo siga disponible; si ya se vendió, te buscamos otro de la misma edición.'],
      ['¿Cuánto sale traer un libro de Onetti?', 'Depende de la edición y del estado. Te pasamos el precio final en pesos uruguayos, con el traslado incluido, antes de que reserves.'],
      ['¿Consiguen primeras ediciones de Onetti?', 'Sí, las buscamos por encargo. Te confirmamos editorial, año y estado del ejemplar con fotos.'],
      ['¿Puedo pedir un título que no está en la página?', 'Claro. Contanos el título y la edición que buscás y lo buscamos para vos.'],
    ],
  },
  { slug: 'felisberto-hernandez', name: 'Felisberto Hernández', short: 'Felisberto', note: 'Nadie encendía las lámparas, Las Hortensias' },
  {
    slug: 'mario-benedetti',
    name: 'Mario Benedetti',
    short: 'Benedetti',
    note: 'Paso de los Toros, 1920 · Montevideo, 2009',
    ready: true,
    h1: 'Libros de Mario Benedetti: ediciones que traemos para vos',
    title: 'Libros de Mario Benedetti en Uruguay: ediciones difíciles de conseguir',
    description: 'Ediciones de Mario Benedetti que traemos por encargo: La tregua, Montevideanos, Inventario, cuentos y poesía en Visor, Alianza y Alfaguara. Consultá por WhatsApp al 099 841 325.',
    lead: 'Benedetti es de los autores uruguayos más editados fuera del país, y muchas de esas ediciones no llegan a las librerías de acá. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de Benedetti conviene buscar',
        paragraphs: [
          'Montevideanos (1959) y La tregua (1960) salieron primero en Montevideo, por Alfa. Su poesía reunida se lee en Inventario, que Visor publicó en su colección de poesía y que sigue siendo la edición más buscada.',
          'Alianza reunió su obra en la Biblioteca Benedetti, con tapas ilustradas y a buen precio, y Alfaguara publicó sus novelas y la biografía Un mito discretísimo.',
        ],
        list: [
          'Para leer: la Biblioteca Benedetti de Alianza.',
          'Para regalar: La tregua en tapa dura y las antologías de poemas de amor.',
          'Para quien ama la poesía: Inventario y los tomos de Visor.',
          'Para coleccionar: primeras ediciones de Alfa y Arca.',
        ],
      },
    ],
    editions: editionsOf('benedetti', [
      ['inventario-visor', 'Inventario. Poesía 1948-1980', 'Visor de Poesía', ''],
      ['la-tregua-tapa-dura', 'La tregua', 'Edición encuadernada', 'Tapa dura'],
      ['primavera-con-una-esquina-rota', 'Primavera con una esquina rota', 'Alfaguara', ''],
      ['el-amor-las-mujeres-y-la-vida', 'El amor, las mujeres y la vida', 'Visor de Poesía', ''],
      ['la-tregua-alianza', 'La tregua', 'Alianza, Biblioteca Benedetti', ''],
      ['esta-manana-montevideanos', 'Esta mañana. Montevideanos', 'Edición de bolsillo', ''],
      ['antologia-poetica', 'Antología poética', 'Alianza, Biblioteca Benedetti', ''],
      ['cuentos-biblioteca-benedetti', 'Cuentos', 'Alianza, edición ampliada y actualizada', ''],
      ['cuentos-alianza', 'Cuentos', 'Alianza Editorial', ''],
      ['un-mito-discretisimo', 'Un mito discretísimo', 'Biografía de Hortensia Campanella. Alfaguara', 'Biografía'],
      ['montevideanos', 'Esta mañana. Montevideanos', 'Tapa blanda', ''],
      ['el-cesped-y-otros-relatos', 'El césped y otros relatos', 'Biblioteca de Literatura Universal', ''],
    ]),
  },
  { slug: 'horacio-quiroga', name: 'Horacio Quiroga', short: 'Quiroga', note: 'Losada y ediciones antiguas' },
  { slug: 'eduardo-galeano', name: 'Eduardo Galeano', short: 'Galeano', note: 'Las venas abiertas, Memoria del fuego' },
  { slug: 'mario-levrero', name: 'Mario Levrero', short: 'Levrero', note: 'Trilogía involuntaria, La novela luminosa' },
  { slug: 'jorge-luis-borges', name: 'Jorge Luis Borges', short: 'Borges', note: 'Primeras ediciones de Emecé' },
  { slug: 'julio-cortazar', name: 'Julio Cortázar', short: 'Cortázar', note: 'Rayuela y Sudamericana' },
  {
    slug: 'adolfo-bioy-casares',
    name: 'Adolfo Bioy Casares',
    short: 'Bioy Casares',
    note: 'Buenos Aires, 1914 · Buenos Aires, 1999',
    ready: true,
    h1: 'Libros de Adolfo Bioy Casares: ediciones que traemos para vos',
    title: 'Libros de Adolfo Bioy Casares en Uruguay: ediciones difíciles de conseguir',
    description: 'Ediciones de Adolfo Bioy Casares que traemos por encargo: La invención de Morel, Plan de evasión, Dormir al sol, Descanso de caminantes y el Álbum del Premio Cervantes. WhatsApp 099 841 325.',
    lead: 'Bioy Casares recibió el Premio Cervantes en 1990 y su obra se publicó en ediciones de bolsillo, anotadas y de colección que acá aparecen poco. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de Bioy Casares conviene buscar',
        paragraphs: [
          'La invención de Morel salió en 1940 por Losada y Plan de evasión en 1945 por Emecé, la editorial que acompañó casi toda su obra. Los que aman, odian, la novela policial que escribió con Silvina Ocampo, es de las más pedidas.',
          'Las ediciones de Alianza y Tusquets son las más fáciles de conseguir en buen estado. Cátedra tiene La invención de Morel con El gran Serafín, anotada, y Sudamericana publicó sus diarios en Descanso de caminantes.',
        ],
        list: [
          'Para leer: Alianza y Tusquets, en tapa blanda.',
          'Para regalar: el Álbum del Premio Cervantes y las tapas duras de Círculo de Lectores.',
          'Para estudiar: Cátedra, con introducción y notas.',
          'Para coleccionar: Emecé y los diarios de Sudamericana.',
        ],
      },
    ],
    editions: editionsOf('bioy', [
      ['album-premio-cervantes', 'Álbum Adolfo Bioy Casares', 'Edición conmemorativa del Premio Cervantes 1990', 'Con estuche'],
      ['descanso-de-caminantes', 'Descanso de caminantes', 'Sudamericana, 2001. Diarios íntimos', ''],
      ['plan-de-evasion', 'Plan de evasión', 'Emecé', ''],
      ['los-que-aman-odian', 'Los que aman, odian', 'Con Silvina Ocampo. Tusquets, 1989', ''],
      ['la-invencion-de-morel-catedra', 'La invención de Morel. El gran Serafín', 'Cátedra, Letras Hispánicas', 'Edición anotada'],
      ['historias-fantasticas', 'Historias fantásticas', 'Alianza Editorial', 'Descatalogado'],
      ['dormir-al-sol', 'Dormir al sol', 'Círculo de Lectores', 'Tapa dura'],
      ['un-campeon-desparejo-cervantes', 'Un campeón desparejo', 'Colección Premio Cervantes', 'Tapa dura'],
      ['la-trama-celeste', 'La trama celeste', 'Alianza, Biblioteca Bioy Casares', ''],
      ['el-lado-de-la-sombra', 'El lado de la sombra', 'Tusquets', ''],
      ['una-muneca-rusa', 'Una muñeca rusa. El lado de la sombra', 'Tapa dura', 'Tapa dura'],
      ['un-campeon-desparejo-tusquets', 'Un campeón desparejo', 'Tusquets, Andanzas', ''],
    ]),
  },
  {
    slug: 'ernesto-sabato',
    name: 'Ernesto Sabato',
    short: 'Sabato',
    note: 'Rojas, 1911 · Santos Lugares, 2011',
    ready: true,
    h1: 'Libros de Ernesto Sabato: ediciones que traemos para vos',
    title: 'Libros de Ernesto Sabato en Uruguay: ediciones difíciles de conseguir',
    description: 'Ediciones de Ernesto Sabato que traemos por encargo: El túnel, Sobre héroes y tumbas y Abaddón el exterminador en Seix Barral, Cátedra, Edhasa y Círculo de Lectores. WhatsApp 099 841 325.',
    lead: 'Tres novelas le alcanzaron a Sabato para ganar el Premio Cervantes en 1984, y cada una se publicó en ediciones muy distintas. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de Sabato conviene buscar',
        paragraphs: [
          'El túnel apareció en 1948, Sobre héroes y tumbas en 1961 y Abaddón el exterminador en 1974. Las primeras ediciones argentinas son piezas de colección; las de Seix Barral son las que más circulan y las mejor cuidadas.',
          'Para estudiar El túnel conviene la edición anotada de Cátedra. Para regalar, las tapas duras de Círculo de Lectores y las ediciones en dos tomos de Sobre héroes y tumbas.',
        ],
        list: [
          'Para leer: Seix Barral, Edhasa y Planeta, en tapa blanda.',
          'Para regalar: tapa dura de Círculo de Lectores y ediciones encuadernadas.',
          'Para estudiar: Cátedra, con introducción y notas.',
          'Para coleccionar: primeras ediciones y los Diálogos con Borges.',
        ],
      },
    ],
    editions: editionsOf('sabato', [
      ['sobre-heroes-y-tumbas-circulo', 'Sobre héroes y tumbas', 'Círculo de Lectores, 1985', 'Tapa dura'],
      ['abaddon-1984', 'Abaddón el exterminador', 'Edición de 1984, encuadernada', 'Tapa dura'],
      ['sobre-heroes-y-tumbas-seix-barral', 'Sobre héroes y tumbas', 'Seix Barral, 1985', 'Tapa dura'],
      ['dialogos-borges-sabato', 'Diálogos Borges-Sabato', 'Emecé', ''],
      ['el-tunel-catedra', 'El túnel', 'Cátedra, edición de Ángel Leiva', 'Edición anotada'],
      ['el-tunel-seix-barral', 'El túnel', 'Seix Barral, Biblioteca Breve', ''],
      ['el-tunel-edhasa', 'El túnel', 'Edhasa, 1977', ''],
      ['el-tunel-aniversario', 'El túnel', 'Seix Barral, edición del 70.º aniversario', ''],
      ['sobre-heroes-y-tumbas-dos-tomos', 'Sobre héroes y tumbas', 'Edición en dos tomos', 'Dos tomos'],
      ['abaddon-tapa-dura', 'Abaddón el exterminador', 'Tapa dura con sobrecubierta', 'Tapa dura'],
      ['la-resistencia', 'La resistencia', 'Austral', ''],
      ['el-tunel-planeta', 'El túnel', 'Planeta', ''],
    ]),
  },
  {
    slug: 'gabriel-garcia-marquez',
    name: 'Gabriel García Márquez',
    short: 'García Márquez',
    note: 'Aracataca, 1927 · Ciudad de México, 2014',
    ready: true,
    h1: 'Libros de Gabriel García Márquez: ediciones que traemos para vos',
    title: 'Libros de Gabriel García Márquez en Uruguay: ediciones difíciles de conseguir',
    description: 'Ediciones de Gabriel García Márquez que traemos por encargo: Cien años de soledad conmemorativa, Relato de un náufrago de Tusquets, La hojarasca y primeras ediciones de Mondadori. WhatsApp 099 841 325.',
    lead: 'De García Márquez hay ediciones para todos los gustos: conmemorativas, primeras ediciones en tapa dura y cuadernos que hoy son de colección. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de García Márquez conviene buscar',
        paragraphs: [
          'Cien años de soledad se publicó en 1967 por Sudamericana, en Buenos Aires; esa primera edición es la pieza mayor para quien colecciona. La edición conmemorativa de la Real Academia Española, en tapa dura, es la más linda para regalar.',
          'Relato de un náufrago salió en 1970 en los Cuadernos Marginales de Tusquets, con su tapa de puro texto. Las novelas de los noventa, como Noticia de un secuestro, tuvieron primera edición de Mondadori en tapa dura con sobrecubierta.',
        ],
        list: [
          'Para leer: Debolsillo y Mondadori, en tapa blanda.',
          'Para regalar: la edición conmemorativa de Cien años de soledad y las tapas duras de Círculo de Lectores.',
          'Para coleccionar: Sudamericana, los Cuadernos Marginales de Tusquets y las primeras ediciones de Mondadori.',
        ],
      },
    ],
    editions: editionsOf('ggm', [
      ['cien-anos-de-soledad-conmemorativa', 'Cien años de soledad', 'Edición conmemorativa. Real Academia Española', 'Tapa dura'],
      ['relato-de-un-naufrago', 'Relato de un náufrago', 'Tusquets, Cuadernos Marginales', 'De colección'],
      ['la-hojarasca', 'La hojarasca', 'Edición de 1979', ''],
      ['noticia-de-un-secuestro', 'Noticia de un secuestro', 'Mondadori, 1996. Tapa dura con sobrecubierta', 'Primera edición'],
      ['del-amor-y-otros-demonios', 'Del amor y otros demonios', 'Círculo de Lectores. Ejemplar sin abrir', 'Tapa dura'],
      ['vivir-para-contarla', 'Vivir para contarla', 'Mondadori', ''],
      ['el-amor-en-los-tiempos-del-colera', 'El amor en los tiempos del cólera', 'Debolsillo', ''],
      ['cien-anos-de-soledad-debolsillo', 'Cien años de soledad', 'Debolsillo', ''],
      ['cronica-de-una-muerte-anunciada', 'Crónica de una muerte anunciada', 'Debolsillo', ''],
      ['cronica-de-una-muerte-anunciada-bolsillo', 'Crónica de una muerte anunciada', 'Edición de bolsillo', ''],
    ]),
  },
  { slug: 'roberto-bolano', name: 'Roberto Bolaño', short: 'Bolaño', note: 'Anagrama, primeras ediciones' },
  { slug: 'mario-vargas-llosa', name: 'Mario Vargas Llosa', short: 'Vargas Llosa', note: 'Seix Barral, primeras ediciones' },
  {
    slug: 'pablo-neruda',
    name: 'Pablo Neruda',
    short: 'Neruda',
    note: 'Parral, 1904 · Santiago de Chile, 1973',
    ready: true,
    h1: 'Libros de Pablo Neruda: ediciones que traemos para vos',
    title: 'Libros de Pablo Neruda en Uruguay: ediciones difíciles de conseguir',
    description: 'Ediciones de Pablo Neruda que traemos por encargo: Residencia en la tierra, Canto general, Confieso que he vivido, obras completas y el Álbum. Consultá por WhatsApp al 099 841 325.',
    lead: 'La obra de Neruda, Premio Nobel en 1971, se publicó en ediciones de poesía muy cuidadas, obras completas y álbumes ilustrados. Elegí un ejemplar y te confirmamos su estado, el precio final en pesos y el plazo antes de que decidas.',
    sections: [
      {
        title: 'Qué ediciones de Neruda conviene buscar',
        paragraphs: [
          'Veinte poemas de amor y una canción desesperada es de 1924 y Canto general de 1950. Durante décadas su editorial fue Losada, en Buenos Aires, y esas ediciones son las que busca quien colecciona.',
          'Confieso que he vivido, sus memorias, apareció en 1974. La colección El Bardo publicó Canto general y Estravagario en tomos sobrios de tapa marrón, y Galaxia Gutenberg reunió las Obras completas.',
        ],
        list: [
          'Para leer: Seix Barral, Austral y El Bardo.',
          'Para regalar: las antologías en tapa dura y el Álbum con fotografías.',
          'Para estudiar: las Obras completas, por tomos.',
          'Para coleccionar: Losada y las primeras ediciones de las memorias.',
        ],
      },
    ],
    editions: editionsOf('neruda', [
      ['residencia-en-la-tierra', 'Residencia en la tierra', 'Seix Barral, Biblioteca Breve, 1976', 'Primera edición'],
      ['album-neruda', 'Álbum Pablo Neruda', 'Edición especial con fotografías', 'Con estuche'],
      ['obras-completas-ii', 'Obras completas II', 'Galaxia Gutenberg', 'Tapa dura'],
      ['confieso-que-he-vivido-1977', 'Confieso que he vivido', 'Edición de 1977', 'Tapa dura'],
      ['canto-general', 'Canto general', 'Colección El Bardo', ''],
      ['estravagario', 'Estravagario', 'Colección El Bardo', ''],
      ['antologia-general', 'Antología general', 'Edición conmemorativa. Real Academia Española', 'Tapa dura'],
      ['confieso-que-he-vivido-circulo', 'Confieso que he vivido', 'Círculo de Lectores, 1974', 'Tapa dura'],
      ['obras-completas-i', 'Obras completas I', 'Edición de quiosco', 'Tapa dura'],
      ['navegaciones-y-regresos', 'Navegaciones y regresos', 'Libro Amigo', ''],
      ['veinte-poemas-versos-del-capitan', 'Veinte poemas de amor. Los versos del capitán', 'Tapa dura', 'Tapa dura'],
      ['veinte-poemas-austral', 'Veinte poemas de amor y una canción desesperada', 'Austral', ''],
    ]),
  },
  { slug: 'juan-rulfo', name: 'Juan Rulfo', short: 'Rulfo', note: 'Pedro Páramo, El llano en llamas' },
].map(author => Object.freeze({ ready: false, ...author, faqs: author.faqs || defaultFaqs(author) })));

// Stephen King ya tiene su guía propia: va en el índice con su enlace.
const KING_LINK = Object.freeze({ name: 'Stephen King', note: 'Colección Jet y La Torre Oscura', href: '/libros-stephen-king-uruguay' });

export function traemosAuthor(slug) {
  return TRAEMOS_AUTHORS.find(author => author.slug === slug && author.ready) || null;
}

export const traemosAuthorPath = author => `${TRAEMOS_PATH}/${author.slug}`;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

const initials = name => name.split(' ').filter(word => /^[A-ZÁÉÍÓÚÑ]/.test(word)).map(word => word[0]).slice(0, 2).join('');

export function editionWhatsAppMessage(author, edition) {
  return buildWhatsAppMessage({
    motive: 'Ejemplar para traer por encargo',
    book: `${edition.title} (${edition.edition})`,
    author: author.name,
    page: `${BASE}${traemosAuthorPath(author)}`,
    closing: 'Me interesa este ejemplar. ¿Me confirman estado, precio y plazo? Gracias.',
  });
}

function authorWhatsAppMessage(author) {
  return buildWhatsAppMessage({
    motive: 'Libro para traer por encargo',
    author: author.name,
    page: `${BASE}${author.ready ? traemosAuthorPath(author) : TRAEMOS_PATH}`,
    closing: `Busco un libro de ${author.name}. Les cuento cuál. Gracias.`,
  });
}

/** Índice de autores: al costado en computadora, en fila deslizable en celular. */
export function traemosIndexHtml(currentSlug = '') {
  const rows = TRAEMOS_AUTHORS.map(author => {
    const current = author.slug === currentSlug;
    const href = author.ready ? traemosAuthorPath(author) : `/pedir-libro/?q=${encodeURIComponent(author.name)}`;
    const state = author.ready ? `${author.editions.length} ejemplares` : 'Por encargo';
    return `<li><a class="tlt-author${current ? ' is-current' : ''}" href="${escapeHtml(href)}"${current ? ' aria-current="page"' : ''}>
          <span class="tlt-mono" aria-hidden="true">${escapeHtml(initials(author.name))}</span>
          <span class="tlt-author-text"><strong>${escapeHtml(author.name)}</strong><small>${escapeHtml(state)}</small></span>
        </a></li>`;
  }).join('\n        ');
  return `<aside class="tlt-index" aria-labelledby="tlt-index-title">
      <h2 id="tlt-index-title">Autores que traemos</h2>
      <ul>
        ${rows}
        <li><a class="tlt-author" href="${KING_LINK.href}">
          <span class="tlt-mono" aria-hidden="true">SK</span>
          <span class="tlt-author-text"><strong>${KING_LINK.name}</strong><small>${KING_LINK.note}</small></span>
        </a></li>
      </ul>
      <a class="tlt-index-all" href="/pedir-libro/">¿Buscás otro autor? Pedilo acá</a>
    </aside>`;
}

function sectionHtml(section) {
  const paragraphs = (section.paragraphs || []).map(text => `<p>${escapeHtml(text)}</p>`).join('');
  const list = section.list ? `<ul class="tlt-list">${section.list.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : '';
  return `<section class="tlt-card"><h2>${escapeHtml(section.title)}</h2>${paragraphs}${list}</section>`;
}

function editionCardHtml(author, edition, index) {
  return `<li class="tlt-ed">
          <div class="tlt-ed-photo">
            <img src="${escapeHtml(edition.image)}" alt="Foto del ejemplar: ${escapeHtml(edition.title)}, ${escapeHtml(edition.edition)}" width="480" height="640" loading="${index < 4 ? 'eager' : 'lazy'}" decoding="async">
            ${edition.tag ? `<span class="tlt-ed-tag">${escapeHtml(edition.tag)}</span>` : ''}
          </div>
          <div class="tlt-ed-body">
            <h3>${escapeHtml(edition.title)}</h3>
            <p>${escapeHtml(edition.edition)}</p>
            <a href="${escapeHtml(whatsappHref(editionWhatsAppMessage(author, edition)))}" target="_blank" rel="noopener noreferrer">Consultar este ejemplar</a>
          </div>
        </li>`;
}

const STEPS = Object.freeze([
  ['Elegís', 'Tocá "Consultar" en el ejemplar que te gusta, o contanos qué título buscás.'],
  ['Confirmamos', 'Revisamos que siga disponible y te pasamos estado, precio final en pesos y plazo.'],
  ['Lo traemos', 'Si te sirve, lo reservás y nos ocupamos de la compra y del traslado.'],
  ['Lo recibís', 'Coordinamos la entrega en Montevideo o el envío a todo Uruguay.'],
]);

function schemas(author, canonical) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${BASE}/` },
        { '@type': 'ListItem', position: 2, name: 'Te lo traemos', item: `${BASE}${TRAEMOS_PATH}` },
        { '@type': 'ListItem', position: 3, name: author.name, item: canonical },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: author.faqs.map(([question, reply]) => ({
        '@type': 'Question',
        name: question,
        acceptedAnswer: { '@type': 'Answer', text: reply },
      })),
    },
  ];
}

function pageShell({ title, description, canonical, jsonLd = [], body, waMessage }) {
  const pageTitle = `${title} | ${BRAND.name}`;
  return `<!DOCTYPE html>
<html lang="es-UY">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="index,follow">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  ${faviconHeadHtml()}
  ${SITE_FONTS_HEAD}
  <meta property="og:type" content="article">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:image" content="${BASE}/images/logo-amado.png">
  <meta property="og:locale" content="es_UY">
  ${jsonLd.map(schema => `<script type="application/ld+json">${safeJson(schema)}</script>`).join('\n  ')}
  <style>
    ${TRAEMOS_STYLES}
    ${SITE_HEADER_STYLES}
    ${FOOTER_STYLES}
    ${WA_FLOAT_STYLES}
  </style>
</head>
<body>
  ${siteHeaderHtml()}
  ${body}
  ${footerHtml(undefined, canonical)}
  ${waFloatHtml(waMessage, canonical)}
  ${SITE_HEADER_SCRIPT}
</body>
</html>`;
}

export function renderTraemosAuthorPage(author) {
  const canonical = `${BASE}${traemosAuthorPath(author)}`;
  const waMessage = authorWhatsAppMessage(author);
  const body = `<nav class="tlt-crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › <a href="${TRAEMOS_PATH}">Te lo traemos</a> › ${escapeHtml(author.name)}</nav>
  <div class="tlt-layout">
    ${traemosIndexHtml(author.slug)}
    <main class="tlt-main">
      <header class="tlt-hero">
        <p class="tlt-eyebrow">Te lo traemos</p>
        <h1>${escapeHtml(author.h1)}</h1>
        <p class="tlt-note">${escapeHtml(author.note)}</p>
        <p class="tlt-lead">${escapeHtml(author.lead)}</p>
        <div class="tlt-hero-actions">
          <a class="tlt-btn tlt-btn-wa" href="#ejemplares">Ver los ${author.editions.length} ejemplares</a>
          <a class="tlt-btn tlt-btn-ghost" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Pedir otro título</a>
        </div>
        <ul class="tlt-facts">
          <li><strong>${author.editions.length}</strong> ejemplares disponibles hoy</li>
          <li><strong>Precio final</strong> en pesos, antes de reservar</li>
          <li><strong>Entrega</strong> en todo Uruguay</li>
        </ul>
      </header>
      <section class="tlt-card" id="ejemplares" aria-labelledby="tlt-eds-title">
        <h2 id="tlt-eds-title">Ejemplares de ${escapeHtml(author.short)} que podemos traerte</h2>
        <p>Cada foto es del ejemplar real. Consultá por el que te guste o por cualquier otro que desees.</p>
        <ul class="tlt-eds">
        ${author.editions.map((edition, index) => editionCardHtml(author, edition, index)).join('\n        ')}
        </ul>
      </section>
      ${author.sections.map(sectionHtml).join('\n      ')}
      <section class="tlt-card" aria-labelledby="tlt-steps-title">
        <h2 id="tlt-steps-title">Cómo funciona</h2>
        <ol class="tlt-steps">
          ${STEPS.map(([name, text]) => `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></li>`).join('')}
        </ol>
      </section>
      <section class="tlt-card" aria-labelledby="tlt-faq-title">
        <h2 id="tlt-faq-title">Preguntas frecuentes</h2>
        <dl class="tlt-faq">${author.faqs.map(([question, reply]) => `<dt>${escapeHtml(question)}</dt><dd>${escapeHtml(reply)}</dd>`).join('')}</dl>
      </section>
      <section class="tlt-cta">
        <h2>¿Buscás otra edición de ${escapeHtml(author.short)}?</h2>
        <p>Contanos el título, la editorial o mandanos una foto de la tapa, y la buscamos para vos.</p>
        <a class="tlt-btn tlt-btn-wa" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Escribinos por WhatsApp</a>
        <span>WhatsApp 099 841 325</span>
      </section>
    </main>
  </div>`;
  return pageShell({ title: author.title, description: author.description, canonical, jsonLd: schemas(author, canonical), body, waMessage });
}

export function renderTraemosHubPage() {
  const canonical = `${BASE}${TRAEMOS_PATH}`;
  const waMessage = buildWhatsAppMessage({
    motive: 'Libro para traer por encargo',
    page: canonical,
    closing: 'Busco un libro que no consigo en Uruguay. Les cuento cuál. Gracias.',
  });
  const cards = TRAEMOS_AUTHORS.map(author => {
    const href = author.ready ? traemosAuthorPath(author) : `/pedir-libro/?q=${encodeURIComponent(author.name)}`;
    return `<li><a class="tlt-hub-card" href="${escapeHtml(href)}">
          <span class="tlt-mono" aria-hidden="true">${escapeHtml(initials(author.name))}</span>
          <strong>${escapeHtml(author.name)}</strong>
          <small>${escapeHtml(author.ready ? `${author.editions.length} ejemplares con foto` : author.note)}</small>
          <em>${author.ready ? 'Ver ejemplares' : 'Pedir por encargo'}</em>
        </a></li>`;
  }).join('\n        ');
  const body = `<nav class="tlt-crumbs" aria-label="Migas de pan"><a href="/">Inicio</a> › Te lo traemos</nav>
  <div class="tlt-layout tlt-layout-hub">
    <main class="tlt-main">
      <header class="tlt-hero">
        <p class="tlt-eyebrow">Te lo traemos</p>
        <h1>Ediciones que en Uruguay cuesta encontrar, traídas para vos</h1>
        <p class="tlt-lead">Buscamos para vos ejemplares de los autores más pedidos: primeras ediciones, tapas duras y colecciones que acá ya no circulan. Elegí un autor, mirá los ejemplares y consultá por el que te guste.</p>
        <div class="tlt-hero-actions">
          <a class="tlt-btn tlt-btn-wa" href="${escapeHtml(whatsappHref(waMessage))}" target="_blank" rel="noopener noreferrer">Pedir un libro por WhatsApp</a>
        </div>
      </header>
      <section class="tlt-card" aria-labelledby="tlt-hub-title">
        <h2 id="tlt-hub-title">Autores que traemos</h2>
        <ul class="tlt-hub">
        ${cards}
        <li><a class="tlt-hub-card" href="${KING_LINK.href}">
          <span class="tlt-mono" aria-hidden="true">SK</span>
          <strong>${KING_LINK.name}</strong>
          <small>${KING_LINK.note}</small>
          <em>Ver ejemplares</em>
        </a></li>
        </ul>
      </section>
      <section class="tlt-card" aria-labelledby="tlt-steps-title">
        <h2 id="tlt-steps-title">Cómo funciona</h2>
        <ol class="tlt-steps">
          ${STEPS.map(([name, text]) => `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(text)}</span></li>`).join('')}
        </ol>
      </section>
    </main>
  </div>`;
  return pageShell({
    title: 'Te lo traemos: ediciones difíciles de conseguir en Uruguay',
    description: 'Ediciones de Onetti, Borges, Cortázar, Benedetti y otros autores que Amado Libros trae por encargo. Mirá los ejemplares y consultá por WhatsApp al 099 841 325.',
    canonical,
    body,
    waMessage,
  });
}

export const TRAEMOS_STYLES = `
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Inter,system-ui,-apple-system,sans-serif;background:#f8f5ef;color:#18120e;line-height:1.6}
    a{color:inherit}
    .tlt-crumbs{max-width:1180px;margin:0 auto;padding:1rem;font-size:.82rem;color:#6b6157}
    .tlt-crumbs a{color:#8f493b;text-decoration:underline;text-underline-offset:.18em}
    .tlt-layout{max-width:1180px;margin:0 auto;padding:0 1rem 3rem;display:grid;gap:1rem}
    .tlt-main{min-width:0;display:grid;gap:1rem;align-content:start}
    .tlt-index{background:#fff;border:1px solid #e2dbd0;border-radius:1rem;padding:1rem 0 1rem 1rem;min-width:0}
    .tlt-index h2{font-family:Georgia,"Times New Roman",serif;font-size:1.05rem;margin-bottom:.6rem;padding-right:1rem}
    .tlt-index ul{list-style:none;display:flex;gap:.5rem;overflow-x:auto;padding:0 1rem .4rem 0;scroll-snap-type:x proximity;-webkit-overflow-scrolling:touch}
    .tlt-index li{flex:0 0 auto;scroll-snap-align:start}
    .tlt-author{display:flex;align-items:center;gap:.55rem;min-height:48px;padding:.4rem .75rem .4rem .4rem;border:1px solid #e2dbd0;border-radius:999px;text-decoration:none;background:#fbf9f5}
    .tlt-author:hover{border-color:#8f493b}
    .tlt-author.is-current{background:#18120e;color:#fff;border-color:#18120e}
    .tlt-mono{display:grid;place-items:center;flex:0 0 auto;width:36px;height:36px;border-radius:50%;background:#efe7db;color:#8f493b;font-family:Georgia,"Times New Roman",serif;font-weight:700;font-size:.82rem;letter-spacing:.02em}
    .is-current .tlt-mono{background:#c9a36a;color:#18120e}
    .tlt-author-text{display:grid;line-height:1.2}
    .tlt-author-text strong{font-size:.86rem;white-space:nowrap}
    .tlt-author-text small{font-size:.72rem;color:#6b6157;white-space:nowrap}
    .is-current .tlt-author-text small{color:#e2dbd0}
    .tlt-index-all{display:none}
    .tlt-hero{background:#18120e;color:#fff;border-radius:1rem;padding:clamp(1.3rem,4vw,2.4rem)}
    .tlt-eyebrow{font-size:.74rem;letter-spacing:.14em;text-transform:uppercase;color:#c9a36a;font-weight:700;margin-bottom:.6rem}
    .tlt-hero h1{font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.7rem,4.6vw,2.6rem);line-height:1.12}
    .tlt-note{color:#c9a36a;font-size:.9rem;margin-top:.5rem}
    .tlt-lead{color:#efe7db;font-size:1.04rem;margin-top:.8rem;max-width:62ch}
    .tlt-hero-actions{display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1.2rem}
    .tlt-btn{display:inline-flex;min-height:48px;align-items:center;justify-content:center;padding:.7rem 1.2rem;border-radius:.7rem;font-weight:800;text-decoration:none;font-size:.95rem}
    .tlt-btn-wa{background:#25d366;color:#0b2e17}
    .tlt-btn-ghost{border:1px solid #6b6157;color:#fff}
    .tlt-facts{list-style:none;display:grid;gap:.5rem;margin-top:1.4rem;padding-top:1.1rem;border-top:1px solid #3a302a;font-size:.86rem;color:#e2dbd0}
    .tlt-facts strong{color:#fff}
    .tlt-card{background:#fff;border:1px solid #e2dbd0;border-radius:1rem;padding:clamp(1.1rem,3vw,1.75rem)}
    .tlt-card h2,.tlt-cta h2{font-family:Georgia,"Times New Roman",serif;font-size:1.35rem;line-height:1.25;margin-bottom:.5rem}
    .tlt-card p+p{margin-top:.7rem}
    .tlt-list{margin-top:.8rem;padding-left:1.2rem;display:grid;gap:.35rem}
    .tlt-eds{list-style:none;margin-top:1rem;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem}
    .tlt-ed{display:flex;flex-direction:column;border:1px solid #e2dbd0;border-radius:.8rem;overflow:hidden;background:#fff;transition:box-shadow .2s,transform .2s}
    .tlt-ed:hover{box-shadow:0 10px 24px rgba(24,18,14,.12);transform:translateY(-2px)}
    .tlt-ed-photo{position:relative;background:#eee7de}
    .tlt-ed-photo img{display:block;width:100%;height:auto;aspect-ratio:3/4;object-fit:cover}
    .tlt-ed-tag{position:absolute;left:.5rem;top:.5rem;background:#18120e;color:#fff;font-size:.68rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:.25rem .5rem;border-radius:.35rem}
    .tlt-ed-body{padding:.7rem;display:flex;flex-direction:column;gap:.2rem;flex:1}
    .tlt-ed h3{font-family:Georgia,"Times New Roman",serif;font-size:.98rem;line-height:1.25}
    .tlt-ed p{font-size:.8rem;color:#6b6157}
    .tlt-ed a{display:inline-flex;justify-content:center;min-height:44px;align-items:center;margin-top:auto;padding:.45rem .6rem;border-radius:.6rem;background:#25d366;color:#0b2e17;text-decoration:none;font-weight:800;font-size:.84rem;text-align:center}
    .tlt-ed p+a{margin-top:.6rem}
    .tlt-steps{list-style:none;counter-reset:paso;display:grid;gap:.8rem;margin-top:.8rem}
    .tlt-steps li{counter-increment:paso;display:grid;grid-template-columns:auto 1fr;column-gap:.8rem;align-items:start}
    .tlt-steps li::before{content:counter(paso);grid-row:span 2;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#18120e;color:#fff;font-weight:800;font-size:.9rem}
    .tlt-steps strong{font-size:1rem}
    .tlt-steps span{color:#50463e;font-size:.92rem}
    .tlt-faq dt{font-weight:800;margin-top:.9rem}
    .tlt-faq dd{color:#3f362f;margin-top:.2rem}
    .tlt-cta{background:#efe7db;border-radius:1rem;padding:clamp(1.3rem,4vw,2rem);display:grid;gap:.6rem;justify-items:start}
    .tlt-cta span{font-size:.86rem;color:#50463e}
    .tlt-hub{list-style:none;margin-top:1rem;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem}
    .tlt-hub-card{display:grid;gap:.25rem;height:100%;padding:1rem;border:1px solid #e2dbd0;border-radius:.8rem;text-decoration:none;background:#fbf9f5;transition:border-color .2s}
    .tlt-hub-card:hover{border-color:#8f493b}
    .tlt-hub-card strong{font-family:Georgia,"Times New Roman",serif;font-size:1.02rem;line-height:1.2;margin-top:.4rem}
    .tlt-hub-card small{color:#6b6157;font-size:.78rem}
    .tlt-hub-card em{font-style:normal;font-weight:800;font-size:.82rem;color:#8f493b;margin-top:.3rem}
    @media(min-width:640px){
      .tlt-eds{grid-template-columns:repeat(3,minmax(0,1fr))}
      .tlt-hub{grid-template-columns:repeat(4,minmax(0,1fr))}
      .tlt-facts{grid-template-columns:repeat(3,1fr)}
      .tlt-steps{grid-template-columns:repeat(2,1fr)}
    }
    @media(min-width:980px){
      .tlt-layout{grid-template-columns:270px minmax(0,1fr);align-items:start;gap:1.25rem}
      .tlt-layout-hub{grid-template-columns:minmax(0,1fr)}
      .tlt-index{position:sticky;top:9.5rem;padding:1.1rem;max-height:calc(100vh - 10.5rem);overflow-y:auto}
      .tlt-index ul{flex-direction:column;gap:.15rem;overflow:visible;padding:0}
      .tlt-author{border:0;border-radius:.6rem;background:transparent;padding:.4rem .5rem}
      .tlt-author:hover{background:#f5f0ea}
      .tlt-author.is-current{background:#18120e}
      .tlt-author-text strong,.tlt-author-text small{white-space:normal}
      .tlt-index-all{display:block;margin-top:.8rem;padding-top:.8rem;border-top:1px solid #e2dbd0;font-size:.84rem;font-weight:700;color:#8f493b}
      .tlt-steps{grid-template-columns:repeat(4,1fr)}
      .tlt-steps li{grid-template-columns:1fr;row-gap:.4rem}
      .tlt-steps li::before{grid-row:auto}
    }
    @media(prefers-reduced-motion:reduce){.tlt-ed{transition:none}.tlt-ed:hover{transform:none}}`;
