// SEO-FICHAS, lote 5 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y los lotes 2, 3 y 4.
// Cada dato sale de una fuente de la editorial que muestra el ISBN exacto:
//   - Desclée De Brouwer: el PDF oficial de la edición (edesclee.com/img/cms/pdfs/<ISBN>.pdf),
//     cuya página de derechos imprime el ISBN, el año y los créditos. La web de la
//     editorial bloquea la lectura automática, por eso las páginas de Desclée no se cargan
//     y se reconfirman a mano cuando haya acceso.
//   - Noveduc y Herder: la ficha técnica de la página de la editorial.
// El texto es de redacción propia. No contiene precio, stock, imágenes, título comercial
// ni URL comercial. Lo que la fuente no informa no se incluye.

const VERIFIED_AT = '2026-12-03';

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
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=teolog%C3%ADa', label: 'Explorar teología' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_5 = Object.freeze([
  ficha({
    isbn: '9788433032782',
    listing: 'MLU646615735',
    editorial: {
      eyebrow: 'Counselling y relaciones de ayuda · edición verificada',
      heading: 'Qué propone Profesionales compasivos, de Martínez-Cuevas, Bermejo y Barreto Martín',
      paragraphs: [
        'Profesionales compasivos, con el subtítulo La aceptación incondicional en las relaciones de ayuda, parte del counselling en las profesiones de ayuda y repasa sus presupuestos: la autonomía de quien es ayudado, la visión positiva de la persona, el peso de las actitudes de quien ayuda y la importancia del mundo afectivo. Después profundiza en la aceptación incondicional, en lo que implica para el ayudante y en los efectos que tiene en la persona ayudada.',
        'Es la edición de Desclée De Brouwer de 2024, con prólogo de José Carlos Bermejo y un apartado final de diez materiales para trabajar temas como la ternura, la presencia, la mirada, las heridas, la autoaceptación, la paciencia y la serenidad.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Ana Martínez-Cuevas, José Carlos Bermejo y Pilar Barreto Martín.',
        'Desarrolla la aceptación incondicional y sus componentes.',
        'Incluye capítulos sobre la mirada del otro y la autoaceptación de quien ayuda.',
        'Cierra con diez materiales para trabajar de forma práctica.',
        'Edición de Desclée De Brouwer, 2024, con prólogo de José Carlos Bermejo.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en una profesión de ayuda y querés revisar tu propia actitud al acompañar a otras personas. Antes de comprar, compará el ISBN 9788433032782, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Profesionales compasivos, ISBN 9788433032782: Desclée De Brouwer, 2024. La aceptación incondicional en las relaciones de ayuda.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2024' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433032782', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433031716',
    listing: 'MLU693489494',
    editorial: {
      eyebrow: 'Psicoterapia y relaciones de ayuda · edición verificada',
      heading: 'Qué plantea El sanador herido, de José Carlos Bermejo',
      paragraphs: [
        'El sanador herido, con el subtítulo Humanizar las relaciones de ayuda, trabaja una metáfora clásica: quien acompaña el sufrimiento de otros lleva también sus propias heridas. La primera parte recorre el origen de la idea, desde el mito de Quirón y la figura del Siervo de Jahvé hasta el arquetipo junguiano y el libro de H. Nouwen.',
        'La segunda parte lleva el modelo a la relación terapéutica: la empatía, las vulnerabilidades del ayudante, los tipos de herida, el nivel de herida tolerable y la supervisión. La tercera propone un horizonte de resiliencia para quienes ayudan. Es la edición de Desclée De Brouwer de 2022.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Recorre el mito de Quirón, el Siervo de Jahvé y el arquetipo junguiano.',
        'Dedica una parte a la relación terapéutica y a la supervisión de la herida del ayudante.',
        'Incluye un capítulo sobre humanizar la salud desde la narrativa.',
        'Cierra con una parte sobre resiliencia para quienes ayudan.',
        'Edición de Desclée De Brouwer, 2022.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si acompañás personas en situaciones de sufrimiento, desde la salud, la psicología o la ayuda social, y querés pensar cómo cuidar tu propia vulnerabilidad en el trabajo. Antes de comprar, compará el ISBN 9788433031716, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'El sanador herido de José Carlos Bermejo, ISBN 9788433031716: Desclée De Brouwer, 2022. Humanizar las relaciones de ayuda.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2022' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433031716', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433032294',
    listing: 'MLU748507834',
    editorial: {
      eyebrow: 'Psicoterapia y trauma · edición verificada',
      heading: 'Qué propone Aprendiendo a habitarnos, de Pepa Horno Goicoechea',
      paragraphs: [
        'Aprendiendo a habitarnos, con el subtítulo Un modelo de intervención psicoterapéutica con personas con historia de trauma, usa la metáfora de un edificio para pensar el proceso terapéutico. Se organiza en cuatro partes: el encuadre del proceso, la definición de los objetivos, los elementos del edificio y el cierre.',
        'Entre esos elementos trabaja los modelos vinculares, la memoria corporal propia y familiar y el abordaje del trauma, con el trabajo corporal como parte del proceso. Es la edición de Desclée De Brouwer de 2023, con prólogo de Begoña Aznárez.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Modelo de intervención para personas con historia de trauma, de Pepa Horno Goicoechea.',
        'Cuatro partes: encuadre, objetivos, elementos del edificio y cierre del proceso.',
        'Trabaja modelos vinculares y la diferencia entre interacción, afectividad, vínculo y apego.',
        'Incluye la memoria corporal y la narrativa interna del trauma.',
        'Edición de Desclée De Brouwer, 2023, con prólogo de Begoña Aznárez.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés la psicoterapia o la intervención con personas que atravesaron situaciones de trauma y buscás un marco claro para el encuadre y el cierre del proceso. Antes de comprar, compará el ISBN 9788433032294, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Aprendiendo a habitarnos de Pepa Horno Goicoechea, ISBN 9788433032294: Desclée De Brouwer, 2023. Psicoterapia y trauma.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2023' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433032294', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433031549',
    listing: 'MLU646512605',
    editorial: {
      eyebrow: 'Espiritualidad y depresión · edición verificada',
      heading: 'Qué propone Espiritualidad para la depresión, de Rafael Pardo',
      paragraphs: [
        'Espiritualidad para la depresión, de Rafael Pardo, reúne apartados breves en siete capítulos: la compasión hacia uno mismo, cómo trabajar la mente reactiva, recuperar los valores íntimos, el autocuidado, la aceptación, activar la conducta y mindfulness.',
        'Su rasgo propio es que dialoga con pasajes del Evangelio a lo largo del libro, por ejemplo al hablar de descansar o de caminar meditando. Es la edición de Desclée De Brouwer, publicada en Bilbao en 2021.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Siete capítulos con apartados breves, de lectura gradual.',
        'Incluye autocuidado, aceptación y activación de la conducta.',
        'Un capítulo dedicado a mindfulness y Evangelio.',
        'Obra de Rafael Pardo.',
        'Edición de Desclée De Brouwer, 2021.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una lectura de acompañamiento si atravesás una depresión, o acompañás a alguien que la atraviesa, y te resulta cercano un lenguaje espiritual cristiano, siempre junto con la atención profesional. Antes de comprar, compará el ISBN 9788433031549, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Espiritualidad para la depresión de Rafael Pardo, ISBN 9788433031549: Desclée De Brouwer, 2021. Siete capítulos con mirada cristiana.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { publication_year: '2021' },
    },
    schema: {},
    links: LINKS_ESPIRITUALIDAD,
    provenance: [
      desclee('9788433031549', ['description', 'author', 'publisher', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433032065',
    listing: 'MLU693129168',
    editorial: {
      eyebrow: 'Psicología clínica · edición verificada',
      heading: 'Qué propone Cómo asumir la incertidumbre, de Isabel Caro Gabalda',
      paragraphs: [
        'Cómo asumir la incertidumbre, con el subtítulo Una perspectiva psicoterapéutica, tiene prólogo de Manuel Villegas Besora. La primera parte plantea la incertidumbre desde la psicología clínica y desde la Semántica General de Korzybski, y la relaciona con la búsqueda de control.',
        'La segunda parte lleva el tema a la práctica: las técnicas principales de la Terapia Lingüística de Evaluación, el foco en el aquí y ahora y la no anticipación, y dejar el control, tanto en sesión como en tareas fuera de ella. Incluye casos clínicos con sesiones comentadas y un capítulo para cuando las cosas no funcionan. Pertenece a la Biblioteca de Psicología de Desclée De Brouwer, edición de 2022.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Isabel Caro Gabalda, con prólogo de Manuel Villegas Besora.',
        'Dos partes: perspectiva teórica y perspectiva psicoterapéutica de la incertidumbre.',
        'Presenta las técnicas de la Terapia Lingüística de Evaluación.',
        'Incluye casos clínicos y un capítulo sobre cuando el tratamiento no funciona.',
        'Biblioteca de Psicología, Desclée De Brouwer, 2022.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicoterapia o estudiás psicología clínica y querés herramientas concretas para acompañar a quienes les cuesta tolerar la incertidumbre. Antes de comprar, compará el ISBN 9788433032065, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Cómo asumir la incertidumbre de Isabel Caro Gabalda, ISBN 9788433032065: Biblioteca de Psicología, Desclée De Brouwer, 2022.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología', publication_year: '2022' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433032065', ['description', 'author', 'publisher', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433030757',
    listing: 'MLU646552103',
    editorial: {
      eyebrow: 'Terapia de aceptación y compromiso · edición verificada',
      heading: 'Qué propone ACT en la práctica clínica para la depresión y la ansiedad',
      paragraphs: [
        'ACT en la práctica clínica para la depresión y la ansiedad, de Michael P. Twohig y Steven C. Hayes, lleva como subtítulo Una guía sesión a sesión para maximizar los resultados. Es la traducción de ACT Verbatim for Depression & Anxiety, un libro de transcripciones comentadas para aprender la terapia de aceptación y compromiso.',
        'Abre con una introducción a los seis procesos ACT esenciales y después sigue un caso a lo largo de diez sesiones: en cada una incluye la transcripción y un comentario final. Los temas van del control y el yo como contexto a la aceptación, la defusión, la exposición imaginaria, la autocompasión y los valores. Es la edición de Desclée De Brouwer de 2019, de su Biblioteca de Psicología.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autoría de Michael P. Twohig y Steven C. Hayes, con traducción de Rafael Fernández de Maruri.',
        'Introducción a los seis procesos ACT esenciales.',
        'Diez sesiones con transcripción y comentario final.',
        'Incluye trabajo con aceptación, defusión, autocompasión y valores.',
        'Biblioteca de Psicología, Desclée De Brouwer, 2019.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés la psicoterapia o estás en formación y querés ver cómo se aplica ACT dentro de una sesión, con el razonamiento del terapeuta a la vista. Antes de comprar, compará el ISBN 9788433030757, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'ACT en la práctica clínica para la depresión y la ansiedad, ISBN 9788433030757: Twohig y Hayes, Desclée De Brouwer, 2019.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología', publication_year: '2019' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433030757', ['description', 'author', 'publisher', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433031235',
    listing: 'MLU685171116',
    editorial: {
      eyebrow: 'Terapia cognitivo conductual y mindfulness · edición verificada',
      heading: 'Qué propone el Manual clínico de terapia cognitivo conductual con mindfulness integrado',
      paragraphs: [
        'El Manual clínico de terapia cognitivo conductual con mindfulness integrado, de Bruno A. Cayoun, Sarah E. Francis y Alice G. Shires, lleva como subtítulo Guía paso a paso para terapeutas. Es la traducción de The Clinical Handbook of Mindfulness-integrated Cognitive Behavior Therapy.',
        'La primera parte presenta los principios de la TCCMi, sus cuatro etapas, el marco teórico, la evidencia y cómo prepararse para aplicarla. La segunda recorre diez sesiones, cada una con su versión para clientes individuales y para grupos. La tercera reúne los resúmenes semanales. Es la edición de Desclée De Brouwer de 2020, de su Biblioteca de Psicología.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autoría de Bruno A. Cayoun, Sarah E. Francis y Alice G. Shires, con traducción de Fernando Montesinos Pons.',
        'Diez sesiones con aplicación para clientes individuales y para grupos.',
        'Incluye marco teórico, evidencia empírica y adecuación del cliente.',
        'Apéndice con resúmenes del contenido semanal.',
        'Biblioteca de Psicología, Desclée De Brouwer, 2020.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en psicoterapia y querés una guía ordenada, sesión por sesión, para incorporar mindfulness a la terapia cognitivo conductual, en consulta individual o grupal. Antes de comprar, compará el ISBN 9788433031235, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Manual clínico de TCC con mindfulness integrado, ISBN 9788433031235: Cayoun, Francis y Shires, Desclée De Brouwer, 2020.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología', publication_year: '2020' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433031235', ['description', 'author', 'publisher', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433030238',
    listing: 'MLU853004514',
    editorial: {
      eyebrow: 'Terapia metacognitiva · edición verificada',
      heading: 'Qué propone Terapia metacognitiva para la ansiedad y la depresión, de Adrian Wells',
      paragraphs: [
        'Terapia metacognitiva para la ansiedad y la depresión, de Adrian Wells, es la traducción de Metacognitive Therapy for Anxiety and Depression. Empieza por la teoría y la naturaleza de la terapia metacognitiva, sigue con la evaluación y las habilidades fundamentales, y presenta técnicas de entrenamiento de la atención y de mindfulness desapegado.',
        'Después dedica un capítulo a cada cuadro: trastorno de ansiedad generalizada, estrés postraumático, trastorno obsesivo-compulsivo y trastorno depresivo mayor. Cierra con la evidencia de la teoría y con apéndices que incluyen cuestionarios como el MCQ-30. Es de la Biblioteca de Psicología de Desclée De Brouwer; según su página de derechos, tuvo una primera edición en enero de 2019 y una segunda en enero de 2023.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autoría de Adrian Wells, con traducción de Fernando Mora.',
        'Capítulos por trastorno: ansiedad generalizada, estrés postraumático, obsesivo-compulsivo y depresión mayor.',
        'Técnicas de entrenamiento de la atención y de mindfulness desapegado.',
        'Apéndices con cuestionarios, entre ellos el MCQ-30.',
        'Biblioteca de Psicología, Desclée De Brouwer, 2ª edición.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés la psicología clínica y querés conocer un modelo centrado en cómo respondemos a los propios pensamientos, con evaluación y técnicas para cada cuadro. Antes de comprar, compará el ISBN 9788433030238, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Terapia metacognitiva para la ansiedad y la depresión de Adrian Wells, ISBN 9788433030238: Biblioteca de Psicología, Desclée De Brouwer.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433030238', ['description', 'author', 'publisher', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788433031143',
    listing: 'MLU678034726',
    editorial: {
      eyebrow: 'Psicoterapia psicodinámica · edición verificada',
      heading: 'Qué propone Terapia psicodinámica para la patología de la personalidad',
      paragraphs: [
        'Terapia psicodinámica para la patología de la personalidad, de Eve Caligor, Otto F. Kernberg, John F. Clarkin y Frank E. Yeomans, lleva como subtítulo Tratamiento del funcionamiento intrapsíquico e interpersonal. Describe la personalidad y sus trastornos desde la teoría de las relaciones objetales y presenta la psicoterapia centrada en la transferencia en su versión ampliada.',
        'El libro avanza por seis secciones: el modelo teórico, la visión general del tratamiento, la consulta y la planificación, el encuadre, las técnicas y tácticas, y las fases del tratamiento. Incluye una videoguía y un apéndice de recursos. Es la edición de Desclée De Brouwer de 2020, con traducción de Francisco Campillo Ruiz, de su Biblioteca de Psicología.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autoría de Eve Caligor, Otto F. Kernberg, John F. Clarkin y Frank E. Yeomans.',
        'Marco de la teoría de las relaciones objetales.',
        'Seis secciones, de la evaluación y el encuadre a las fases del tratamiento.',
        'Incluye videoguía y apéndice de recursos.',
        'Biblioteca de Psicología, Desclée De Brouwer, 2020.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés la psicoterapia o la psiquiatría y querés un marco psicodinámico para evaluar y tratar trastornos de la personalidad. Antes de comprar, compará el ISBN 9788433031143, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Terapia psicodinámica para la patología de la personalidad, ISBN 9788433031143: Caligor, Kernberg, Clarkin y Yeomans, Desclée De Brouwer, 2020.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología', publication_year: '2020' },
    },
    schema: {},
    links: LINKS_PSICOANALISIS,
    provenance: [
      desclee('9788433031143', ['description', 'author', 'publisher', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788433028839',
    listing: 'MLU1304008698',
    editorial: {
      eyebrow: 'Psicoterapia psicodinámica · edición verificada',
      heading: 'Qué propone Psicoterapia centrada en la transferencia, de Yeomans, Clarkin y Kernberg',
      paragraphs: [
        'Psicoterapia centrada en la transferencia, con el subtítulo Su aplicación al trastorno límite de la personalidad, es un manual clínico para profesionales de Frank E. Yeomans, John F. Clarkin y Otto F. Kernberg. Parte de la organización normal y anormal de la personalidad y del desarrollo empírico del tratamiento.',
        'Luego recorre las estrategias, la fase de valoración y selección, el contrato y el encuadre, las técnicas momento a momento y las tácticas para problemas clínicos específicos. Sigue con las fases inicial, intermedia y avanzada del tratamiento y con las trayectorias del cambio. Incluye una videoguía. Es de la Biblioteca de Psicología de Desclée De Brouwer; su página de derechos registra una primera edición en noviembre de 2016 y una segunda en septiembre de 2022.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Manual clínico de Frank E. Yeomans, John F. Clarkin y Otto F. Kernberg.',
        'Aplicación al trastorno límite de la personalidad.',
        'Recorre valoración, encuadre, técnicas y fases inicial, intermedia y avanzada.',
        'Incluye videoguía y referencias bibliográficas.',
        'Biblioteca de Psicología, Desclée De Brouwer, 2ª edición.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con pacientes con organización límite de la personalidad y querés un manual que acompañe el tratamiento paso a paso. Antes de comprar, compará el ISBN 9788433028839, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Psicoterapia centrada en la transferencia, ISBN 9788433028839: Yeomans, Clarkin y Kernberg, Biblioteca de Psicología, Desclée De Brouwer.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología' },
    },
    schema: {},
    links: LINKS_PSICOANALISIS,
    provenance: [
      desclee('9788433028839', ['description', 'author', 'publisher', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788433029102',
    listing: 'MLU625756445',
    editorial: {
      eyebrow: 'Terapia dialéctico conductual · edición verificada',
      heading: 'Qué propone el Manual práctico de terapia dialéctico conductual',
      paragraphs: [
        'El Manual práctico de terapia dialéctico conductual, de Matthew McKay, Jeffrey C. Wood y Jeffrey Brantley, lleva como subtítulo Ejercicios prácticos de TDC para aprendizaje de Mindfulness, Eficacia Interpersonal, Regulación Emocional y Tolerancia a la Angustia. Es un cuaderno de ejercicios que abre con una visión general del tratamiento.',
        'Trabaja cada habilidad en un capítulo básico y otro avanzado: tolerancia al malestar, mindfulness, regulación emocional y eficacia interpersonal. Termina con un capítulo para integrarlo todo y con las referencias. Es la traducción de Ramiro J. Álvarez, de la Biblioteca de Psicología de Desclée De Brouwer; su página de derechos registra reediciones desde la primera, de abril de 2017.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autoría de Matthew McKay, Jeffrey C. Wood y Jeffrey Brantley.',
        'Cuatro grupos de habilidades con capítulos básicos y avanzados.',
        'Ejercicios prácticos para aprender cada habilidad.',
        'Un capítulo final para integrar todas las habilidades.',
        'Biblioteca de Psicología, Desclée De Brouwer, con traducción de Ramiro J. Álvarez.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si hacés terapia dialéctico conductual, o la ofrecés, y buscás un cuaderno de ejercicios para practicar las habilidades entre sesiones. Antes de comprar, compará el ISBN 9788433029102, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Manual práctico de terapia dialéctico conductual, ISBN 9788433029102: McKay, Wood y Brantley, Biblioteca de Psicología, Desclée De Brouwer.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433029102', ['description', 'author', 'publisher', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788433039873',
    listing: 'MLU700358267',
    editorial: {
      eyebrow: 'Terapia cognitiva · edición verificada',
      heading: 'Qué ofrece Terapia cognitiva de la depresión, de Beck, Rush, Shaw, Emery, DeRubeis y Hollon',
      paragraphs: [
        'Terapia cognitiva de la depresión, de Aaron T. Beck, A. John Rush, Brian F. Shaw, Gary Emery, Robert J. DeRubeis y Steven D. Hollon, se presenta en esta edición como 2ª edición revisada y ampliada, con prólogo de David M. Clark y prólogo a la edición española de Isabel Caro Gabalda. Es la traducción de Cognitive Therapy of Depression, Second Edition.',
        'Recorre la visión general del modelo, el papel de la emoción y la relación terapéutica, la estructura de la entrevista, la sesión inicial, las técnicas conductuales y cognitivas, los esquemas y las creencias centrales, los trastornos comórbidos y el tratamiento del paciente suicida. Sigue con las tareas para casa, la terminación y prevención de recaídas, un ejemplo de caso ampliado y un capítulo sobre terapia cognitiva y medicamentos antidepresivos. Es de la Biblioteca de Psicología de Desclée De Brouwer.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '2ª edición revisada y ampliada, con traducción de Fernando Montesinos Pons.',
        'Prólogo de David M. Clark y prólogo a la edición española de Isabel Caro Gabalda.',
        'Incluye un ejemplo de caso ampliado y un capítulo sobre medicación antidepresiva.',
        'Cubre esquemas, tareas para casa y prevención de recaídas.',
        'Biblioteca de Psicología, Desclée De Brouwer.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés o estudiás psicología clínica y querés el texto de referencia de la terapia cognitiva de la depresión en su edición ampliada. Antes de comprar, compará el ISBN 9788433039873, que identifica esta edición de Desclée De Brouwer.',
      meta_description: 'Terapia cognitiva de la depresión, ISBN 9788433039873: Beck, Rush, Shaw, Emery, DeRubeis y Hollon, 2ª edición revisada y ampliada, Desclée De Brouwer.',
    },
    facts: {
      publisher: 'Desclée De Brouwer',
      bibliographic: { collection: 'Biblioteca de Psicología' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      desclee('9788433039873', ['description', 'author', 'publisher', 'collection']),
    ],
  }),
  ficha({
    isbn: '9789875387669',
    listing: 'MLU657093166',
    editorial: {
      eyebrow: 'Clínica con infancias · edición verificada',
      heading: 'Qué plantea La niñez infectada, de Esteban Levin',
      paragraphs: [
        'La niñez infectada, con el subtítulo Juego, educación y clínica en tiempo de aislamiento, reúne el pensamiento clínico de Esteban Levin frente al confinamiento de 2020. Propone que el juego, la ficción y la imagen del cuerpo permiten a los niños salir de la soledad del aislamiento y recrear otra escena, en una zona de subjetividad que llama tercer tiempo.',
        'Recorre escenas con niños, la función del amigo, la comunidad educativa frente al encierro, el juego del cuerpo y el encuentro entre nietos y abuelos en tiempo de distancia. Es la edición de Noveduc, de la colección Conjunciones, publicada en julio de 2020. Según la ficha de la editorial, tiene 176 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Mirada clínica sobre juego, ficción e imagen del cuerpo en la infancia.',
        'Once capítulos más introducción y epílogo.',
        'Incluye la comunidad educativa y el vínculo entre nietos y abuelos.',
        'Colección Conjunciones, de Noveduc, julio de 2020.',
        '176 páginas, de 15 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con niñas y niños desde la clínica o la educación y te interesa pensar el lugar del juego y del cuerpo cuando la vida cotidiana se interrumpe. Antes de comprar, compará el ISBN 9789875387669, que identifica esta edición de Noveduc.',
      meta_description: 'La niñez infectada de Esteban Levin, ISBN 9789875387669: Noveduc, colección Conjunciones, 2020, 176 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 176,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones', publication_year: '2020' },
    },
    schema: {},
    links: LINKS_INFANCIA,
    provenance: [
      publisher('Noveduc', 'https://noveduc.com/productos/ninez-infectada-la/', '9789875387669',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789875385795',
    listing: 'MLU679618910',
    editorial: {
      eyebrow: 'Psicoanálisis y trabajo social · edición verificada',
      heading: 'Qué propone El psicoanálisis en situaciones sociales críticas, de Jorge Broide y Emilia Estivalet Broide',
      paragraphs: [
        'El psicoanálisis en situaciones sociales críticas, con el subtítulo Metodología clínica e intervenciones, propone un diálogo con psicoanalistas, educadores y trabajadores sociales que trabajan en contextos de exclusión y violencia. Llama situaciones sociales críticas a las urgencias sociales actuales que interrogan la teoría y la práctica del analista.',
        'Reúne relatos y reflexiones sobre formación, capacitación y supervisión con equipos de salud y asistencia social, sobre la atención de adolescentes en conflicto con la ley y de personas en situación de calle, y sobre la construcción de políticas públicas. Es la edición de Noveduc, de la colección Conjunciones, publicada en julio de 2018, con prólogo de Carmen Rodríguez, Daniel Korinfeld y Graciela Frigerio. Según la ficha de la editorial, tiene 176 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Método de atención basado en los anclajes del sujeto y en dispositivos clínicos.',
        'Trabajo grupal, transferencia y territorio como ejes de la práctica.',
        'Experiencias con política pública, hospital y economía solidaria.',
        'Colección Conjunciones, de Noveduc, julio de 2018.',
        '176 páginas, de 15 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés el psicoanálisis, la educación o el trabajo social en comunidades atravesadas por la exclusión y buscás un método de trabajo clínico en el territorio. Antes de comprar, compará el ISBN 9789875385795, que identifica esta edición de Noveduc.',
      meta_description: 'El psicoanálisis en situaciones sociales críticas, ISBN 9789875385795: Broide y Estivalet Broide, Noveduc, 2018, 176 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 176,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones', publication_year: '2018' },
    },
    schema: {},
    links: LINKS_PSICOANALISIS,
    provenance: [
      publisher('Noveduc', 'https://noveduc.com/productos/psicoanalisis-en-situaciones-sociales-criticas-el', '9789875385795',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788425421709',
    listing: 'MLU925764074',
    editorial: {
      eyebrow: 'Psicoterapia de pareja · edición verificada',
      heading: 'Qué propone Lograr el amor en la pareja, de Johannes Neuhauser',
      paragraphs: [
        'Lograr el amor en la pareja, con el subtítulo El trabajo terapéutico de Bert Hellinger con parejas, presenta según la editorial una síntesis de 25 años de experiencia de Bert Hellinger con parejas. Johannes Neuhauser, como editor, ordena el material en torno al ciclo vital de la relación: el enamoramiento, el vínculo, la paternidad o la esterilidad compartidas, las crisis, la separación o el nuevo comienzo, el envejecer juntos y la muerte.',
        'Mira también las implicaciones de las familias de origen y su solución, con ejemplos del trabajo con Constelaciones Familiares y con grupos de parejas. Es la edición de Herder Editorial, publicada en abril de 2001, con traducción de Sylvia Kabelka. Según la ficha de la editorial, tiene 336 páginas, es de tapa blanda y mide 14,1 × 21,6 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Material de Bert Hellinger sobre parejas, editado por Johannes Neuhauser.',
        'Sigue el ciclo vital de la relación, del enamoramiento al envejecer juntos.',
        'Ejemplos de Constelaciones Familiares y de trabajo con grupos de parejas.',
        'Traducción de Sylvia Kabelka del original Wie Liebe gelingt.',
        '336 páginas en tapa blanda, de 14,1 × 21,6 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si buscás comprender las etapas de una relación de pareja, o si trabajás con individuos, parejas y familias desde el campo psicosocial. Antes de comprar, compará el ISBN 9788425421709, que identifica esta edición de Herder.',
      meta_description: 'Lograr el amor en la pareja, ISBN 9788425421709: trabajo terapéutico de Bert Hellinger con parejas, Herder, 2001, 336 páginas.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 336,
      dimensions_text: '14,1 × 21,6 cm',
      bibliographic: { format: 'Tapa blanda', publication_year: '2001' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Herder Editorial', 'https://herdereditorial.com/lograr-el-amor-en-la-pareja-9788425421709', '9788425421709',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year']),
    ],
  }),
]);
