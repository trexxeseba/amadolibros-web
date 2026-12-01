// SEO-FICHAS, lote 2 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js. Cada dato sale de
// la página de la editorial que muestra el ISBN exacto. El texto es de redacción
// propia. No contiene precio, stock, imágenes, título comercial ni URL comercial.
// Lo que no se pudo confirmar en la fuente no se incluye.

const VERIFIED_AT = '2026-11-30';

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
  { href: '/catalogo?q=medicina', label: 'Explorar libros de medicina' },
];
const LINKS_RELIGION = [
  { href: '/catalogo?q=teolog%C3%ADa', label: 'Ver más libros de teología' },
  { href: '/catalogo?q=espiritualidad', label: 'Explorar espiritualidad' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_2 = Object.freeze([
  ficha({
    isbn: '9788475090948',
    listing: 'MLU641087569',
    editorial: {
      eyebrow: 'Psicoterapia humanista · edición verificada',
      heading: 'Qué presenta Psicoterapia centrada en el cliente, de Carl R. Rogers',
      paragraphs: [
        'Psicoterapia centrada en el cliente (Client-Centered Psychotherapy) presenta el enfoque terapéutico de Carl R. Rogers. Su propuesta va más allá de las categorías diagnósticas tradicionales y redefine el lugar del terapeuta: en lugar de curar a un enfermo, busca comprender a la otra persona y acompañarla para que exprese su vida con plenitud.',
        'Es la edición de Ediciones Paidós, de la colección Psicología Psiquiatría Psicoterapia. Según la ficha de la editorial, tiene 464 páginas, llega en rústica sin solapas y mide 15,5 × 22 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Presentación del enfoque centrado en el cliente de Carl R. Rogers.',
        'Mirada que acompaña a la persona más allá de las categorías diagnósticas.',
        'Colección Psicología Psiquiatría Psicoterapia, de Paidós.',
        '464 páginas en rústica sin solapas, de 15,5 × 22 cm.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si estudiás psicología o ejercés la psicoterapia y querés conocer el enfoque centrado en la persona desde su autor. Antes de comprar, compará el ISBN 9788475090948, que identifica esta edición de Paidós.',
      meta_description: 'Psicoterapia centrada en el cliente de Carl R. Rogers, ISBN 9788475090948: edición de Paidós, 464 páginas, colección Psicología Psiquiatría Psicoterapia.',
    },
    facts: {
      publisher: 'Paidós',
      pages: 464,
      dimensions_text: '15,5 × 22 cm',
      bibliographic: { language: 'Español', format: 'Rústica sin solapas', collection: 'Psicología Psiquiatría Psicoterapia' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOTERAPIA,
    provenance: [
      publisher('Planeta de Libros (Paidós)', 'https://www.planetadelibros.com/libro-psicoterapia-centrada-en-el-cliente/18360', '9788475090948',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788423354252',
    listing: 'MLU622877434',
    editorial: {
      eyebrow: 'Psicoterapia · edición verificada',
      heading: 'Qué reúne El don de la terapia, de Irvin D. Yalom',
      paragraphs: [
        'El don de la terapia reúne los consejos prácticos que Irvin D. Yalom fue juntando en más de cuatro décadas de trabajo clínico. Está escrito como una carta dirigida a las nuevas generaciones de terapeutas y también a sus pacientes, y describe la terapia como un encuentro genuino entre dos personas.',
        'Esta es la edición rústica con solapas de Ediciones Destino (Planeta), con traducción de Jorge Salvetti. Tiene 304 páginas, mide 14,5 × 22,7 cm y el título original es The Gift of Therapy.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Consejos prácticos nacidos de más de cuatro décadas de clínica.',
        'Escrito como carta a terapeutas jóvenes y a sus pacientes.',
        'Traducción de Jorge Salvetti del original The Gift of Therapy.',
        '304 páginas en rústica con solapas, de 14,5 × 22,7 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te estás formando como psicoterapeuta, ya ejercés o querés entender cómo se trabaja en una terapia. Antes de comprar, compará el ISBN 9788423354252, que identifica la edición rústica con solapas de Destino.',
      meta_description: 'El don de la terapia de Irvin D. Yalom, ISBN 9788423354252: consejos para terapeutas y pacientes. Destino, 2018, 304 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Ediciones Destino',
      pages: 304,
      dimensions_text: '14,5 × 22,7 cm',
      bibliographic: { language: 'Español', format: 'Rústica con solapas', publication_year: '2018' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOTERAPIA,
    provenance: [
      publisher('Planeta de Libros (Ediciones Destino)', 'https://www.planetadelibros.com/libro-el-don-de-la-terapia/272548', '9788423354252',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year', 'language', 'audience']),
    ],
  }),
  ficha({
    isbn: '9789505186938',
    listing: 'MLU1525417286',
    editorial: {
      eyebrow: 'Psicoanálisis · edición verificada',
      heading: 'Qué plantea La violencia de la interpretación, de Piera Aulagnier',
      paragraphs: [
        'La violencia de la interpretación. Del pictograma al enunciado, de Piera Castoriadis-Aulagnier, parte del análisis del discurso de un paciente psicótico frente al discurso lógico del terapeuta. A partir de ese impasse, propone volver al primer encuentro del sujeto con el discurso y con quien le habla, para ampliar la escucha del mensaje psicótico y repensar cómo se forma el yo.',
        'Es la edición de Amorrortu Editores, de la colección Psicología y Psicoanálisis. Tiene 328 páginas, llega en rústica con solapas y mide 22 × 12 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Análisis del discurso psicótico frente al discurso del terapeuta.',
        'Reflexión sobre el primer encuentro del sujeto con el discurso.',
        'Colección Psicología y Psicoanálisis, de Amorrortu.',
        '328 páginas en rústica con solapas, de 22 × 12 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos psicoanalista, psicólogo clínico o estudiás psicoanálisis en profundidad y querés una lectura teórica sobre psicosis y constitución del yo. Antes de comprar, compará el ISBN 9789505186938, que identifica esta edición de Amorrortu.',
      meta_description: 'La violencia de la interpretación de Piera Aulagnier, ISBN 9789505186938: psicosis y constitución del yo. Amorrortu, 328 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Amorrortu Editores',
      pages: 328,
      dimensions_text: '22 × 12 cm',
      bibliographic: { language: 'Español', format: 'Rústica con solapas', collection: 'Psicología y Psicoanálisis' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Amorrortu Editores', 'https://amorrortueditores.com/product/la-violencia-de-la-interpretacion-del-pictograma/', '9789505186938',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'audience']),
    ],
  }),
  ficha({
    isbn: '9789505181407',
    listing: 'MLU606224923',
    editorial: {
      eyebrow: 'Psicoanálisis · edición verificada',
      heading: 'Qué propone El pensamiento clínico, de André Green',
      paragraphs: [
        'En El pensamiento clínico, André Green se pregunta si la práctica clínica puede pensarse como un pensamiento en sí misma y propone el concepto de pensamiento clínico para el psicoanálisis, con la teoría apoyada en la experiencia. Muestra además cómo cambiaron los cuadros clínicos con los que trabajó Freud y por qué las formas nuevas piden respuestas que él no pudo prever.',
        'Es la edición de Amorrortu Editores, de la colección Psicología y Psicoanálisis. Tiene 336 páginas, llega en rústica con solapas y mide 23 × 14 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Concepto de pensamiento clínico para el psicoanálisis.',
        'Teoría apoyada en la experiencia de la práctica clínica.',
        'Colección Psicología y Psicoanálisis, de Amorrortu.',
        '336 páginas en rústica con solapas, de 23 × 14 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos psicoanalista, psicólogo clínico o estudiante avanzado y querés pensar cómo la clínica actual dialoga con la teoría. Antes de comprar, compará el ISBN 9789505181407, que identifica esta edición de Amorrortu.',
      meta_description: 'El pensamiento clínico de André Green, ISBN 9789505181407: clínica y teoría psicoanalítica. Amorrortu, 336 páginas, rústica con solapas.',
    },
    facts: {
      publisher: 'Amorrortu Editores',
      pages: 336,
      dimensions_text: '23 × 14 cm',
      bibliographic: { language: 'Español', format: 'Rústica con solapas', collection: 'Psicología y Psicoanálisis' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Amorrortu Editores', 'https://amorrortueditores.com/product/el-pensamiento-clinico/', '9789505181407',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'audience']),
    ],
  }),
  ficha({
    isbn: '9789505182800',
    listing: 'MLU687202898',
    editorial: {
      eyebrow: 'Psicoanálisis · edición verificada',
      heading: 'Qué reúne La clínica psicoanalítica contemporánea, de André Green',
      paragraphs: [
        'La clínica psicoanalítica contemporánea reúne aportes centrales de André Green para renovar la clínica y la técnica psicoanalítica. Incluye el encuadre interno del analista, una nueva definición de la contratransferencia y revisiones de la interpretación, la construcción, la memoria y la repetición, además del funcionamiento psíquico en los límites de la analizabilidad y la sexualidad en estructuras no neuróticas.',
        'Es la edición de Amorrortu Editores, de la colección Psicología y Psicoanálisis, con un ensayo preliminar de Fernando Urribarri. Llega en rústica con solapas y mide 23 × 13 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Encuadre interno del analista y nueva definición de la contratransferencia.',
        'Revisión de la interpretación, la construcción, la memoria y la repetición.',
        'Ensayo preliminar de Fernando Urribarri.',
        'Rústica con solapas, de 23 × 13 cm, colección Psicología y Psicoanálisis.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si ejercés el psicoanálisis, trabajás en clínica o cursás un posgrado y querés una obra para repensar la técnica. Antes de comprar, compará el ISBN 9789505182800, que identifica esta edición de Amorrortu.',
      meta_description: 'La clínica psicoanalítica contemporánea de André Green, ISBN 9789505182800: técnica y clínica, con ensayo de Urribarri. Amorrortu, rústica con solapas.',
    },
    facts: {
      publisher: 'Amorrortu Editores',
      dimensions_text: '23 × 13 cm',
      bibliographic: { language: 'Español', format: 'Rústica con solapas', collection: 'Psicología y Psicoanálisis' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Amorrortu Editores', 'https://amorrortueditores.com/product/la-clinica-psicoanalitica-contemporanea/', '9789505182800',
        ['description', 'author', 'publisher', 'dimensions', 'format', 'collection', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788413822822',
    listing: 'MLU1297559746',
    editorial: {
      eyebrow: 'Medicina basada en la evidencia · edición verificada',
      heading: 'Qué reúne Diagnóstico físico basado en la evidencia, de Steven McGee',
      paragraphs: [
        'Diagnóstico físico basado en la evidencia, de Steven McGee, reúne la evidencia sobre cuánto sirven los signos de la exploración física para reconocer enfermedades, resolver problemas clínicos y anticipar su evolución. Ayuda a elegir el hallazgo más útil para confirmar un diagnóstico y a evitar estudios innecesarios.',
        'Es la 5.ª edición en español de Elsevier, de 2022. Se organiza en 14 partes y 70 capítulos, desde los signos vitales hasta la exploración cardíaca, pulmonar, abdominal y neurológica y la evaluación en cuidados intensivos, y suma más de 200 estudios nuevos, tablas y escalas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Evidencia sobre la utilidad de los signos de la exploración física.',
        '14 partes y 70 capítulos, de los signos vitales a los cuidados intensivos.',
        'Más de 200 estudios nuevos, tablas y escalas en esta edición.',
        'Acceso a una calculadora en línea de razones de verosimilitud.',
        '5.ª edición de Elsevier, de 2022.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos médico, residente o estudiante de medicina y querés una obra de consulta para fundamentar el examen físico. Antes de comprar, compará el ISBN 9788413822822, que identifica esta 5.ª edición de Elsevier de 2022.',
      meta_description: 'Diagnóstico físico basado en la evidencia de Steven McGee, ISBN 9788413822822: 5.ª edición de Elsevier, 2022, con 14 partes y 70 capítulos.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '5.ª edición', publication_year: '2022' },
    },
    schema: { bookEdition: '5.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/diagnostico-fisico-basado-en-la-evidencia/mcgee/978-84-1382-282-2', '9788413822822',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788480869133',
    listing: 'MLU634322335',
    editorial: {
      eyebrow: 'Enfermería · edición verificada',
      heading: 'Qué conecta Vínculos de NOC y NIC a NANDA-I y diagnósticos médicos',
      paragraphs: [
        'Vínculos de NOC y NIC a NANDA-I y diagnósticos médicos. Soporte para el razonamiento crítico y la calidad de los cuidados explica cómo se relacionan entre sí los tres lenguajes estandarizados de enfermería: los diagnósticos NANDA, los resultados NOC y las intervenciones NIC. Está a cargo de un equipo de editores integrado por Marion Johnson, Sue Moorhead, Gloria M. Bulechek, Howard K. Butcher, Meridean L. Maas y Elizabeth Swanson.',
        'Es la 3.ª edición en español de Elsevier, de 2012. Se organiza en tres bloques, con la introducción a los vínculos, los vínculos entre etiquetas y las definiciones de NOC y NIC, e incorpora capítulos sobre razonamiento clínico y uso en sistemas de información, listas de intervenciones más cortas y 20 vínculos nuevos para diagnósticos frecuentes y de alto costo.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Relación entre diagnósticos NANDA, resultados NOC e intervenciones NIC.',
        'Tres bloques: introducción, vínculos y definiciones de NOC y NIC.',
        'Capítulos sobre razonamiento clínico y sistemas de información.',
        '20 vínculos nuevos para diagnósticos frecuentes y de alto costo.',
        '3.ª edición de Elsevier, de 2012.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o ejercés enfermería y armás planes de cuidados con NANDA, NIC y NOC. Antes de comprar, compará el ISBN 9788480869133, que identifica esta 3.ª edición de Elsevier de 2012.',
      meta_description: 'Vínculos de NOC y NIC a NANDA-I y diagnósticos médicos, ISBN 9788480869133: 3.ª edición de Elsevier, 2012, para planes de cuidados de enfermería.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '3.ª edición', publication_year: '2012' },
    },
    schema: { bookEdition: '3.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/vinculos-de-noc-y-nic-a-nanda-i-y-diagnosticos-medicos/johnson/978-84-8086-913-3', '9788480869133',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788413825229',
    listing: 'MLU1466146808',
    editorial: {
      eyebrow: 'Enfermería geriátrica · edición verificada',
      heading: 'Qué reúne el Tratado de enfermería gerontogeriátrica',
      paragraphs: [
        'El Tratado de enfermería gerontogeriátrica, de Almudena Avendaño Céspedes, Julia González Vaca y Pedro Abizanda Soler, sienta las bases del cuidado profesional de las personas mayores apoyado en la evidencia científica. Repasa la historia de la disciplina, los problemas frecuentes en la vejez e iniciativas innovadoras de cuidado.',
        'Es la 1.ª edición de Elsevier, de 2024, y se organiza en 8 partes y 67 capítulos. Incluye valoración geriátrica, síndromes geriátricos, nutrición y atención en residencias.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Cuidado de personas mayores apoyado en la evidencia científica.',
        '8 partes y 67 capítulos.',
        'Valoración geriátrica, síndromes geriátricos y nutrición.',
        'Atención en residencias e iniciativas innovadoras de cuidado.',
        '1.ª edición de Elsevier, de 2024.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos enfermero o enfermera, especialista en geriatría o estudiante, y querés una obra de consulta sobre el cuidado de las personas mayores. Antes de comprar, compará el ISBN 9788413825229, que identifica esta 1.ª edición de Elsevier de 2024.',
      meta_description: 'Tratado de enfermería gerontogeriátrica, ISBN 9788413825229: 1.ª edición de Elsevier, 2024, con 8 partes y 67 capítulos sobre el cuidado de mayores.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '1.ª edición', publication_year: '2024' },
    },
    schema: { bookEdition: '1.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/tratado-de-enfermeria-gerontogeriatrica/avendano-cespedes/978-84-1382-522-9', '9788413825229',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788411061810',
    listing: 'MLU1317541200',
    editorial: {
      eyebrow: 'Fisioterapia · edición verificada',
      heading: 'Qué recorre Diagnóstico por la imagen para fisioterapeutas',
      paragraphs: [
        'Diagnóstico por la imagen para fisioterapeutas, dirigido por Jesús Seco Calvo, recorre la anatomía radiológica y el seguimiento de cuadros médicos y quirúrgicos, organizado por órganos y sistemas. Une la interpretación de las imágenes con el cuadro clínico del paciente, para desarrollar el razonamiento clínico.',
        'Se divide en siete secciones: principios generales, tórax, musculoesquelético, nervioso, vascular, pediatría y situaciones especiales, con mama, pelvis y suelo pélvico. Es una obra de Editorial Médica Panamericana, con 492 páginas en rústica de 21,2 × 28 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Anatomía radiológica organizada por órganos y sistemas.',
        'Siete secciones, del tórax y el aparato musculoesquelético a la pediatría.',
        'Imagen y cuadro clínico integrados para el razonamiento clínico.',
        '492 páginas en rústica, de 21,2 × 28 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás fisioterapia o ya ejercés y querés una obra de consulta para interpretar imágenes junto al cuadro clínico. Antes de comprar, compará el ISBN 9788411061810 con la edición que necesitás.',
      meta_description: 'Diagnóstico por la imagen para fisioterapeutas, ISBN 9788411061810: Editorial Médica Panamericana, 492 páginas, siete secciones por órganos y sistemas.',
    },
    facts: {
      publisher: 'Editorial Médica Panamericana',
      pages: 492,
      dimensions_text: '21,2 × 28 cm',
      bibliographic: { language: 'Español', format: 'Rústica' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_FISIOTERAPIA,
    provenance: [
      publisher('Editorial Médica Panamericana', 'https://www.medicapanamericana.com/es-ES/libros/diagnostico-por-la-imagen-para-fisioterapeutas', '9788411061810',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788491105411',
    listing: 'MLU641923883',
    editorial: {
      eyebrow: 'Neurociencia y lenguaje · edición verificada',
      heading: 'Qué repasa Neurociencia del lenguaje, de Fernando Cuetos Vega',
      paragraphs: [
        'Neurociencia del lenguaje. Bases neurológicas e implicaciones clínicas, de Fernando Cuetos Vega, repasa el estado actual de la investigación sobre cómo procesa el lenguaje el cerebro, nivel por nivel: fonología, morfología, sintaxis, semántica y pragmática. Cubre el lenguaje oral, con su comprensión y producción, y el escrito, con la lectura y la escritura.',
        'Está organizado en diez capítulos y cada uno cierra con un resumen y cinco preguntas de autoevaluación. Es una obra de Editorial Médica Panamericana, de 186 páginas en rústica y 17,05 × 24,1 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Procesamiento del lenguaje en el cerebro, de la fonología a la pragmática.',
        'Lenguaje oral y escrito: comprensión, producción, lectura y escritura.',
        'Diez capítulos con resumen y cinco preguntas de autoevaluación.',
        '186 páginas en rústica, de 17,05 × 24,1 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás o ejercés psicología, medicina, logopedia, enfermería o lingüística y querés conocer las bases neurológicas del lenguaje. Antes de comprar, compará el ISBN 9788491105411 con la edición que necesitás.',
      meta_description: 'Neurociencia del lenguaje de Fernando Cuetos Vega, ISBN 9788491105411: bases neurológicas e implicaciones clínicas. Médica Panamericana, 186 páginas.',
    },
    facts: {
      publisher: 'Editorial Médica Panamericana',
      pages: 186,
      dimensions_text: '17,05 × 24,1 cm',
      bibliographic: { language: 'Español', format: 'Rústica' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_PSICOLOGIA,
    provenance: [
      publisher('Editorial Médica Panamericana', 'https://medicapanamericana.com/es-MX/libros/neurociencia-del-lenguaje-bases-neurologicas-e-implicaciones-clinicas', '9788491105411',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788491109877',
    listing: 'MLU686545298',
    editorial: {
      eyebrow: 'Fisioterapia pediátrica · edición verificada',
      heading: 'Qué trata Fisioterapia en atención temprana',
      paragraphs: [
        'Fisioterapia en atención temprana. Una intervención dirigida al niño, la familia y el entorno, coordinado por Francisco Javier Fernández Rego y Galaad Torró Ferrero, trata la intervención con niños de 0 a 6 años, sus familias y su entorno. Pone el foco en el rol del fisioterapeuta para favorecer el desarrollo motor y prevenir o tratar sus trastornos.',
        'Se organiza en cuatro partes y 46 capítulos: fundamentos, desarrollo infantil, evaluación y tratamiento. Es una obra de Editorial Médica Panamericana de 2024, con 534 páginas en rústica de 21 × 28 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Intervención con niños de 0 a 6 años, sus familias y su entorno.',
        'Cuatro partes: fundamentos, desarrollo infantil, evaluación y tratamiento.',
        '46 capítulos centrados en el desarrollo motor.',
        '534 páginas en rústica, de 21 × 28 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás como fisioterapeuta en un centro de atención temprana o en pediatría, o si estudiás fisioterapia y te interesa la infancia. Antes de comprar, compará el ISBN 9788491109877 con la edición que necesitás.',
      meta_description: 'Fisioterapia en atención temprana, ISBN 9788491109877: niños de 0 a 6 años y sus familias. Médica Panamericana, 2024, 534 páginas, 46 capítulos.',
    },
    facts: {
      publisher: 'Editorial Médica Panamericana',
      pages: 534,
      dimensions_text: '21 × 28 cm',
      bibliographic: { language: 'Español', format: 'Rústica', publication_year: '2024' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback' },
    links: LINKS_FISIOTERAPIA,
    provenance: [
      publisher('Editorial Médica Panamericana', 'https://www.medicapanamericana.com/es-MX/libros/fisioterapia-en-atencion-temprana-una-intervencion-dirigida-al-nino-la-familia-y-el-entorno', '9788491109877',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'publication_year', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788491136774',
    listing: 'MLU696591782',
    editorial: {
      eyebrow: 'Farmacología y enfermería · edición verificada',
      heading: 'Qué ofrece la Guía farmacológica en tratamiento parenteral y cuidados de enfermería',
      paragraphs: [
        'La Guía farmacológica en tratamiento parenteral y cuidados de enfermería, de Jorge Álvarez López y Jesús Flores González, es una guía práctica sobre fármacos que se administran por vía inyectable o en infusión. Para cada uno indica cómo prepararlo, en qué suero diluirlo, incompatibilidades e interacciones, tiempos de administración y cuidados de enfermería.',
        'Es la 2.ª edición en español de Elsevier, de 2021, revisada y ampliada a más de 250 fármacos, con una sección nueva sobre seguridad de los fármacos en el embarazo y la lactancia.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Preparación, dilución, incompatibilidades e interacciones de cada fármaco.',
        'Tiempos de administración y cuidados de enfermería.',
        'Más de 250 fármacos en esta edición revisada y ampliada.',
        'Sección sobre fármacos en el embarazo y la lactancia.',
        '2.ª edición de Elsevier, de 2021.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si sos enfermero o médico en hospital, atención primaria o emergencias, o si estudiás medicina o enfermería y necesitás una guía de consulta rápida. Antes de comprar, compará el ISBN 9788491136774, que identifica esta 2.ª edición de Elsevier de 2021.',
      meta_description: 'Guía farmacológica en tratamiento parenteral y cuidados de enfermería, ISBN 9788491136774: 2.ª edición de Elsevier, 2021, con más de 250 fármacos.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { language: 'Español', edition: '2.ª edición', publication_year: '2021' },
    },
    schema: { bookEdition: '2.ª edición' },
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/guia-farmacologica-en-tratamiento-parenteral-y-cuidados-de-enfermeria/alvarez-lopez/978-84-9113-677-4', '9788491136774',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language', 'contents', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788479141288',
    listing: 'MLU682808516',
    editorial: {
      eyebrow: 'Teología espiritual · edición verificada',
      heading: 'Qué reúne Teología de la perfección cristiana, de Antonio Royo Marín',
      paragraphs: [
        'Teología de la perfección cristiana, del dominico Antonio Royo Marín, es un tratado extenso sobre la vida cristiana. Une una visión de conjunto de las grandes cuestiones de la fe con un estudio sistemático de ascética y mística, y guía al lector en su crecimiento espiritual con orientaciones prácticas. Presenta la santidad como meta de toda la vida cristiana.',
        'Es la edición de la Biblioteca de Autores Cristianos (BAC), de la colección Normal, con prólogo de Albino G. Menéndez-Reigada. Tiene 1.040 páginas y llega en tapa dura (cartoné).',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Tratado sobre la vida cristiana, con ascética y mística.',
        'Orientaciones prácticas para el crecimiento espiritual.',
        'Prólogo de Albino G. Menéndez-Reigada.',
        '1.040 páginas en tapa dura (cartoné), colección Normal de BAC.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás teología o querés profundizar en tu fe con una obra de consulta sistemática. Antes de comprar, compará el ISBN 9788479141288, que identifica esta edición de BAC.',
      meta_description: 'Teología de la perfección cristiana de Antonio Royo Marín, ISBN 9788479141288: ascética y mística. Edición de BAC, 1.040 páginas, tapa dura.',
    },
    facts: {
      publisher: 'Biblioteca de Autores Cristianos',
      pages: 1040,
      bibliographic: { language: 'Español', format: 'Tapa dura (cartoné)', collection: 'Normal' },
    },
    schema: { bookFormat: 'https://schema.org/Hardcover' },
    links: LINKS_RELIGION,
    provenance: [
      publisher('Biblioteca de Autores Cristianos', 'https://bac-editorial.es/normal/635-teologia-de-la-perfeccion-cristiana.html', '9788479141288',
        ['description', 'author', 'publisher', 'pages', 'format', 'collection', 'audience']),
    ],
  }),
  ficha({
    isbn: '9781496488992',
    listing: 'MLU1488610972',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué ofrece La Biblia valor premium NTV, letra grande con Filament',
      paragraphs: [
        'La Biblia valor premium NTV, letra grande con Filament, de Tyndale House Publishers, es una Biblia completa en español en la Nueva Traducción Viviente (NTV). Tiene tipografía agrandada, con texto de cuerpo 10,25, y un formato manuable. Se conecta con la aplicación Filament, que ofrece notas de estudio, Biblia en audio, mapas, videos, planes de lectura y devocionales.',
        'Esta edición tiene 1.136 páginas, cubierta de símil piel (LeatherLike) en color rosa y mide 6,25 × 9,25 pulgadas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Biblia completa en la Nueva Traducción Viviente (NTV).',
        'Letra grande, con texto de cuerpo 10,25.',
        'Compatible con la aplicación Filament.',
        '1.136 páginas, cubierta de símil piel rosa, de 6,25 × 9,25 pulgadas.',
      ],
      decision_heading: '¿Es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás una Biblia de lectura clara, con letra grande y apoyo de estudio digital. Antes de comprar, compará el ISBN 9781496488992, que identifica esta variante rosa en símil piel: otras variantes de color o cubierta tienen otro ISBN.',
      meta_description: 'La Biblia valor premium NTV, letra grande con Filament, ISBN 9781496488992: Tyndale, 1.136 páginas, símil piel rosa, 6,25 × 9,25 pulgadas.',
    },
    facts: {
      publisher: 'Tyndale House Publishers',
      pages: 1136,
      dimensions_text: '6,25 × 9,25 pulgadas',
      bibliographic: { language: 'Español', format: 'Símil piel (LeatherLike), rosa' },
    },
    schema: {},
    links: [
      { href: '/libros/biblias', label: 'Ver más Biblias disponibles' },
      { href: '/catalogo?q=biblia%20ntv', label: 'Explorar Biblias NTV' },
    ],
    provenance: [
      publisher('Tyndale House Publishers', 'https://www.tyndale.com/p/biblia-valor-premium-ntv-letra-grande-con-filament/9781496488992', '9781496488992',
        ['description', 'publisher', 'pages', 'dimensions', 'format', 'language', 'audience']),
    ],
  }),
  ficha({
    isbn: '9788425427015',
    listing: 'MLU661838331',
    editorial: {
      eyebrow: 'Espiritualidad cristiana · edición verificada',
      heading: 'Qué propone El Cristo interior, de Javier Melloni',
      paragraphs: [
        'En El Cristo interior, Javier Melloni propone que el Cristo nace en el interior de cada persona y que hay semillas de lo divino por todas partes. Presenta a Jesús de Nazaret como quien vino a despertarnos a esa realidad.',
        'Es la 1.ª edición de Herder Editorial, de junio de 2010. Tiene 152 páginas, llega en rústica y mide 12,2 × 19,8 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Lectura interior del cristianismo, a cargo de Javier Melloni.',
        'Jesús de Nazaret presentado como quien despierta a esa realidad.',
        '1.ª edición de Herder, de junio de 2010.',
        '152 páginas en rústica, de 12,2 × 19,8 cm.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si te interesa la espiritualidad cristiana y contemplativa y buscás una lectura breve y abierta del cristianismo. Antes de comprar, compará el ISBN 9788425427015, que identifica esta edición de Herder.',
      meta_description: 'El Cristo interior de Javier Melloni, ISBN 9788425427015: espiritualidad cristiana contemplativa. Herder, 2010, 152 páginas, rústica.',
    },
    facts: {
      publisher: 'Herder Editorial',
      pages: 152,
      dimensions_text: '12,2 × 19,8 cm',
      bibliographic: { language: 'Español', format: 'Rústica', edition: '1.ª edición', publication_year: '2010' },
    },
    schema: { bookFormat: 'https://schema.org/Paperback', bookEdition: '1.ª edición' },
    links: LINKS_RELIGION,
    provenance: [
      publisher('Herder Editorial', 'https://herdereditorial.com/el-cristo-interior-9788425427015', '9788425427015',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'edition', 'publication_year', 'audience']),
    ],
  }),
]);
