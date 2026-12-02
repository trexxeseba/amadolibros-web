/**
 * Guías por intención de compra (/guias/<slug>).
 *
 * Cada guía ayuda a decidir ("¿letra grande o de estudio?") y muestra, por
 * opción, los libros que hay en stock. El botón de WhatsApp de cada libro y de
 * cada opción manda "estuve en la guía de X ... quiero consultar por: Y", la
 * dirección de la página y un código de guía (para medir en Airtable cuántas
 * consultas y compras salen de cada una).
 *
 * El contenido es texto propio. Los libros salen del catálogo vigente: activos
 * y con stock. Los precios no se tocan acá: se muestran los del catálogo.
 */

export const GUIAS_BASE_PATH = '/guias';
export const GUIA_MAX_POR_OPCION = 24;

const RE = (source) => new RegExp(source, 'i');

export const GUIAS = Object.freeze([
  {
    slug: 'biblias-como-elegir',
    codigo: 'GUIA-BIBLIAS',
    tema: 'Biblias',
    h1: 'Biblias: cómo elegir la tuya (letra grande, de estudio, católicas)',
    title: 'Biblias en Uruguay: letra grande, de estudio y católicas | Amado Libros',
    eyebrow: 'En stock · Entrega rápida',
    intro: 'Elegir una Biblia es elegir cómo la vas a leer. Si la leés a diario, importa el tamaño de la letra. Si estudiás, importan las notas y los mapas. Si es para un regalo, importan la edición y la tapa. Tocá lo que buscás y mirá lo que tenemos en stock.',
    pool: RE('biblia|reina.?valera|\\bnvi\\b|\\bntv\\b|nueva traducci'),
    excluir: RE('cor[aá]n|atlas|enigmas|c[oó]mo estudiar|comprender las escrituras|libro por libro|tanaj'),
    opciones: [
      { id: 'letra-grande', boton: 'Letra grande o súper gigante', filtro: RE('gigante|grande|legib|letra clara') },
      { id: 'estudio', boton: 'De estudio', filtro: RE('estudio|thompson|macarthur|referencia|devocional|cronol|pescador|vida plena') },
      { id: 'catolicas', boton: 'Católicas', filtro: RE('cat[oó]lic|jerusal|navarra|\\bbac\\b|latinoam|dios habla hoy|pastoral|conferencia episcopal|verbo divino|san pablo') },
      { id: 'ninos', boton: 'Para niños y primera comunión', filtro: RE('ni[ñn]os|infantil|peque|comuni|j[oó]venes') },
    ],
    preguntas: [
      { p: '¿Qué diferencia hay entre Reina-Valera 1960 y NTV?', r: 'La Reina-Valera 1960 es la traducción clásica, de lenguaje tradicional y muy usada en iglesias evangélicas. La NTV (Nueva Traducción Viviente) usa un español más actual y resulta más sencilla para quien empieza. Si dudás, escribinos y te orientamos.' },
      { p: '¿Qué es una Biblia de estudio?', r: 'Incluye notas al pie, introducciones a cada libro, mapas y referencias cruzadas. Sirve para preparar clases, grupos de estudio o una lectura más profunda.' },
      { p: '¿Qué tamaño de letra me conviene?', r: 'Para la lectura diaria con comodidad, la letra grande. Para llevarla en la cartera o el bolso, el tamaño manual. En cada ficha figuran las medidas y el peso.' },
    ],
    noLoVeo: '¿Buscás una edición que no ves acá? Te la conseguimos.',
    descripcion: 'Guía para elegir Biblia en Uruguay: letra grande, de estudio, católicas y para niños, con los libros que hay en stock y consulta directa por WhatsApp.',
  },
  {
    slug: 'tarot-rider-waite-o-marsella',
    codigo: 'GUIA-TAROT',
    tema: 'Tarot',
    h1: 'Tarot: Rider-Waite o Marsella, cuál elegir',
    title: 'Tarot Rider-Waite o Marsella: cuál elegir y dónde comprarlo | Amado Libros',
    eyebrow: 'Mazos y libros · En stock',
    intro: 'Los dos mazos más conocidos son el Rider-Waite, con una escena ilustrada en cada carta, y el Marsella, más simbólico y de lectura intuitiva. Acá ves lo que tenemos en stock de cada uno y libros para aprender a leerlos.',
    pool: RE('tarot'),
    excluir: null,
    opciones: [
      { id: 'rider-waite', boton: 'Rider-Waite', filtro: RE('rider|waite') },
      { id: 'marsella', boton: 'Marsella', filtro: RE('marsella|marseille') },
      { id: 'aprender', boton: 'Libros para aprender tarot', filtro: RE('gu[ií]a|curso|principiante|aprend|manual|interpret|significad|lectura') },
      { id: 'regalar', boton: 'Mazo con libro, para regalar', filtro: RE('kit|libro \\+|baraja|deck|mazo') },
    ],
    preguntas: [
      { p: '¿Cuál es mejor para empezar?', r: 'El Rider-Waite suele resultar más fácil porque cada carta cuenta una escena. El Marsella invita a leer con más intuición y símbolos. Los dos sirven.' },
      { p: '¿En qué idioma vienen los mazos?', r: 'Varios mazos vienen en inglés o francés. En cada ficha figura el idioma. Si querés uno en español, escribinos y lo buscamos.' },
      { p: '¿Sirve como regalo?', r: 'Sí. Los mazos con libro guía son una muy buena opción para quien nunca usó tarot.' },
    ],
    noLoVeo: '¿Buscás un mazo que no ves acá? Te lo conseguimos.',
    descripcion: 'Guía de tarot: diferencias entre Rider-Waite y Marsella, mazos y libros para aprender con stock en Uruguay y consulta directa por WhatsApp.',
  },
  {
    slug: 'oraculos-y-cartas',
    codigo: 'GUIA-ORACULOS',
    tema: 'Oráculos y cartas',
    h1: 'Oráculos y cartas: ángeles, sagrado femenino, runas y más',
    title: 'Oráculos y cartas en Uruguay: ángeles, diosas, runas | Amado Libros',
    eyebrow: 'Mazos con libro guía · En stock',
    intro: 'Un oráculo es un mazo de cartas con mensajes, más simple que el tarot y pensado para la reflexión diaria. Elegí el tema que más te llama y mirá los mazos disponibles.',
    pool: RE('or[aá]culo|baraja|deck|runas|runic|cartas'),
    excluir: RE('tarot|quiz|estoic|s[eé]neca|dinosaurios|cartas a |cartas para la manada|educativas|al padre|cartas de amor|cartas del|cartas desde|cartas de un|carretto|robo hist|trivia|antula'),
    opciones: [
      { id: 'angeles', boton: 'Ángeles y arcángeles', filtro: RE('[aá]ngel|arc[aá]ngel|querub') },
      { id: 'sagrado-femenino', boton: 'Sagrado femenino y diosas', filtro: RE('diosa|femenin|madre|magdalen|gaia|luna|bruja|hada') },
      { id: 'magia-runas', boton: 'Magia, runas y naturaleza', filtro: RE('runa|merl[ií]n|animal|medicina|chaman|magia|druid|celta') },
      { id: 'otros', boton: 'Otros mazos para regalar', filtro: null, resto: true },
    ],
    preguntas: [
      { p: '¿Qué diferencia hay entre tarot y oráculo?', r: 'El tarot tiene 78 cartas con una estructura fija. Un oráculo tiene entre 30 y 60 cartas con mensajes más libres, y cada mazo tiene su propio tema.' },
      { p: '¿Cómo se usa un mazo?', r: 'Se mezcla, se piensa en una pregunta o en el día que viene y se saca una carta. El libro guía que trae cada mazo explica el significado.' },
      { p: '¿Puedo empezar si nunca usé uno?', r: 'Sí, los oráculos son un muy buen punto de partida.' },
    ],
    noLoVeo: '¿Buscás un oráculo que no ves acá? Te lo conseguimos.',
    descripcion: 'Oráculos y cartas en Uruguay: ángeles, sagrado femenino, runas y mazos con libro guía en stock, con consulta directa por WhatsApp.',
  },
  {
    slug: 'libros-desarrollo-infantil',
    codigo: 'GUIA-INFANCIA',
    tema: 'Desarrollo infantil',
    h1: 'Desarrollo infantil: libros para familias y profesionales (TDAH, autismo, psicomotricidad)',
    title: 'Libros de desarrollo infantil: TDAH, autismo, psicomotricidad | Amado Libros',
    eyebrow: 'Familias y profesionales · En stock',
    intro: 'Libros para acompañar el desarrollo de niñas y niños: atención, movimiento, lenguaje y juego. Hay títulos pensados para familias y otros para equipos profesionales. Tocá el tema y mirá lo que tenemos en stock.',
    pool: RE('tdah|d[eé]ficit de atenci|hiperactiv|psicomotric|estimulaci|motriz|sensorial|\\bautis|asperger|desarrollo infantil|primera infancia|atenci[oó]n temprana|fonol|lectoescritura|neurodesarrollo'),
    excluir: null,
    opciones: [
      { id: 'atencion-tdah', boton: 'Atención y TDAH', filtro: RE('tdah|d[eé]ficit de atenci|hiperactiv') },
      { id: 'psicomotricidad', boton: 'Psicomotricidad y estimulación', filtro: RE('psicomotric|estimulaci|motriz') },
      { id: 'autismo-sensorial', boton: 'Autismo y sensorial', filtro: RE('sensorial|\\bautis|asperger') },
      { id: 'lenguaje', boton: 'Lenguaje y lectura', filtro: RE('fonol|lectoescritura|desarrollo del lenguaje') },
    ],
    preguntas: [
      { p: '¿Hay libros para familias y para profesionales?', r: 'Sí. Si no sabés cuál te sirve, escribinos con la edad del niño o la niña y te orientamos.' },
      { p: '¿Qué libro conviene para empezar con TDAH?', r: 'Para familias, los que explican el tema en lenguaje cotidiano. Para equipos, las guías con estrategias de intervención. Contanos tu caso y te recomendamos.' },
      { p: '¿Qué pasa si el libro que busco no está?', r: 'Lo conseguimos por encargo y te pasamos precio y plazo antes de que decidas.' },
    ],
    noLoVeo: '¿Buscás un libro que no ves acá? Te lo conseguimos.',
    descripcion: 'Libros de desarrollo infantil en Uruguay: TDAH, autismo, psicomotricidad y lenguaje, para familias y profesionales, con stock y consulta por WhatsApp.',
  },
  {
    slug: 'psicologia-clinica-y-psicoanalisis',
    codigo: 'GUIA-PSICOLOGIA',
    tema: 'Psicología clínica y psicoanálisis',
    h1: 'Psicología clínica y psicoanálisis: libros para profesionales y estudiantes',
    title: 'Libros de psicología clínica y psicoanálisis en Uruguay | Amado Libros',
    eyebrow: 'Profesionales y estudiantes · En stock y por encargo',
    intro: 'Bibliografía de psicoanálisis, terapias y clínica infantil con stock en Uruguay. Si el título que necesitás no está, te lo conseguimos: es nuestra especialidad.',
    pool: RE('psicoan[aá]lis|freud|lacan|winnicott|melanie klein|\\bbion\\b|dolto|\\bjung\\b|terapia|psicoterapia|emdr|cl[ií]nica infantil|psicopatolog'),
    excluir: RE('veterinari|obstetricia|ecograf|metab[oó]lic'),
    opciones: [
      { id: 'psicoanalisis', boton: 'Psicoanálisis', filtro: RE('psicoan[aá]lis|freud|lacan|winnicott|melanie klein|\\bbion\\b|dolto|\\bjung\\b') },
      { id: 'terapias', boton: 'Terapias (TCC, EMDR, ACT)', filtro: RE('terapia|psicoterapia|emdr|cognitiv|conductual') },
      { id: 'clinica-infantil', boton: 'Clínica con niños y adolescentes', filtro: RE('infantil|ni[ñn]os|ni[ñn]as|infancia|adolescen') },
      { id: 'pedir', boton: 'Quiero un título que no veo', filtro: null, soloPedido: true },
    ],
    preguntas: [
      { p: '¿Cuánto tarda un libro por encargo?', r: 'Depende de la editorial y del país de origen. Te pasamos precio y plazo antes de pedirte nada.' },
      { p: '¿Tienen ediciones argentinas y españolas?', r: 'Sí, trabajamos con ediciones de España, Argentina y Estados Unidos.' },
      { p: '¿Cómo pido un libro que no figura acá?', r: 'Escribinos por WhatsApp con el título, el autor o el ISBN y te pasamos precio y plazo.' },
    ],
    noLoVeo: 'Decinos el título o el autor y te lo conseguimos.',
    descripcion: 'Libros de psicoanálisis, terapias y clínica infantil en Uruguay, con stock y búsqueda por encargo, y consulta directa por WhatsApp.',
  },
]);

