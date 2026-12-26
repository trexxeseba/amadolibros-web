// SEO-FICHAS, lote 7 (Agente SEO 1): fichas editoriales propias por edición (ISBN-13).
//
// Mismo mecanismo y formato que book-editorial-seo-fichas.js y los lotes anteriores.
// Cada dato sale de la página de la editorial que muestra el ISBN exacto:
//   - Elsevier: ficha de la tienda de la editorial (shop.elsevier.com) y Elsevier Educate.
//   - Ediciones Obelisco, Verbo Divino y BAC: ficha técnica de la página de la editorial.
//   - Editorial San Pablo: ficha del producto en su tienda (el código de producto es el ISBN).
// El texto es de redacción propia. No contiene precio, stock, imágenes, título comercial
// ni URL comercial. Lo que la fuente no informa no se incluye.

const VERIFIED_AT = '2026-12-05';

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

const LINKS_MEDICINA = [
  { href: '/catalogo?q=medicina', label: 'Ver más libros de medicina' },
  { href: '/catalogo?q=pediatr%C3%ADa', label: 'Explorar pediatría' },
];
const LINKS_ANATOMIA = [
  { href: '/catalogo?q=medicina', label: 'Ver más libros de medicina' },
  { href: '/catalogo?q=anatom%C3%ADa', label: 'Explorar anatomía' },
];
const LINKS_DEPORTE = [
  { href: '/catalogo?q=medicina', label: 'Ver más libros de medicina' },
  { href: '/catalogo?q=deporte', label: 'Explorar medicina del deporte' },
];
const LINKS_TAROT = [
  { href: '/catalogo?q=tarot', label: 'Ver más tarots y oráculos' },
  { href: '/catalogo?q=or%C3%A1culo', label: 'Explorar oráculos' },
];
const LINKS_BIBLIAS = [
  { href: '/libros/biblias', label: 'Ver más Biblias disponibles' },
  { href: '/catalogo?categoria=religion-espiritualidad&subcategoria=biblia', label: 'Comparar otras ediciones' },
];
const LINKS_BIBLIAS_INFANTILES = [
  { href: '/libros/biblias', label: 'Ver más Biblias disponibles' },
  { href: '/catalogo?q=biblia%20primera%20comuni%C3%B3n', label: 'Explorar Biblias de Primera Comunión' },
];

