// Informe del 21/12. La clave es el ISBN de la edición. Los MLU son ejemplos.
// Las nueve biblias, Radiant en lata y Black & White ya tienen ficha.
// Da Brigh usa un UPC. El libro de Torras queda pendiente de fuente de Paidós.
const VERIFIED_AT = '2026-12-21';

function ficha({ isbn, listing, publisher, sources, topic, seoTitle, heading, paragraphs,
  highlights, audience, meta, author, language, format, pages, inLanguage }) {
  const facts = { publisher };
  if (author) facts.author = author;
  if (pages) facts.pages = pages;
  facts.bibliographic = Object.freeze({
    ...(language && { language }),
    ...(format && { format }),
  });

  return Object.freeze({
    schema_version: 1,
    isbn,
    sample_listing_id: listing,
    decision: 'auto_publish',
    verified_at: VERIFIED_AT,
    facts: Object.freeze(facts),
    editorial: Object.freeze({
      eyebrow: `${topic} · ${publisher}`,
      heading,
      paragraphs: Object.freeze(paragraphs),
      highlights_heading: 'Detalles de esta edición',
      highlights: Object.freeze(highlights),
      decision_heading: '¿Para quién puede ser útil?',
      decision_copy: audience,
      seo_title: seoTitle,
      meta_description: meta,
      links: Object.freeze([Object.freeze({
        href: `/catalogo?q=${encodeURIComponent(topic.toLowerCase())}`,
        label: `Ver más sobre ${topic.toLowerCase()}`,
      })]),
    }),
    schema: Object.freeze(inLanguage ? { inLanguage } : {}),
    provenance: Object.freeze(sources.map(({ provider = publisher, url, fields, type = 'publisher' }) =>
      Object.freeze({
        type, provider, url, relationship: 'exact_edition', isbn,
        verified_at: VERIFIED_AT, fields: Object.freeze(fields),
      }))),
  });
}

