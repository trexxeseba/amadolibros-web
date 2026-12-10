// SEO-FICHAS, lote 9 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y los lotes anteriores.
// Cada dato sale de una fuente de la editorial que muestra el ISBN exacto:
//   - Desclée De Brouwer: el PDF oficial de la edición (edesclee.com/img/cms/pdfs/<ISBN>.pdf)
//     para los libros de psicoterapia y espiritualidad, y la ficha de producto de la web de la
//     editorial para la Biblia de Jerusalén. Los PDF traen portada, índice y capítulos pero no
//     página de derechos: por eso el año se carga solo cuando la portada lo imprime.
//   - Editorial Verbo Divino: la ficha técnica de su página (verbodivino.es) y, para La Biblia
//     versión España, su catálogo oficial de Biblias, donde figura el ISBN exacto.
//   - PPC Editorial y Paidós (ficha de Planeta de Libros): la ficha técnica de la página de la
//     editorial.
// El texto es de redacción propia. No contiene precio, stock, imágenes, título comercial
// ni URL comercial. Lo que la fuente no informa no se incluye.

const VERIFIED_AT = '2026-12-07';

function desclee(isbn, fields) {
  return Object.freeze({
    type: 'publisher',
    provider: 'Desclée De Brouwer',
    url: `https://www.edesclee.com/img/cms/pdfs/${isbn}.pdf`,
    relationship: 'exact_edition',
    isbn,
    verified_at: VERIFIED_AT,
    fields: Object.freeze(fields),
  });
}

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
      bibliographic: Object.freeze(facts.bibliographic || {}),
    }),
    schema: Object.freeze({ inLanguage: 'es', ...schema }),
    provenance: Object.freeze(provenance),
  });
}

