// SEO-FICHAS, lote 8 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y los lotes 2, 3, 5 y 7.
// Los 15 libros son de Desclée De Brouwer (psicología y psicoterapia). Cada dato sale
// del PDF oficial de la edición que publica la editorial (edesclee.com/img/cms/pdfs/<ISBN>.pdf):
//   - Con página de derechos (ISBN impreso, año, créditos): 9788433030894, 9788433031648,
//     9788433031969, 9788433032041, 9788433032720, 9788433039682 y 9788433031501. En esos
//     se cargan año y editorial.
//   - Sin página de derechos en el PDF (portada, índice, prólogo y capítulos): el resto.
//     Ahí se carga editorial y, si la portada lo dice, la edición; el año no se afirma.
// La web de la editorial bloquea la lectura automática, por eso las páginas de producto
// no se cargan y se reconfirman a mano cuando haya acceso.
// El texto es de redacción propia. No contiene precio, stock, imágenes, título comercial
// ni URL comercial. Lo que la fuente no informa no se incluye.

const VERIFIED_AT = '2026-12-06';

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
const LINKS_COGNITIVA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=terapia%20cognitiva', label: 'Explorar terapia cognitiva' },
];
const LINKS_SISTEMICA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=terapia%20sist%C3%A9mica', label: 'Explorar terapia sistémica' },
];
const LINKS_DEPRESION = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=depresi%C3%B3n', label: 'Explorar libros sobre depresión' },
];
const LINKS_FAMILIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=crianza', label: 'Explorar libros de crianza' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_8 = Object.freeze([
  ficha({
    isbn: '9788433030894',
    listing: 'MLU617911511',
    editorial: {
      eyebrow: 'Psicoterapia y trastorno límite de la personalidad · edición verificada',
      heading: 'Qué recorre el libro sobre alteraciones de la identidad coordinado por Álvaro Frías',
      paragraphs: [
        'Este libro, coordinado por Álvaro Frías Ibáñez, se dedica a las alteraciones de la identidad que aparecen en el trastorno límite de la personalidad, un aspecto que su propio prólogo describe como poco atendido en la consulta. Cada capítulo toma una forma distinta de esas alteraciones y la presenta con la frase que mejor la resume, desde «No sé quién soy» hasta «Me siento fuera de mí».',
        'Los once capítulos están firmados por profesionales de la psicología clínica y de la universidad, con ilustraciones de Roser Valls Masclans. Es la edición de Desclée De Brouwer de 2020.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Coordinación de Álvaro Frías Ibáñez e ilustraciones de Roser Valls Masclans.',
        'Once capítulos, cada uno dedicado a un tipo de alteración de la identidad.',
        'Incluye la identidad simbiótica, la autodevaluada, la fragmentada y la inestable.',
        'Aborda también la imagen corporal alterada, el género difuso y la despersonalización.',
        'Edición de Desclée De Brouwer, 2020.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si acompañás a personas con trastorno límite de la personalidad y querés ordenar cómo se presentan las alteraciones de la identidad en la clínica. Antes de comprar, compará el ISBN 9788433030894, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Alteraciones de la identidad en el trastorno límite, coord. Álvaro Frías, ISBN 9788433030894: Desclée De Brouwer, 2020. Once capítulos clínicos.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2020' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433030894', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433031648',
    listing: 'MLU629964153',
    editorial: {
      eyebrow: 'Psicología y acompañamiento · edición verificada',
      heading: 'Qué propone Humanizar la soledad, de Consuelo Santamaría y José Carlos Bermejo',
      paragraphs: [
        'Humanizar la soledad, con el subtítulo Comprenderla y acompañarla, parte de una pregunta básica, qué es la soledad, y distingue entre estar en soledad y sentir soledad. Revisa consideraciones filosóficas, sociológicas y psicológicas, y describe distintos tipos de soledad: existencial, emocional, en la pareja, la de la mujer maltratada y la social.',
        'Después se detiene en dos etapas de la vida. Dedica capítulos a la soledad de las personas mayores, con su relación con la salud, la exclusión y las pérdidas, y a la de niñas, niños y adolescentes, con el vínculo, el apego y el bullying. Cierra con una mirada a la soledad fecunda. Es la edición de Desclée De Brouwer de 2022.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Consuelo Santamaría y José Carlos Bermejo.',
        'Distingue entre estar en soledad y sentir soledad.',
        'Describe la soledad existencial, la emocional, la de pareja y la social.',
        'Dedica capítulos a la soledad en mayores y en niños y adolescentes.',
        'Edición de Desclée De Brouwer, 2022.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás o convivís con personas mayores, con niñas, niños o adolescentes, y querés entender mejor las distintas formas de la soledad para acompañarlas. Antes de comprar, compará el ISBN 9788433031648, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Humanizar la soledad, de Consuelo Santamaría y José Carlos Bermejo, ISBN 9788433031648: Desclée De Brouwer, 2022. Comprenderla y acompañarla.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2022' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433031648', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433031969',
    listing: 'MLU644304807',
    editorial: {
      eyebrow: 'Psicoterapia y trastorno obsesivo-compulsivo · edición verificada',
      heading: 'Qué plantea Las obsesiones y el trastorno obsesivo-compulsivo, de Manuel Hernández Pacheco',
      paragraphs: [
        'Las obsesiones y el trastorno obsesivo-compulsivo, con el subtítulo Una adicción al pensamiento, propone entenderlos y superarlos con el modelo PARCUVE. La primera parte ayuda a comprender el trastorno: las personalidades obsesivas, su neurobiología, la obsesión vista como una adicción al pensamiento, el trastorno obsesivo-compulsivo como una solución que se vuelve problema y la relación entre amenaza, control y disociación.',
        'La segunda parte lleva el modelo a la práctica: conceptualización de casos con el triángulo del trauma, trabajo con técnicas proyectivas, con la disociación traumática y con los síntomas obsesivos y compulsivos en el presente. Termina con cuestionarios. Pertenece a la colección Serendipity Maior de Desclée De Brouwer; la primera edición es de octubre de 2022 y la segunda, de noviembre de 2023.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Manuel Hernández Pacheco, con prólogo.',
        'Primera parte para comprender el trastorno y segunda con aplicaciones prácticas del modelo PARCUVE.',
        'Incluye conceptualización de casos con el triángulo del trauma.',
        'Trabaja con técnicas proyectivas y con la disociación traumática.',
        'Cierra con cuestionarios; primera edición 2022 y segunda 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicoterapia y querés incorporar una mirada del trastorno obsesivo-compulsivo desde el trauma y la disociación. Antes de comprar, compará el ISBN 9788433031969, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Las obsesiones y el TOC, de Manuel Hernández Pacheco, ISBN 9788433031969: Desclée De Brouwer, 2022. Una adicción al pensamiento y el modelo PARCUVE.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2022' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433031969', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433032041',
    listing: 'MLU634769237',
    editorial: {
      eyebrow: 'Psicoterapia Gestalt · edición verificada',
      heading: 'Qué reúne Gestalt en la práctica, de Ángeles Martín González y Carlos Matesanz Pimentel',
      paragraphs: [
        'Gestalt en la práctica, con el subtítulo Propuestas y ejercicios, está pensado para la terapia de grupo. La primera parte, «Un poco de teoría», repasa las reglas, qué es un grupo, los principios de la psicología humanista, la cohesión grupal, el experimento, el darse cuenta, los estratos de la neurosis, el rol del terapeuta, las resistencias al cambio y la coterapia.',
        'La segunda parte, «Un mucho de práctica», reúne ejercicios de grupo ordenados por tema: relajación, con la relajación muscular progresiva de Jacobson, presentación y polaridades, entre otros. Es la edición de Desclée De Brouwer de 2022.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Ángeles Martín González y Carlos Matesanz Pimentel.',
        'Una parte teórica sobre el grupo en terapia Gestalt y otra de ejercicios.',
        'Repasa los estratos de la neurosis, el feedback y los factores de curación.',
        'Incluye ejercicios de relajación, presentación y polaridades.',
        'Edición de Desclée De Brouwer, 2022.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si coordinás grupos desde el enfoque Gestalt o estás en formación y querés contar con ejercicios ordenados y con su fundamento teórico. Antes de comprar, compará el ISBN 9788433032041, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Gestalt en la práctica. Propuestas y ejercicios, de Martín González y Matesanz Pimentel, ISBN 9788433032041: Desclée De Brouwer, 2022.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2022' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433032041', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433032720',
    listing: 'MLU1033930566',
    editorial: {
      eyebrow: 'Psicología y bienestar emocional · edición verificada',
      heading: 'Qué ofrece Kit de herramientas para la depresión, de Knaus, Korb, Robinson, Schab y Strosahl',
      paragraphs: [
        'Kit de herramientas para la depresión, con el subtítulo Alivio rápido para mejorar el estado de ánimo, aumentar la motivación y sentirse mejor ahora, es un libro de actividades breves y numeradas. Se organiza en cuatro partes: refugiarse de los pensamientos negativos, desengancharse cuando se está deprimido, vencer la desesperanza y la baja motivación, y hacer cambios de hábitos sencillos.',
        'Entre las actividades figuran detectar los pensamientos pegajosos, aprender a dejar ir, cuidar el sueño, convertir la negatividad en objetivos positivos y escribir una carta de agradecimiento. Es la traducción de Fernando Montesinos Pons de The Depression Toolkit (New Harbinger, 2022), en la edición de Desclée De Brouwer de 2024.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de William J. Knaus, Alex Korb, Patricia J. Robinson, Lisa M. Schab y Kirk D. Strosahl.',
        'Actividades numeradas, organizadas en cuatro partes.',
        'Incluye ejercicios sobre pensamientos pegajosos, higiene del sueño y motivación.',
        'Traducción de Fernando Montesinos Pons de The Depression Toolkit.',
        'Edición de Desclée De Brouwer, 2024.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si buscás actividades concretas y cortas para trabajar el estado de ánimo, por tu cuenta o junto a un profesional de la salud. Antes de comprar, compará el ISBN 9788433032720, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Kit de herramientas para la depresión, ISBN 9788433032720: Desclée De Brouwer, 2024. Actividades breves para el estado de ánimo, de Knaus, Korb y otros.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2024' },
    },
    schema: {},
    links: LINKS_DEPRESION,
    provenance: [
      desclee('9788433032720', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433039682',
    listing: 'MLU1472719480',
    editorial: {
      eyebrow: 'Psicología perinatal y vínculo · edición verificada',
      heading: 'Qué plantea Expectativas, depresión posparto y vínculo, de Bárbara Horrillo Álvarez',
      paragraphs: [
        'Expectativas, depresión posparto y vínculo, con el subtítulo Cuando la crianza no es lo que esperabas, combina tres relatos de madres con una explicación de qué es la depresión posparto, cómo influyen las expectativas, cuáles son los factores de riesgo y qué lugar ocupa la atención sanitaria. Incluye además un apartado titulado «Mi experiencia de embarazo y parto».',
        'En la última parte el libro se ocupa del vínculo con el hijo o la hija, de cómo construir hijos seguros, de ser la madre que una quiere ser y de los caminos para salir de la depresión posparto. Tiene prólogo de Manuel Almendro y colaboraciones de Antonio Ramírez, Rodrigo Hernández, Patricia Pozo e Irene Pompey. Es la edición de Desclée De Brouwer de 2025.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Bárbara Horrillo Álvarez, con prólogo de Manuel Almendro.',
        'Tres relatos de madres, los de Bea, Eva y Ana.',
        'Capítulos sobre expectativas, factores de riesgo y atención sanitaria.',
        'Dedica capítulos al vínculo con el hijo y a salir de la depresión posparto.',
        'Edición de Desclée De Brouwer, 2025.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estás atravesando el posparto, acompañás a alguien que lo vive o trabajás con madres y familias, y querés una lectura que ponga palabras a la distancia entre lo esperado y lo vivido. Antes de comprar, compará el ISBN 9788433039682, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Expectativas, depresión posparto y vínculo, de Bárbara Horrillo Álvarez, ISBN 9788433039682: Desclée De Brouwer, 2025. Cuando la crianza no es lo esperado.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2025' },
    },
    schema: {},
    links: LINKS_FAMILIA,
    provenance: [
      desclee('9788433039682', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433031501',
    listing: 'MLU700558594',
    editorial: {
      eyebrow: 'Compasión y acompañamiento · edición verificada',
      heading: 'Qué propone Heroínas compasivas, editado por Rebeca Diego Pedro, Edgar González-Hernández y Lobsang Tenzin Negi',
      paragraphs: [
        'Heroínas compasivas, con el subtítulo La vida como supervivientes de cáncer de mama, presenta el entrenamiento en compasión de base cognitiva (CBCT, por sus siglas en inglés) pensado para mujeres que atravesaron un cáncer de mama. Un grupo de ocho personas que enseñan e investigan este método, algunas de ellas supervivientes, lo explica en estas páginas.',
        'La primera parte recorre las prácticas paso a paso: un momento de cuidado, la atención en la respiración, la naturaleza de la experiencia mental, la autocompasión, las relaciones con otras personas, el afecto y la gratitud, y la empatía y compasión activa. La segunda describe los programas de CBCT, por qué resultan útiles para supervivientes y la investigación que los acompaña. Es la edición de Desclée De Brouwer de 2021.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Editado por Rebeca Diego Pedro, Edgar González-Hernández y Lobsang Tenzin Negi.',
        'Presenta el entrenamiento en compasión de base cognitiva (CBCT).',
        'Una primera parte de prácticas, de la respiración a la compasión activa.',
        'Una segunda parte sobre los programas de CBCT y su investigación.',
        'Edición de Desclée De Brouwer, 2021.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si viviste un cáncer de mama o acompañás a alguien que lo vivió, y te interesa sumar prácticas de compasión y autocuidado a tu proceso. Antes de comprar, compará el ISBN 9788433031501, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Heroínas compasivas. La vida como supervivientes de cáncer de mama, ISBN 9788433031501: Desclée De Brouwer, 2021. Prácticas de compasión.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2021' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433031501', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433028068',
    listing: 'MLU731604134',
    editorial: {
      eyebrow: 'Pedagogía sistémica y familia · edición verificada',
      heading: 'Qué propone Porque os quiero a los dos, de Barbara Innecken',
      paragraphs: [
        'Porque os quiero a los dos, con el subtítulo Pedagogía sistémica para padres y profesionales de la educación, invita a mirar con enfoque sistémico a niñas, niños y adolescentes: sus alegrías y sus sufrimientos, y los problemas de conducta o de aprendizaje que pueden dirigir la atención hacia asuntos familiares sin resolver.',
        'El recorrido pasa por los Órdenes del Amor en la familia, el vínculo con el padre y con la madre, las familias separadas y ensambladas, los hermanos, los padres de los padres y el paso al sistema escolar. Reúne casos y ejercicios con la Gestalt Neuroimaginativa (GNI), pensados tanto para madres y padres como para docentes. Forma parte de la colección AMAE de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Barbara Innecken, de la colección AMAE de Desclée De Brouwer.',
        'Presenta el enfoque sistémico aplicado a la educación infantil.',
        'Trata el vínculo con ambos padres, las familias separadas y los hermanos.',
        'Incluye casos y ejercicios con la Gestalt Neuroimaginativa.',
        'Dirigido a madres, padres y profesionales de la educación.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos madre, padre, docente o terapeuta y querés entender qué dicen los niños a través de su conducta, con ejercicios para llevar a la práctica. Antes de comprar, compará el ISBN 9788433028068, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Porque os quiero a los dos. Pedagogía sistémica, de Barbara Innecken, ISBN 9788433028068: Desclée De Brouwer. Casos y ejercicios para familias y docentes.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
    },
    schema: {},
    links: LINKS_FAMILIA,
    provenance: [
      desclee('9788433028068', ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9788433025371',
    listing: 'MLU800425564',
    editorial: {
      eyebrow: 'Terapia cognitiva y ansiedad · edición verificada',
      heading: 'Qué reúne Terapia cognitiva para trastornos de ansiedad, de David A. Clark y Aaron T. Beck',
      paragraphs: [
        'Terapia cognitiva para trastornos de ansiedad, con el subtítulo Ciencia y práctica, combina en un mismo volumen la teoría y la intervención. La primera parte presenta el modelo cognitivo de la ansiedad, el estado de la evidencia y la vulnerabilidad a la ansiedad; la segunda, la evaluación cognitiva, la formulación del caso y las intervenciones cognitivas y conductuales.',
        'La tercera parte aplica el modelo a cada trastorno: angustia, fobia social, ansiedad generalizada, trastorno obsesivo-compulsivo y estrés postraumático. Pertenece a la Biblioteca de Psicología de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de David A. Clark y Aaron T. Beck, fundador de la terapia cognitiva.',
        'Reúne teoría e investigación sobre el modelo cognitivo de la ansiedad.',
        'Incluye evaluación cognitiva, formulación del caso y estrategias de intervención.',
        'Dedica un capítulo a cada trastorno, de la angustia al estrés postraumático.',
        'Edición de la Biblioteca de Psicología de Desclée De Brouwer.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con personas con ansiedad y querés una referencia que una el modelo cognitivo con técnicas de evaluación y tratamiento. Antes de comprar, compará el ISBN 9788433025371, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Terapia cognitiva para trastornos de ansiedad, de David A. Clark y Aaron T. Beck, ISBN 9788433025371: Desclée De Brouwer. Ciencia y práctica.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
    },
    schema: {},
    links: LINKS_COGNITIVA,
    provenance: [
      desclee('9788433025371', ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9788433026521',
    listing: 'MLU641974937',
    editorial: {
      eyebrow: 'Terapia de esquemas y psicoterapia · edición verificada',
      heading: 'Qué ofrece Terapia de esquemas, de Jeffrey E. Young, Janet S. Klosko y Marjorie E. Weishaar',
      paragraphs: [
        'Terapia de esquemas, con el subtítulo Guía práctica, presenta el modelo conceptual de este enfoque y recorre sus estrategias: la evaluación y educación de esquemas, las estrategias cognitivas, las experienciales y la ruptura de patrones de conducta, junto con la relación terapéutica y el trabajo con modos de esquemas.',
        'Los dos últimos capítulos aplican la terapia de esquemas al trastorno límite y al trastorno narcisista de la personalidad. La edición en español incluye un prólogo y un epílogo escritos para los lectores hispanohablantes. Pertenece a la Biblioteca de Psicología de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Jeffrey E. Young, Janet S. Klosko y Marjorie E. Weishaar.',
        'Modelo conceptual y estrategias cognitivas, experienciales y de ruptura de patrones.',
        'Capítulos sobre la relación terapéutica y el trabajo con modos de esquemas.',
        'Aplicaciones al trastorno límite y al narcisista de la personalidad.',
        'Prólogo y epílogo a la edición española.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicoterapia y querés conocer o profundizar la terapia de esquemas con una guía organizada por estrategias. Antes de comprar, compará el ISBN 9788433026521, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Terapia de esquemas. Guía práctica, de Young, Klosko y Weishaar, ISBN 9788433026521: Desclée De Brouwer. Estrategias y trastornos de la personalidad.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
    },
    schema: {},
    links: LINKS_COGNITIVA,
    provenance: [
      desclee('9788433026521', ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9788433026798',
    listing: 'MLU641910569',
    editorial: {
      eyebrow: 'Terapia cognitivo-conductual y mindfulness · edición verificada',
      heading: 'Qué propone Terapia cognitivo-conductual con mindfulness integrado, de Bruno A. Cayoun',
      paragraphs: [
        'Terapia cognitivo-conductual con mindfulness integrado, con el subtítulo Principios y práctica, presenta la TCCMi, un modelo que incorpora el mindfulness a la terapia cognitivo-conductual. La primera parte explica su base, incluido el modelo de coemergencia de refuerzo; la segunda ofrece pautas prácticas para terapeutas: evaluación transdiagnóstica, contraindicaciones, motivación y exposición metacognitiva e interoceptiva.',
        'La tercera parte desarrolla las fases siguientes: exposición consciente, mindfulness interpersonal y prevención de recaídas. Después se ocupa de su uso con distintos trastornos, la evaluación de la práctica, el protocolo de implementación semanal, la práctica profesional y las preguntas frecuentes. Pertenece a la Biblioteca de Psicología de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Bruno A. Cayoun, en cinco partes.',
        'Explica la base de la TCCMi y el modelo de coemergencia de refuerzo.',
        'Incluye pautas de evaluación y de exposición metacognitiva e interoceptiva.',
        'Desarrolla cuatro fases, hasta la prevención de recaídas con empatía.',
        'Cierra con un protocolo de implementación semanal y preguntas frecuentes.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ya trabajás con terapia cognitivo-conductual y querés integrar el mindfulness con un protocolo por fases. Antes de comprar, compará el ISBN 9788433026798, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Terapia cognitivo-conductual con mindfulness integrado, de Bruno A. Cayoun, ISBN 9788433026798: Desclée De Brouwer. Principios y práctica.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
    },
    schema: {},
    links: LINKS_COGNITIVA,
    provenance: [
      desclee('9788433026798', ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9788433026958',
    listing: 'MLU620259420',
    editorial: {
      edition_is_reference: true,
      eyebrow: 'Terapia de aceptación y compromiso · edición de referencia',
      heading: 'Qué desarrolla Terapia de aceptación y compromiso, de Steven C. Hayes, Kirk D. Strosahl y Kelly G. Wilson',
      paragraphs: [
        'Terapia de aceptación y compromiso, con el subtítulo Proceso y práctica del cambio consciente (mindfulness), desarrolla el modelo de la ACT presentado en 1999. Parte del dilema del sufrimiento humano, expone los fundamentos del enfoque contextual funcional y presenta la flexibilidad psicológica como modelo unificado.',
        'Luego pasa a la intervención: la formulación de hipótesis, la relación terapéutica y la creación de un contexto de cambio. La tercera parte recorre los procesos clínicos centrales: el momento presente, las dimensiones del yo, la defusión, la aceptación, la conexión con valores y el compromiso de acción. Cierra con una mirada a la ciencia conductual contextual. Pertenece a la Biblioteca de Psicología de Desclée De Brouwer.',
        'Tomamos como referencia la 2.ª edición de 2015. El ejemplar disponible puede corresponder a otra edición o reimpresión.',
      ],
      highlights_heading: 'Características de la obra',
      highlights: [
        'Obra de Steven C. Hayes, Kirk D. Strosahl y Kelly G. Wilson.',
        'Explica los fundamentos de la terapia de aceptación y compromiso.',
        'Presenta la flexibilidad psicológica como modelo unificado.',
        'Un capítulo para cada proceso: defusión, aceptación, valores y compromiso de acción.',
        'Incluye la relación terapéutica y el análisis funcional.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicoterapia y querés una referencia completa del modelo ACT, con sus fundamentos y sus procesos clínicos. Si necesitás una edición o impresión específica, consultanos antes de comprar con el ISBN 9788433026958.',
      meta_description: 'Terapia de aceptación y compromiso, de Hayes, Strosahl y Wilson. Fundamentos y práctica de la ACT. Desclée De Brouwer, ISBN 9788433026958.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_COGNITIVA,
    provenance: [
      desclee('9788433026958', ['description', 'author', 'publisher', 'edition']),
      Object.freeze({
        type: 'publisher', provider: 'Desclée De Brouwer',
        url: 'https://www.edesclee.com/images/pdfs/desclee_catalogo_humanidades_2025.pdf#page=38',
        relationship: 'exact_edition', isbn: '9788433026958', verified_at: '2026-12-10',
        fields: Object.freeze(['edition']),
      }),
      Object.freeze({
        type: 'library_catalog', provider: 'Biblioteca UPAEP',
        url: 'https://ils.upaep.mx/cgi-bin/koha/opac-detail.pl?biblionumber=68608',
        relationship: 'exact_edition', isbn: '9788433026958', verified_at: '2026-12-10',
        fields: Object.freeze(['edition', 'publication_year']),
      }),
      Object.freeze({
        type: 'commercial_reference', provider: 'Axón',
        url: 'https://axon.es/ficha/libros/9788433026958/terapia-de-aceptacion-y-compromiso-proceso-y-practica-del-cambio-consciente-mindfulness',
        relationship: 'exact_edition', isbn: '9788433026958', verified_at: '2026-12-10',
        fields: Object.freeze(['edition', 'publication_year']),
      }),
    ],
  }),
  ficha({
    isbn: '9788433027375',
    listing: 'MLU684295918',
    editorial: {
      edition_is_reference: true,
      eyebrow: 'Terapia sistémica y familiar · edición de referencia',
      heading: 'Qué reúne el Manual de terapia sistémica, editado por Alicia Moreno Fernández',
      paragraphs: [
        'El Manual de terapia sistémica, con el subtítulo Principios y herramientas de intervención, reúne capítulos de distintos autores y autoras bajo la edición de Alicia Moreno Fernández, con prólogo de Carlos E. Sluzki. La primera parte presenta los conceptos y herramientas básicos: los fundamentos del paradigma sistémico, el ciclo vital familiar, la perspectiva de género, la evaluación familiar, el contexto de intervención y las destrezas terapéuticas.',
        'La segunda parte recorre los modelos: terapia estructural, intergeneracional, de la Escuela de Milán, estratégica, breve del MRI, breve centrada en soluciones y narrativa. La tercera se dedica a la persona del terapeuta, con el trabajo sobre la familia de origen y la supervisión. La obra integra la Biblioteca de Psicología de Desclée De Brouwer.',
        'Tomamos como referencia la 2.ª edición de 2015. El ejemplar disponible puede corresponder a otra edición o reimpresión.',
      ],
      highlights_heading: 'Características de la obra',
      highlights: [
        'Edición de Alicia Moreno Fernández, con prólogo de Carlos E. Sluzki.',
        'Quince capítulos organizados en tres partes.',
        'Recorre siete modelos de terapia sistémica, de la estructural a la narrativa.',
        'Incluye evaluación familiar, ciclo vital y perspectiva de género.',
        'Cierra con capítulos sobre la familia de origen del terapeuta y la supervisión.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estás en formación o trabajás con familias y parejas, y querés comparar varios modelos sistémicos en un mismo manual. Si necesitás una edición o impresión específica, consultanos antes de comprar con el ISBN 9788433027375.',
      meta_description: 'Manual de terapia sistémica, editado por Alicia Moreno Fernández. Principios y herramientas de intervención. Desclée De Brouwer, ISBN 9788433027375.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_SISTEMICA,
    provenance: [
      desclee('9788433027375', ['description', 'author', 'publisher', 'edition']),
      Object.freeze({
        type: 'publisher', provider: 'Desclée De Brouwer',
        url: 'https://www.edesclee.com/images/pdfs/desclee_catalogo_humanidades_2025.pdf#page=38',
        relationship: 'exact_edition', isbn: '9788433027375', verified_at: '2026-12-10',
        fields: Object.freeze(['edition']),
      }),
      Object.freeze({
        type: 'commercial_reference', provider: 'Axón',
        url: 'https://axon.es/ficha/libros/9788433027375/manual-de-terapia-sistemica-principios-y-herramientas-de-intervencion',
        relationship: 'exact_edition', isbn: '9788433027375', verified_at: '2026-12-10',
        fields: Object.freeze(['edition', 'publication_year']),
      }),
    ],
  }),
  ficha({
    isbn: '9788433029508',
    listing: 'MLU625941540',
    editorial: {
      eyebrow: 'Terapia cognitivo-conductual · edición verificada',
      heading: 'Qué reúne el Manual de técnicas y terapias cognitivo conductuales, de Díaz García, Ruiz Fernández y Villalobos Crespo',
      paragraphs: [
        'El Manual de técnicas y terapias cognitivo conductuales, de Marta Isabel Díaz García, Mª Ángeles Ruiz Fernández y Arabella Villalobos Crespo, ofrece en doce capítulos un recorrido por la terapia cognitivo-conductual. Empieza por su historia, con sus tres generaciones, y por la evaluación conductual, y sigue con las técnicas operantes, las terapias de exposición y la desensibilización sistemática.',
        'Continúa con el modelado y el entrenamiento en habilidades, la terapia racional emotiva conductual, la terapia cognitiva y las técnicas de afrontamiento y solución de problemas. Los últimos capítulos se dedican al mindfulness, a las terapias de tercera generación y a otras técnicas de intervención. Es una edición de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Marta Isabel Díaz García, Mª Ángeles Ruiz Fernández y Arabella Villalobos Crespo.',
        'Doce capítulos que van de la historia de la terapia de conducta a las terapias de tercera generación.',
        'Incluye exposición, desensibilización sistemática, modelado y habilidades sociales.',
        'Trata la terapia racional emotiva conductual y la terapia cognitiva.',
        'Dedica capítulos al mindfulness y a las terapias de tercera generación.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás psicología o trabajás en clínica y querés un manual que ordene las técnicas cognitivo-conductuales por familias de intervención. Antes de comprar, compará el ISBN 9788433029508, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Manual de técnicas y terapias cognitivo conductuales, de Díaz García, Ruiz y Villalobos, ISBN 9788433029508: Desclée De Brouwer. Doce capítulos.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
    },
    schema: {},
    links: LINKS_COGNITIVA,
    provenance: [
      desclee('9788433029508', ['description', 'author', 'publisher']),
    ],
  }),
  ficha({
    isbn: '9788433015600',
    listing: 'MLU1045409526',
    editorial: {
      edition_is_reference: true,
      eyebrow: 'Psicoterapia e integración · edición de referencia',
      heading: 'Qué plantea La práctica de la psicoterapia, de Alberto Fernández Liria y Beatriz Rodríguez Vega',
      paragraphs: [
        'La práctica de la psicoterapia, con el subtítulo La construcción de narrativas terapéuticas, nació de las preguntas de alumnos y pacientes durante años de docencia compartida. La primera parte presenta los conceptos generales: las definiciones de psicoterapia, el constructivismo y las narrativas, y el movimiento hacia la integración, con las narrativas como marco.',
        'La segunda parte sigue el proceso psicoterapéutico: la indicación, las fases iniciales con la alianza de trabajo y el contrato, la formulación de casos y las fases intermedias, con la construcción de pautas-problema, la transferencia y los triángulos del conflicto. La tercera se dedica a la formación del terapeuta integrador, la supervisión y las cuestiones éticas. La obra integra la Biblioteca de Psicología de Desclée De Brouwer.',
        'Tomamos como referencia la 2.ª edición de 2002. El ejemplar disponible puede corresponder a otra edición o reimpresión.',
      ],
      highlights_heading: 'Características de la obra',
      highlights: [
        'Obra de Alberto Fernández Liria y Beatriz Rodríguez Vega.',
        'Tres partes sobre los conceptos, el proceso y la formación del terapeuta.',
        'Presenta las narrativas como marco para la integración en psicoterapia.',
        'Recorre el proceso: alianza, contrato, formulación de casos y pautas-problema.',
        'Incluye una parte sobre la formación y la supervisión del terapeuta integrador.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estás en formación como psicoterapeuta o querés revisar cómo se construye el proceso terapéutico desde un enfoque integrador y narrativo. Si necesitás una edición o impresión específica, consultanos antes de comprar con el ISBN 9788433015600.',
      meta_description: 'La práctica de la psicoterapia, de Fernández Liria y Rodríguez Vega. La construcción de narrativas terapéuticas. Desclée De Brouwer, ISBN 9788433015600.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: {},
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433015600', ['description', 'author', 'publisher', 'edition']),
      Object.freeze({
        type: 'library_catalog', provider: 'Euskariana',
        url: 'https://www.euskariana.euskadi.eus/euskadibib/es/bib/1118642.do?lo=grid&position=8&queryId=10431',
        relationship: 'exact_edition', isbn: '9788433015600', verified_at: '2026-12-10',
        fields: Object.freeze(['edition', 'publication_year']),
      }),
      Object.freeze({
        type: 'library_catalog', provider: 'Universidad Pontificia de Salamanca',
        url: 'https://catalogo.upsa.es/cgi-bin/koha/opac-ISBDdetail.pl?biblionumber=171021',
        relationship: 'exact_edition', isbn: '9788433015600', verified_at: '2026-12-10',
        fields: Object.freeze(['edition', 'publication_year']),
      }),
    ],
  }),
]);