export const BOOK_EDITORIAL_SEO_FICHAS_10 = Object.freeze([
  ficha({
    isbn: '9780880794961',
    listing: 'MLU658001378',
    publisher: 'U.S. Games Systems',
    author: 'Pamela Colman Smith',
    topic: 'Tarot',
    seoTitle: 'Universal Waite Tarot de Pamela Colman Smith',
    heading: 'Universal Waite, con dibujos de Pamela Colman Smith y color de Mary Hanson-Roberts',
    paragraphs: [
      'En Universal Waite, Mary Hanson-Roberts volvió a colorear los dibujos de Pamela Colman Smith. Se conservan las escenas y los símbolos del Rider-Waite. El nuevo uso del color permite distinguir detalles de los rostros, la ropa y los fondos.',
      'Esta presentación de U.S. Games Systems incluye 78 cartas y un folleto en inglés de 36 páginas. Stuart R. Kaplan firma la introducción. El folleto reúne los significados de las cartas para consultarlos durante la lectura.',
    ],
    highlights: ['Mazo UW78 de 78 cartas con acabado satinado.', 'Cada carta mide 2,75 × 4,75 pulgadas, unos 7 × 12 cm.', 'Folleto de instrucciones en inglés.'],
    audience: 'Si ya usás una guía de Rider-Waite y querés reconocer las mismas escenas en una paleta diferente, este mazo conserva las composiciones de Smith.',
    meta: 'Universal Waite de U.S. Games Systems. 78 cartas con dibujos de Pamela Colman Smith, color de Mary Hanson-Roberts y folleto en inglés de 36 páginas.',
    language: 'Inglés', inLanguage: 'en', format: 'Mazo de 78 cartas',
    sources: [{
      url: 'https://www.usgamesinc.com/tarot-and-inspiration/universal-waite-r-tarot-deck.html',
      fields: ['author', 'publisher', 'description', 'contents', 'format', 'dimensions', 'language'],
    }],
  }),
  ficha({
    isbn: '9788865277447',
    listing: 'MLU884183774',
    publisher: 'Lo Scarabeo',
    topic: 'Tarot',
    seoTitle: 'Tarot Original 1909 circular · 78 cartas de 12 cm',
    heading: 'Tarot Original 1909, edición circular de 12 cm',
    paragraphs: [
      'Las 78 cartas de esta edición de Tarot Original 1909 son redondas y miden 12 cm de diámetro. El cambio se aprecia en el paisaje que rodea a cada figura. Las escenas de Pamela Colman Smith se extienden hasta el borde del círculo.',
      'El estuche incluye instrucciones multilingües con técnicas para trabajar con cartas redondas. La caja acredita a Arthur E. Waite, Pamela Colman Smith y Sasha Graham. Para identificarla, buscá la leyenda Circular Edition en la caja.',
    ],
    highlights: ['78 cartas circulares de 120 mm de diámetro.', 'Instrucciones para el uso del mazo redondo.', 'Referencia EX280 de Lo Scarabeo.'],
    audience: 'Puede interesarte si coleccionás variantes del Rider-Waite o querés explorar cómo cambia una tirada al poder girar las cartas en cualquier dirección.',
    meta: 'Tarot Original 1909 Circular Edition de Lo Scarabeo. Estuche con 78 cartas redondas de 12 cm de diámetro e instrucciones multilingües.',
    format: 'Mazo de 78 cartas circulares', language: 'Multilingüe',
    sources: [
      {
        provider: 'Lo Scarabeo · catálogo 2025, p. 47, hoja 49 del PDF (copia de Osiem)',
        url: 'https://osiem.com.pl/img/UK_Catalogo_2025_-_Lo_Scarabeo_-_INGLESE.pdf#page=49',
        fields: ['publisher', 'format', 'dimensions', 'language', 'contents', 'author'],
      },
      {
        provider: 'Alfaomega', type: 'commercial_reference',
        url: 'https://www.alfaomega.es/libros/tarot-original-1909-circular-edic/9788865277447/',
        fields: ['description', 'contents', 'format', 'dimensions'],
      },
    ],
  }),
  ficha({
    isbn: '9781572814134',
    listing: 'MLU676694232',
    publisher: 'U.S. Games Systems',
    topic: 'Tarot',
    seoTitle: 'Radiant Rider-Waite · 78 cartas en inglés',
    heading: 'Radiant Rider-Waite, el mazo de tamaño estándar',
    paragraphs: [
      'Virginijus Poshkus trabajó sobre las ilustraciones de Pamela Colman Smith y cambió la forma de separar las figuras del fondo. En lugar de los contornos negros gruesos aparecen sombras suaves que dan profundidad a las escenas. El dorso muestra un cielo azul con estrellas.',
      'El mazo incluye 78 cartas de unos 7 × 12 cm y un folleto de instrucciones en inglés con introducción de Stuart R. Kaplan. Si estás comparando presentaciones, esta edición lleva el código RAD78. La versión en lata tiene otro ISBN.',
    ],
    highlights: ['Cartas de 2,75 × 4,75 pulgadas.', 'Recoloreado de Virginijus Poshkus.', 'Dorso azul estrellado.'],
    audience: 'Para quien prefiere ilustraciones de colores intensos y necesita distinguir los detalles de las figuras en cartas de tamaño estándar.',
    meta: 'Radiant Rider-Waite de U.S. Games Systems. Mazo estándar de 78 cartas con dorso azul estrellado, color de Virginijus Poshkus y folleto en inglés.',
    language: 'Inglés', inLanguage: 'en', format: 'Mazo de 78 cartas',
    sources: [{
      url: 'https://www.usgamesinc.com/radiant-rider-waite-tarot.html',
      fields: ['publisher', 'description', 'contents', 'dimensions', 'language', 'format'],
    }],
  }),
  ficha({
    isbn: '9780738759456',
    listing: 'MLU660434710',
    publisher: 'Llewellyn',
    topic: 'Tarot',
    seoTitle: 'Golden Tarot of Marseille · Lo Scarabeo',
    heading: 'Golden Tarot of Marseille y sus detalles dorados',
    paragraphs: [
      'Golden Tarot of Marseille recupera ilustraciones de 1751. Para esta edición se restauraron las imágenes y se realzaron los colores. El detalle que distingue al mazo es la impresión dorada presente en cada una de las 78 cartas.',
      'Llewellyn publicó esta presentación en caja en julio de 2018 junto con Lo Scarabeo. Si querés comparar distintas versiones del Tarot de Marsella, fijate en el tratamiento del color y en el acabado de las figuras.',
    ],
    highlights: ['78 cartas en caja.', 'Imágenes restauradas a partir de originales de 1751.', 'Impresión dorada en todas las cartas.'],
    audience: 'Es una opción para coleccionistas que quieren comparar un diseño histórico de Marsella con una versión restaurada y decorada con dorado.',
    meta: 'Golden Tarot of Marseille de Lo Scarabeo y Llewellyn. Mazo de 78 cartas en caja con ilustraciones restauradas de 1751 e impresión dorada.',
    format: 'Mazo de 78 cartas en caja',
    sources: [{
      provider: 'Llewellyn Worldwide',
      url: 'https://www.llewellyn.com/product.php?ean=9780738759456',
      fields: ['publisher', 'description', 'format', 'contents', 'publication_year'],
    }],
  }),
  ficha({
    isbn: '9789878840710',
    listing: 'MLU863357770',
    publisher: 'Neuroaprendizaje Infantil',
    topic: 'Conciencia fonológica',
    seoTitle: 'Conciencia fonológica · Cuadernillo de 4 a 12 años',
    heading: 'Conciencia fonológica, cuadernillo de entrenamiento para los 4 a 12 años',
    paragraphs: [
      'Verónica Cassiraga y Alejandra Gettar proponen actividades para escuchar y distinguir las sílabas y los sonidos que forman las palabras. El cuadernillo también trabaja la memoria auditiva y la capacidad de diferenciar sonidos.',
      'Las fichas y los materiales para recortar están organizados por dificultad. Esa progresión permite elegir por dónde empezar en el aula o en el consultorio y pasar a consignas más complejas a medida que avanza el trabajo.',
    ],
    highlights: ['Propuestas para edades de 4 a 12 años.', 'Actividades con sílabas y fonemas.', 'Formato de cuadernillo con recortables.'],
    audience: 'Si planificás sesiones individuales o actividades de aula, podés elegir las fichas según la dificultad que quieras trabajar en cada encuentro.',
    meta: 'Cuadernillo de conciencia fonológica de Cassiraga y Gettar para niños de 4 a 12 años. Fichas y recortables sobre sílabas, fonemas y memoria auditiva.',
    format: 'Cuadernillo',
    sources: [
      {
        url: 'https://neuroaprendizajeinfantil.com/catalogo.pdf#page=18',
        fields: ['publisher', 'title'],
      },
      {
        provider: 'Renart Libros', type: 'commercial_reference',
        url: 'https://renart.uy/producto/conciencia-fonologica-cuadernillo-de-entrenamiento-actividades-para-ninos-de-4-a-12-anos-9789878840710/',
        fields: ['description', 'contents', 'audience', 'format', 'author'],
      },
    ],
  }),
  ficha({
    isbn: '9789878840703',
    listing: 'MLU1421304746',
    publisher: 'Neuroaprendizaje Infantil',
    topic: 'Conciencia fonológica',
    seoTitle: 'Kit para el desarrollo de la conciencia fonológica',
    heading: 'Qué incluye el kit para el desarrollo de la conciencia fonológica',
    paragraphs: [
      'El kit reúne tarjetas con ilustraciones, palabras, sílabas, rimas, oraciones y preguntas, además de letras móviles. Las piezas se pueden combinar para explorar cómo suenan las palabras y cómo se representan por escrito.',
      'La propuesta de Neuroaprendizaje Infantil está pensada para educación inicial y los primeros años de primaria. Permite trabajar con material que se mueve y se vuelve a ordenar, por ejemplo al buscar rimas o armar una palabra a partir de sus letras.',
    ],
    highlights: ['Tarjetas con imágenes y textos.', 'Letras móviles para componer palabras.', 'Material para el aula y el consultorio.'],
    audience: 'Si trabajás con un grupo y querés que los chicos manipulen las letras y prueben distintas combinaciones sobre la mesa, este kit ofrece piezas sueltas.',
    meta: 'Kit de Neuroaprendizaje Infantil con letras móviles y tarjetas de imágenes, sílabas y rimas para trabajar el lenguaje en inicial y primeros años de primaria.',
    format: 'Kit de tarjetas y letras móviles',
    sources: [
      {
        url: 'https://neuroaprendizajeinfantil.com/producto/kit-para-el-desarrollo-de-la-conciencia-fonologica/',
        fields: ['publisher', 'description'],
      },
      {
        provider: 'Neuroaprendizaje Infantil España',
        url: 'https://www.neuroaprendizajeinfantil.es/p9610993-kit-para-el-desarrollo-de-la-conciencia-fonologica.html',
        fields: ['format', 'audience', 'contents'],
      },
    ],
  }),
  ficha({
    isbn: '9788409593262',
    listing: 'MLU680709454',
    publisher: 'Átomo Games',
    topic: 'Dislexia',
    seoTitle: '¿Jugamos con los sonidos? · Cuaderno de 5 a 7 años',
    heading: '¿Jugamos con los sonidos? 40 retos de lectoescritura para los 5 a 7 años',
    paragraphs: [
      'Coco, el personaje que acompaña a los chicos en este cuaderno, presenta 40 retos y actividades de lectura y escritura. Juan José Izquierdo propone trabajar tres aspectos de la lectoescritura que se ponen en juego al empezar a leer.',
      'Las consignas se centran en reconocer los sonidos de las palabras, identificar patrones en la escritura y comprender lo que se lee. Es un cuaderno en español pensado para que cada niño complete las actividades en sus páginas.',
    ],
    highlights: ['Para niños de 5 a 7 años.', '40 retos y actividades con Coco.', 'Cuaderno de uso individual en español.'],
    audience: 'Puede servirte para acompañar la práctica de un niño de 5 a 7 años que disfruta resolver retos con un personaje como guía.',
    meta: '¿Jugamos con los sonidos? Cuaderno de Átomo Games para los 5 a 7 años con 40 retos de conciencia fonológica, ortografía y comprensión lectora.',
    format: 'Cuaderno de actividades', language: 'Español', inLanguage: 'es',
    sources: [{
      url: 'https://atomo-games.com/es/inicio/207-cuaderno-de-dislexia-y-lectoescritura-jugamos-con-los-sonidos-5-7-anos.html',
      fields: ['publisher', 'author', 'description', 'format', 'language', 'contents', 'audience'],
    }],
  }),
  ficha({
    isbn: '9788491646457',
    listing: 'MLU685345140',
    publisher: 'La Esfera de los Libros',
    topic: 'Dislexia',
    seoTitle: 'Dislexia, ni despiste ni pereza · Cuetos, Soriano y Rello',
    heading: 'Dislexia, ni despiste ni pereza. Una lectura para familias y docentes',
    paragraphs: [
      '¿Qué se pierde de vista cuando una dificultad para leer se atribuye a la falta de esfuerzo? Fernando Cuetos Vega, Manuel Soriano-Ferrer y Luz Rello explican cómo se vive la dislexia y qué lugar ocupa en el aprendizaje.',
      'El libro reúne las perspectivas de la psicología del lenguaje, la educación y la lingüística. A través de ejemplos de trayectorias personales, los autores revisan ideas extendidas sobre la capacidad de aprender de quienes tienen dislexia.',
    ],
    highlights: ['Obra de divulgación de tres especialistas.', 'Colección Psicología y Salud.', 'Edición en rústica de 256 páginas.'],
    audience: 'Puede interesarte si acompañás a un niño con dislexia y querés conversar con la familia o la escuela sobre los prejuicios que aparecen al interpretar sus dificultades.',
    meta: 'Dislexia, ni despiste ni pereza, de Fernando Cuetos Vega, Manuel Soriano-Ferrer y Luz Rello. Una mirada sobre aprendizaje, esfuerzo y prejuicios.',
    format: 'Rústica', pages: 256,
    sources: [{
      provider: 'La Esfera de los Libros · dossier de novedades de septiembre de 2019 alojado por SGEL',
      url: 'https://media.sgellibros.es/dos9788491646457.pdf',
      fields: ['publisher', 'author', 'description', 'format', 'pages', 'collection'],
    }],
  }),
  ficha({
    isbn: '9786074482690',
    listing: 'MLU655487624',
    publisher: 'El Manual Moderno',
    topic: 'Dislexia',
    seoTitle: 'Dislexia en hispanohablantes · 2.ª edición',
    heading: 'Cómo se estudia la dislexia en niños hispanohablantes',
    paragraphs: [
      '¿Qué cambia al evaluar la lectura cuando la lengua escrita es el español? Dislexia. Definición e intervención en hispanohablantes parte de esa pregunta para explicar la relación entre el sistema de escritura y las dificultades que se observan al leer.',
      'Esta segunda edición, a cargo de Matute y Guajardo, reúne trabajos sobre el lenguaje, el entorno y el perfil neuropsicológico de los niños. También describe materiales de intervención y presenta dos métodos de enseñanza de la lectura para comparar sus enfoques.',
    ],
    highlights: ['Segunda edición de El Manual Moderno.', 'Estudio de la lectura en español.', 'Incluye dos métodos de enseñanza de la lectura.'],
    audience: 'Está dirigido a quienes necesitan estudiar la dislexia en el contexto específico del español antes de seleccionar materiales para trabajar la lectura.',
    meta: 'Dislexia. Definición e intervención en hispanohablantes, segunda edición de El Manual Moderno. Evaluación, materiales y enseñanza de la lectura en español.',
    format: 'Rústica',
    sources: [{
      url: 'https://colombia.manualmoderno.com/media/catalog/files/catalogo-ps.pdf#page=19',
      fields: ['publisher', 'author', 'description', 'format', 'edition', 'contents'],
    }],
  }),
  ficha({
    isbn: '9788413570860',
    listing: 'MLU697154093',
    publisher: 'Síntesis',
    topic: 'Logopedia',
    seoTitle: 'Guía de intervención logopédica en las disfonías',
    heading: 'Guía de intervención logopédica en las disfonías, edición en papel',
    paragraphs: [
      'Teresa Schüller Moreno y Salvador Jiménez Hernández estudian las disfonías desde la producción de la voz. Explican cómo intervienen la vibración, el movimiento del aire y la actividad muscular, y qué relación guardan con las características acústicas de la voz.',
      'La guía explica cómo evaluar y tratar las disfonías. También considera en qué situaciones se usa la voz y cómo influyen los hábitos de quien habla. Esta es la edición impresa de Síntesis, de 276 páginas, publicada en 2021.',
    ],
    highlights: ['Guía sobre evaluación e intervención vocal.', 'Teresa Schüller Moreno y Salvador Jiménez Hernández.', '276 páginas en la edición impresa.'],
    audience: 'Es una lectura para estudiantes y profesionales de fonoaudiología que buscan relacionar el funcionamiento de la voz con el análisis de una disfonía.',
    meta: 'Guía de intervención logopédica en las disfonías de Teresa Schüller Moreno y Salvador Jiménez Hernández. Edición impresa de Síntesis, 276 páginas.',
    pages: 276,
    sources: [{
      url: 'https://www.sintesis.com/libro/guia-de-intervencion-logopedica-en-las-disfonias',
      fields: ['publisher', 'author', 'description', 'pages', 'publication_year', 'format'],
    }],
  }),
  ficha({
    isbn: '9782841978649',
    listing: 'MLU729945432',
    publisher: 'Trajectoire',
    topic: 'Tarot',
    seoTitle: 'Tarot de Marseille Millennium · Wilfried Houdouin',
    heading: 'Tarot de Marseille, edición Millennium de Wilfried Houdouin',
    paragraphs: [
      'Wilfried Houdouin, diseñador gráfico, estudió la historia y la geometría de los tarots tradicionales para reconstruir las imágenes del Tarot de Marsella. La edición Millennium presenta su interpretación de las formas y los símbolos de las cartas.',
      'Trajectoire reúne en un estuche los 78 arcanos y un folleto de instrucciones en francés. Es la presentación de marzo de 2023, identificada en el catálogo de la editorial con la referencia 72639.',
    ],
    highlights: ['78 arcanos del Tarot de Marsella.', 'Estuche con instrucciones en francés.', 'Edición de marzo de 2023.'],
    audience: 'Si comparás distintas reconstrucciones del Tarot de Marsella, esta versión permite explorar el trabajo de Houdouin sobre la geometría de las figuras.',
    meta: 'Tarot de Marseille Édition Millennium de Wilfried Houdouin. Estuche de Trajectoire con los 78 arcanos y folleto de instrucciones en francés.',
    format: 'Estuche de 78 cartas', language: 'Francés', inLanguage: 'fr',
    sources: [{
      url: 'https://www.editions-trajectoire.fr/produit/302/9782841978649/tarot-de-marseille-edition-millennium',
      fields: ['publisher', 'author', 'description', 'format', 'contents', 'language', 'publication_year'],
    }],
  }),
]);