const LINKS_PSICOLOGIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=psicoterapia', label: 'Explorar psicoterapia' },
];
const LINKS_MINDFULNESS = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=mindfulness', label: 'Explorar mindfulness' },
];
const LINKS_ESPIRITUALIDAD = [
  { href: '/catalogo?q=espiritualidad', label: 'Ver más libros de espiritualidad' },
  { href: '/catalogo?q=oraci%C3%B3n', label: 'Explorar libros de oración' },
];
const LINKS_BIBLIAS = [
  { href: '/libros/biblias', label: 'Ver más Biblias disponibles' },
  { href: '/catalogo?categoria=religion-espiritualidad&subcategoria=biblia', label: 'Comparar otras ediciones' },
];
const LINKS_BIBLIAS_INFANTILES = [
  { href: '/libros/biblias', label: 'Ver más Biblias disponibles' },
  { href: '/catalogo?q=biblia%20primera%20comuni%C3%B3n', label: 'Explorar Biblias de Primera Comunión' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_9 = Object.freeze([
  ficha({
    isbn: '9788433023551',
    listing: 'MLU697809225',
    editorial: {
      eyebrow: 'Psicoterapia y constelaciones familiares · edición verificada',
      heading: 'Qué propone Muñecos, metáforas y soluciones, de María Colodrón',
      paragraphs: [
        'Muñecos, metáforas y soluciones, con el subtítulo Constelaciones familiares en sesión individual y otros usos terapéuticos, está pensado para quienes acompañan procesos en consulta. La primera parte explica cómo usar muñecos como herramienta de trabajo: las reglas básicas, desde quién propone y quién coloca las figuras hasta por qué conviene no interpretar ni discutir con el cliente, y técnicas conocidas como la escultura familiar, la rejilla de Kelly, la silla vacía, la reestructuración cognitiva y las técnicas narrativas.',
        'Después presenta usos de los muñecos para evaluar, metaforizar y movilizar emociones, y un capítulo dedicado a niñas, niños y adolescentes. La segunda parte lleva las constelaciones familiares a la sesión individual con muñecos, anclajes, visualizaciones y frases sanadoras, y repasa los órdenes del amor y los de la ayuda. A lo largo del libro suma casos-ejemplo y cierra con una bibliografía recomendada. Es una edición de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de María Colodrón, de Desclée De Brouwer.',
        'Primera parte sobre el uso de muñecos y sus reglas básicas de trabajo.',
        'Incluye escultura familiar, rejilla de Kelly, silla vacía y técnicas narrativas.',
        'Dedica un capítulo a la aplicación con niñas, niños y adolescentes.',
        'Segunda parte con constelaciones familiares en sesión individual, con casos-ejemplo.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicoterapia o acompañamiento y querés incorporar muñecos, metáforas y constelaciones familiares a la sesión individual. Antes de comprar, compará el ISBN 9788433023551, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Muñecos, metáforas y soluciones, de María Colodrón, ISBN 9788433023551: Desclée De Brouwer. Constelaciones familiares en sesión individual.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433023551', ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9788433020185',
    listing: 'MLU682432764',
    editorial: {
      edition_is_reference: true,
      eyebrow: 'Espiritualidad y oración contemplativa · edición de referencia',
      heading: 'Qué recorre Invitación a amar, de Thomas Keating',
      paragraphs: [
        'Invitación a amar, con el subtítulo Camino a la contemplación cristiana, presenta el camino espiritual cristiano como un proceso que dura toda la vida. Nace de la experiencia de Contemplative Outreach, una red de comunidades que busca recuperar la dimensión contemplativa del Evangelio, y la desarrolla en veintidós capítulos.',
        'Los primeros capítulos se detienen en los programas emotivos, el falso yo, las emociones que afligen y la condición humana. Luego recorre la noche de los sentidos y la noche del espíritu con la figura de San Antonio como paradigma, las etapas de la oración contemplativa, la unión transformadora y las bienaventuranzas, y termina con la contemplación en la acción y la espiritualidad en la vida cotidiana. Incluye conclusión, glosario de términos y bibliografía.',
        'Tomamos como referencia la 2.ª edición publicada en Bilbao en 2006, de 212 páginas. El ejemplar disponible puede corresponder a otra edición o reimpresión.',
      ],
      highlights_heading: 'Características de la obra',
      highlights: [
        'Obra de Thomas Keating publicada por Desclée De Brouwer.',
        'Veintidós capítulos sobre el camino de la contemplación cristiana.',
        'Recorre la noche de los sentidos, la noche del espíritu y la unión transformadora.',
        'Dedica capítulos a las bienaventuranzas y a la esencia de la oración contemplativa.',
        'Incluye conclusión, glosario de términos y bibliografía.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la oración contemplativa y buscás una guía que acompañe el camino espiritual cristiano en la vida cotidiana. Si necesitás una edición o impresión específica, consultanos antes de comprar con el ISBN 9788433020185.',
      meta_description: 'Invitación a amar. Camino a la contemplación cristiana, de Thomas Keating. Desclée De Brouwer, ISBN 9788433020185.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      desclee('9788433020185', ['description', 'author', 'publisher', 'edition', 'publication_year']),
      Object.freeze({
        type: 'publisher', provider: 'Desclée De Brouwer',
        url: 'https://www.edesclee.com/images/pdfs/desclee_catalogo_religion_2025.pdf#page=28',
        relationship: 'exact_edition', isbn: '9788433020185', verified_at: '2026-12-10',
        fields: Object.freeze(['edition', 'pages']),
      }),
      Object.freeze({
        type: 'commercial_reference', provider: 'Casa del Libro',
        url: 'https://www.casadellibro.com/libro-invitacion-a-amar-camino-a-la-contemplacion/9788433020185/1070853',
        relationship: 'exact_edition', isbn: '9788433020185', verified_at: '2026-12-10',
        fields: Object.freeze(['publication_year', 'pages']),
      }),
    ],
  }),
  ficha({
    isbn: '9788433026088',
    listing: 'MLU646539239',
    editorial: {
      eyebrow: 'Oración y espiritualidad · edición verificada',
      heading: 'Qué muestra Los gestos de la oración, de Anselm Grün y Michael Reepen',
      paragraphs: [
        'Los gestos de la oración parte de una idea sencilla: el cuerpo también reza. La primera parte explica la fuerza sanante de los gestos, la relación entre el ser humano y su cuerpo y el efecto que tienen al orar. La segunda describe uno por uno los gestos de la oración: estar en pie, orar con las manos, inclinarse, arrodillarse y postrarse, estar sentado y caminar.',
        'En el apartado de las manos reúne los brazos extendidos y las manos alzadas, las manos juntas, entrelazadas o cruzadas sobre el pecho, la imposición de manos, los golpes de pecho y la señal de la cruz. La tercera parte muestra cómo los gestos ayudan a comprender los textos bíblicos. Es la edición de Desclée De Brouwer, impresa en Bilbao en 2012.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Anselm Grün y Michael Reepen, edición de Desclée De Brouwer, Bilbao 2012.',
        'Explica el efecto sanador de los gestos al orar.',
        'Describe gestos de pie, con las manos, de inclinación y de sentado, y el caminar.',
        'Incluye la señal de la cruz y la imposición de manos.',
        'Cierra con un capítulo sobre cómo los gestos ayudan a comprender los textos bíblicos.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés incorporar el cuerpo a tu oración o acompañás a otras personas en grupos de oración o catequesis. Antes de comprar, compará el ISBN 9788433026088, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Los gestos de la oración, de Anselm Grün y Michael Reepen, ISBN 9788433026088: Desclée De Brouwer, 2012. El cuerpo en la oración.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2012' },
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      desclee('9788433026088', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433030498',
    listing: 'MLU673178500',
    editorial: {
      eyebrow: 'Biblia de estudio · edición verificada',
      heading: 'Qué ofrece la Biblia de Jerusalén manual, 5.ª edición, con funda y cierre de cremallera',
      paragraphs: [
        'Es la edición manual de la 5.ª edición en castellano de la Biblia de Jerusalén, de Desclée De Brouwer, con la autoría de la Escuela Bíblica y Arqueológica de Jerusalén. La editorial indica que la revisión se terminó en 2018 y la presenta como una traducción fiel al sentido de los textos originales, apoyada en estudios lingüísticos, teológicos, históricos y arqueológicos.',
        'Mantiene su carácter de Biblia de estudio, con introducciones y notas, y suma un diseño renovado con tipografía más clara y un contenido más compacto. Para ubicarse rápido trae un índice con 17 uñeros y una cinta de lectura, y ocho páginas de mapas a color. Tiene 2.058 páginas en formato de 16 × 21 cm, en rústica cosida con una funda protectora de cierre de cremallera.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '5.ª edición manual de la Biblia de Jerusalén, de Desclée De Brouwer.',
        '2.058 páginas en formato de 16 × 21 cm.',
        'Rústica cosida con funda protectora de cierre de cremallera.',
        'Introducciones y notas, 17 uñeros y cinta de lectura.',
        'Ocho páginas de mapas a color.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés una Biblia de estudio con notas en un formato manual que se pueda llevar. Antes de comprar, compará el ISBN 9788433030498, que identifica la variante con funda y cierre de cremallera.',
      meta_description: 'Biblia de Jerusalén manual 5.ª edición con funda y cierre de cremallera, ISBN 9788433030498: Desclée, 2.058 páginas, 16 × 21 cm, mapas a color.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      pages: 2058,
      dimensions_text: '16 × 21 cm',
      bibliographic: {
        edition: '5.ª edición',
        format: 'Rústica cosida con funda de cierre de cremallera',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Desclée De Brouwer', 'https://www.edesclee.com/edicion-manual/2305-biblia-de-jerusalen-manual-5-edicion-cremallera.html', '9788433030498',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'edition', 'format', 'language']),
    ],
  }),
  ficha({
    isbn: '9788490732502',
    listing: 'MLU680721042',
    editorial: {
      eyebrow: 'Evangelios en formato de bolsillo · edición verificada',
      heading: 'Qué ofrecen los Santos Evangelios, Palabra de Vida, versión España',
      paragraphs: [
        'Santos Evangelios, de la colección La Biblia. Palabra de Vida, es una edición de bolsillo de Editorial Verbo Divino pensada para llevar siempre encima y leer un pasaje cada día. Esta es la versión para España, con el texto de la Biblia Traducción Interconfesional, hecha a partir de las lenguas originales hebrea, aramea y griega.',
        'Tiene un formato pequeño con buena legibilidad, una tabla para ubicar los grandes relatos de los evangelios y una lámina ilustrada de apertura con citas del papa Francisco que invitan a la lectura de la Biblia. La edición tiene 400 páginas de 8 × 12 cm, en tapa blanda cosida con cubierta plastificada gofrada.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Texto de la Biblia Traducción Interconfesional, versión España.',
        '400 páginas en formato de bolsillo de 8 × 12 cm.',
        'Tapa blanda cosida, con cubierta plastificada gofrada.',
        'Tabla para situar los grandes relatos de los evangelios.',
        '2.ª edición de la colección La Biblia. Palabra de Vida.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés un Evangelio pequeño para llevar en la mochila o el bolsillo, en la versión España. Antes de comprar, compará el ISBN 9788490732502 y la versión con la edición que necesitás.',
      meta_description: 'Santos Evangelios, Palabra de Vida, versión España, ISBN 9788490732502: Verbo Divino, 400 páginas, formato de bolsillo de 8 × 12 cm.',
    },
    facts: {
      publisher: 'Editorial Verbo Divino',
      pages: 400,
      dimensions_text: '8 × 12 cm',
      bibliographic: {
        edition: '2.ª edición',
        format: 'Tapa blanda cosida',
        collection: 'La Biblia. Palabra de Vida',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/libro/4637/santos-evangelios-edicion-pastoral-version-espa%C3%B1a', '9788490732502',
        ['description', 'publisher', 'pages', 'dimensions', 'edition', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788490730072',
    listing: 'MLU912880248',
    editorial: {
      eyebrow: 'Biblia para Primera Comunión · edición verificada',
      heading: 'Qué contiene Mi Biblia, Palabra de Vida, edición de Primera Comunión',
      paragraphs: [
        'Mi Biblia (Palabra de Vida) es una edición de regalo para Primera Comunión de Editorial Verbo Divino, en formato de bolsillo y cartoné símil piel blanco. Es una Biblia completa, con traducción interconfesional hecha a partir de las lenguas originales hebrea, aramea y griega.',
        'Incluye introducciones a cada libro, un vocabulario bíblico, mapas a todo color de Palestina en tiempos del Antiguo y del Nuevo Testamento, un apéndice con instrucciones para la lectio divina y lecturas del leccionario para domingos y festividades importantes. Sus encartes con 60 ilustraciones a todo color recorren la historia de la salvación para que los más pequeños se familiaricen con los libros de la Biblia. Tiene 1.600 páginas de 10 × 15 cm, en tapa dura cosida con cinta de registro.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Biblia completa en la versión Hispanoamérica de la colección Palabra de Vida.',
        '1.600 páginas en formato de bolsillo de 10 × 15 cm.',
        'Tapa dura cosida, vinilo blanco estampado en oro, con cinta de registro.',
        'Introducciones a cada libro, vocabulario bíblico y mapas a todo color.',
        '60 ilustraciones a todo color en encartes.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás una Biblia completa para regalar en una Primera Comunión, y no una Biblia infantil resumida. Antes de comprar, compará el ISBN 9788490730072 y la encuadernación con la edición que necesitás.',
      meta_description: 'Mi Biblia, Palabra de Vida, Primera Comunión, ISBN 9788490730072: Verbo Divino, 1.600 páginas, bolsillo cartoné de 10 × 15 cm, con 60 ilustraciones.',
    },
    facts: {
      publisher: 'Editorial Verbo Divino',
      pages: 1600,
      dimensions_text: '10 × 15 cm',
      bibliographic: {
        edition: '1.ª edición (reimpresión 12)',
        format: 'Tapa dura cosida',
        collection: 'La Biblia. Palabra de Vida',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS_INFANTILES,
    provenance: [
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/Libro/4013/mi-biblia-palabra-de-vida', '9788490730072',
        ['description', 'publisher', 'pages', 'dimensions', 'edition', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788490732632',
    listing: 'MLU629105764',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué contiene La Biblia, versión España, de Editorial Verbo Divino',
      paragraphs: [
        'Es La Biblia completa, en la versión España de Editorial Verbo Divino, con el texto de la traducción interconfesional hecha a partir de las lenguas originales hebrea, aramea y griega. El catálogo de la editorial la describe con un formato muy manejable, un texto de alta legibilidad y un precio pensado para que resulte accesible.',
        'Trae un vocabulario bíblico completo, mapas a todo color de Palestina en tiempos del Antiguo y del Nuevo Testamento y un apéndice con instrucciones para la lectio divina. Suma lecturas del leccionario para domingos y festividades importantes. Tiene 1.488 páginas en formato de 15 × 21 cm, con cubierta rústica gofrada y uñeros impresos.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Biblia completa, versión España, de Editorial Verbo Divino.',
        '1.488 páginas en formato de 15 × 21 cm.',
        'Cubierta rústica gofrada, con uñeros impresos.',
        'Vocabulario bíblico y mapas a todo color.',
        'Apéndice para la lectio divina y lecturas del leccionario.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés una Biblia completa, de uso personal o de grupo, en la versión España y en rústica. Antes de comprar, compará el ISBN 9788490732632 y el formato con la edición que necesitás.',
      meta_description: 'La Biblia, versión España, ISBN 9788490732632: Editorial Verbo Divino, 1.488 páginas, rústica de 15 × 21 cm, con vocabulario bíblico y mapas a color.',
    },
    facts: {
      publisher: 'Editorial Verbo Divino',
      pages: 1488,
      dimensions_text: '15 × 21 cm',
      bibliographic: {
        format: 'Rústica gofrada',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/web/Folletos/2025/CATALOGO_EVD_Biblias.pdf', '9788490732632',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'language']),
    ],
  }),
  ficha({
    isbn: '9788481692167',
    listing: 'MLU1034177554',
    editorial: {
      eyebrow: 'Evangelio de Lucas y catequesis · edición verificada',
      heading: 'Qué recorre Lucas, evangelista de la ternura de Dios, de Francesc Ramis Darder',
      paragraphs: [
        'Lucas, evangelista de la ternura de Dios, con el subtítulo Diez catequesis para descubrir al Dios de la misericordia, recorre el evangelio de Lucas para mostrar su retrato de la misericordia de Dios y animar al seguimiento de Jesús. Nació de grupos de comunidades cristianas que se reunían a leer la Palabra.',
        'Empieza con una introducción general sobre qué es un evangelio, quién fue Lucas, su comunidad, la estructura de su obra y su imagen de Jesús. Después trabaja nueve pasajes: el hijo pródigo, Zaqueo, los diez leprosos, el buen samaritano, Emaús, el fariseo y el publicano, el buen ladrón, Nazaret y María. Cada capítulo propone situar el episodio, leer y analizar el texto y seguir con trabajo en grupo, reflexión personal y lectio divina. Pertenece a la colección Palabra y Vida de Editorial Verbo Divino.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Francesc Ramis Darder, de la colección Palabra y Vida de Verbo Divino.',
        'Diez catequesis a partir del evangelio de Lucas.',
        'Introducción sobre Lucas, su comunidad y su imagen de Jesús.',
        'Nueve pasajes, del hijo pródigo a María.',
        'Cada capítulo incluye trabajo en grupo, reflexión personal y lectio divina.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si coordinás un grupo bíblico, una catequesis o una parroquia, o si querés un estudio sencillo del tercer evangelio para la oración personal. Antes de comprar, compará el ISBN 9788481692167, que identifica esta edición de Editorial Verbo Divino.',
      meta_description: 'Lucas, evangelista de la ternura de Dios, de Francesc Ramis Darder, ISBN 9788481692167: Verbo Divino, colección Palabra y Vida. Diez catequesis.',
    },
    facts: {
      publisher: 'Editorial Verbo Divino',
      bibliographic: {
        collection: 'Palabra y Vida',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/hojear/279/lucas,-evangelista-de-la-ternura-de-dios.pdf', '9788481692167',
        ['description', 'author', 'publisher', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788428827935',
    listing: 'MLU644976277',
    editorial: {
      eyebrow: 'Espiritualidad y meditación · edición verificada',
      heading: 'Qué propone Jesús, maestro de meditación, de Franz Jalics',
      paragraphs: [
        'Jesús, maestro de meditación, con el subtítulo El acompañamiento espiritual en el evangelio, muestra cómo Jesús acompañó espiritualmente a las personas, como un camino por etapas hacia el Padre. Parte de los diez mandamientos como primer tramo, al que siguen tres etapas más, y se organiza en cuatro partes: la espiritualidad de la armonía, la de la misión, la del silencio y la del ser.',
        'La progresión va de la oración vocal a la meditación de la Escritura y al diálogo con Cristo, hasta llegar a la contemplación, con un lenguaje sencillo. Cada etapa se presenta como una profundización de la anterior y no como una ruptura. Es una edición de PPC Editorial, de la colección Sauce, con 208 páginas en tapa blanda.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Franz Jalics, de PPC Editorial, colección Sauce.',
        '208 páginas en tapa blanda.',
        'Cuatro partes: armonía, misión, silencio y ser.',
        'Recorre la oración vocal, la meditación, el diálogo con Cristo y la contemplación.',
        'Cada etapa se presenta como una profundización de la anterior.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si acompañás a otras personas en su camino espiritual o querés ordenar tu propio camino de oración. Antes de comprar, compará el ISBN 9788428827935, que identifica esta edición de PPC Editorial.',
      meta_description: 'Jesús, maestro de meditación, de Franz Jalics, ISBN 9788428827935: PPC Editorial, colección Sauce, 208 páginas. El acompañamiento espiritual.',
    },
    facts: {
      publisher: 'PPC Editorial',
      pages: 208,
      bibliographic: {
        format: 'Tapa blanda',
        collection: 'Sauce',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      publisher('PPC Editorial', 'https://www.ppc-editorial.com/libro/jesus-maestro-de-meditacion', '9788428827935',
        ['description', 'author', 'publisher', 'pages', 'format', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788428828659',
    listing: 'MLU800711434',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué ofrece la Biblia Manual, rústica, Buen Pastor, de La Casa de la Biblia',
      paragraphs: [
        'La Biblia Manual Buen Pastor, de La Casa de la Biblia, es una edición de PPC Editorial pensada para que el texto bíblico llegue a todos. La editorial la dirige a sacerdotes, catequistas, agentes de pastoral, docentes y público cristiano en general, y la presenta como una edición cuidada con un precio accesible.',
        'Esta presentación sigue la idea del papa Francisco de que la evangelización requiere familiaridad con la Palabra de Dios. Tiene 1.240 páginas y encuadernación rústica en tapa blanda, y su publicación figura en septiembre de 2015.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Biblia completa de La Casa de la Biblia, edición manual Buen Pastor.',
        '1.240 páginas en tapa blanda.',
        'Edición de PPC Editorial publicada en 2015.',
        'Pensada para catequistas, agentes de pastoral, docentes y lectores en general.',
        'Edición rústica de precio accesible, según la editorial.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés una Biblia completa y manejable para catequesis, grupos o lectura personal. Antes de comprar, compará el ISBN 9788428828659 y la encuadernación con la edición que necesitás.',
      meta_description: 'Biblia Manual rústica Buen Pastor, La Casa de la Biblia, ISBN 9788428828659: PPC Editorial, 2015, 1.240 páginas en tapa blanda.',
    },
    facts: {
      publisher: 'PPC Editorial',
      pages: 1240,
      bibliographic: {
        publication_year: '2015',
        format: 'Tapa blanda',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('PPC Editorial', 'https://www.ppc-editorial.com/libro/biblia-manual-rustica-buen-pastor', '9788428828659',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'format']),
    ],
  }),
  ficha({
    isbn: '9788449338977',
    listing: 'MLU702539006',
    editorial: {
      eyebrow: 'Mindfulness y atención plena · edición verificada',
      heading: 'Qué propone Mindfulness en la vida cotidiana, de Jon Kabat-Zinn',
      paragraphs: [
        'Mindfulness en la vida cotidiana, con el subtítulo Donde quiera que vayas, ahí estás, es una guía para llevar la atención plena a la rutina de todos los días. Parte de la idea de que la mente tiende a funcionar en piloto automático y nos aleja del momento presente, y propone entrenar la atención para vivir con más presencia.',
        'La editorial lo presenta como un clásico de la meditación, reeditado, con un enfoque universal y práctico, útil tanto para quien empieza a meditar como para quien ya practica. Es una edición de Ediciones Paidós de la colección Divulgación, publicada en enero de 2022, con traducción de Meritxell Prat Castellà. Tiene 320 páginas de 15,5 × 23,3 cm, en rústica con solapas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Jon Kabat-Zinn, traducción de Meritxell Prat Castellà.',
        '320 páginas en formato de 15,5 × 23,3 cm.',
        'Rústica con solapas, colección Divulgación de Paidós.',
        'Publicada en enero de 2022.',
        'Propone llevar la atención plena a la vida cotidiana.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés empezar con mindfulness o profundizar una práctica que ya tenés, con una guía pensada para el día a día. Antes de comprar, compará el ISBN 9788449338977, que identifica esta edición de Paidós.',
      meta_description: 'Mindfulness en la vida cotidiana, de Jon Kabat-Zinn, ISBN 9788449338977: Paidós, enero de 2022, 320 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Ediciones Paidós',
      pages: 320,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: {
        publication_year: '2022',
        format: 'Rústica con solapas',
        collection: 'Divulgación',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_MINDFULNESS,
    provenance: [
      publisher('Ediciones Paidós', 'https://www.planetadelibros.com/libro-mindfulness-en-la-vida-cotidiana/19819', '9788449338977',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'publication_year', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788449341250',
    listing: 'MLU1472715344',
    editorial: {
      eyebrow: 'Psicología y heridas emocionales · edición verificada',
      heading: 'Qué plantea Tus microtraumas, de la doctora Rosa Molina',
      paragraphs: [
        'Tus microtraumas, con el subtítulo Cómo identificar tus heridas emocionales para que tu pasado no condicione tu futuro, es un libro de divulgación psicológica escrito por una psiquiatra. Distingue los traumas de gran impacto, que nacen de un hecho único y devastador, de los microtraumas: heridas emocionales de menor tamaño aparente que pesan por su frecuencia o por el contexto en que ocurren.',
        'Explica por qué algunas personas son más vulnerables al dolor emocional, qué papel cumplen el apego y el entorno en construir resiliencia, y cómo reconocer las conductas que mantienen el malestar. Es una edición de Ediciones Paidós, de la colección Divulgación, publicada en octubre de 2023, con 288 páginas de 15,5 × 23,3 cm, en rústica con solapas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de la doctora Rosa Molina, de Ediciones Paidós.',
        '288 páginas en formato de 15,5 × 23,3 cm.',
        'Rústica con solapas, colección Divulgación.',
        'Publicada en octubre de 2023.',
        'Distingue los traumas de gran impacto de los microtraumas.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés entender cómo pesa el pasado en tu vida y buscás una lectura de divulgación, no un manual clínico. Antes de comprar, compará el ISBN 9788449341250, que identifica esta edición de Paidós.',
      meta_description: 'Tus microtraumas, de la doctora Rosa Molina, ISBN 9788449341250: Paidós, octubre de 2023, 288 páginas. Cómo identificar tus heridas emocionales.',
    },
    facts: {
      publisher: 'Ediciones Paidós',
      pages: 288,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: {
        publication_year: '2023',
        format: 'Rústica con solapas',
        collection: 'Divulgación',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Ediciones Paidós', 'https://www.planetadelibros.com/libro-tus-microtraumas/378345', '9788449341250',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'publication_year', 'format', 'collection', 'language']),
    ],
  }),
]);
