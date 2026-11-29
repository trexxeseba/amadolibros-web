// SEO-FICHAS (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Cada dato sale de la página de la editorial para el ISBN exacto (más una base
// bibliográfica donde se indica). El texto es de redacción propia. No contiene
// precio, stock, imágenes, título comercial ni URL comercial. Lo que no se pudo
// confirmar en la fuente no se incluye.

const VERIFIED_AT = '2026-11-29';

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

function database(provider, url, isbn, fields) {
  return Object.freeze({
    type: 'bibliographic_database',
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
  { href: '/catalogo?q=psicoterapia', label: 'Explorar psicoterapia y psicoanálisis' },
];
const LINKS_MEDICINA = [
  { href: '/catalogo?q=medicina', label: 'Ver más libros de medicina' },
  { href: '/catalogo?q=enfermer%C3%ADa', label: 'Explorar enfermería y ciencias de la salud' },
];

export const BOOK_EDITORIAL_SEO_FICHAS = Object.freeze([
  ficha({
    isbn: '9788423367221',
    listing: 'MLU719905398',
    editorial: {
      eyebrow: 'Psicoterapia en relatos · edición verificada',
      heading: 'Qué reúne Verdugo del amor, de Irvin D. Yalom',
      paragraphs: [
        'Verdugo del amor. Historias de psicoterapia reúne diez relatos clínicos de Irvin D. Yalom. En cada uno acompaña a un paciente distinto, con problemas como la soledad, el desprecio hacia uno mismo, la depresión y el duelo, el amor obsesivo, la conducta sexual compulsiva y las dependencias emocionales.',
        'Esta es la edición de Ediciones Destino (Planeta) de 2025, con traducción de Rolando Costa Picazo. Tiene 384 páginas, llega en rústica con solapas y mide 14,5 × 22,7 cm. El título original es Love\'s Executioner.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Diez historias de psicoterapia contadas como relatos.',
        'Casos de soledad, duelo, depresión, amor obsesivo y dependencias emocionales.',
        'Traducción de Rolando Costa Picazo del original Love\'s Executioner.',
        '384 páginas en rústica con solapas, de 14,5 × 22,7 cm.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si te interesan las historias humanas detrás de una psicoterapia contadas con ritmo de relato. Antes de comprar, compará el ISBN 9788423367221 con la edición que necesitás: identifica la de Ediciones Destino de 2025.',
      meta_description: 'Verdugo del amor de Irvin D. Yalom, ISBN 9788423367221: diez relatos de psicoterapia en la edición de Destino 2025, 384 páginas. Disponible en Uruguay.',
    },
    facts: {
      publisher: 'Ediciones Destino',
      pages: 384,
      dimensions_text: '14,5 × 22,7 cm',
      bibliographic: { language: 'Español', format: 'Rústica con solapas', publication_year: '2025' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Ediciones Destino)', 'https://www.planetadelibros.com/libro-verdugo-del-amor/414210', '9788423367221',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'publication_year', 'contents']),
    ],
  }),
  ficha({
    isbn: '9788425449000',
    listing: 'MLU636736169',
    editorial: {
      eyebrow: 'Psicoterapia infantojuvenil · edición verificada',
      heading: 'Qué ofrece el tratamiento basado en la mentalización para niños',
      paragraphs: [
        'Tratamiento basado en la mentalización para niños. Aplicaciones clínicas en el contexto actual es una obra editada por Norka T. Malberg y Mark Dangerfield, con prólogo de Nick Midgley. Presenta el modelo MBT-C, un tratamiento de duración limitada pensado para niños en edad escolar, con sus fundamentos teóricos y sus principios clínicos.',
        'El recorrido incluye el trabajo con trauma relacional (seis casos de niños y adolescentes), la adaptación del modelo a la neurodiversidad con casos de niños con trastorno del espectro autista, el trabajo con familias y escuelas, y su uso en la salud mental infantojuvenil pública. La edición de Herder de 2023 tiene 496 páginas en rústica, de 14 × 22 cm.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        'Fundamentos teóricos y principios clínicos del MBT-C.',
        'Seis casos de niños y adolescentes con experiencias relacionales adversas.',
        'Adaptaciones para niños con trastorno del espectro autista, incluida la terapia virtual.',
        'Trabajo con padres, familias y entorno escolar.',
        '496 páginas en rústica, de 14 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás o te formás en salud mental con niños y adolescentes y querés ver el modelo aplicado a casos concretos. Antes de comprar, compará el ISBN 9788425449000, que identifica esta edición de Herder de 2023.',
      meta_description: 'Tratamiento basado en la mentalización para niños (Malberg y Dangerfield), ISBN 9788425449000: edición Herder 2023 de 496 páginas con casos clínicos.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 496,
      dimensions_text: '14 × 22 cm',
      bibliographic: { language: 'Español', format: 'Rústica', publication_year: '2023' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Herder Editorial (avance con índice)', 'https://herdereditorial.com/cdn/api/content/file/9788425449000AVPDF.pdf/', '9788425449000',
        ['title', 'authors', 'publisher', 'publication_year', 'contents']),
      publisher('Herder Editorial (ficha de Herder México)', 'https://herder.com.mx/en/node/62930', '9788425449000',
        ['publisher', 'pages', 'dimensions', 'format', 'contents']),
    ],
  }),
  ficha({
    isbn: '9788449341489',
    listing: 'MLU694799854',
    editorial: {
      eyebrow: 'Terapia de aceptación y compromiso · edición verificada',
      heading: 'Qué propone Una mente liberada, de Steven C. Hayes',
      paragraphs: [
        'Una mente liberada. La guía esencial de la terapia de aceptación y compromiso (ACT) es la obra de Steven C. Hayes, psicólogo clínico y creador de la ACT. Plantea las dificultades de la vida como algo que se acepta y con lo que se trabaja, en lugar de algo que hay que eliminar, y ofrece herramientas prácticas para acompañar ese camino de bienestar psicológico.',
        'Esta edición de Paidós, de la colección Divulgación, es de 2023 e incluye un nuevo prólogo de Rafael Santandreu. La traducción es de Montserrat Asensio Fernández a partir de A Liberated Mind. Tiene 496 páginas, llega en rústica con solapas y mide 15,5 × 23,3 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Guía de la terapia de aceptación y compromiso (ACT) escrita por su creador.',
        'Herramientas prácticas para quien lee.',
        'Edición 2023 con nuevo prólogo de Rafael Santandreu.',
        '496 páginas en rústica con solapas, de 15,5 × 23,3 cm.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés conocer la ACT con un libro de divulgación, escrito por su creador y con herramientas para aplicar. Antes de comprar, compará el ISBN 9788449341489, que identifica esta edición de Paidós de 2023.',
      meta_description: 'Una mente liberada de Steven C. Hayes, ISBN 9788449341489: guía de la terapia de aceptación y compromiso, edición Paidós 2023 de 496 páginas.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 496,
      dimensions_text: '15,5 × 23,3 cm',
      bibliographic: { language: 'Español', format: 'Rústica con solapas', publication_year: '2023', collection: 'Divulgación' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com/libro-una-mente-liberada/382810', '9788449341489',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'publication_year', 'collection', 'contents']),
    ],
  }),
  ficha({
    isbn: '9788413820330',
    listing: 'MLU717810332',
    editorial: {
      eyebrow: 'Anatomía · 9.ª edición verificada',
      heading: 'Qué incluye el Atlas de anatomía humana de Rohen, Yokochi y Lütjen-Drecoll',
      paragraphs: [
        'El Atlas de anatomía humana. Estudio fotográfico del cuerpo humano, 9.ª edición, combina fotografías de disección humana con esquemas simplificados, e incorpora imágenes de tomografía computada y resonancia magnética para vincular la anatomía con la práctica clínica. Son alrededor de 1.308 ilustraciones a todo color, con fotografías, dibujos e imágenes radiológicas renovados.',
        'Los capítulos siguen el orden habitual de la sala de disección, en tres bloques: anatomía general y aparato locomotor, órganos internos, y cabeza, cuello y cerebro. Un apéndice-resumen de músculos, vasos y nervios ayuda a la memorización. Es la edición de Elsevier de 2021, de 608 páginas, en español.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Fotografías de disección combinadas con esquemas simplificados.',
        'Imágenes de tomografía y resonancia para relacionar anatomía y clínica.',
        'Capítulos ordenados según la secuencia de la sala de disección.',
        'Apéndice-resumen de músculos, vasos y nervios.',
        '9.ª edición de Elsevier, 2021, con 608 páginas.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás anatomía o ciencias de la salud y buscás un atlas fotográfico que conecte la imagen con la clínica. Antes de comprar, compará el ISBN 9788413820330 y la 9.ª edición con la que pide tu curso.',
      meta_description: 'Atlas de anatomía humana de Rohen, Yokochi y Lütjen-Drecoll, 9.ª edición, ISBN 9788413820330: Elsevier 2021, 608 páginas y 1.308 ilustraciones.',
    },
    facts: {
      publisher: 'Elsevier',
      pages: 608,
      bibliographic: { language: 'Español', edition: '9.ª edición', publication_year: '2021' },
    },
    schema: { bookEdition: '9.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/atlas-de-anatomia-humana/rohen/978-84-1382-033-0', '9788413820330',
        ['description', 'publisher', 'edition', 'publication_year', 'language']),
      publisher('Elsevier (copias de inspección)', 'https://www.inspectioncopy.elsevier.com/book/details/9788413820330', '9788413820330',
        ['pages', 'edition', 'publication_year', 'contents', 'illustrations']),
      database('Open Library', 'https://openlibrary.org/isbn/9788413820330.json', '9788413820330',
        ['authors', 'publisher', 'pages']),
    ],
  }),
  ficha({
    isbn: '9788491134954',
    listing: 'MLU699884478',
    editorial: {
      eyebrow: 'Medicina de urgencias · 5.ª edición verificada',
      heading: 'Qué reúne el Compendio de medicina de urgencias',
      paragraphs: [
        'El Compendio de medicina de urgencias. Guía terapéutica de bolsillo, de Luis Jiménez Murillo y F. Javier Montero Pérez, organiza la atención de urgencias en 22 secciones y 185 capítulos, con índice alfabético para consultar rápido. Es la 5.ª edición de Elsevier, publicada en 2021.',
        'Cubre soporte vital básico, avanzado y pediátrico; urgencias cardiovasculares, respiratorias, digestivas y neurológicas; endocrino-metabólicas, infecciosas, oncológicas y hematológicas; intoxicaciones; y urgencias de otorrinolaringología, oftalmología, traumatología, dermatología, pediatría y ginecología y obstetricia. Suma capítulos de analgesia y sedación, ventilación no invasiva, mantenimiento del donante de órganos y manejo de COVID-19.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        '22 secciones y 185 capítulos, con índice alfabético.',
        'Soporte vital básico, avanzado y pediátrico.',
        'Intoxicaciones agudas y urgencias por agentes físicos y químicos.',
        'Analgesia, sedación y ventilación no invasiva.',
        '5.ª edición de Elsevier, 2021, en formato de bolsillo.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos residente, médico de urgencias, parte de enfermería o estudiás una carrera de salud y querés una guía terapéutica de consulta rápida. Antes de comprar, compará el ISBN 9788491134954 y la 5.ª edición con la que necesitás.',
      meta_description: 'Compendio de medicina de urgencias, guía terapéutica de bolsillo, 5.ª edición, ISBN 9788491134954: Elsevier 2021, 22 secciones y 185 capítulos.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '5.ª edición', publication_year: '2021' },
    },
    schema: { bookEdition: '5.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/compendio-de-medicina-de-urgencias/jimenez-murillo/978-84-9113-495-4', '9788491134954',
        ['description', 'authors', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788491134046',
    listing: 'MLU661221510',
    editorial: {
      eyebrow: 'Enfermería · 7.ª edición verificada',
      heading: 'Qué ofrece la Clasificación de Intervenciones de Enfermería (NIC)',
      paragraphs: [
        'La Clasificación de Intervenciones de Enfermería (NIC), 7.ª edición, de Howard K. Butcher, Gloria M. Bulechek, Joanne M. Dochterman y Cheryl M. Wagner, estandariza el lenguaje de la práctica, la docencia y la investigación en enfermería. La edición de Elsevier se publicó en noviembre de 2018 y suma 15 intervenciones nuevas y numerosas revisiones.',
        'La obra tiene cinco partes: el uso de la NIC en la práctica, la docencia y la investigación; la taxonomía; la clasificación completa en orden alfabético, con 565 intervenciones que traen definición, lista de actividades, historial de publicación y referencias; las intervenciones esenciales de 53 especialidades de enfermería; y el tiempo y el nivel de formación que requiere cada intervención.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        '565 intervenciones con definición, actividades y referencias.',
        'Intervenciones esenciales para 53 especialidades de enfermería.',
        'Taxonomía de las intervenciones y guía de uso en práctica, docencia e investigación.',
        '15 intervenciones nuevas en esta 7.ª edición.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás, enseñás o investigás en enfermería y necesitás un lenguaje común para describir intervenciones. Antes de comprar, compará el ISBN 9788491134046, que identifica la 7.ª edición de Elsevier de 2018.',
      meta_description: 'Clasificación de Intervenciones de Enfermería (NIC), 7.ª edición, ISBN 9788491134046: Elsevier 2018, 565 intervenciones y 53 especialidades.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '7.ª edición', publication_year: '2018' },
    },
    schema: { bookEdition: '7.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/clasificacion-de-intervenciones-de-enfermeria-nic/butcher/978-84-9113-404-6', '9788491134046',
        ['description', 'authors', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788422017660',
    listing: 'MLU800776290',
    editorial: {
      eyebrow: 'Biblia católica · edición popular verificada',
      heading: 'Qué ofrece la Sagrada Biblia, versión oficial de la CEE (flexibook)',
      paragraphs: [
        'Esta es la Sagrada Biblia en la versión oficial de la Conferencia Episcopal Española, en su edición popular flexibook de la Biblioteca de Autores Cristianos (BAC), colección Ediciones bíblicas n.º 114. Ofrece el texto bíblico completo, aprobado en 2011 a partir de la edición típica, y es el texto que usan los libros litúrgicos de la Conferencia Episcopal.',
        'Incluye introducciones a cada libro, notas históricas, teológicas y literarias y referencias paralelas, más breves que en la edición típica, además de un índice litúrgico de lecturas y siete mapas. Tiene 1.632 páginas, mide 13,5 × 19,5 cm y llega en rústica con acabado vinilo flexible.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Texto completo de la versión oficial de la Conferencia Episcopal Española.',
        'Introducciones a cada libro, notas y referencias paralelas.',
        'Índice litúrgico de lecturas y siete mapas.',
        '1.632 páginas, de 13,5 × 19,5 cm.',
        'Rústica con acabado vinilo flexible (flexibook).',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás una Biblia católica para la oración personal o familiar, la catequesis, la enseñanza religiosa o el estudio, con el texto de la liturgia. Antes de comprar, compará el ISBN 9788422017660 y la encuadernación flexibook con la edición que necesitás.',
      meta_description: 'Sagrada Biblia, versión oficial de la CEE, edición popular flexibook de BAC, ISBN 9788422017660: 1.632 páginas, notas, mapas e índice litúrgico.',
    },
    facts: {
      publisher: 'Biblioteca de Autores Cristianos (BAC)',
      pages: 1632,
      dimensions_text: '13,5 × 19,5 cm',
      bibliographic: { language: 'Español', format: 'Rústica con acabado vinilo flexible', collection: 'Ediciones bíblicas n.º 114' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: [
      { href: '/libros/biblias', label: 'Ver más Biblias disponibles' },
      { href: '/catalogo?categoria=religion-espiritualidad&subcategoria=biblia', label: 'Comparar otras ediciones' },
    ],
    provenance: [
      publisher('Biblioteca de Autores Cristianos (BAC)', 'https://bac-editorial.es/ediciones-biblicas/882-sagrada-biblia-version-oficial-de-la-cee-ed-popular-flexibook.html', '9788422017660',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788491119685',
    listing: 'MLU1545584086',
    editorial: {
      eyebrow: 'Astrología y psicología profunda · edición verificada',
      heading: 'Qué recorre Los estudios de Jung en astrología, de Liz Greene',
      paragraphs: [
        'Los estudios de Jung en astrología. Profecía, magia y la naturaleza del tiempo, de Liz Greene, repasa la relación de Carl G. Jung con la astrología desde que empezó a interesarse en ella. Se apoya en sus obras publicadas, su correspondencia y documentos de sus archivos privados, muchos inéditos.',
        'El libro sigue las fuentes antiguas, medievales y modernas que Jung estudió, las personas de quienes aprendió, sus teorías sobre cómo y por qué podría funcionar la astrología, las implicancias religiosas y filosóficas, y el uso que hizo de ella en su práctica clínica y en su propia vida. Es la edición de Ediciones Obelisco de 2023, de 408 páginas.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        'Recorrido por el interés de Jung en la astrología.',
        'Apoyo en obras publicadas, correspondencia y archivos privados, muchos inéditos.',
        'Fuentes antiguas, medievales y modernas que estudió Jung.',
        'Astrología en la práctica clínica y en la vida del propio Jung.',
        'Edición de Ediciones Obelisco de 2023, con 408 páginas.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si te interesan la psicología junguiana y la astrología y querés ver cómo se cruzan en la obra y la vida de Jung. Antes de comprar, compará el ISBN 9788491119685, que identifica esta edición de Ediciones Obelisco.',
      meta_description: 'Los estudios de Jung en astrología de Liz Greene, ISBN 9788491119685: Jung y la astrología a partir de sus archivos. Obelisco 2023, 408 páginas.',
    },
    facts: {
      publisher: 'Ediciones Obelisco',
      pages: 408,
      bibliographic: { language: 'Español', publication_year: '2023' },
    },
    schema: {},
    links: [
      { href: '/catalogo?q=astrolog%C3%ADa', label: 'Ver más libros de astrología' },
      { href: '/catalogo?q=jung', label: 'Explorar libros sobre Jung' },
    ],
    provenance: [
      publisher('Ediciones Obelisco', 'https://www.edicionesobelisco.com/libros-de-esoterismo/3707-los-estudios-de-jung-en-astrologia.html', '9788491119685',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'contents']),
      database('TodosTusLibros', 'https://www.todostuslibros.com/libros/los-estudios-de-jung-en-astrologia_978-84-9111-968-5', '9788491119685',
        ['author', 'publisher', 'pages', 'language']),
    ],
  }),
  ficha({
    isbn: '9789877477634',
    listing: 'MLU1330165466',
    editorial: {
      eyebrow: 'Tarot y astrología para empezar · edición verificada',
      heading: 'Qué trae Club de brujas',
      paragraphs: [
        'Club de brujas es una guía práctica para iniciarse en el tarot y la astrología, publicada por V&R Editoras. Cuenta los orígenes de ambas disciplinas, explica cómo leer una carta natal, de dónde viene la astrología y si los horóscopos tienen sustento, y cómo tirar y disponer las cartas del tarot.',
        'También se pregunta qué significa ser bruja hoy, con historia, consejos, referencias de cultura pop y un enfoque feminista. La edición tiene 208 páginas, llega en tapa blanda con solapas y mide 22 × 16 cm. La editorial la recomienda desde los 16 años.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Introducción al tarot y a la astrología pensada para principiantes.',
        'Cómo leer una carta natal y cómo tirar las cartas del tarot.',
        'Historia, consejos y referencias de cultura pop con enfoque feminista.',
        '208 páginas en tapa blanda con solapas, de 22 × 16 cm.',
        'Recomendado por la editorial desde los 16 años.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si recién te acercás al tarot y la astrología y querés una guía amena para aprender lo básico de ambos. Antes de comprar, compará el ISBN 9789877477634, que identifica esta edición impresa de V&R Editoras.',
      meta_description: 'Club de brujas, ISBN 9789877477634: guía de tarot y astrología para principiantes de V&R Editoras, 208 páginas en tapa blanda con solapas.',
    },
    facts: {
      publisher: 'V&R Editoras',
      pages: 208,
      dimensions_text: '22 × 16 cm',
      bibliographic: { language: 'Español', format: 'Tapa blanda con solapas' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: [
      { href: '/catalogo?q=tarot', label: 'Ver más libros y mazos de tarot' },
      { href: '/catalogo?q=astrolog%C3%ADa', label: 'Ver más libros de astrología' },
    ],
    provenance: [
      publisher('V&R Editoras', 'https://vreditoras.com/libro/993/club-de-brujas', '9789877477634',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'audience', 'contents']),
    ],
  }),
  ficha({
    isbn: '9788425453670',
    listing: 'MLU1398855538',
    editorial: {
      eyebrow: 'Terapia cognitiva · edición verificada',
      heading: 'Qué ofrece Terapia cognitiva. Conceptos básicos y profundización',
      paragraphs: [
        'Terapia cognitiva. Conceptos básicos y profundización, de Judith S. Beck, con prólogo de Aaron T. Beck y traducción de Adelaida Ruiz, presenta la terapia cognitiva como un enfoque de psicoterapia breve surgido en los años sesenta para la depresión y hoy aplicado a muchos trastornos. Explica de forma progresiva sus principios básicos, sus elementos conceptuales y sus modalidades de tratamiento.',
        'Incluye numerosos casos clínicos y pautas para planificar el tratamiento, diagnosticar, manejar crisis y ampliar el repertorio técnico. Es la primera edición en español de Herder, de 2025, traducida de Cognitive Therapy: Basics and Beyond (3.ª edición original). Tiene 400 páginas y mide 14,1 × 21,6 cm.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        'Principios básicos y modalidades de la terapia cognitiva, explicados paso a paso.',
        'Numerosos casos clínicos.',
        'Pautas de planificación del tratamiento, diagnóstico y manejo de crisis.',
        'Prólogo de Aaron T. Beck.',
        '400 páginas, de 14,1 × 21,6 cm, edición de Herder de 2025.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te formás o trabajás en salud mental, incluso con experiencia, y querés revisar los fundamentos de la terapia cognitiva con casos. Antes de comprar, compará el ISBN 9788425453670, que identifica esta edición de Herder de 2025.',
      meta_description: 'Terapia cognitiva. Conceptos básicos y profundización de Judith S. Beck, ISBN 9788425453670: edición de Herder 2025, 400 páginas con casos clínicos.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 400,
      dimensions_text: '14,1 × 21,6 cm',
      bibliographic: { language: 'Español', publication_year: '2025' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Herder Editorial', 'https://herdereditorial.com/catalogo/psicologia/terapia-cognitiva-9788425453670', '9788425453670',
        ['description', 'authors', 'publisher', 'pages', 'dimensions', 'publication_year', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788425447044',
    listing: 'MLU697633691',
    editorial: {
      eyebrow: 'Psicoterapia de grupo · edición verificada',
      heading: 'Qué recorre Técnica en psicoterapia analítica grupal',
      paragraphs: [
        'Técnica en psicoterapia analítica grupal. Experiencia desde la asistencia pública es una guía de técnica para la psicoterapia de grupo de orientación analítica aplicada a la salud mental pública. Recorre el marco terapéutico, la selección de pacientes y el armado del grupo, la transferencia y la contratransferencia, el rol del terapeuta, el inicio y la finalización del grupo, la interpretación, el silencio y el humor.',
        'También dedica espacio a la terapia de grupo online y las nuevas tecnologías, y a la investigación en psicoterapia grupal. Es la primera edición de Herder, de julio de 2021, de la colección Salud Mental. Tiene 280 páginas en rústica y mide 14,1 × 21,6 cm.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        'Marco terapéutico, tipos de grupo, objetivos y normas.',
        'Selección de pacientes, entrevistas previas y armado del grupo.',
        'Transferencia, contratransferencia y funciones del terapeuta de grupo.',
        'Terapia de grupo online y nuevas tecnologías.',
        '280 páginas en rústica, de 14,1 × 21,6 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás en salud mental y querés conducir o mejorar grupos terapéuticos, en especial si recién empezás con esa tarea. Antes de comprar, compará el ISBN 9788425447044, que identifica esta primera edición de Herder de 2021.',
      meta_description: 'Técnica en psicoterapia analítica grupal de José Ribé Buitrón, ISBN 9788425447044: guía de Herder 2021 con 280 páginas, colección Salud Mental.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 280,
      dimensions_text: '14,1 × 21,6 cm',
      bibliographic: { language: 'Español', format: 'Rústica', edition: '1.ª edición', publication_year: '2021', collection: 'Salud Mental' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback', bookEdition: '1.ª edición' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Herder Editorial', 'https://herdereditorial.com/catalogo/psicologia/tecnica-en-psicoterapia-analitica-grupal-9788425447044', '9788425447044',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'edition', 'publication_year', 'collection', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788425437472',
    listing: 'MLU615020084',
    editorial: {
      eyebrow: 'Psicotraumatología · edición verificada',
      heading: 'Qué recorre Trauma precoz, de Franz Ruppert',
      paragraphs: [
        'Trauma precoz. El embarazo, el parto y los primeros años de vida, de Franz Ruppert, estudia desde la psicotraumatología transgeneracional cómo las experiencias de la concepción, el embarazo, el parto y los primeros años pueden marcar la vida posterior. Su índice incluye el trauma simbiótico, el embarazo no deseado y la reproducción asistida, el aborto y las pérdidas perinatales, el trauma en el útero, las cesáreas y la prematuridad.',
        'Sigue con la separación al nacer y el vínculo, la psicosis posparto, la adopción, la violencia temprana y los trastornos de la alimentación, y cierra con abordajes de tratamiento y prevención. Es la primera edición de Herder, de abril de 2016, de la Biblioteca de Psicología, en versión de María Luisa Vera Soriano y Enric Novella. Tiene 384 páginas y mide 14,1 × 21,6 cm.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        'Enfoque de psicotraumatología transgeneracional.',
        'Embarazo, parto, adopción y primeros años de vida como temas centrales.',
        'Abordajes de tratamiento y prevención.',
        'Traducción de María Luisa Vera Soriano y Enric Novella.',
        '384 páginas, de 14,1 × 21,6 cm, colección Biblioteca de Psicología.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te formás o trabajás en psicoterapia, o si querés entender cómo las vivencias tempranas influyen en la salud mental. Antes de comprar, compará el ISBN 9788425437472, que identifica esta primera edición de Herder de 2016.',
      meta_description: 'Trauma precoz de Franz Ruppert, ISBN 9788425437472: embarazo, parto y primeros años desde la psicotraumatología. Herder 2016, 384 páginas.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 384,
      dimensions_text: '14,1 × 21,6 cm',
      bibliographic: { language: 'Español', edition: '1.ª edición', publication_year: '2016', collection: 'Biblioteca de Psicología' },
    },
    schema: { bookEdition: '1.ª edición' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Herder Editorial', 'https://herdereditorial.com/trauma-precoz-9788425437472', '9788425437472',
        ['description', 'authors', 'publisher', 'pages', 'dimensions', 'edition', 'publication_year', 'collection', 'contents']),
    ],
  }),
  ficha({
    isbn: '9788413820385',
    listing: 'MLU643618687',
    editorial: {
      eyebrow: 'Medicina de urgencias · casos clínicos verificados',
      heading: 'Qué ofrece Casos clínicos de medicina de urgencias y emergencias',
      paragraphs: [
        'Casos clínicos de medicina de urgencias y emergencias. 100 casos razonados, de F. Javier Montero Pérez y Luis Jiménez Murillo, reúne 100 casos de la práctica diaria en urgencias, desde palpitaciones y dolor torácico hasta intoxicaciones y trauma. Cada caso termina con una pregunta de cuatro opciones y, al final, trae la respuesta razonada, con imágenes interpretadas en muchos de ellos.',
        'Funciona como complemento de la 7.ª edición de Medicina de urgencias y emergencias. Guía diagnóstica y protocolos de actuación. Es la 1.ª edición de Elsevier, publicada en junio de 2023, en español.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        '100 casos clínicos de la práctica diaria en urgencias.',
        'Una pregunta de cuatro opciones al final de cada caso.',
        'Respuestas razonadas, con imágenes interpretadas en muchos casos.',
        'Complemento de la 7.ª edición de Medicina de urgencias y emergencias.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos médico de urgencias, estudiás medicina o cubrís guardias y querés practicar el razonamiento clínico con casos. Antes de comprar, compará el ISBN 9788413820385, que identifica esta 1.ª edición de Elsevier de 2023.',
      meta_description: 'Casos clínicos de medicina de urgencias y emergencias, 100 casos razonados, ISBN 9788413820385: 1.ª edición de Elsevier, 2023.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '1.ª edición', publication_year: '2023' },
    },
    schema: { bookEdition: '1.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/casos-clinicos-de-medicina-de-urgencias-y-emergencias/montero-perez/978-84-1382-038-5', '9788413820385',
        ['description', 'authors', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788413827261',
    listing: 'MLU702352246',
    editorial: {
      eyebrow: 'Fisioterapia respiratoria · edición verificada',
      heading: 'Qué reúne Fisiología respiratoria en fisioterapia, de Beate Krenek',
      paragraphs: [
        'Fisiología respiratoria en fisioterapia, de Beate Krenek, combina la anatomía y la fisiología de las vías respiratorias y su patología con el proceso fisioterapéutico: diagnóstico, valoración y técnicas para mejorar la ventilación, la capacidad inspiratoria y el control de la respiración. Abarca la enfermedad pulmonar y también las afecciones neurológicas y ortopédicas que repercuten en la respiración, en todas las edades.',
        'Trata la disnea aguda o crónica, la terapia con aerosoles, el drenaje de secreciones bronquiales, el entrenamiento y la relajación, y la fisioterapia respiratoria pediátrica y en cuidados intensivos, con preguntas sobre COVID-19 y la rehabilitación postCOVID-19. Es la 1.ª edición de Elsevier, publicada en junio de 2024, en español.',
      ],
      highlights_heading: 'Qué encontrás en esta edición',
      highlights: [
        'Anatomía, fisiología y patología de las vías respiratorias.',
        'Valoración y técnicas de fisioterapia respiratoria.',
        'Disnea, aerosoles, drenaje de secreciones y relajación.',
        'Fisioterapia respiratoria pediátrica y en cuidados intensivos.',
        'Preguntas sobre COVID-19 y rehabilitación postCOVID-19.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás fisioterapia o ya ejercés y querés una obra de consulta sobre fisioterapia respiratoria. Antes de comprar, compará el ISBN 9788413827261, que identifica esta 1.ª edición de Elsevier de 2024.',
      meta_description: 'Fisiología respiratoria en fisioterapia de Beate Krenek, ISBN 9788413827261: 1.ª edición de Elsevier, 2024, con valoración y técnicas respiratorias.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '1.ª edición', publication_year: '2024' },
    },
    schema: { bookEdition: '1.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/fisiologia-respiratoria-en-fisioterapia/krenek/978-84-1382-726-1', '9788413827261',
        ['description', 'authors', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788449304538',
    listing: 'MLU695817257',
    editorial: {
      eyebrow: 'Psicoanálisis · edición verificada',
      heading: 'Qué reúne Escritos de pediatría y psicoanálisis, de D. W. Winnicott',
      paragraphs: [
        'Escritos de pediatría y psicoanálisis reúne contribuciones científicas importantes de Donald W. Winnicott, pediatra y psicoanalista británico. Su interés va más allá del psicoanálisis, porque también dialoga con la psicología, la educación y el trabajo social, con un énfasis especial en la relación entre la madre y el bebé.',
        'Es la edición de Paidós de 1999, de la colección Psicología profunda, con traducción de Jordi Beltrán. Tiene 432 páginas, llega en rústica sin solapas y mide 13,5 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Contribuciones científicas de Winnicott como pediatra y psicoanalista.',
        'Énfasis en la relación madre-bebé.',
        'Traducción de Jordi Beltrán, colección Psicología profunda.',
        '432 páginas en rústica sin solapas, de 13,5 × 22 cm.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si te interesan Winnicott y la mirada psicoanalítica sobre la infancia, desde la psicología, la educación o el trabajo social. Antes de comprar, compará el ISBN 9788449304538, que identifica esta edición de Paidós de 1999.',
      meta_description: 'Escritos de pediatría y psicoanálisis de D. W. Winnicott, ISBN 9788449304538: edición de Paidós de 1999, 432 páginas, colección Psicología profunda.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 432,
      dimensions_text: '13,5 × 22 cm',
      bibliographic: { language: 'Español', format: 'Rústica sin solapas', publication_year: '1999', collection: 'Psicología profunda' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com/libro-escritos-de-pediatria-y-psicoanalisis/18298', '9788449304538',
        ['description', 'authors', 'publisher', 'pages', 'dimensions', 'format', 'publication_year', 'collection', 'audience']),
    ],
  }),
]);
