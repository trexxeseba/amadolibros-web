// SEO-FICHAS, lote 6 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y los lotes 2, 3, 4 y 5.
// Cada dato sale de una fuente de la editorial que muestra el ISBN exacto:
//   - Desclée De Brouwer: el PDF oficial de la edición (edesclee.com/img/cms/pdfs/<ISBN>.pdf),
//     cuya página de derechos imprime el ISBN, el año y los créditos. Ese PDF no trae páginas
//     ni medidas, por eso no se cargan para Desclée.
//   - Ediciones Paidós: la ficha técnica de la página de la editorial en Planeta de Libros.
//   - Noveduc, Herder y Ediciones Sígueme: la ficha técnica de la página de la editorial.
// El texto es de redacción propia. No contiene precio, stock, imágenes, título comercial
// ni URL comercial. Lo que la fuente no informa no se incluye.

const VERIFIED_AT = '2026-12-04';

function publisher(provider, url, isbn, fields) {
  return Object.freeze({
    type: 'publisher',
    provider,
    url,
    relationship: 'exact_edition',
    isbn,
    verified_at: VERIFIED_AT,
    fields: Object.freeze(fields),
  });
}

function desclee(isbn, fields) {
  return publisher('Desclée De Brouwer', `https://www.edesclee.com/img/cms/pdfs/${isbn}.pdf`, isbn, fields);
}

function ficha({ isbn, listing, editorial, facts, schema, links, provenance }) {
  return Object.freeze({
    schema_version: 1,
    isbn,
    sample_listing_id: listing,
    decision: 'auto_publish',
    verified_at: VERIFIED_AT,
    editorial: Object.freeze({
      ...editorial,
      paragraphs: Object.freeze(editorial.paragraphs),
      highlights: Object.freeze(editorial.highlights),
      links: Object.freeze(links.map(link => Object.freeze(link))),
    }),
    facts: Object.freeze({
      ...facts,
      bibliographic: Object.freeze(facts.bibliographic),
    }),
    schema: Object.freeze({ inLanguage: 'es', ...schema }),
    provenance: Object.freeze(provenance),
  });
}

const LINKS_PSICOLOGIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=psicoterapia', label: 'Explorar psicoterapia' },
];
const LINKS_PSICOANALISIS = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=psicoan%C3%A1lisis', label: 'Explorar psicoanálisis' },
];
const LINKS_INFANCIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=infancia', label: 'Explorar clínica con niñas y niños' },
];
const LINKS_ESPIRITUALIDAD = [
  { href: '/catalogo?q=espiritualidad', label: 'Explorar espiritualidad' },
  { href: '/catalogo?q=teolog%C3%ADa', label: 'Explorar teología' },
];

const FICHA_SIGUEME = ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year'];
const SIGUEME = 'Ediciones Sígueme';
const PAIDOS = 'Ediciones Paidós';

