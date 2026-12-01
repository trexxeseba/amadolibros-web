// SEO-FICHAS, lote 3 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y el lote 2. Cada
// dato sale de la página de la editorial que muestra el ISBN exacto. El texto es
// de redacción propia. No contiene precio, stock, imágenes, título comercial ni
// URL comercial. Lo que no se pudo confirmar en la fuente no se incluye.

const VERIFIED_AT = '2026-12-01';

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
const LINKS_PSICOTERAPIA = [
  { href: '/catalogo?q=psicolog%C3%ADa', label: 'Ver más libros de psicología' },
  { href: '/catalogo?q=psicoterapia', label: 'Explorar psicoterapia' },
];
const LINKS_MEDICINA = [
  { href: '/catalogo?q=medicina', label: 'Ver más libros de medicina' },
  { href: '/catalogo?q=enfermer%C3%ADa', label: 'Explorar enfermería y ciencias de la salud' },
];
const LINKS_FISIOTERAPIA = [
  { href: '/catalogo?q=fisioterapia', label: 'Ver más libros de fisioterapia' },
  { href: '/catalogo?q=anatom%C3%ADa', label: 'Explorar anatomía' },
];
const LINKS_BIBLIA = [
  { href: '/catalogo?q=biblia', label: 'Ver más Biblias y estudios bíblicos' },
  { href: '/catalogo?q=teolog%C3%ADa', label: 'Explorar teología' },
];
const LINKS_TAROT = [
  { href: '/catalogo?q=tarot', label: 'Ver más libros de tarot' },
  { href: '/catalogo?q=psicogenealog%C3%ADa', label: 'Explorar psicogenealogía' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_3 = Object.freeze([
  ficha({
    isbn: '9788475090962',
    listing: 'MLU1514814260',
    editorial: {
      eyebrow: 'Psicoanálisis · edición verificada',
      heading: 'Qué plantea La personalidad neurótica de nuestro tiempo, de Karen Horney',
      paragraphs: [
        'La personalidad neurótica de nuestro tiempo, de Karen Horney, se ocupa de los trastornos psicológicos de la vida actual. Parte del enfoque de la autora sobre la manera en que la cultura y la sociedad moldean la personalidad.',
        'Es la edición de Ediciones Paidós, de la colección Studio, con traducción de Ludovico Rosenthal. Según la ficha de la editorial, tiene 240 páginas, llega en rústica sin solapas, mide 12,5 × 19,2 cm y figura con fecha de publicación 1981.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Trastornos psicológicos de la vida actual vistos desde Karen Horney.',
        'Mirada que relaciona la personalidad con la cultura y la sociedad.',
        'Colección Studio, de Paidós, con traducción de Ludovico Rosenthal.',
        '240 páginas en rústica sin solapas, de 12,5 × 19,2 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás psicología o psicoanálisis y querés leer a Horney desde su propio texto. Antes de comprar, compará el ISBN 9788475090962, que identifica esta edición de Paidós.',
      meta_description: 'La personalidad neurótica de nuestro tiempo de Karen Horney, ISBN 9788475090962: edición de Paidós, colección Studio, 240 páginas, rústica.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 240,
      dimensions_text: '12,5 × 19,2 cm',
      bibliographic: { format: 'Rústica sin solapas', collection: 'Studio', publication_year: '1981' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com/libro-la-personalidad-neurotica-de-nuestro-tiempo/18861', '9788475090962',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789501239782',
    listing: 'MLU1330191338',
    editorial: {
      eyebrow: 'Psicoanálisis lacaniano · edición verificada',
      heading: 'Qué trabaja el Seminario 10, La angustia, de Jacques Lacan',
      paragraphs: [
        'El Seminario 10, La angustia, recoge el seminario que Jacques Lacan dictó en 1962-1963. Trabaja la angustia como un afecto que no engaña y plantea que tiene un objeto: el objeto a, causa del deseo.',
        'Es la edición de Ediciones Paidós, de la colección El Seminario de Jacques Lacan. Según la ficha de la editorial, tiene 368 páginas, llega en rústica sin solapas, mide 15,5 × 22 cm y se publicó en octubre de 2013.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Seminario de Lacan de 1962-1963 dedicado a la angustia.',
        'La angustia como afecto que no engaña, con el objeto a como causa del deseo.',
        'Colección El Seminario de Jacques Lacan, de Paidós.',
        '368 páginas en rústica sin solapas, de 15,5 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o practicás psicoanálisis lacaniano y querés seguir el seminario completo. Antes de comprar, compará el ISBN 9789501239782, que identifica esta edición de Paidós de 2013.',
      meta_description: 'Seminario 10, La angustia de Jacques Lacan, ISBN 9789501239782: edición de Paidós, 2013, 368 páginas, colección El Seminario de Jacques Lacan.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 368,
      dimensions_text: '15,5 × 22 cm',
      bibliographic: { format: 'Rústica sin solapas', collection: 'El Seminario de Jacques Lacan', publication_year: '2013' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Planeta de Libros Argentina (Paidós)', 'https://www.planetadelibros.com.ar/libro-seminario-10-la-angustia/119888', '9789501239782',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789682303708',
    listing: 'MLU1036157586',
    editorial: {
      eyebrow: 'Historia del psicoanálisis · edición verificada',
      heading: 'Qué estudia El autoanálisis de Freud, tomo 2, de Didier Anzieu',
      paragraphs: [
        'El autoanálisis de Freud y el descubrimiento del psicoanálisis, tomo 2, de Didier Anzieu, revisa los documentos autoanalíticos de Freud de los años en que se gestó el psicoanálisis. Estudia la estructura de su libro sobre los sueños, que nace de la relación entre el autoanálisis y la práctica clínica.',
        'Cierra con reflexiones sobre el autoanálisis y los cambios de la técnica actual. Es la edición de Siglo XXI Editores, de la colección Psicología y Psicoanálisis. Según la ficha de la editorial, tiene 352 páginas, mide 13,5 × 21 cm y el año de edición es 1979.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Tomo 2 de la obra de Anzieu sobre el autoanálisis de Freud.',
        'Estudio de la estructura del libro de los sueños y su relación con la clínica.',
        'Reflexiones finales sobre el autoanálisis y la técnica actual.',
        'Colección Psicología y Psicoanálisis, de Siglo XXI Editores.',
        '352 páginas, de 13,5 × 21 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la historia del psicoanálisis o te formás como analista y querés ver cómo nació la teoría desde el trabajo de Freud sobre sí mismo. Antes de comprar, compará el ISBN 9789682303708, que identifica el tomo 2 de Siglo XXI.',
      meta_description: 'El autoanálisis de Freud, tomo 2, de Didier Anzieu, ISBN 9789682303708: Siglo XXI Editores, colección Psicología y Psicoanálisis, 352 páginas.',
    },
    facts: {
      publisher: 'Siglo XXI Editores',
      pages: 352,
      dimensions_text: '13,5 × 21 cm',
      bibliographic: { edition: 'Tomo 2', collection: 'Psicología y Psicoanálisis', publication_year: '1979' },
    },
    schema: { bookEdition: 'Tomo 2' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Siglo XXI Editores', 'https://sigloxxieditores.com.mx/libro/el-autoanalisis-de-freud-y-el-descubrimiento-del-psicoanalisis-2/', '9789682303708',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'edition', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9789875383722',
    listing: 'MLU602047228',
    editorial: {
      eyebrow: 'Psicoanálisis con niños · edición verificada',
      heading: 'Qué recorre Intervenciones en la clínica psicoanalítica con niños, de Beatriz Janin',
      paragraphs: [
        'Intervenciones en la clínica psicoanalítica con niños, de Beatriz Janin, recorre el trabajo analítico con niños desde las primeras consultas y el trabajo con los padres hasta las intervenciones que ayudan a estructurar el psiquismo, incluso en edades tempranas.',
        'Considera el juego, el dibujo y el movimiento como modos de expresión del niño. Es la edición de Noveduc, de la colección Conjunciones. Según la ficha de la editorial, tiene 216 páginas y mide 15 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Recorrido desde las primeras consultas hasta las intervenciones en el análisis.',
        'Trabajo con los padres como parte de la clínica con niños.',
        'El juego, el dibujo y el movimiento como formas de expresión.',
        'Colección Conjunciones, de Noveduc.',
        '216 páginas, de 15 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o ejercés psicología o psicoanálisis con niños y querés pensar sus intervenciones con una autora de referencia en el tema. Antes de comprar, compará el ISBN 9789875383722, que identifica esta edición de Noveduc.',
      meta_description: 'Intervenciones en la clínica psicoanalítica con niños de Beatriz Janin, ISBN 9789875383722: Noveduc, colección Conjunciones, 216 páginas.',
    },
    facts: {
      publisher: 'Noveduc',
      pages: 216,
      dimensions_text: '15 × 22 cm',
      bibliographic: { collection: 'Conjunciones' },
    },
    schema: {},
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Noveduc', 'https://noveduc.com/productos/intervenciones-en-la-clinica-psicoanalitica-con-ninos', '9789875383722',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788494964152',
    listing: 'MLU622546869',
    editorial: {
      eyebrow: 'Trauma y psicoterapia · edición verificada',
      heading: 'Qué reúne Aplicaciones clínicas de la teoría polivagal, de Deb Dana y Stephen W. Porges',
      paragraphs: [
        'Aplicaciones clínicas de la teoría polivagal es un volumen colectivo, con Deb Dana y Stephen W. Porges como editores, pensado para terapeutas y otros profesionales de la salud, en especial quienes trabajan con trauma. Reúne casos clínicos sobre cómo se aplicó la teoría polivagal en psicoterapia, medicina, enfermería y otros espacios de cuidado, con colaboraciones de autores como Levine, van der Kolk y Ogden.',
        'Es la 1.ª edición de Editorial Eleftheria, de febrero de 2019. Según la ficha de la editorial, tiene 536 páginas, mide 15,3 × 23 cm y está en español.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Volumen colectivo editado por Deb Dana y Stephen W. Porges.',
        'Casos clínicos de aplicación de la teoría polivagal.',
        'Ejemplos en psicoterapia, medicina, enfermería y otros ámbitos de cuidado.',
        '1.ª edición de Eleftheria, de febrero de 2019.',
        '536 páginas, de 15,3 × 23 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos psicoterapeuta o profesional de la salud y buscás ejemplos prácticos de cómo llevar la teoría polivagal a la consulta. Antes de comprar, compará el ISBN 9788494964152, que identifica esta 1.ª edición de Eleftheria.',
      meta_description: 'Aplicaciones clínicas de la teoría polivagal, ISBN 9788494964152: editado por Deb Dana y Stephen W. Porges, Eleftheria, 2019, 536 páginas.',
    },
    facts: {
      publisher: 'Editorial Eleftheria',
      pages: 536,
      dimensions_text: '15,3 × 23 cm',
      bibliographic: { language: 'Español', edition: '1.ª edición', publication_year: '2019' },
    },
    schema: { bookEdition: '1.ª edición' },
    links: LINKS_PSICOTERAPIA,
    provenance: [
      publisher('Editorial Eleftheria', 'https://editorialeleftheria.com/producto/aplicaciones-clinicas-de-la-teoria-polivagal/', '9788494964152',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'edition', 'publication_year', 'language']),
    ],
  }),
  ficha({
    isbn: '9788425443824',
    listing: 'MLU636681315',
    editorial: {
      eyebrow: 'Psicoterapias · edición verificada',
      heading: 'Qué reúne el Manual de psicoterapias, de Alberto Rodríguez Morejón',
      paragraphs: [
        'El Manual de psicoterapias, de Alberto Rodríguez Morejón, reúne más de 35 modelos de psicoterapia, desde el psicoanálisis clásico hasta los enfoques de aceptación y mindfulness. Cada modelo sigue el mismo esquema: su historia, la idea de persona que sostiene, su mirada sobre la patología y su forma de tratamiento.',
        'Es la edición de Herder, de 2020. Según la ficha de la editorial, tiene 624 páginas, llega en rústica con solapas y mide 16 × 25 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Más de 35 modelos de psicoterapia reunidos en un volumen.',
        'Del psicoanálisis clásico a la aceptación y el mindfulness.',
        'Esquema común para comparar historia, idea de persona, patología y tratamiento.',
        'Edición de Herder, de 2020.',
        '624 páginas en rústica con solapas, de 16 × 25 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si cursás psicología, psiquiatría o medicina, o si querés comparar enfoques terapéuticos con una misma estructura. Antes de comprar, compará el ISBN 9788425443824, que identifica esta edición de Herder.',
      meta_description: 'Manual de psicoterapias de Alberto Rodríguez Morejón, ISBN 9788425443824: más de 35 modelos terapéuticos. Herder, 2020, 624 páginas.',
    },
    facts: {
      publisher: 'Herder',
      pages: 624,
      dimensions_text: '16 × 25 cm',
      bibliographic: { format: 'Rústica con solapas', publication_year: '2020' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOTERAPIA,
    provenance: [
      publisher('Herder Editorial (México)', 'https://herder.com.mx/en/node/50074', '9788425443824',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788425443329',
    listing: 'MLU636720153',
    editorial: {
      eyebrow: 'Terapia de pareja · edición verificada',
      heading: 'Qué presenta Psicoterapia psicoanalítica de pareja, de Carles Pérez Testor',
      paragraphs: [
        'Psicoterapia psicoanalítica de pareja, de Carles Pérez Testor, recoge 43 años de trabajo de la Unidad de Pareja y Familia de la Fundación Vidal i Barraquer. Presenta la terapia de pareja como una aplicación técnica del psicoanálisis.',
        'Trata la elección de pareja, los motivos de consulta y una nueva clasificación de la psicopatología de pareja. Es la edición de Herder, de 2019. Según la ficha de la editorial, tiene 368 páginas, llega en rústica con solapas y mide 14 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '43 años de trabajo de la Unidad de Pareja y Familia de la Fundación Vidal i Barraquer.',
        'La terapia de pareja como aplicación técnica del psicoanálisis.',
        'Elección de pareja y motivos de consulta.',
        'Una nueva clasificación de la psicopatología de pareja.',
        '368 páginas en rústica con solapas, de 14 × 22 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te formás o trabajás en salud mental y querés conocer cómo se aborda la clínica de pareja desde el psicoanálisis. Antes de comprar, compará el ISBN 9788425443329, que identifica esta edición de Herder de 2019.',
      meta_description: 'Psicoterapia psicoanalítica de pareja de Carles Pérez Testor, ISBN 9788425443329: Herder, 2019, 368 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Herder',
      pages: 368,
      dimensions_text: '14 × 22 cm',
      bibliographic: { format: 'Rústica con solapas', publication_year: '2019' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOTERAPIA,
    provenance: [
      publisher('Herder Editorial (México)', 'https://herder.com.mx/en/node/49831', '9788425443329',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788498351262',
    listing: 'MLU1034086562',
    editorial: {
      eyebrow: 'Anatomía · edición verificada',
      heading: 'Qué muestra el Atlas de anatomía, tomo 2: órganos internos, de Fritsch y Kühnel',
      paragraphs: [
        'El Atlas de anatomía, tomo 2, está dedicado a los órganos internos con correlación clínica y lo firman Helga Fritsch y Wolfgang Kühnel. Explica cada región con textos breves y suma cortes anatómicos que ayudan a entender las imágenes de tomografía y resonancia. Esta edición incorpora un capítulo sobre el embarazo y el desarrollo humano.',
        'Es la 9.ª edición de Editorial Médica Panamericana, de 2008, y el segundo de los tres tomos de la obra: aparato locomotor, órganos internos y sistema nervioso. Según la ficha de la editorial, tiene 460 páginas y llega en rústica.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Tomo 2 de tres, dedicado a los órganos internos con correlación clínica.',
        'Cortes anatómicos útiles para interpretar tomografía y resonancia.',
        'Capítulo sobre embarazo y desarrollo humano.',
        '9.ª edición de Médica Panamericana, de 2008.',
        '460 páginas en rústica.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás medicina o una carrera de salud y querés un atlas de consulta con explicaciones breves. Antes de comprar, compará el ISBN 9788498351262, que identifica el tomo 2, 9.ª edición, de Médica Panamericana.',
      meta_description: 'Atlas de anatomía, tomo 2, órganos internos, de Fritsch y Kühnel, ISBN 9788498351262: 9.ª edición de Médica Panamericana, 2008, 460 páginas.',
    },
    facts: {
      publisher: 'Editorial Médica Panamericana',
      pages: 460,
      bibliographic: { format: 'Rústica', edition: '9.ª edición', publication_year: '2008' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback', bookEdition: '9.ª edición' },
    links: LINKS_FISIOTERAPIA,
    provenance: [
      publisher('Editorial Médica Panamericana', 'https://www.medicapanamericana.com/es-ES/libros/atlas-de-anatomia-tomo-2-organos-internos-con-correlacion-clinica-tomo-2-organos-internos-con-correlacion-clinica-9a-edicion', '9788498351262',
        ['description', 'author', 'publisher', 'pages', 'format', 'edition', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788498354607',
    listing: 'MLU646073058',
    editorial: {
      eyebrow: 'Fisiología articular · edición verificada',
      heading: 'Qué estudia Fisiología articular, tomo 3: tronco y raquis, de A. I. Kapandji',
      paragraphs: [
        'Fisiología articular, tomo 3, de A. I. Kapandji, estudia la fisiología del tronco y el raquis: el raquis completo, la cintura pélvica, los tramos lumbar, dorsal y cervical, el tórax y la cabeza. La 6.ª edición suma el periné, la articulación temporomandibular y los músculos faciales, y actualiza la nomenclatura internacional.',
        'Es la edición de Editorial Médica Panamericana, de 2012. Según la ficha de la editorial, tiene 344 páginas, llega en rústica y mide 17,29 × 23,95 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Tomo 3 de la obra de Kapandji, dedicado al tronco y el raquis.',
        'Incorpora periné, articulación temporomandibular y músculos faciales.',
        'Nomenclatura internacional actualizada.',
        '6.ª edición de Médica Panamericana, de 2012.',
        '344 páginas en rústica, de 17,29 × 23,95 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o enseñás fisioterapia, ciencias del deporte o terapia ocupacional y necesitás una obra de consulta sobre el raquis. Antes de comprar, compará el ISBN 9788498354607, que identifica esta 6.ª edición del tomo 3.',
      meta_description: 'Fisiología articular, tomo 3, tronco y raquis, de Kapandji, ISBN 9788498354607: 6.ª edición de Médica Panamericana, 2012, 344 páginas.',
    },
    facts: {
      publisher: 'Editorial Médica Panamericana',
      pages: 344,
      dimensions_text: '17,29 × 23,95 cm',
      bibliographic: { format: 'Rústica', edition: '6.ª edición', publication_year: '2012' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback', bookEdition: '6.ª edición' },
    links: LINKS_FISIOTERAPIA,
    provenance: [
      publisher('Editorial Médica Panamericana', 'https://www.medicapanamericana.com/es-AR/libros/fisiologia-articular-tomo-3-tronco-y-raquis-tomo-3-tronco-y-raquis-6a-edicion', '9788498354607',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'edition', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788413824963',
    listing: 'MLU672302366',
    editorial: {
      eyebrow: 'Farmacología · edición verificada',
      heading: 'Qué ofrece Brenner y Stevens. Farmacología básica, de Craig W. Stevens',
      paragraphs: [
        'Brenner y Stevens. Farmacología básica, de Craig W. Stevens, expone lo esencial de la farmacología de forma concisa, en 46 capítulos y 7 secciones. Esta edición suma un capítulo sobre inmunoterapia y agentes biológicos y actualiza varios temas.',
        'Es la 6.ª edición de Elsevier, publicada en mayo de 2023, en español. Incluye tablas, esquemas y acceso a e-book+.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Farmacología concisa en 46 capítulos y 7 secciones.',
        'Capítulo nuevo sobre inmunoterapia y agentes biológicos.',
        'Tablas y esquemas para repasar.',
        'Acceso a e-book+ incluido.',
        '6.ª edición de Elsevier, de 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si cursás una carrera de ciencias de la salud y buscás una farmacología breve para estudiar. Antes de comprar, compará el ISBN 9788413824963, que identifica esta 6.ª edición de Elsevier de 2023.',
      meta_description: 'Brenner y Stevens. Farmacología básica de Craig W. Stevens, ISBN 9788413824963: 6.ª edición de Elsevier, 2023, 46 capítulos y acceso a e-book+.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '6.ª edición', publication_year: '2023' },
    },
    schema: { bookEdition: '6.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/brenner-y-stevens-farmacologia-basica/stevens/978-84-1382-496-3', '9788413824963',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language', 'contents']),
    ],
  }),
  ficha({
    isbn: '9788413821979',
    listing: 'MLU660213164',
    editorial: {
      eyebrow: 'Enfermería · edición verificada',
      heading: 'Qué aborda Enfermería clínica avanzada, de Pilar Isla Pera',
      paragraphs: [
        'Enfermería clínica avanzada, de Pilar Isla Pera, con Loreto Maciá Soler como editora, es una monografía sobre enfermedades crónicas y el papel de la enfermera de práctica avanzada, con recomendaciones basadas en la evidencia. Entre sus temas figuran la EPOC, la COVID-19, el trasplante hepático, la insuficiencia cardíaca, la diabetes, la enfermedad renal terminal, la esclerosis múltiple, el Parkinson y el cáncer con cuidados paliativos.',
        'Es la 2.ª edición de Elsevier, de enero de 2023, en español, de la colección Cuidados de Salud Avanzados.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Monografía sobre enfermedades crónicas y práctica avanzada de enfermería.',
        'Recomendaciones basadas en la evidencia.',
        'Capítulos sobre EPOC, diabetes, Parkinson, esclerosis múltiple, cáncer y más.',
        'Colección Cuidados de Salud Avanzados, de Elsevier.',
        '2.ª edición, de 2023.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés o estudiás enfermería, o cursás un máster o doctorado en ciencias de la salud, y querés profundizar en el cuidado de personas con enfermedades crónicas. Antes de comprar, compará el ISBN 9788413821979, que identifica esta 2.ª edición de Elsevier.',
      meta_description: 'Enfermería clínica avanzada de Pilar Isla Pera, ISBN 9788413821979: 2.ª edición de Elsevier, 2023, enfermedades crónicas y práctica avanzada.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '2.ª edición', collection: 'Cuidados de Salud Avanzados', publication_year: '2023' },
    },
    schema: { bookEdition: '2.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/enfermeria-clinica-avanzada/isla-pera/978-84-1382-197-9', '9788413821979',
        ['description', 'author', 'publisher', 'edition', 'collection', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9780789902528',
    listing: 'MLU620933524',
    editorial: {
      eyebrow: 'Estudio bíblico · edición verificada',
      heading: 'Qué enseña Cómo estudiar e interpretar la Biblia, de R. C. Sproul',
      paragraphs: [
        'Cómo estudiar e interpretar la Biblia, de R. C. Sproul, explica principios tradicionales para interpretar la Escritura con exactitud y evitar lecturas condicionadas por el prejuicio personal. Ofrece herramientas para el estudio bíblico e incluye una guía de estudio.',
        'Es la edición de Editorial Unilit. Según la ficha de la editorial, tiene 208 páginas, llega en tapa blanda y mide 13,97 × 20,96 cm (5,5 × 8,25 pulgadas).',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Principios tradicionales para interpretar la Biblia con exactitud.',
        'Herramientas para el estudio de la Escritura.',
        'Incluye una guía de estudio.',
        'Edición de Editorial Unilit.',
        '208 páginas en tapa blanda, de 13,97 × 20,96 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás la Biblia, la enseñás en tu comunidad o querés leerla con un método claro. Antes de comprar, compará el ISBN 9780789902528, que identifica esta edición de Unilit.',
      meta_description: 'Cómo estudiar e interpretar la Biblia de R. C. Sproul, ISBN 9780789902528: Editorial Unilit, 208 páginas, tapa blanda, con guía de estudio.',
    },
    facts: {
      publisher: 'Editorial Unilit',
      pages: 208,
      dimensions_text: '13,97 × 20,96 cm',
      bibliographic: { format: 'Tapa blanda' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_BIBLIA,
    provenance: [
      publisher('Editorial Unilit', 'https://www.editorialunilit.com/como-estudiar-e-interpretar-la-biblia', '9780789902528',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format']),
    ],
  }),
  ficha({
    isbn: '9788428575263',
    listing: 'MLU1392016064',
    editorial: {
      eyebrow: 'Teología y espiritualidad · edición verificada',
      heading: 'Qué presenta Teología de Santa Catalina de Siena, de Juan José Llamedo González',
      paragraphs: [
        'Teología de Santa Catalina de Siena, doctora de la Iglesia, de Juan José Llamedo González, presenta el pensamiento, la experiencia espiritual y el celo evangelizador de Catalina de Siena. La muestra como una figura de fortaleza espiritual y un modelo de fe coherente.',
        'Es la edición de Editorial San Pablo España, de la colección Caminos, con fecha 2026. Según la ficha de la editorial, tiene 204 páginas y llega en rústica con solapas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Pensamiento y experiencia espiritual de Catalina de Siena.',
        'Su celo evangelizador como parte de su teología.',
        'Colección Caminos, de Editorial San Pablo España.',
        '204 páginas en rústica con solapas.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la vida y la teología de Catalina de Siena, o si buscás lecturas sobre doctores de la Iglesia. Antes de comprar, compará el ISBN 9788428575263, que identifica esta edición de San Pablo.',
      meta_description: 'Teología de Santa Catalina de Siena de Juan José Llamedo González, ISBN 9788428575263: San Pablo, colección Caminos, 204 páginas.',
    },
    facts: {
      publisher: 'Editorial San Pablo España',
      pages: 204,
      bibliographic: { format: 'Rústica con solapas', collection: 'Caminos', publication_year: '2026' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_BIBLIA,
    provenance: [
      publisher('Editorial San Pablo España', 'https://editorial.sanpablo.es/producto/teologia-de-santa-catalina-de-siena-doctora-de-la-iglesia/', '9788428575263',
        ['description', 'author', 'publisher', 'pages', 'format', 'collection', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9781496489678',
    listing: 'MLU1528012190',
    editorial: {
      eyebrow: 'Biblia NTV · edición verificada',
      heading: 'Qué ofrece la Biblia compacta NTV, letra gigante, con Filament',
      paragraphs: [
        'La Biblia compacta NTV con letra gigante, de Tyndale House Publishers, reúne el texto de la Nueva Traducción Viviente en un formato portátil con letra de 10 puntos. Marca las palabras de Cristo en rojo, incluye mapas a color y es compatible con la aplicación gratuita Filament Bible, que suma notas, audio, videos y devocionales.',
        'Según la ficha de la editorial para este ISBN, está encuadernada en SentiPiel gris, mide 12,19 cm de ancho por 19,05 cm de alto y se publicó en diciembre de 2024, en español.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Texto de la Nueva Traducción Viviente (NTV) en español.',
        'Letra gigante de 10 puntos en formato compacto.',
        'Palabras de Cristo en rojo y mapas a color.',
        'Compatible con la aplicación gratuita Filament Bible.',
        'Encuadernación en SentiPiel, de 12,19 × 19,05 cm.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés una Biblia fácil de llevar y con letra más grande para leer con comodidad. Antes de comprar, compará el ISBN 9781496489678, que identifica esta edición compacta de Tyndale en SentiPiel gris.',
      meta_description: 'Biblia compacta NTV, letra gigante, con Filament, ISBN 9781496489678: Tyndale, letra roja, mapas a color, SentiPiel gris, 12,19 × 19,05 cm.',
    },
    facts: {
      publisher: 'Tyndale House Publishers',
      dimensions_text: '12,19 × 19,05 cm',
      bibliographic: { language: 'Español', format: 'SentiPiel', publication_year: '2024' },
    },
    schema: {},
    links: LINKS_BIBLIA,
    provenance: [
      publisher('Tyndale Español', 'https://www.tyndaleespanol.com/biblia-compacta-ntv-letra-gigante-con-filament-sentipiel-gris-letra-roja', '9781496489678',
        ['description', 'publisher', 'dimensions', 'format', 'publication_year', 'language', 'bible_version', 'text_size', 'contents']),
    ],
  }),
  ficha({
    isbn: '9789501760835',
    listing: 'MLU1473076566',
    editorial: {
      eyebrow: 'Tarot y psicogenealogía · edición verificada',
      heading: 'Qué propone Tarot sistémico transgeneracional, de Cecilia García Robles',
      paragraphs: [
        'Tarot sistémico transgeneracional, de Cecilia García Robles, presenta un método propio que usa los Arcanos Mayores del tarot para explorar el árbol familiar. Busca reconocer conflictos y lealtades ciegas, y se apoya en la psicogenealogía, la teoría transgeneracional y las constelaciones familiares.',
        'Propone movimientos, visualizaciones y frases de sanación para reconciliar el sistema familiar. Es la edición de Kier Editorial y, según la ficha de la editorial, tiene 352 páginas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Método propio de la autora con los Arcanos Mayores del tarot.',
        'Exploración del árbol familiar, conflictos y lealtades ciegas.',
        'Apoyo en psicogenealogía, teoría transgeneracional y constelaciones familiares.',
        'Movimientos, visualizaciones y frases de sanación.',
        '352 páginas, edición de Kier.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si conocés el tarot o las terapias sistémicas y querés combinarlos para mirar la historia familiar. Antes de comprar, compará el ISBN 9789501760835, que identifica esta edición de Kier.',
      meta_description: 'Tarot sistémico transgeneracional de Cecilia García Robles, ISBN 9789501760835: Arcanos Mayores y árbol familiar. Kier Editorial, 352 páginas.',
    },
    facts: {
      publisher: 'Kier Editorial',
      pages: 352,
      bibliographic: {},
    },
    schema: {},
    links: LINKS_TAROT,
    provenance: [
      publisher('Kier Editorial', 'https://www.kier.com.ar/cl/productos/tarot-sistemico-transgeneracional-ee19r/', '9789501760835',
        ['description', 'author', 'publisher', 'pages']),
    ],
  }),
]);