export const BOOK_EDITORIAL_SEO_FICHAS_7 = Object.freeze([
  ficha({
    isbn: '9788413826738',
    listing: 'MLU1466147158',
    editorial: {
      eyebrow: 'Pediatría · edición verificada',
      heading: 'Qué ofrece el Manual Harriet Lane de pediatría, 23.ª edición',
      paragraphs: [
        'El Manual Harriet Lane de pediatría es un manual de consulta rápida que se actualiza cada tres años. Lo ponen al día médicos residentes, lo editan jefes de residencia y lo revisan especialistas del Johns Hopkins Hospital, de modo que reúne las recomendaciones y los parámetros vigentes de práctica clínica y de farmacología.',
        'Esta es la 23.ª edición en español, editada por Camille C. Anderson, Sunaina Kapoor y Tiffany E. Mark. Incluye casos en archivos de audio, en inglés, con discusiones de situaciones prácticas, y un formulario farmacológico actualizado por Carlton K. K. Lee.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '23.ª edición, publicada por Elsevier en mayo de 2024.',
        'Editores: Camille C. Anderson, Sunaina Kapoor y Tiffany E. Mark.',
        'Se actualiza cada tres años con revisión de expertos del Johns Hopkins Hospital.',
        'Casos prácticos en audio, en inglés.',
        'Formulario farmacológico actualizado por Carlton K. K. Lee.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si cursás la residencia de pediatría, si estudiás medicina o enfermería, o si atendés pacientes pediátricos y querés tener a mano un manual de consulta. Antes de comprar, compará el ISBN 9788413826738, que identifica esta edición de Elsevier.',
      meta_description: 'Manual Harriet Lane de pediatría, ISBN 9788413826738: 23.ª edición de Elsevier, 2024, con casos en audio y formulario farmacológico actualizado.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { edition: '23.ª edición', publication_year: '2024', language: 'Español' },
    },
    schema: {},
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/manual-harriet-lane-de-pediatria/anderson/978-84-1382-673-8', '9788413826738',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language']),
    ],
  }),
  ficha({
    isbn: '9788413824611',
    listing: 'MLU693688052',
    editorial: {
      eyebrow: 'Pediatría · edición verificada',
      heading: 'Qué propone Nelson. Pediatría esencial, 9.ª edición',
      paragraphs: [
        'Nelson. Pediatría esencial presenta la información imprescindible de la pediatría de un modo conciso, actualizado y práctico. Está organizado en capítulos específicos, con formato a todo color y muchas figuras y tablas que ayudan a visualizar los contenidos más complejos. Cubre el crecimiento y el desarrollo normales, y el diagnóstico, el tratamiento y la prevención de las patologías y los trastornos pediátricos más frecuentes.',
        'La 9.ª edición, firmada por Karen J. Marcdante y Robert M. Kliegman, suma información sobre la COVID-19, el síndrome inflamatorio multisistémico pediátrico y la lesión pulmonar por vapeo, además de calendarios vacunales actualizados y un apartado ampliado sobre asistencia en traumatismos. Sus contenidos siguen las guías curriculares del COMSEP para las rotaciones pediátricas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '9.ª edición en español, publicada por Elsevier en junio de 2023.',
        'Autores: Karen J. Marcdante y Robert M. Kliegman.',
        'Formato a todo color, con figuras y tablas nuevas.',
        'Información nueva sobre COVID-19 y síndrome inflamatorio multisistémico pediátrico.',
        'Calendarios vacunales actualizados y apartado ampliado de traumatismos.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás medicina, cursás la residencia de pediatría o trabajás en enfermería, y buscás un texto conciso para rotaciones y exámenes. Antes de comprar, compará el ISBN 9788413824611, que identifica esta edición de Elsevier.',
      meta_description: 'Nelson. Pediatría esencial, ISBN 9788413824611: 9.ª edición de Elsevier, 2023, a todo color, con calendarios vacunales y contenidos sobre COVID-19.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { edition: '9.ª edición', publication_year: '2023', language: 'Español' },
    },
    schema: {},
    links: LINKS_MEDICINA,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/nelson-pediatria-esencial/marcdante/978-84-1382-461-1', '9788413824611',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language']),
    ],
  }),
  ficha({
    isbn: '9788413824024',
    listing: 'MLU783590450',
    editorial: {
      eyebrow: 'Medicina del deporte · edición verificada',
      heading: 'Qué aborda Netter. Medicina del deporte, 3.ª edición',
      paragraphs: [
        'Netter. Medicina del deporte considera la medicina deportiva de una forma integrada: la prevención, el diagnóstico correcto, el tratamiento y el cuidado posterior de cualquier lesión o patología en quienes realizan actividad física, tanto en condiciones de salud como de enfermedad. Tiene un enfoque inclusivo, que contempla las condiciones físicas masculinas y femeninas, al atleta sénior y a las personas con discapacidad.',
        'La obra recorre las ciencias básicas que intervienen en la actividad física, como la fisiología, la bioquímica, la histología y la anatomía del aparato locomotor, con los dibujos de estilo Netter y técnicas de imagen para el diagnóstico. Es la 3.ª edición, editada por Christopher Madden, Margot Putukian, Eric C. McCarty y Craig C. Young. Según la editorial, esta versión en español omite la última de las siete secciones de la obra original e incluye acceso al libro electrónico en inglés.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '3.ª edición en español, publicada por Elsevier en abril de 2023.',
        'Editores: Christopher Madden, Margot Putukian, Eric C. McCarty y Craig C. Young.',
        'Enfoque integrado: prevención, diagnóstico, tratamiento y cuidado posterior.',
        'Ilustración de estilo Netter y técnicas de imagen.',
        'Incluye acceso al libro electrónico en inglés.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si trabajás con personas que hacen deporte o actividad física, si estudiás medicina o kinesiología, o si querés una obra ilustrada sobre prevención y tratamiento de lesiones. Antes de comprar, compará el ISBN 9788413824024, que identifica esta edición de Elsevier.',
      meta_description: 'Netter. Medicina del deporte, ISBN 9788413824024: 3.ª edición de Elsevier, 2023, con enfoque integrado, ilustración Netter y acceso al libro electrónico en inglés.',
    },
    facts: {
      publisher: 'Elsevier',
      bibliographic: { edition: '3.ª edición', publication_year: '2023', language: 'Español' },
    },
    schema: {},
    links: LINKS_DEPORTE,
    provenance: [
      publisher('Elsevier', 'https://shop.elsevier.com/books/netter-medicina-del-deporte/madden/978-84-1382-402-4', '9788413824024',
        ['description', 'author', 'publisher', 'edition', 'publication_year', 'language']),
    ],
  }),
  ficha({
    isbn: '9788491131281',
    listing: 'MLU615839650',
    editorial: {
      eyebrow: 'Anatomía e imagen médica · edición verificada',
      heading: 'Qué ofrece el Atlas de anatomía humana por técnicas de imagen, de Weir y Abrahams',
      paragraphs: [
        'El Atlas de anatomía humana por técnicas de imagen, de Weir y Abrahams, es una guía para comprender la anatomía aplicada a través de las técnicas de imagen actuales. Ofrece una visión completa de las estructuras del cuerpo humano y de sus relaciones, con unas 754 ilustraciones a todo color repartidas en 12 capítulos, que llegan hasta las técnicas de imagen funcionales.',
        'Esta es la 5.ª edición, publicada por Elsevier el 24 de abril de 2017 y editada por Jonathan D. Spratt, Lonie R. Salkowski, Marios Loukas, Tom Turmezei, Jamie Weir y Peter H. Abrahams. Suma ilustraciones para entender las distintas proyecciones y apreciar la tercera dimensión en imágenes bidimensionales, además de las convenciones de las modalidades de imagen seccional. Cuenta con recursos en línea en inglés: secuencias de cortes, imágenes con y sin leyendas, videos de ecografía, preguntas de autoevaluación y 34 tutorías.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        '5.ª edición en español, publicada por Elsevier en 2017.',
        '280 páginas y unas 754 ilustraciones a todo color.',
        '12 capítulos, hasta las técnicas de imagen funcionales.',
        'Ilustraciones nuevas sobre proyecciones y cortes seccionales.',
        'Recursos en línea en inglés: tutorías, videos de ecografía y preguntas de autoevaluación.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si estudiás anatomía, radiología o medicina y querés relacionar lo que aprendés con las imágenes que vas a ver en la práctica. Antes de comprar, compará el ISBN 9788491131281, que identifica la 5.ª edición de Elsevier.',
      meta_description: 'Atlas de anatomía humana por técnicas de imagen, Weir y Abrahams, ISBN 9788491131281: 5.ª edición de Elsevier, 280 páginas y unas 754 ilustraciones.',
    },
    facts: {
      publisher: 'Elsevier',
      pages: 280,
      bibliographic: { edition: '5.ª edición', publication_year: '2017', language: 'Español' },
    },
    schema: {},
    links: LINKS_ANATOMIA,
    provenance: [
      publisher('Elsevier Educate', 'https://www.educate.elsevier.com/book/details/9788491131281', '9788491131281',
        ['description', 'author', 'publisher', 'pages', 'edition', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788411720298',
    listing: 'MLU1093817878',
    editorial: {
      eyebrow: 'Tarot y oráculos · edición verificada',
      heading: 'Qué propone El Tarot de lo Divino, de Yoshi Yoshitani',
      paragraphs: [
        'El Tarot de lo Divino, de Yoshi Yoshitani, da nueva vida a los arquetipos tradicionales del tarot a través de cuentos populares. Entre ellos aparecen La Sirenita, Aladino, la Grulla Agradecida, la Bella Durmiente y el Rey Arturo, junto con historias menos conocidas de personajes legendarios y deidades de todo el mundo.',
        'La idea de fondo es que, aunque el camino hacia la iluminación es único para cada persona, muchas de las lecciones que aprendemos son historias compartidas entre culturas. Del mismo modo que el tarot ofrece formas de interpretar lo que nos rodea, estos relatos también lo permiten. Es la 2.ª edición en español de Ediciones Obelisco, del 9 de octubre de 2023, con 56 páginas y un formato de 13,5 × 16 cm.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Obra de Yoshi Yoshitani, en español.',
        '2.ª edición de Ediciones Obelisco, 9 de octubre de 2023.',
        '56 páginas, formato de 13,5 × 16 cm.',
        'Reinterpreta los arcanos con cuentos de hadas, leyendas y deidades de distintas culturas.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si te atrae un tarot inspirado en cuentos y mitologías de todo el mundo. Antes de comprar, compará el ISBN 9788411720298, que identifica esta edición de Ediciones Obelisco.',
      meta_description: 'El Tarot de lo Divino de Yoshi Yoshitani, ISBN 9788411720298: 2.ª edición en español de Ediciones Obelisco, 2023, inspirada en cuentos y leyendas del mundo.',
    },
    facts: {
      publisher: 'Ediciones Obelisco',
      pages: 56,
      dimensions_text: '13,5 × 16 cm',
      bibliographic: { edition: '2.ª edición', publication_year: '2023', language: 'Español' },
    },
    schema: {},
    links: LINKS_TAROT,
    provenance: [
      publisher('Ediciones Obelisco', 'https://www.edicionesobelisco.com/libros-de-esoterismo/3705-el-tarot-de-lo-divino.html', '9788411720298',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'edition', 'publication_year']),
    ],
  }),
  ficha({
    isbn: '9788499452081',
    listing: 'MLU689629778',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué contiene la Biblia de América, edición popular',
      paragraphs: [
        'La Biblia de América, edición popular, es el texto de La Casa de la Biblia publicado por Editorial Verbo Divino. Es una de las traducciones que han acompañado el crecimiento de la fe en América Latina, y su objetivo desde el origen es facilitar la difusión de la Palabra de Dios en América.',
        'En la preparación del texto trabajó un equipo de cuatro biblistas latinoamericanos de distintas áreas lingüísticas. Esta edición tiene 1.440 páginas, un formato de 10,5 × 15,5 cm y tapa dura cosida, con cubierta de vinilo estampada en oro en el frente y el lomo, cabezadas y lomo redondeado.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Edición popular de la Biblia de América, texto de La Casa de la Biblia.',
        '1.440 páginas en formato de 10,5 × 15,5 cm.',
        'Tapa dura cosida, con cubierta de vinilo estampada en oro.',
        'Traducción preparada por cuatro biblistas latinoamericanos.',
        'Edición 1, reimpresión 5, de Editorial Verbo Divino.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés una Biblia en español de formato compacto y tapa dura. Antes de comprar, compará el ISBN 9788499452081 y la encuadernación con la edición que necesitás.',
      meta_description: 'Biblia de América, edición popular, ISBN 9788499452081: Verbo Divino, 1.440 páginas, tapa dura cosida de 10,5 × 15,5 cm. Disponible en Uruguay.',
    },
    facts: {
      publisher: 'Editorial Verbo Divino',
      pages: 1440,
      dimensions_text: '10,5 × 15,5 cm',
      bibliographic: {
        edition: '1.ª edición (reimpresión 5)',
        format: 'Tapa dura cosida',
        collection: 'Biblia de América (Texto La Casa de la Biblia)',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/Libro/2987/biblia-de-america', '9788499452081',
        ['description', 'publisher', 'pages', 'dimensions', 'edition', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788490732496',
    listing: 'MLU1412504026',
    editorial: {
      eyebrow: 'Evangelios en formato de bolsillo · edición verificada',
      heading: 'Qué incluye Santos Evangelios, Palabra de Vida, versión Hispanoamérica',
      paragraphs: [
        'Santos Evangelios, de la colección La Biblia. Palabra de Vida, es una edición de bolsillo pensada para llevar siempre encima y leer un pasaje cada día. Usa el texto de La Biblia Hispanoamericana, traducido desde las lenguas originales hebrea, aramea y griega, en un formato pequeño con buena legibilidad.',
        'Reúne los Evangelios según Mateo, Marcos, Lucas y Juan, y suma una tabla para ubicar los grandes relatos de los evangelios. Abre con una lámina ilustrada con la imagen del Papa Francisco y citas que invitan a leer la Biblia, y cierra con una sección sobre la vida de Jesús a través del Rosario. Tiene 400 páginas de 8 × 12 cm, con tapa blanda cosida y cubierta plastificada gofrada.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Evangelios de Mateo, Marcos, Lucas y Juan, versión Hispanoamérica.',
        '400 páginas en formato de bolsillo de 8 × 12 cm.',
        'Tapa blanda cosida, con cubierta plastificada gofrada.',
        'Tabla para situar los grandes relatos de los evangelios.',
        'Sección final sobre la vida de Jesús a través del Rosario.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás un Evangelio pequeño para llevar en la mochila o el bolsillo, o para regalar. Antes de comprar, compará el ISBN 9788490732496 y el formato con la edición que necesitás.',
      meta_description: 'Santos Evangelios, Palabra de Vida, versión Hispanoamérica, ISBN 9788490732496: Verbo Divino, 400 páginas, formato de bolsillo de 8 × 12 cm.',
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
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/Libro/4636/santos-evangelios-palabra-de-vida', '9788490732496',
        ['description', 'publisher', 'pages', 'dimensions', 'edition', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788490736623',
    listing: 'MLU611925388',
    editorial: {
      eyebrow: 'Biblia para jóvenes · edición verificada',
      heading: 'Qué incluye La Biblia Católica para Jóvenes, edición Misión: una tinta',
      paragraphs: [
        'La Biblia Católica para Jóvenes, del Instituto Fe y Vida y publicada por Editorial Verbo Divino, está pensada para jóvenes que llevan una vida comprometida y quieren darle un sentido más profundo. Combina el texto bíblico con más de 900 comentarios y unas 300 ilustraciones, y suma introducciones breves a cada sección y a cada libro.',
        'Incluye vocabulario bíblico con datos y explicaciones, personajes principales ubicados en su tiempo y su cultura, mapas, un cuadro cronológico, leccionario y calendario litúrgico, ocho índices temáticos y ocho planes de lectura. Esta edición, la 3.ª (reimpresión 4), tiene 1.776 páginas de 15 × 23,5 cm, con tapa blanda fresada.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Más de 900 comentarios y unas 300 ilustraciones.',
        'Introducciones a cada sección y a cada libro, vocabulario bíblico y mapas.',
        'Ocho índices temáticos y ocho planes de lectura.',
        '1.776 páginas en formato de 15 × 23,5 cm, tapa blanda fresada.',
        'Edición Misión: una tinta, de Editorial Verbo Divino.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás una Biblia católica con comentarios y planes de lectura pensados para jóvenes. Antes de comprar, compará el ISBN 9788490736623, porque existen otras ediciones de este título con ISBN distintos.',
      meta_description: 'La Biblia Católica para Jóvenes, edición Misión: una tinta, ISBN 9788490736623: Verbo Divino, 1.776 páginas, con más de 900 comentarios y planes de lectura.',
    },
    facts: {
      publisher: 'Editorial Verbo Divino',
      pages: 1776,
      dimensions_text: '15 × 23,5 cm',
      bibliographic: {
        edition: '3.ª edición (reimpresión 4)',
        format: 'Tapa blanda fresada',
        collection: 'Biblia Católica para Jóvenes',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial Verbo Divino', 'https://verbodivino.es/Libro/5609/la-biblia-catolica-para-jovenes', '9788490736623',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'edition', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788479140502',
    listing: 'MLU718005986',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué contiene la Sagrada Biblia de BAC, edición popular',
      paragraphs: [
        'La Sagrada Biblia, edición popular de la Biblioteca de Autores Cristianos, ofrece la versión directa de las lenguas originales de E. Nácar Fuster y A. Colunga Cueto. La revisión del texto la realizó una comisión de escrituristas presidida por Maximiliano García Cordero.',
        'Según la editorial, la edición reúne dos características fundamentales: ser una Biblia popular por su precio, al alcance de todos, y mantener una calidad sobresaliente en su composición tipográfica. Tiene 1.664 páginas en formato de 11 × 17,5 cm, con tapa dura, y forma parte de la colección Ediciones bíblicas de BAC.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Versión directa de las lenguas originales de Nácar Fuster y Colunga Cueto.',
        'Texto revisado por una comisión de escrituristas.',
        '1.664 páginas en formato de 11 × 17,5 cm.',
        'Encuadernación en tapa dura.',
        'Colección Ediciones bíblicas, de la Biblioteca de Autores Cristianos.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si querés una Biblia en español, de formato compacto, con una versión hecha directamente desde las lenguas originales. Antes de comprar, compará el ISBN 9788479140502, porque BAC publica otras ediciones con ISBN distintos.',
      meta_description: 'Sagrada Biblia, edición popular de BAC, ISBN 9788479140502: versión de Nácar Fuster y Colunga Cueto, 1.664 páginas, tapa dura de 11 × 17,5 cm.',
    },
    facts: {
      publisher: 'Biblioteca de Autores Cristianos',
      pages: 1664,
      dimensions_text: '11 × 17,5 cm',
      bibliographic: {
        edition: 'Edición popular',
        format: 'Tapa dura',
        collection: 'Ediciones bíblicas',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Biblioteca de Autores Cristianos', 'https://bac-editorial.es/ediciones-biblicas/254-sagrada-biblia-version-directa-de-las-lenguas-originales-ed-popular.html', '9788479140502',
        ['description', 'author', 'publisher', 'pages', 'dimensions', 'format', 'collection', 'language']),
    ],
  }),
  ficha({
    isbn: '9788428569125',
    listing: 'MLU702146028',
    editorial: {
      eyebrow: 'Historia de la Biblia · edición verificada',
      heading: 'De qué trata La Biblia Latinoamérica, de Marcelo Eduardo Lavayen Juan',
      paragraphs: [
        'La Biblia Latinoamérica, de Marcelo Eduardo Lavayen Juan, cuenta la historia de una versión del texto sagrado escrita en el español de América para la gente humilde y sencilla. Han pasado más de 50 años desde la primera edición de esa Biblia, un proyecto que superó los 90 millones de ejemplares distribuidos en el mundo y abrió el camino a otras ediciones pastorales en muchos lugares.',
        'En un estilo ágil, y después de una tarea de documentación y de entrevistas con protagonistas y testigos, el autor relata las dificultades que atravesaron Ramón Ricciardi y Bernardo Hurault, dos sacerdotes franceses, en el sur empobrecido de Chile para hacer realidad su proyecto. Es el relato de la historia de esa Biblia. Lo publica Editorial San Pablo en 2023, con 240 páginas y encuadernación rústica con solapas.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Autor: Marcelo Eduardo Lavayen Juan.',
        'Relata el origen y la historia de La Biblia Latinoamérica.',
        'Se apoya en documentación y entrevistas con quienes participaron.',
        'Editorial San Pablo, 2023, 240 páginas.',
        'Encuadernación rústica con solapas.',
      ],
      decision_heading: '¿Es el libro que buscás?',
      decision_copy: 'Puede ser una opción si te interesa conocer cómo nació La Biblia Latinoamérica y quiénes la hicieron posible. Es un libro sobre la historia de esta Biblia. Antes de comprar, compará el ISBN 9788428569125, que identifica este libro de Editorial San Pablo.',
      meta_description: 'La Biblia Latinoamérica de Marcelo Eduardo Lavayen Juan, ISBN 9788428569125: Editorial San Pablo, 2023, 240 páginas. La historia de esta Biblia.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      pages: 240,
      bibliographic: {
        publication_year: '2023',
        format: 'Rústica con solapas',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/la-biblia-latinoamerica/', '9788428569125',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'format']),
    ],
  }),
  ficha({
    isbn: '9788428543101',
    listing: 'MLU1314314618',
    editorial: {
      eyebrow: 'Biblia infantil · edición verificada',
      heading: 'Qué ofrece La Biblia, de Jan Godfrey, para Primera Comunión',
      paragraphs: [
        'La Biblia, de Jan Godfrey, es un recuerdo de Primera Comunión para que niñas y niños conozcan más de 60 relatos bíblicos, narrados con un lenguaje accesible y atractivas ilustraciones. Hace un recorrido por las historias más conocidas de la Sagrada Escritura, del Génesis al Apocalipsis.',
        'Entre ellas están la creación del mundo, el diluvio y el arca de Noé, las historias de Abrahán, José, Moisés y David, Jonás y la ballena, la visita del ángel a María, el nacimiento de Jesús, las parábolas, los milagros, su muerte y resurrección y la venida del Espíritu Santo. Es una edición de Editorial San Pablo de 2014, con 144 páginas y encuadernación cartoné.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Más de 60 relatos bíblicos, del Génesis al Apocalipsis.',
        'Lenguaje accesible e ilustraciones atractivas.',
        'Editorial San Pablo, colección Biblias Primera Comunión, 2014.',
        '144 páginas.',
        'Encuadernación cartoné.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si buscás un recuerdo de Primera Comunión o una primera Biblia ilustrada para leer en familia. Antes de comprar, compará el ISBN 9788428543101, que identifica esta edición de Editorial San Pablo.',
      meta_description: 'La Biblia de Jan Godfrey, ISBN 9788428543101: Editorial San Pablo, 2014, 144 páginas, cartoné. Más de 60 relatos para Primera Comunión.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      pages: 144,
      bibliographic: {
        publication_year: '2014',
        format: 'Cartoné',
        collection: 'Biblias Primera Comunión',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS_INFANTILES,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/la-biblia-2/', '9788428543101',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'format', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788428543231',
    listing: 'MLU717791364',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué contiene La Santa Biblia, letra grande, de Editorial San Pablo',
      paragraphs: [
        'La Santa Biblia de Editorial San Pablo fue traducida de los textos originales por quince especialistas y revisada y actualizada según las pautas del Concilio Vaticano II por un equipo de profesores de las universidades de Comillas y Salamanca y de la Escuela Bíblica de Madrid.',
        'Esta edición, en letra y formato grande, ofrece una introducción general a la Biblia, introducciones a los bloques de libros, como el Pentateuco o los Profetas, y a cada uno de los libros, y un índice sinóptico del Evangelio con los pasajes y sus referencias. Incorpora cuatro láminas artísticas para la contemplación. Tiene 2.016 páginas, es de 2013 y su encuadernación es cartoné.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Letra y formato grande, para una lectura cómoda.',
        'Introducción general, introducciones a los bloques de libros y a cada libro.',
        'Índice sinóptico del Evangelio con pasajes y referencias.',
        'Cuatro láminas artísticas.',
        '2.016 páginas, cartoné, Editorial San Pablo, 2013.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás una Biblia con letra grande y introducciones a cada libro. Antes de comprar, compará el ISBN 9788428543231 y la encuadernación con la edición que necesitás.',
      meta_description: 'La Santa Biblia, letra grande, ISBN 9788428543231: Editorial San Pablo, 2013, 2.016 páginas, con introducciones a cada libro y cuatro láminas.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      pages: 2016,
      bibliographic: {
        publication_year: '2013',
        format: 'Cartoné',
        collection: 'La Santa Biblia',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/la-santa-biblia-letra-grande/', '9788428543231',
        ['description', 'publisher', 'pages', 'publication_year', 'format', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788428549172',
    listing: 'MLU717791726',
    editorial: {
      eyebrow: 'Biblia en español · edición verificada',
      heading: 'Qué incluye La Santa Biblia, tamaño bolsillo con uñeros, de Evaristo Martín Nieto',
      paragraphs: [
        'Esta edición de La Santa Biblia, de Editorial San Pablo, tiene cubierta flexible y uñeros en el canto para identificar cada libro sagrado y acceder a él con comodidad. Está pensada especialmente para el entorno escolar, aunque sirve a cualquier persona que quiera acercarse a la Palabra de Dios de un modo práctico.',
        'Ofrece introducciones a todos los libros, notas a pie de página, una amplia introducción sobre qué es la Biblia, una guía de lectura sobre la enseñanza bíblica y varios apéndices, como un resumen de la historia sagrada con sus fechas y un índice sinóptico del Evangelio. Suma un pliego a cuatro colores con esquemas, cronologías, cuadros y mapas. Tiene 2.000 páginas y es de 2016.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Tamaño bolsillo, con cubierta flexible y uñeros en el canto.',
        'Introducciones a todos los libros y notas a pie de página.',
        'Pliego a cuatro colores con esquemas, cronologías, cuadros y mapas.',
        'Apéndices con resumen de la historia sagrada e índice sinóptico del Evangelio.',
        '2.000 páginas, Editorial San Pablo, 2016.',
      ],
      decision_heading: '¿Esta es la edición que buscás?',
      decision_copy: 'Puede ser una opción si buscás una Biblia de uso escolar o de formato práctico, con uñeros para ubicar cada libro. Antes de comprar, compará el ISBN 9788428549172, que identifica esta edición de Editorial San Pablo.',
      meta_description: 'La Santa Biblia, tamaño bolsillo con uñeros, ISBN 9788428549172: Editorial San Pablo, 2016, 2.000 páginas, con introducciones, notas y mapas.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      pages: 2000,
      bibliographic: {
        publication_year: '2016',
        format: 'Cubierta flexible con uñeros',
        collection: 'La Santa Biblia',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/la-santa-biblia-tamano-bolsillo-con-uneros/', '9788428549172',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'format', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788428549639',
    listing: 'MLU717979772',
    editorial: {
      eyebrow: 'Biblia infantil · edición verificada',
      heading: 'Qué ofrece Mi primera Biblia, recuerdo de mi Primera Comunión',
      paragraphs: [
        'Mi primera Biblia, recuerdo de mi Primera Comunión, es una Biblia de formato pequeño y manejable, con textos de fácil comprensión e ilustraciones descriptivas. Presenta a los más chicos la historia sagrada: la Creación, el arca de Noé, las historias de Abrahán, Moisés, David, Elías, Eliseo y Jonás, el nacimiento, los milagros y la resurrección de Jesús, y el nacimiento de la Iglesia.',
        'Está pensada para iniciar a niñas y niños en la lectura de la Palabra de Dios, y sirve para la catequesis y para la lectura en familia: aporta orientaciones pedagógicas para los adultos y recuadros interactivos con preguntas y actividades que invitan al diálogo y a la reflexión. Es una edición de Editorial San Pablo de 2016, con 256 páginas y encuadernación cartoné.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Formato pequeño y manejable, con ilustraciones descriptivas.',
        'Relatos desde la Creación hasta el nacimiento de la Iglesia.',
        'Recuadros interactivos con preguntas y actividades.',
        'Orientaciones pedagógicas para madres, padres y catequistas.',
        '256 páginas, cartoné, Editorial San Pablo, 2016.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si buscás un recuerdo de Primera Comunión o una Biblia para la catequesis y la lectura en familia. Antes de comprar, compará el ISBN 9788428549639, que identifica esta edición de Editorial San Pablo.',
      meta_description: 'Mi primera Biblia, recuerdo de mi Primera Comunión, ISBN 9788428549639: Editorial San Pablo, 2016, 256 páginas, con actividades para leer en familia.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      pages: 256,
      bibliographic: {
        publication_year: '2016',
        format: 'Cartoné',
        collection: 'Biblias Primera Comunión',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS_INFANTILES,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/mi-primera-biblia-recuerdo-de-mi-primera-comunion/', '9788428549639',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'format', 'collection']),
    ],
  }),
  ficha({
    isbn: '9788428559676',
    listing: 'MLU717791416',
    editorial: {
      eyebrow: 'Biblia infantil · edición verificada',
      heading: 'Qué ofrece Mi Biblia, edición especial de Primera Comunión',
      paragraphs: [
        'Mi Biblia, en su edición especial con cubierta de Primera Comunión, reúne una selección de historias bíblicas narradas con un lenguaje adaptado a niñas y niños y acompañadas de ilustraciones simpáticas y coloridas. Recorre la creación del mundo, Adán y Eva, Noé y el diluvio, la torre de Babel, Moisés y las plagas de Egipto, la relación de Dios con el pueblo judío, la vida de Jesús y sus discípulos y el nacimiento de la Iglesia.',
        'Es una edición de Editorial San Pablo de 2021, con 288 páginas y encuadernación cartoné, en la colección Primera Comunión. Con textos de Octavio Figueredo Rueda y otros autores, invita a los chicos a descubrir y aprender cosas nuevas sobre la historia bíblica.',
      ],
      highlights_heading: 'Características comprobadas',
      highlights: [
        'Edición especial con cubierta de Primera Comunión.',
        'Selección de historias bíblicas con lenguaje adaptado.',
        'Ilustraciones coloridas.',
        '288 páginas, cartoné.',
        'Editorial San Pablo, colección Primera Comunión, 2021.',
      ],
      decision_heading: '¿Para quién puede servir?',
      decision_copy: 'Puede ser una opción si buscás un regalo para Primera Comunión o una Biblia ilustrada para acompañar a un niño o una niña en sus primeras lecturas. Antes de comprar, compará el ISBN 9788428559676, que identifica esta edición de Editorial San Pablo.',
      meta_description: 'Mi Biblia, edición especial de Primera Comunión, ISBN 9788428559676: Editorial San Pablo, 2021, 288 páginas, cartoné, con historias ilustradas.',
    },
    facts: {
      publisher: 'Editorial San Pablo',
      pages: 288,
      bibliographic: {
        publication_year: '2021',
        format: 'Cartoné',
        collection: 'Primera Comunión',
        language: 'Español',
      },
    },
    schema: {},
    links: LINKS_BIBLIAS_INFANTILES,
    provenance: [
      publisher('Editorial San Pablo', 'https://editorial.sanpablo.es/producto/mi-biblia-5/', '9788428559676',
        ['description', 'author', 'publisher', 'pages', 'publication_year', 'format', 'collection']),
    ],
  }),
]);
