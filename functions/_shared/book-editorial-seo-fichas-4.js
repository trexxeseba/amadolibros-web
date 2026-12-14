// SEO-FICHAS, lote 4 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y los lotes 2 y 3.
// Cada dato sale de la página de la editorial (o de su grupo editorial) que muestra
// el ISBN exacto. El texto es de redacción propia. No contiene precio, stock,
// imágenes, título comercial ni URL comercial. Lo que la fuente no informa o
// informa con datos contradictorios no se incluye.

const VERIFIED_AT = '2026-12-02';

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
      bibliographic: Object.freeze(facts.bibliographic),
    }),
    schema: Object.freeze({ inLanguage: 'es', ...schema }),
    provenance: Object.freeze(provenance),
  });
}

const LINKS_PSICOLOGIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=psicoan%C3%A1lisis', label: 'Explorar psicoanálisis' },
];
const LINKS_PSICOLOGIA_INFANTIL = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=infancia', label: 'Explorar clínica con niñas y niños' },
];
const LINKS_PSICOTERAPIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=psicoterapia', label: 'Explorar psicoterapia' },
];
const LINKS_MEDICINA = [
  { href: '/catalogo?q=medicina', label: 'Ver más libros de medicina' },
  { href: '/catalogo?q=cirug%C3%ADa', label: 'Explorar cirugía' },
];
const LINKS_BIBLIA = [
  { href: '/catalogo?q=biblia', label: 'Ver más Biblias y estudios bíblicos' },
  { href: '/catalogo?q=teolog%C3%ADa', label: 'Explorar teología' },
];
const LINKS_TAROT = [
  { href: '/catalogo?q=tarot', label: 'Ver más libros de tarot' },
  { href: '/catalogo?q=psicoterapia', label: 'Explorar psicoterapia' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_4 = Object.freeze([
  ficha({
    isbn: '9789875383739',
    listing: 'MLU1535433750',
    editorial: {
      eyebrow: 'Psicología infantil y educación · edición verificada',
      heading: 'Qué plantea En la infancia los diagnósticos se escriben con lápiz',
      paragraphs: [
        'En la infancia los diagnósticos se escriben con lápiz, con el subtítulo La patologización de las diferencias en la clínica y la educación, es una obra colectiva que cuestiona la tendencia a patologizar y medicalizar la infancia. Se organiza en cuatro partes: la maquinaria medicalizadora y los mitos de la ciencia moderna, la construcción de los diagnósticos infantiles, las patologías psíquicas graves de la primera infancia y la inclusión escolar frente a la exclusión.',
        'Es la edición de Noveduc, de la colección Conjunciones, publicada en 2019, con Gisela Untoiglich entre sus autores. Según la ficha de la editorial, tiene 272 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Mirada crítica sobre la patologización de las diferencias en la infancia.',
        'Revisa el uso del diagnóstico en la clínica y la evidencia detrás de la dislexia y el TDAH.',
        'Incluye una parte sobre patologías psíquicas graves en la primera infancia.',
        'Colección Conjunciones, de Noveduc, edición de 2019.',
        '272 páginas, de 15 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en salud, educación o ciencias sociales con niñas y niños y querés pensar cómo se construyen los diagnósticos. Antes de comprar, compará el ISBN 9789875383739, que identifica esta edición de Noveduc.',
      meta_description: 'En la infancia los diagnósticos se escriben con lápiz, ISBN 9789875383739: Noveduc, colección Conjunciones, 2019, 272 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 272,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones', publication_year: '2019' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA_INFANTIL,
    provenance: [
      publisher('Noveduc', 'https://www.noveduc.com/productos/en-la-infancia-los-diagnosticos-se-escriben-con-lapiz/', '9789875383739',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9786316603579',
    listing: 'MLU726525412',
    editorial: {
      eyebrow: 'Clínica con infancias · edición verificada',
      heading: 'Qué propone Complicidades sensibles en la clínica con las infancias, de Esteban Levin',
      paragraphs: [
        'Complicidades sensibles en la clínica con las infancias, con el subtítulo La imagen del cuerpo en juego, reúne las complicidades que nacen del trabajo clínico, educativo y cotidiano con niñas y niños. Analiza el juego, la imagen corporal, la ficción y la experiencia sensible en la infancia.',
        'Es la edición de Noveduc, de la colección Conjunciones, publicada en marzo de 2025, con ilustraciones de Laura Jaite. Según la ficha de la editorial, tiene 180 páginas y se organiza en una introducción, seis capítulos y un corolario.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autoría de Esteban Levin, con ilustraciones de Laura Jaite.',
        'Juego, imagen corporal, ficción y experiencia sensible en la infancia.',
        'Introducción, seis capítulos y un corolario.',
        'Colección Conjunciones, de Noveduc, edición de 2025.',
        '180 páginas.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si acompañás a niñas y niños desde la clínica o la educación y te interesa el lugar del cuerpo y del juego. Antes de comprar, compará el ISBN 9786316603579, que identifica esta edición de Noveduc.',
      meta_description: 'Complicidades sensibles en la clínica con las infancias de Esteban Levin, ISBN 9786316603579: Noveduc, 2025, 180 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 180,
      bibliographic: { collection: 'Conjunciones', publication_year: '2025' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA_INFANTIL,
    provenance: [
      publisher('Noveduc', 'https://noveduc.com/productos/complicidades-sensibles-en-la-clinica-con-las-infancias', '9786316603579',
        ['description', 'author', 'publisher', 'pages', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9791387721565',
    listing: 'MLU692282121',
    editorial: {
      eyebrow: 'Tarot y psicoterapia gestáltica · edición verificada',
      heading: 'Qué propone Tarot gestáltico, de Annie Chevreux',
      paragraphs: [
        'Tarot gestáltico, de Annie Chevreux, presenta el tarot como uno de los mapas con los que la humanidad explora el conocimiento, en diálogo con la filosofía, la religión, la magia, el arte y la psicoterapia. La autora, terapeuta gestáltica, usa las cartas para que cada persona proyecte sus propios significados, incluso los que suele evitar.',
        'Es un libro y no un mazo: según la ficha de la editorial no incluye cartas. Es la edición impresa de Mandala Ediciones.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Enfoque gestáltico aplicado a la lectura del tarot.',
        'Las cartas como espejo para proyectar significados propios.',
        'Autoría de Annie Chevreux, terapeuta gestáltica.',
        'Libro sin cartas, en edición impresa de Mandala Ediciones.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ya trabajás con tarot o con terapia gestalt y querés combinar ambos enfoques. Antes de comprar, compará el ISBN 9791387721565 y tené presente que es un libro, no un mazo.',
      meta_description: 'Tarot gestáltico de Annie Chevreux, ISBN 9791387721565: el tarot leído desde la terapia gestalt. Mandala Ediciones, libro sin cartas.',
    },
    facts: {
      publisher: 'Mandala Ediciones',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_TAROT,
    provenance: [
      publisher('Mandala Ediciones', 'https://www.mandalaediciones.com/psicoterapias/gestalt/tarot-gestaltico.asp', '9791387721565',
        ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9789871639380',
    listing: 'MLU682760420',
    editorial: {
      eyebrow: 'Cirugía · edición verificada',
      heading: 'Qué trata Complicaciones de la cirugía abdominal, de Ardiles, Hyon y Pekolj',
      paragraphs: [
        'Complicaciones de la cirugía abdominal, de Victoria Ardiles, Sung Ho Hyon y Juan Pekolj, trata las complicaciones posoperatorias más frecuentes y propone algoritmos de manejo. Evalúa qué aportan los abordajes laparoscópicos, endoscópicos, percutáneos y quirúrgicos, y repasa las clasificaciones de gravedad.',
        'Se apoya en la experiencia del Servicio de Cirugía General del Hospital Italiano de Buenos Aires, con un enfoque multidisciplinario. Es la edición de delhospital ediciones, del Instituto Universitario Hospital Italiano, de 22 × 16 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Complicaciones posoperatorias de la cirugía abdominal y algoritmos de manejo.',
        'Comparación entre abordajes laparoscópicos, endoscópicos, percutáneos y quirúrgicos.',
        'Clasificaciones de gravedad de las complicaciones.',
        'Experiencia del Servicio de Cirugía General del Hospital Italiano de Buenos Aires.',
        'Formato de 22 × 16 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos cirujano, residente, intensivista, infectólogo, nutricionista u otro profesional que acompaña el posoperatorio. Antes de comprar, compará el ISBN 9789871639380, que identifica esta edición de delhospital ediciones.',
      meta_description: 'Complicaciones de la cirugía abdominal, ISBN 9789871639380: Ardiles, Hyon y Pekolj, delhospital ediciones, Hospital Italiano de Buenos Aires.',
    },
    facts: {
      publisher: 'delhospital ediciones',
      dimensions_text: '22 × 16 cm',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_MEDICINA,
    provenance: [
      publisher('delhospital ediciones', 'https://editorial.hospitalitaliano.edu.ar/productos/complicaciones-de-la-cirugia-abdominal/', '9789871639380',
        ['description', 'author', 'publisher', 'dimensions']),
    ],
  }),
  ficha({
    isbn: '9789874025630',
    listing: 'MLU612056397',
    editorial: {
      eyebrow: 'Psicología y feminismos · edición verificada',
      heading: 'Qué plantea Feminismos y psicologías, de Carla Delladonna y Rocío Uceda',
      paragraphs: [
        'Feminismos y psicologías, compilado por Carla Delladonna y Rocío Uceda, reflexiona sobre subjetividad y feminismo. Invita a la psicología y a quienes ejercen la clínica a revisar los supuestos patriarcales y heteronormativos de su práctica.',
        'Es la edición de Topía Editorial, de la colección Psicoanálisis, Sociedad y Cultura, publicada en marzo de 2022. Según el catálogo de la editorial, reúne además textos de otras autoras, entre ellas Paulina Bais y Marta Fernández Boccardo.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Compilación de Carla Delladonna y Rocío Uceda.',
        'Subjetividad y feminismo vistos desde la psicología.',
        'Revisión de los supuestos de la práctica clínica.',
        'Colección Psicoanálisis, Sociedad y Cultura, de Topía.',
        'Edición de marzo de 2022.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o ejercés psicología y querés incorporar una perspectiva de género a tu práctica. Antes de comprar, compará el ISBN 9789874025630, que identifica esta edición de Topía.',
      meta_description: 'Feminismos y psicologías, ISBN 9789874025630: compilado por Carla Delladonna y Rocío Uceda. Topía Editorial, colección Psicoanálisis, Sociedad y Cultura.',
    },
    facts: {
      publisher: 'Topía Editorial',
      bibliographic: { collection: 'Psicoanálisis, Sociedad y Cultura', publication_year: '2022' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Topía Editorial', 'https://www.topia.com.ar/sites/default/files/catalogo_topia.pdf', '9789874025630',
        ['description', 'author', 'publisher', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789875388147',
    listing: 'MLU479281259',
    editorial: {
      eyebrow: 'Psicología y derecho · edición verificada',
      heading: 'Qué propone Adopciones: análisis, acciones y propuestas concretas de abordajes',
      paragraphs: [
        'Adopciones, con el subtítulo Un modelo psicojurídico para los procesos adoptivos, propone unir la mirada jurídica y la psicológica desde los derechos humanos. Recorre las etapas del proceso adoptivo y plantea acciones concretas, con capítulos sobre identidad, triple filiación, adopción post mortem y evaluación de la capacidad de crianza.',
        'Es obra de María Federica Otero, psicóloga, y Carolina A. Videtta, abogada, con prólogo de Marisa Herrera. Es la edición de Noveduc, de la colección Conjunciones, publicada en marzo de 2021; según la ficha de la editorial, tiene 432 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Modelo psicojurídico para los procesos adoptivos.',
        'Autoría de una psicóloga y una abogada, con prólogo de Marisa Herrera.',
        'Capítulos sobre identidad, triple filiación y adopción post mortem.',
        'Incluye un capítulo sobre niñas, niños y adolescentes sin cuidado parental durante la pandemia.',
        '432 páginas, de 15 × 22 cm, colección Conjunciones.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con niñez y adolescencia sin cuidado parental o en procesos de adopción, desde lo psicológico, lo jurídico o lo social. Antes de comprar, compará el ISBN 9789875388147, que identifica esta edición de Noveduc.',
      meta_description: 'Adopciones: análisis, acciones y propuestas concretas, ISBN 9789875388147: modelo psicojurídico. Noveduc, 2021, 432 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 432,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones', publication_year: '2021' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA_INFANTIL,
    provenance: [
      publisher('Noveduc', 'https://www.noveduc.com/productos/adopciones-analisis-acciones-y-propuestas-concretas-de-abordajes/', '9789875388147',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789875380851',
    listing: 'MLU643534107',
    editorial: {
      eyebrow: 'Psicopedagogía · edición verificada',
      heading: 'Qué ofrece el Diagnóstico psicopedagógico en lectura y escritura (DIPle)',
      paragraphs: [
        'El Diagnóstico psicopedagógico en lectura y escritura (DIPle), de Gustavo Cantú y María Di Scala, es un instrumento para evaluar dificultades de lectura y escritura en niñas y niños. Divide ambas áreas en subdimensiones que permiten comparar el desempeño de cada chico, y se apoya en producir y leer textos para interpretar cómo se posiciona frente a ellos.',
        'No es un libro de texto sino un cuadernillo de 32 páginas, de 19,5 × 28 cm, publicado por Noveduc en junio de 2015. Incluye fundamentación, manual de instrucciones, protocolo de registro y material adjunto con planillas y figuras a color.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Instrumento de evaluación de lectura y escritura.',
        'Subpruebas de producción escrita y de lectura, con administración y puntuación.',
        'Protocolo de registro y planillas.',
        'Figuras a color con ilustraciones de Paz Marí.',
        '32 páginas, de 19,5 × 28 cm, edición de Noveduc de 2015.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos psicopedagogo, psicólogo o docente y querés un instrumento para armar hipótesis clínicas sobre la lectura y la escritura. Antes de comprar, compará el ISBN 9789875380851, que identifica esta edición de Noveduc.',
      meta_description: 'Diagnóstico psicopedagógico en lectura y escritura (DIPle), ISBN 9789875380851: Cantú y Di Scala, Noveduc, 32 páginas con material de evaluación.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 32,
      dimensions_text: '19,5 × 28 cm',
      bibliographic: { publication_year: '2015' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA_INFANTIL,
    provenance: [
      publisher('Noveduc', 'https://www.noveduc.com/productos/diagnostico-psicopedagogico-en-lectura-y-escritura-diple/', '9789875380851',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788449330131',
    listing: 'MLU724806778',
    editorial: {
      eyebrow: 'Psicología profunda · edición verificada',
      heading: 'Qué plantea El narcisismo, de Alexander Lowen',
      paragraphs: [
        'El narcisismo, con el subtítulo La enfermedad de nuestro tiempo, cuestiona la idea de que la persona narcisista se quiere a sí misma. Alexander Lowen plantea que no acepta su personalidad real y vive detrás de una máscara que oculta limitaciones emocionales, y sostiene que es posible recuperar el sentir y la integridad del yo.',
        'Es la edición de Ediciones Paidós, de la colección Contextos, con traducción de Matilde Jiménez. Según la ficha de la editorial, tiene 278 páginas, llega en rústica con solapas, mide 15,5 × 23,3 cm y se publicó en marzo de 2014.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'El narcisismo como máscara que tapa limitaciones emocionales.',
        'Apoyo en la experiencia clínica del autor.',
        'Colección Contextos, de Paidós, con traducción de Matilde Jiménez.',
        '278 páginas en rústica con solapas, de 15,5 × 23,3 cm.',
        'Edición de marzo de 2014.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la psicología del narcisismo y querés leerla desde el enfoque bioenergético de Lowen. Antes de comprar, compará el ISBN 9788449330131, que identifica esta edición de Paidós.',
      meta_description: 'El narcisismo de Alexander Lowen, ISBN 9788449330131: edición de Paidós, colección Contextos, 278 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 278,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: { format: 'Rústica con solapas', collection: 'Contextos', publication_year: '2014' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOTERAPIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com/libro-el-narcisismo/117946', '9788449330131',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789501204094',
    listing: 'MLU685977358',
    editorial: {
      eyebrow: 'Psicología social y psicoanálisis · edición verificada',
      heading: 'Qué reúne Obra completa V, Del psicoanálisis a la psicología social, de Enrique Pichon-Rivière',
      paragraphs: [
        'Obra completa V, con el subtítulo Del psicoanálisis a la psicología social (1967-1977), es el quinto tomo de la serie de obras completas de Enrique Pichon-Rivière. Reúne los escritos que el autor produjo entre 1967 y 1977, en una serie ordenada cronológicamente y con contexto.',
        'La edición fue establecida, introducida y anotada por Fernando Fabris, con la colaboración de Joaquín Pichon-Rivière. Es la edición de Ediciones Paidós; según la ficha de la editorial, tiene 536 páginas, llega en rústica, mide 15 × 23 cm y se publicó en mayo de 2023.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Quinto tomo de la obra completa de Pichon-Rivière.',
        'Escritos de 1967 a 1977, del psicoanálisis a la psicología social.',
        'Edición establecida y anotada por Fernando Fabris.',
        '536 páginas en rústica, de 15 × 23 cm.',
        'Edición de Paidós de mayo de 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás psicología social o psicoanálisis y querés seguir el pensamiento de Pichon-Rivière en su etapa de madurez. Antes de comprar, compará el ISBN 9789501204094, que identifica este tomo V de Paidós.',
      meta_description: 'Obra completa V de Enrique Pichon-Rivière, ISBN 9789501204094: escritos 1967-1977. Paidós, 536 páginas, rústica, edición 2023.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 536,
      dimensions_text: '15 × 23 cm',
      bibliographic: { format: 'Rústica', edition: 'Tomo V', publication_year: '2023' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback', bookEdition: 'Tomo V' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com.ar/libro-obra-completa-v-del-psicoanalisis-a-la-psicologia-social-1967-1977/343858', '9789501204094',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'edition', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9781496438317',
    listing: 'MLU740027020',
    editorial: {
      eyebrow: 'Biblia en español · edición de referencia',
      heading: 'Qué ofrece la Santa Biblia NTV, edición clásica en letra gigante',
      paragraphs: [
        'La edición clásica de la Nueva Traducción Viviente (NTV) combina el aspecto de una Biblia tradicional con un lenguaje claro y cercano. Trae una introducción antes de cada libro bíblico, las palabras de Cristo impresas en rojo, concordancia y mapas a todo color.',
        'La edición de referencia de Tyndale Español tiene 1.704 páginas y cubierta de sentipiel negro. La letra gigante facilita la lectura en voz alta y la lectura personal. La impresión disponible se confirma con el proveedor.',
      ],
      highlights_heading: 'Características de la edición de referencia',
      highlights: [
        'Texto de la Nueva Traducción Viviente.',
        'Palabras de Cristo en rojo.',
        'Introducción a cada libro bíblico, concordancia y mapas a todo color.',
        'Encuadernación en sentipiel negro.',
        '1.704 páginas en letra gigante.',
      ],
      decision_heading: '¿Qué experiencia de lectura ofrece?',
      decision_copy: 'Está pensada para quien busca una Biblia NTV de letra grande, tanto para la lectura personal como para el servicio en la iglesia. Si necesitás una edición o impresión específica, consultanos antes de comprar con el ISBN 9781496438317.',
      meta_description: 'Santa Biblia NTV edición clásica, letra gigante, ISBN 9781496438317: sentipiel negro, 1.704 páginas, mapas y concordancia. Tyndale Español.',
    },
    facts: {
      publisher: 'Tyndale Español',
      pages: 1704,
      bibliographic: { format: 'Sentipiel negro, letra roja', edition: 'Nueva Traducción Viviente · edición clásica, letra gigante' },
    },
    schema: { bookEdition: 'Nueva Traducción Viviente · edición clásica, letra gigante' },
    links: LINKS_BIBLIA,
    provenance: [
      publisher('Tyndale Español', 'https://www.tyndale.com/p/santa-biblia-ntv-edicion-clasica-letra-gigante/9781496438317/', '9781496438317',
        ['description', 'publisher', 'pages', 'format', 'edition', 'contents']),
      Object.freeze({
        type: 'commercial_reference', provider: 'CLC Chile',
        url: 'https://www.clcchile.com/producto/biblia-ntv-edicion-clasica-letra-gigante--tapa-imitacion-piel--9781496438317',
        relationship: 'exact_edition', isbn: '9781496438317', verified_at: '2026-12-10',
        fields: Object.freeze(['pages', 'format']),
      }),
      Object.freeze({
        type: 'commercial_reference', provider: 'Claramente',
        url: 'https://claramente.com/Santa-Biblia-Letra-Gigante-Nueva-Traduccion-Viviente-NTV-imitacion-piel-negro-9781496438317',
        relationship: 'exact_edition', isbn: '9781496438317', verified_at: '2026-12-10',
        fields: Object.freeze(['pages', 'format']),
      }),
    ],
  }),
  ficha({
    isbn: '9788428547963',
    listing: 'MLU728992876',
    editorial: {
      eyebrow: 'Estudios bíblicos · edición verificada',
      heading: 'Qué recorre el Atlas didáctico de la Biblia',
      paragraphs: [
        'El Atlas didáctico de la Biblia es una guía práctica sobre el contexto geográfico, histórico y religioso de los textos bíblicos. Se organiza en seis bloques que siguen la historia de la salvación: los patriarcas, el Éxodo, los jueces y los reyes, los grandes imperios y los profetas, Jesucristo y la expansión de la Iglesia.',
        'Es la nueva edición revisada de Editorial San Pablo, identificada con el ISBN 9788428547963. Pertenece al grupo de diccionarios, atlas y obras ilustradas del catálogo de la editorial.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Contexto geográfico, histórico y religioso de la Biblia.',
        'Seis bloques que siguen la historia de la salvación.',
        'Recorrido desde los patriarcas hasta la expansión de la Iglesia.',
        'Nueva edición revisada de Editorial San Pablo.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si leés o estudiás la Biblia y querés ubicar lugares, épocas y procesos históricos. Antes de comprar, compará el ISBN 9788428547963, que identifica esta nueva edición revisada de San Pablo.',
      meta_description: 'Atlas didáctico de la Biblia, ISBN 9788428547963: contexto geográfico, histórico y religioso en seis bloques. Nueva edición revisada de Editorial San Pablo.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      bibliographic: { edition: 'Nueva edición revisada' },
    },
    schema: { bookEdition: 'Nueva edición revisada' },
    links: LINKS_BIBLIA,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/atlas-didactico-de-la-biblia/', '9788428547963',
        ['description', 'publisher', 'edition']),
    ],
  }),
  ficha({
    isbn: '9789501207613',
    listing: 'MLU652355981',
    editorial: {
      eyebrow: 'Psicología analítica · edición verificada',
      heading: 'Qué presenta El hombre y sus símbolos, de Carl G. Jung',
      paragraphs: [
        'El hombre y sus símbolos es la obra con la que Carl G. Jung explica a un público general su aporte central: la teoría del simbolismo y el papel que los símbolos cumplen en los sueños.',
        'Es la edición de Ediciones Paidós, con traducción de Luis Escolar Bareño. Según la ficha de la editorial, tiene 328 páginas, llega en rústica con solapas, mide 19 × 26 cm y se publicó en noviembre de 2023.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Introducción de Jung a su teoría del simbolismo para lectores no especialistas.',
        'Papel de los símbolos en los sueños.',
        'Traducción de Luis Escolar Bareño.',
        '328 páginas en rústica con solapas, de 19 × 26 cm.',
        'Edición de Paidós de noviembre de 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si querés acercarte a Jung sin partir de sus textos más técnicos. Antes de comprar, compará el ISBN 9789501207613, que identifica esta edición rústica con solapas de Paidós.',
      meta_description: 'El hombre y sus símbolos de Carl G. Jung, ISBN 9789501207613: edición de Paidós, 328 páginas, rústica con solapas, 19 × 26 cm.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 328,
      dimensions_text: '19 × 26 cm',
      bibliographic: { format: 'Rústica con solapas', publication_year: '2023' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com.ar/libro-el-hombre-y-sus-simbolos/387516', '9789501207613',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789501203738',
    listing: 'MLU644253190',
    editorial: {
      eyebrow: 'Psicoanálisis lacaniano · edición verificada',
      heading: 'Qué recorre 1, 2, 3, 4 (Tomo I), de Jacques-Alain Miller',
      paragraphs: [
        'Este tomo de Jacques-Alain Miller parte de una idea de los Escritos de Lacan: en toda ordenación subjetiva hace falta una estructura de cuatro términos. A partir de ahí recorre la enseñanza de Lacan, con el acento puesto más en su continuidad que en sus quiebres.',
        'Es la edición de Ediciones Paidós, de la colección Los Cursos Psicoanalíticos de Jacques-Alain Miller, con traducción de Enric Berenguer. Según la ficha de la editorial, tiene 264 páginas, llega en rústica con solapas, mide 15,5 × 22 cm y se publicó en agosto de 2021.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Curso de Jacques-Alain Miller sobre la enseñanza de Lacan.',
        'Punto de partida en la estructura de cuatro términos de los Escritos.',
        'Colección Los Cursos Psicoanalíticos de Jacques-Alain Miller, de Paidós.',
        '264 páginas en rústica con solapas, de 15,5 × 22 cm.',
        'Traducción de Enric Berenguer, edición de agosto de 2021.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o practicás psicoanálisis lacaniano y querés seguir un curso de Miller sobre la lógica de la enseñanza de Lacan. Antes de comprar, compará el ISBN 9789501203738, que identifica este tomo I de Paidós.',
      meta_description: '1, 2, 3, 4 Tomo I de Jacques-Alain Miller, ISBN 9789501203738: Paidós, 264 páginas, rústica con solapas, traducción de Enric Berenguer.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 264,
      dimensions_text: '15,5 × 22 cm',
      bibliographic: { format: 'Rústica con solapas', edition: 'Tomo I', collection: 'Los Cursos Psicoanalíticos de Jacques-Alain Miller', publication_year: '2021' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback', bookEdition: 'Tomo I' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com.ar/libro-1-2-3-4-tomo-i/339318', '9789501203738',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'edition', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789501298734',
    listing: 'MLU827069416',
    editorial: {
      eyebrow: 'Psicoanálisis con niños y adolescentes · edición verificada',
      heading: 'Qué trabaja De la infancia a la adolescencia, de Jacques-Alain Miller',
      paragraphs: [
        'De la infancia a la adolescencia, de Jacques-Alain Miller, es el volumen XIII de la colección Icba y se ubica en la clínica con niños y adolescentes. Los fragmentos que muestra la editorial discuten términos tradicionales del psicoanálisis, como inconsciente e interpretación, y sostienen que la práctica interpretativa del analista va más allá de interpretar.',
        'Es la edición de Ediciones Paidós, publicada en febrero de 2020. Según la ficha de la editorial, tiene 468 páginas, llega en rústica con solapas y mide 15 × 23 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Clínica con niños y adolescentes desde el psicoanálisis.',
        'Discusión de términos como inconsciente e interpretación.',
        'Volumen XIII de la colección Icba, de Paidós.',
        '468 páginas en rústica con solapas, de 15 × 23 cm.',
        'Edición de febrero de 2020.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con niños y adolescentes desde el psicoanálisis lacaniano. Antes de comprar, compará el ISBN 9789501298734, que identifica esta edición de Paidós de 2020.',
      meta_description: 'De la infancia a la adolescencia de Jacques-Alain Miller, ISBN 9789501298734: Paidós, 2020, 468 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 468,
      dimensions_text: '15 × 23 cm',
      bibliographic: { format: 'Rústica con solapas', collection: 'Icba', publication_year: '2020' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA_INFANTIL,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com.ar/libro-de-la-infancia-a-la-adolescencia/306039', '9789501298734',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789501205268',
    listing: 'MLU658255370',
    editorial: {
      eyebrow: 'Psicopedagogía y educación · edición verificada',
      heading: 'Qué propone Subjetividad y escuela, de Silvia Schlemenson y María Victoria Rego',
      paragraphs: [
        'Subjetividad y escuela, de Silvia Schlemenson y María Victoria Rego, propone pensar la escuela como un tiempo y un espacio de pasaje. Ese pasaje va desde modalidades de sostén primarias, con huellas de los vínculos parentales tempranos, hacia la apertura y la complejidad que traen las diferencias.',
        'Es la edición de Ediciones Paidós, de la colección Paidós Psi, publicada en septiembre de 2023. Según la ficha de la editorial, tiene 208 páginas, llega en rústica con solapas y mide 15,5 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'La escuela como espacio de pasaje y transición.',
        'Referencias sociales compartidas y mundo cultural y simbólico.',
        'Autoras con formación en psicopedagogía clínica de la UBA.',
        'Colección Paidós Psi.',
        '208 páginas en rústica con solapas, de 15,5 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicopedagogía, psicología educacional o en la escuela y querés pensar la subjetividad de los alumnos. Antes de comprar, compará el ISBN 9789501205268, que identifica esta edición de Paidós de 2023.',
      meta_description: 'Subjetividad y escuela de Silvia Schlemenson y María Victoria Rego, ISBN 9789501205268: Paidós Psi, 2023, 208 páginas.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 208,
      dimensions_text: '15,5 × 22 cm',
      bibliographic: { format: 'Rústica con solapas', collection: 'Paidós Psi', publication_year: '2023' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA_INFANTIL,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com.ar/libro-subjetividad-y-escuela/365096', '9789501205268',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
]);