export function findGuia(slug) {
  return GUIAS.find(g => g.slug === slug) || null;
}

export function guiaPath(guia) {
  return `${GUIAS_BASE_PATH}/${guia.slug}`;
}

function texto(book) {
  return `${book?.title || ''} ${book?.author || ''}`;
}

function disponible(book) {
  return book
    && book.status === 'active'
    && Number(book.available_quantity) > 0
    && Number(book.price) > 0;
}

function orden(a, b) {
  const sa = Number(a.showcase_score) || 0;
  const sb = Number(b.showcase_score) || 0;
  if (sb !== sa) return sb - sa;
  return (Number(a.price) || 0) - (Number(b.price) || 0);
}

/**
 * Devuelve, para una guía, los libros en stock de cada opción.
 * Un libro puede estar en más de una opción (una Biblia de estudio puede ser
 * también de letra grande). Las opciones "resto" toman lo que no cayó en las
 * anteriores; las opciones "soloPedido" no listan libros.
 */
export function selectGuia(guia, items) {
  const visto = new Set();
  const pool = (Array.isArray(items) ? items : []).filter((book) => {
    if (!disponible(book) || visto.has(book.id)) return false;
    const t = texto(book);
    if (!guia.pool.test(t)) return false;
    if (guia.excluir && guia.excluir.test(t)) return false;
    visto.add(book.id);
    return true;
  });
  const usados = new Set();
  const opciones = guia.opciones.map((opcion) => {
    if (opcion.soloPedido) return { ...opcion, total: 0, items: [] };
    let lista;
    if (opcion.resto) lista = pool.filter(b => !usados.has(b.id));
    else lista = pool.filter(b => opcion.filtro.test(texto(b)));
    lista = lista.slice().sort(orden);
    lista.forEach(b => usados.add(b.id));
    return { ...opcion, total: lista.length, items: lista.slice(0, GUIA_MAX_POR_OPCION) };
  });
  return { totalPool: pool.length, opciones };
}