export const BOOK_EDITORIAL_SEO_FICHAS_6 = Object.freeze([
  ficha({
    isbn: '9788433032829',
    listing: 'MLU720478504',
    editorial: {
      eyebrow: 'Espiritualidad y práctica corporal · edición verificada',
      heading: 'Qué propone Orar con el cuerpo, de Paloma San Román y Rafael Redondo',
      paragraphs: [
        'Orar con el cuerpo, con el subtítulo Cuando el cuerpo se hace oración, es una guía para rezar y meditar a través de gestos. Antes de describirlos, dedica un apartado a la actitud de quien practica: el silencio, el lugar, la postura, la atención, la respiración y el desapego.',
        'Después reúne aclaraciones sobre las posturas (de pie, seiza, con las manos, postrado en la tierra, el hara) y una breve descripción de cada gesto, numerados desde el primero, con los brazos extendidos y los puños cerrados. Las ilustraciones son de Paloma San Román. Es la edición de Desclée De Brouwer, Bilbao, 2024.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Paloma San Román y Rafael Redondo, con ilustraciones de la primera.',
        'Apartado sobre silencio, lugar, postura, atención, respiración y desapego.',
        'Aclaraciones sobre posturas como estar de pie, seiza o postrarse en la tierra.',
        'Gestos numerados, cada uno con su descripción.',
        'Edición de Desclée De Brouwer, Bilbao, 2024.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés incorporar el cuerpo a tu oración o a tu meditación, o si acompañás grupos y buscás gestos concretos para proponer. Antes de comprar, compará el ISBN 9788433032829, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Orar con el cuerpo de Paloma San Román y Rafael Redondo, ISBN 9788433032829: Desclée De Brouwer, 2024. Gestos para orar y meditar.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2024' },
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      desclee('9788433032829', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433024831',
    listing: 'MLU672289186',
    editorial: {
      edition_is_reference: true,
      eyebrow: 'Guía para familias · edición de referencia',
      heading: 'Qué ofrece Los trastornos de la alimentación, de Treasure, Smith y Crane',
      paragraphs: [
        'Los trastornos de la alimentación, con el subtítulo Guía práctica para cuidar de un ser querido, es la versión en español de Skills-based learning for caring for a loved one with an eating disorder. The new Maudsley method, de Janet Treasure, Gráinne Smith y Anna Crane. Está pensado para quienes acompañan de cerca a una persona con un trastorno de la alimentación.',
        'Su índice avanza desde el primer paso, que es cambiar el centro de la responsabilidad, hasta el estrés y la resiliencia de quien cuida, la comunicación, las relaciones interpersonales, el control de la infraalimentación, los atracones y el manejo de conductas difíciles. Francisco Campillo Ruiz tradujo la obra al español.',
        'Tomamos como referencia la 3.ª edición de noviembre de 2022. El ejemplar disponible puede corresponder a otra edición o reimpresión.',
      ],
      highlights_heading: 'Características de la obra',
      highlights: [
        'Obra de Janet Treasure, Gráinne Smith y Anna Crane, del método Maudsley.',
        'Catorce capítulos con foco en quien cuida, desde los primeros pasos hasta la revisión.',
        'Capítulos sobre comunicación, relaciones y manejo de conductas difíciles.',
        'Traducción de Francisco Campillo Ruiz del original en inglés de Routledge.',
        'Colección Serendipity de Desclée De Brouwer, n.º 154.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si cuidás a un familiar o a una persona cercana y querés una guía ordenada por temas, o si trabajás con familias y buscás material de apoyo. Si necesitás una edición o impresión específica, consultanos antes de comprar con el ISBN 9788433024831.',
      meta_description: 'Los trastornos de la alimentación, de Treasure, Smith y Crane. Guía para cuidar de un ser querido. Desclée De Brouwer, ISBN 9788433024831.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433024831', ['description', 'author', 'publisher', 'edition', 'publication_year']),
      Object.freeze({
        type: 'commercial_reference', provider: 'Casa del Libro',
        url: 'https://www.casadellibro.com.co/libro-los-trastornos-de-la-alimentacion-guia-practica-para-cuidar-de-u-n-ser-querido/9788433024831/1859628',
        relationship: 'exact_edition', isbn: '9788433024831', verified_at: '2026-12-10',
        fields: Object.freeze(['collection']),
      }),
      Object.freeze({
        type: 'publisher', provider: 'Desclée De Brouwer',
        url: 'https://www.edesclee.com/images/pdfs/desclee_catalogo_humanidades_2025.pdf#page=17',
        relationship: 'exact_edition', isbn: '9788433024831', verified_at: '2026-12-10',
        fields: Object.freeze(['collection', 'author']),
      }),
    ],
  }),
  ficha({
    isbn: '9788433032256',
    listing: 'MLU1535201326',
    editorial: {
      eyebrow: 'Memorias y religión · edición verificada',
      heading: 'Qué cuenta Nada más que la verdad, de Georg Gänswein',
      paragraphs: [
        'Nada más que la verdad, con el subtítulo Mi vida al lado de Benedicto XVI, es el libro de Georg Gänswein escrito con Saverio Gaeta. Gänswein fue secretario del Papa Benedicto XVI y relata en primera persona su vida junto a él. El original italiano se titula Nient’altro che la Verità.',
        'La edición en español de Desclée De Brouwer es de 2023, con prólogo a la edición española y traducción de Fernando Montesinos Pons y Miguel Montes.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Libro de Georg Gänswein con Saverio Gaeta.',
        'Relato en primera persona de su vida al lado de Benedicto XVI.',
        'Incluye prólogo a la edición española.',
        'Traducción de Fernando Montesinos Pons y Miguel Montes del original italiano.',
        'Edición de Desclée De Brouwer, Bilbao, 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la historia reciente de la Iglesia católica o querés conocer, desde dentro, el entorno cotidiano de Benedicto XVI. Antes de comprar, compará el ISBN 9788433032256, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Nada más que la verdad de Georg Gänswein, ISBN 9788433032256: mi vida al lado de Benedicto XVI. Desclée De Brouwer, 2023.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2023' },
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      desclee('9788433032256', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433032423',
    listing: 'MLU719905226',
    editorial: {
      eyebrow: 'Clínica con niñas y niños · edición verificada',
      heading: 'Qué propone Esculpiendo palabras en la arena, de Cristina Cortés Viniegra',
      paragraphs: [
        'Esculpiendo palabras en la arena es un libro ilustrado de Cristina Cortés Viniegra para trabajar la narrativa, las sensaciones, las emociones y las creencias con niñas, niños y sus familias. Sus capítulos recorren los puentes emocionales, la intuición, la seguridad, el miedo y la tristeza, el desarraigo, la resiliencia familiar y la construcción de historias de vida.',
        'La autora agradece al grupo de Consultoras de EMDR niños y adolescentes de la Asociación EMDR España, cuyo trabajo hizo posible el capítulo 9, sobre resiliencia familiar. Las ilustraciones son de Zuzene Seminario. Es la edición de Desclée De Brouwer, Bilbao, 2023.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Cristina Cortés Viniegra, con ilustraciones de Zuzene Seminario.',
        'Doce capítulos, de los puentes emocionales a las historias de vida.',
        'Capítulo dedicado a fomentar la resiliencia familiar.',
        'Trabaja sensaciones, emociones y creencias con apoyo de la narrativa.',
        'Edición de Desclée De Brouwer, Bilbao, 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con niñas, niños o adolescentes desde la psicología o el acompañamiento emocional y buscás recursos narrativos ilustrados. Antes de comprar, compará el ISBN 9788433032423, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Esculpiendo palabras en la arena de Cristina Cortés Viniegra, ISBN 9788433032423: libro ilustrado de Desclée De Brouwer, 2023.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2023' },
    },
    schema: {},
    links: LINKS_INFANCIA,
    provenance: [
      desclee('9788433032423', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788449341281',
    listing: 'MLU633677061',
    editorial: {
      eyebrow: 'Psicoanálisis y terminología · edición verificada',
      heading: 'Qué reúne el Diccionario de psicoanálisis, de Laplanche y Pontalis',
      paragraphs: [
        'El Diccionario de psicoanálisis, bajo la dirección de Daniel Lagache y con Jean Laplanche y Jean-Bertrand Pontalis como autores, es una obra de consulta sobre los conceptos del psicoanálisis. Según la editorial, es una herramienta de trabajo para seguir el desarrollo de la disciplina y para difundir su terminología en el lenguaje común.',
        'Es la edición de Ediciones Paidós, colección Psicología Psiquiatría Psicoterapia, publicada en septiembre de 2023. Según la ficha de la editorial, tiene 592 páginas, presentación rústica con solapas y mide 15,5 × 23,3 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Jean Laplanche y Jean-Bertrand Pontalis, bajo la dirección de Daniel Lagache.',
        'Diccionario de consulta sobre conceptos y terminología psicoanalítica.',
        'Colección Psicología Psiquiatría Psicoterapia, de Paidós.',
        '592 páginas en rústica con solapas, de 15,5 × 23,3 cm.',
        'Edición de septiembre de 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o ejercés psicología o psicoanálisis y querés tener a mano un diccionario para consultar conceptos. Antes de comprar, compará el ISBN 9788449341281, que identifica esta edición de Paidós.',
      meta_description: 'Diccionario de psicoanálisis de Laplanche y Pontalis, ISBN 9788449341281: Paidós, 2023, 592 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Ediciones Paidós',
      pages: 592,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: { format: 'Tapa blanda', collection: 'Psicología Psiquiatría Psicoterapia', publication_year: '2023' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOANALISIS,
    provenance: [
      publisher(PAIDOS, 'https://www.planetadelibros.com/libro-diccionario-de-psicoanalisis/378348', '9788449341281',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788449341885',
    listing: 'MLU670949674',
    editorial: {
      eyebrow: 'Teoría del apego · edición verificada',
      heading: 'Qué estudia La separación, de John Bowlby',
      paragraphs: [
        'La separación, con el subtítulo Ira y ansiedad, es una obra de John Bowlby, referente de la teoría del apego. Según la editorial, reflexiona sobre la importancia para la salud mental de la relación de los niños con sus padres, con foco en el miedo a una separación inminente o imaginada, el temor que provocan las amenazas de separación y la ansiedad que lo acompaña.',
        'Es la edición de Ediciones Paidós, colección Esenciales de Psicología, publicada en enero de 2024. Según la ficha de la editorial, tiene 528 páginas, presentación rústica con solapas y mide 15,5 × 23,3 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de John Bowlby, psiquiatra y psicoanalista, pionero de la teoría del apego.',
        'Trata el miedo a la separación y la ansiedad que lo acompaña.',
        'Colección Esenciales de Psicología, de Paidós.',
        '528 páginas en rústica con solapas, de 15,5 × 23,3 cm.',
        'Edición de enero de 2024.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o ejercés psicología, psiquiatría o trabajo con infancias y querés leer a Bowlby en una edición actual. Antes de comprar, compará el ISBN 9788449341885, que identifica esta edición de Paidós.',
      meta_description: 'La separación de John Bowlby, ISBN 9788449341885: ira y ansiedad. Paidós, Esenciales de Psicología, 2024, 528 páginas.',
    },
    facts: {
      publisher: 'Ediciones Paidós',
      pages: 528,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: { format: 'Tapa blanda', collection: 'Esenciales de Psicología', publication_year: '2024' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOANALISIS,
    provenance: [
      publisher(PAIDOS, 'https://www.planetadelibros.com/libro-la-separacion/387929', '9788449341885',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788449339042',
    listing: 'MLU601622189',
    editorial: {
      eyebrow: 'Psicoanálisis y primera infancia · edición verificada',
      heading: 'Qué reúne Los bebés y sus madres, de Donald W. Winnicott',
      paragraphs: [
        'Los bebés y sus madres reúne reflexiones de Donald W. Winnicott, pediatra y psicoanalista británico, sobre los problemas fundamentales de la primera infancia, la relación de las madres con sus bebés y los procesos psicológicos que se ponen en juego en ese vínculo.',
        'Es la edición de Ediciones Paidós, colección Divulgación, publicada en febrero de 2022 con traductores varios. Según la ficha de la editorial, tiene 144 páginas, presentación rústica con solapas y mide 15,5 × 23,3 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Donald W. Winnicott, pediatra y psicoanalista británico.',
        'Trata la relación entre madres y bebés y los inicios de la vida psíquica.',
        'Colección Divulgación, de Paidós.',
        '144 páginas en rústica con solapas, de 15,5 × 23,3 cm.',
        'Edición de febrero de 2022, con traductores varios.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con bebés y familias desde la psicología, la pediatría o la salud perinatal, o si querés acercarte a Winnicott con un libro breve. Antes de comprar, compará el ISBN 9788449339042, que identifica esta edición de Paidós.',
      meta_description: 'Los bebés y sus madres de Donald W. Winnicott, ISBN 9788449339042: Paidós, colección Divulgación, 2022, 144 páginas.',
    },
    facts: {
      publisher: 'Ediciones Paidós',
      pages: 144,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: { format: 'Tapa blanda', collection: 'Divulgación', publication_year: '2022' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_INFANCIA,
    provenance: [
      publisher(PAIDOS, 'https://www.planetadelibros.com/libro-los-bebes-y-sus-madres/343599', '9788449339042',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789875387911',
    listing: 'MLU479290713',
    editorial: {
      eyebrow: 'Salud, género e infancias · edición verificada',
      heading: 'Qué plantea Niñez, adolescencia y género, dirigido por Débora Tajer',
      paragraphs: [
        'Niñez, adolescencia y género reúne desarrollos sobre infancias y adolescencias que entrelazan género, subjetividad y salud colectiva. Según la editorial, identifica cómo las asimetrías sociales entre los géneros determinan de forma diferente el proceso de salud, enfermedad y cuidado en cada etapa de la vida, y propone un enfoque preventivo y de calidad de vida.',
        'Incorpora además una experiencia de trabajo en un colegio secundario, con el malestar entre los géneros que apareció en situaciones de abuso, denuncias y escraches. Es la edición de Noveduc, de la colección Conjunciones, publicada en noviembre de 2020. Según la ficha de la editorial, tiene 192 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Dirección de Débora Tajer, con capítulos de un equipo de autores.',
        'Articula género, subjetividad y salud colectiva en niñez y adolescencia.',
        'Incluye una experiencia de trabajo en un colegio secundario.',
        'Aporte para incluir la perspectiva de subjetividad en la Educación Sexual Integral.',
        '192 páginas, de 15 × 22 cm. Colección Conjunciones, de Noveduc, noviembre de 2020.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en salud, educación o psicología con niñas, niños y adolescentes, y querés sumar la perspectiva de género a tu práctica. Antes de comprar, compará el ISBN 9789875387911, que identifica esta edición de Noveduc.',
      meta_description: 'Niñez, adolescencia y género, dirigido por Débora Tajer, ISBN 9789875387911: Noveduc, Conjunciones, 2020, 192 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 192,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones', publication_year: '2020' },
    },
    schema: {},
    links: LINKS_INFANCIA,
    provenance: [
      publisher('Noveduc', 'https://www.noveduc.com/l/ninez-adolescencia-y-genero/2321/9789875387911', '9789875387911',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789875385252',
    listing: 'MLU603986736',
    editorial: {
      eyebrow: 'Psicomotricidad y psicoanálisis · edición verificada',
      heading: 'Qué plantea Constitución del sujeto y desarrollo psicomotor, de Esteban Levin',
      paragraphs: [
        'Constitución del sujeto y desarrollo psicomotor de Esteban Levin examina los puntos de encuentro entre la estructura de un sujeto y su desarrollo. Se pregunta, entre otras cosas, cómo un movimiento reflejo se transforma en gesto, cuándo y cómo empieza a hablar un niño, qué lugar ocupan el tiempo y el juego, y qué función cumplen los primeros garabatos.',
        'Distingue el cuerpo como órgano del cuerpo de un sujeto, el cuerpo subjetivado, que es el que el libro busca rescatar. Es la edición de Noveduc, de la colección Conjunciones, publicada en junio de 2017. Según la ficha de la editorial, tiene 240 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Esteban Levin, sobre psicomotricidad y psicoanálisis.',
        'Articula la estructura del sujeto con el desarrollo psicomotor.',
        'Trata el juego, el gesto, el lenguaje y los primeros garabatos.',
        'Distingue el cuerpo como órgano del cuerpo subjetivado.',
        '240 páginas, de 15 × 22 cm. Colección Conjunciones, de Noveduc, junio de 2017.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con niñas y niños desde la psicomotricidad, la psicología o la educación y querés pensar el desarrollo más allá de lo madurativo. Antes de comprar, compará el ISBN 9789875385252, que identifica esta edición de Noveduc.',
      meta_description: 'Constitución del sujeto y desarrollo psicomotor de Esteban Levin, ISBN 9789875385252: Noveduc, Conjunciones, 2017, 240 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 240,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones', publication_year: '2017' },
    },
    schema: {},
    links: LINKS_INFANCIA,
    provenance: [
      publisher('Noveduc', 'https://noveduc.com/l/constitucion-del-sujeto-y-desarrollo-psicomotor/1797/9789875385252', '9789875385252',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788430122530',
    listing: 'MLU653077561',
    editorial: {
      eyebrow: 'Espiritualidad contemplativa · edición verificada',
      heading: 'Qué presenta El camino de la contemplación, de Franz Jalics',
      paragraphs: [
        'En El camino de la contemplación, Franz Jalics presenta el camino contemplativo de un modo sencillo y preciso. Lo aborda desde lo conceptual y, sobre todo, desde la experiencia, con testimonios en primera persona. También reflexiona sobre la relación de la contemplación con la fe, la filosofía, la Sagrada Escritura, la mística, otras formas de oración y la vida activa.',
        'Es la edición de Ediciones Sígueme, de la serie Nueva Alianza, con traducción de José Manuel Lozano-Gotor del original alemán Der kontemplative Weg. Según la ficha de la editorial, tiene 144 páginas, es de tapa rústica y mide 13,5 × 21 cm. Corresponde a la edición de junio de 2025.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Franz Jalics, maestro de oración contemplativa.',
        'Combina explicación conceptual con testimonios en primera persona.',
        'Relaciona la contemplación con la fe, la Escritura, la mística y la vida activa.',
        'Traducción de José Manuel Lozano-Gotor del original alemán.',
        '144 páginas en rústica, de 13,5 × 21 cm. Ediciones Sígueme.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés una introducción clara a la vida contemplativa o si acompañás grupos de oración y meditación. Antes de comprar, compará el ISBN 9788430122530, que identifica esta edición de Sígueme.',
      meta_description: 'El camino de la contemplación de Franz Jalics, ISBN 9788430122530: Ediciones Sígueme, 144 páginas, rústica.',
    },
    facts: {
      publisher: SIGUEME,
      pages: 144,
      dimensions_text: '13,5 × 21 cm',
      bibliographic: { format: 'Tapa blanda', publication_year: '2025' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher(SIGUEME, 'https://www.sigueme.es/libros/el-camino-de-la-contemplacion.html', '9788430122530', FICHA_SIGUEME),
    ],
  }),
  ficha({
    isbn: '9788430122127',
    listing: 'MLU715886988',
    editorial: {
      eyebrow: 'Fe y vida cristiana · edición verificada',
      heading: 'Qué plantea Cambios en la fe, de Franz Jalics',
      paragraphs: [
        'Cambios en la fe parte de una idea: las personas no creemos en Dios siempre de la misma manera, y la fe crece, se estanca, muere o se renueva. En la primera parte, Franz Jalics describe cinco tipos de fe: la del niño, la infantil, la adolescente, la adulta y la madura.',
        'La segunda parte presenta circunstancias de la vida cristiana, como el mal, la evangelización, la política, la oración, la Biblia, la eucaristía, el más allá y la comunión de los santos, y cómo se manifiesta Dios en cada una. Es la edición de Ediciones Sígueme, serie Nueva Alianza, de junio de 2024. Según la ficha de la editorial, tiene 160 páginas, es de tapa rústica y mide 13,5 × 21 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Franz Jalics sobre la evolución de la fe.',
        'Describe cinco tipos de fe, de la del niño a la madura.',
        'Recorre mal, política, oración, Biblia, eucaristía y comunión de los santos.',
        'Serie Nueva Alianza, de Ediciones Sígueme.',
        '160 páginas en rústica, de 13,5 × 21 cm. Edición de junio de 2024.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés pensar tu propio recorrido de fe o acompañás a otras personas en su camino espiritual. Antes de comprar, compará el ISBN 9788430122127, que identifica esta edición de Sígueme.',
      meta_description: 'Cambios en la fe de Franz Jalics, ISBN 9788430122127: cinco tipos de fe y vida cristiana. Ediciones Sígueme, 2024, 160 páginas.',
    },
    facts: {
      publisher: SIGUEME,
      pages: 160,
      dimensions_text: '13,5 × 21 cm',
      bibliographic: { format: 'Tapa blanda', publication_year: '2024' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher(SIGUEME, 'https://www.sigueme.es/libros/cambios-en-la-fe.html', '9788430122127', FICHA_SIGUEME),
    ],
  }),
  ficha({
    isbn: '9788430121397',
    listing: 'MLU650089440',
    editorial: {
      eyebrow: 'Oración cristiana · edición verificada',
      heading: 'Qué ofrece el Manual de oración, de Franz Jalics',
      paragraphs: [
        'El Manual de oración de Franz Jalics ofrece, de forma amena y didáctica, las distintas formas que la tradición cristiana sugiere para relacionarse con Dios. Parte de la recitación de plegarias y la lectura de la Biblia, y pasa por el coloquio, la relajación, el recogimiento, el discernimiento y la oración en común.',
        'Es la edición de Ediciones Sígueme, serie Nueva Alianza. Según la ficha de la editorial, es la segunda edición, de junio de 2025 (la primera es de octubre de 2022), tiene 160 páginas, es de tapa rústica y mide 13,5 × 21 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Franz Jalics, con enfoque didáctico.',
        'Recorre plegaria, lectura bíblica, coloquio y relajación.',
        'Incluye recogimiento, discernimiento y oración en común.',
        'Serie Nueva Alianza, de Ediciones Sígueme.',
        '160 páginas en rústica, de 13,5 × 21 cm. Segunda edición, 2025.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés ordenar tu práctica de oración, o si coordinás grupos y necesitás un panorama de formas de rezar. Antes de comprar, compará el ISBN 9788430121397, que identifica esta edición de Sígueme.',
      meta_description: 'Manual de oración de Franz Jalics, ISBN 9788430121397: formas de oración cristiana. Ediciones Sígueme, 2ª edición, 160 páginas.',
    },
    facts: {
      publisher: SIGUEME,
      pages: 160,
      dimensions_text: '13,5 × 21 cm',
      bibliographic: { format: 'Tapa blanda', edition: '2ª edición', publication_year: '2025' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher(SIGUEME, 'https://www.sigueme.es/libros/manual-de-oracion.html', '9788430121397', [...FICHA_SIGUEME, 'edition']),
    ],
  }),
  ficha({
    isbn: '9788430120970',
    listing: 'MLU613660287',
    editorial: {
      eyebrow: 'Diálogo y vida espiritual · edición verificada',
      heading: 'Qué propone Escuchar para ser, de Franz Jalics',
      paragraphs: [
        'Escuchar para ser, con el subtítulo Dimensión contemplativa, parte de un problema básico de la acción pastoral: sin disposición al diálogo no es posible transmitir la fe. Según la editorial, es la escucha desinteresada, con respeto y apertura al otro, la que permite a las personas ganar claridad sobre sí mismas y sobre su mundo interior.',
        'Reúne reglas básicas de la escucha, del diálogo y de la vida de grupo, con ejemplos y anécdotas pensados como guía práctica para conversar sobre la vida espiritual. Es la edición de Ediciones Sígueme, serie Nueva Alianza, con original alemán Miteinander im Glauben. Según la ficha de la editorial, tiene 208 páginas, es de tapa rústica y mide 13,5 × 21 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Franz Jalics sobre escucha, diálogo y vida de grupo.',
        'Con ejemplos y anécdotas para conversar sobre la vida espiritual.',
        'Parte de la acción pastoral y la transmisión de la fe.',
        'Original alemán Miteinander im Glauben, serie Nueva Alianza.',
        '208 páginas en rústica, de 13,5 × 21 cm. Ediciones Sígueme.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si acompañás grupos, comunidades o personas en procesos espirituales y querés mejorar tu manera de escuchar. Antes de comprar, compará el ISBN 9788430120970, que identifica esta edición de Sígueme.',
      meta_description: 'Escuchar para ser de Franz Jalics, ISBN 9788430120970: escucha, diálogo y vida espiritual. Ediciones Sígueme, 208 páginas.',
    },
    facts: {
      publisher: SIGUEME,
      pages: 208,
      dimensions_text: '13,5 × 21 cm',
      bibliographic: { format: 'Tapa blanda' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher(SIGUEME, 'https://www.sigueme.es/libros/escuchar-para-ser.html', '9788430120970',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format']),
    ],
  }),
  ficha({
    isbn: '9788430121571',
    listing: 'MLU682741308',
    editorial: {
      eyebrow: 'Vida cristiana y experiencia de Dios · edición verificada',
      heading: 'Qué plantea Encontrarse con Dios, de Franz Jalics',
      paragraphs: [
        'Encontrarse con Dios es una obra temprana de Franz Jalics, extraordinario maestro de oración según la editorial. En ella ya aparecen las convicciones espirituales que lo acompañaron toda su vida: que todo lo humano, si es auténtico, es también de algún modo divino, y que lo que llamamos divino ayuda al ser humano a ser plenamente él mismo.',
        'La propuesta parte de que lo que se dice sobre Dios debe nacer de la vida y volver a ella. Es la edición de Ediciones Sígueme, serie Nueva Alianza, de mayo de 2023. Según la ficha de la editorial, tiene 160 páginas, es de tapa rústica y mide 13,5 × 21 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra temprana de Franz Jalics, maestro de oración.',
        'Une lo humano y lo divino como eje de la vida espiritual.',
        'Propone que el discurso sobre Dios nazca de la vida y vuelva a ella.',
        'Serie Nueva Alianza, de Ediciones Sígueme.',
        '160 páginas en rústica, de 13,5 × 21 cm. Edición de mayo de 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si buscás una lectura espiritual que vincule la fe con la vida cotidiana, o si ya conocés a Jalics y querés leer uno de sus primeros libros. Antes de comprar, compará el ISBN 9788430121571, que identifica esta edición de Sígueme.',
      meta_description: 'Encontrarse con Dios de Franz Jalics, ISBN 9788430121571: lo humano y lo divino. Ediciones Sígueme, 2023, 160 páginas.',
    },
    facts: {
      publisher: SIGUEME,
      pages: 160,
      dimensions_text: '13,5 × 21 cm',
      bibliographic: { format: 'Tapa blanda', publication_year: '2023' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher(SIGUEME, 'https://www.sigueme.es/libros/encontrarse-con-dios.html', '9788430121571', FICHA_SIGUEME),
    ],
  }),
  ficha({
    isbn: '9788425443299',
    listing: 'MLU1285131886',
    editorial: {
      eyebrow: 'Filosofía religiosa · edición verificada',
      heading: 'Qué pregunta ¿Quién es el hombre?, de Abraham J. Heschel',
      paragraphs: [
        'Uno de los rabinos más influyentes de su tiempo aborda en ¿Quién es el hombre? una cuestión central de la filosofía y la religión: la naturaleza y el papel del ser humano. El libro recoge tres lecturas que Abraham J. Heschel dictó en las Raymond Fred West Memorial Lectures, en la Universidad de Stanford, en mayo de 1963, y se pregunta qué quiere decir ser humano y qué argumentos justifican la afirmación de que alguien lo es.',
        'El original en inglés se titula Who Is Man?. Es la edición de Herder, de la colección Fenomenología, con traducción de Leah Abdala y Daniel Stern, publicada en abril de 2021. Según la ficha de la editorial, tiene 202 páginas, es de tapa blanda y mide 14,1 × 21,6 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Abraham J. Heschel, rabino de gran influencia en su tiempo.',
        'Reúne tres lecturas dictadas en Stanford en 1963.',
        'Indaga qué significa ser humano.',
        'Traducción de Leah Abdala y Daniel Stern del original Who Is Man?.',
        '202 páginas en tapa blanda, de 14,1 × 21,6 cm. Herder, abril de 2021.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la antropología filosófica, la teología o el pensamiento judío del siglo XX, o si querés un ensayo breve sobre qué es una vida humana plena. Antes de comprar, compará el ISBN 9788425443299, que identifica esta edición de Herder.',
      meta_description: 'Quién es el hombre de Abraham J. Heschel, ISBN 9788425443299: Herder, 2021, 202 páginas, tapa blanda.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 202,
      dimensions_text: '14,1 × 21,6 cm',
      bibliographic: { format: 'Tapa blanda', collection: 'Fenomenología', publication_year: '2021' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher('Herder Editorial', 'https://herdereditorial.com/quien-es-el-hombre-9788425443299', '9788425443299',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
]);
