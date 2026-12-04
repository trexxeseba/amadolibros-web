// Títulos de libros para MOSTRAR en pantalla (tarjetas, h1 de la ficha,
// resultados de búsqueda).
//
// Los títulos vienen de Mercado Libre con todas las palabras en mayúscula
// ("Cien Años De Soledad"). Acá se pasan a minúscula los conectores en
// español que no abren el título ni un subtítulo. Es SÓLO presentación: no se
// usa en <title>, meta, JSON-LD, feeds, sitemap, slugs ni datos guardados.

const CONNECTORS = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'en', 'a', 'al',
  'con', 'para', 'por', 'sin', 'sobre', 'un', 'una', 'que', 'se', 'su', 'sus',
  'lo', 'como',
]);

// Signos que pueden rodear a una palabra sin ser parte de ella.
const LEADING_PUNCT = /^[¿¡"'“‘«(\[]+/u;
const TRAILING_PUNCT = /[,;:.!?"'”’»)\]…]+$/u;
// Un guion suelto (o pegado al final de la palabra anterior) abre subtítulo.
const DASH_ONLY = /^[-–—]+$/u;
const OPENS_SEGMENT_AFTER = /[:\-–—.!?(|/]$/u;
// Después de estas palabras viene un nombre propio ("Editorial El Ateneo",
// "Ediciones De La Flor"): sus conectores conservan la mayúscula.
const PROPER_NAME_MARKERS = new Set(['editorial', 'ediciones', 'coleccion']);

function plainKey(word) {
  return word.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

function isTitleCaseWord(word) {
  // "De", "Y": primera letra mayúscula y el resto en minúscula. Las siglas
  // ("UY", "II", "DEL" en un título gritado) quedan como vienen.
  const first = word.charAt(0);
  const rest = word.slice(1);
  return first !== first.toLocaleLowerCase('es')
    && rest === rest.toLocaleLowerCase('es');
}

// ── Ruido de publicación ────────────────────────────────────────────────────
// Los títulos llegan con lo que Mercado Libre agrega para su buscador:
// "Libro - ", ", De Autor. Editorial X, Tapa Blanda, Edición 1 En Español,
// 2021", el artículo al final ("Libro Rojo, El") o "Envio Gratis". Nada de
// eso es parte del título. Se quitan patrones inequívocos; ante la duda el
// título queda como vino.

// ", De Autor. Editorial X…" o ", De Autor, Tapa Blanda…": cola del catálogo
// de Mercado Libre. Se corta desde ", De" cuando después viene esa cola.
const ML_CATALOG_TAIL = /\s*,\s+De\s+(?=.*(?:\bEditorial\s|\bTapa\s+(?:Blanda|Dura|Pasta)\b)).*$/iu;
// "Libro - Título", "Libro: Título" y "Libro El/La/Los/Las/Un/Una/Mi Título".
// "Libro de los abrazos", "Libro rojo" o "Libro para colorear" no se tocan.
const LIBRO_LABEL = /^Libro\s*[-–—:]\s*/iu;
const LIBRO_PREFIX = /^Libro\s+(?=(?:El|La|Los|Las|Un|Una|Mi)\s)/iu;
// "Matematica Escolar,la" · "Libro Rojo, El" · "Mesias De Las Plantas,el - …"
const TRAILING_ARTICLE = /^([^,\-–—:.]+?)\s*,\s*(el|la|los|las|un|una)(?=\s*(?:[-–—.:(]|$))/iu;
const TRAILING_NOISE = /(?:\s+env[ií]o\s+gratis|\s*[-–—]+|\s*\.{2,})\s*$/iu;

/**
 * Quita del título el ruido de publicación. Es presentación, igual que
 * presentBookTitle: no se usa en <title>, meta, JSON-LD, feeds ni slugs.
 */
export function tidyBookTitle(title) {
  if (title === null || title === undefined) return '';
  const original = String(title).trim();
  let text = original.replace(ML_CATALOG_TAIL, '');
  text = text.replace(LIBRO_LABEL, '');
  text = text.replace(TRAILING_ARTICLE, (_, rest, article) => {
    const lower = article.toLocaleLowerCase('es');
    // "Libro Ecologia, La": el artículo femenino o plural no es de "Libro".
    const body = lower !== 'el' && lower !== 'un' ? rest.replace(/^Libro\s+/iu, '') : rest;
    return `${lower.charAt(0).toLocaleUpperCase('es')}${lower.slice(1)} ${body}`;
  });
  text = text.replace(LIBRO_PREFIX, '');
  let previous;
  do {
    previous = text;
    text = text.replace(TRAILING_NOISE, '');
  } while (text !== previous);
  text = text.trim();
  text = text.charAt(0).toLocaleUpperCase('es') + text.slice(1);
  // Un resultado demasiado corto indica que el patrón comió el título.
  return text.length >= 3 ? text : original;
}

// "Despertando Al Gigante Interior - Robbins, Anthony - Debolsillo - Tapa
// Blanda": desde el tramo que repite el autor de la publicación en adelante
// es cola de Mercado Libre. Se corta cuando ese tramo, separado por
// guiones, es exactamente el autor (o "De" + autor); un subtítulo nunca lo es.
const BINDING_TAIL = /\s+[-–—]\s*Tapa\s+(?:Blanda|Dura)\s*$/iu;
const looseKey = value => String(value ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLocaleLowerCase('es').replace(/[^a-z0-9]+/g, ' ').trim();

export function cutAuthorTail(title, author) {
  if (title === null || title === undefined) return title;
  const original = String(title);
  const authorKey = looseKey(author);
  if (authorKey.length < 5) return original;
  const parts = original.replace(BINDING_TAIL, '').split(/\s+[-–—]\s+/u);
  const index = parts.findIndex((part, i) => i > 0 && (looseKey(part) === authorKey || looseKey(part) === `de ${authorKey}`));
  if (index < 1) return original;
  const text = parts.slice(0, index).join(' - ').trim();
  return text.length >= 3 ? text : original;
}

const NAME_PARTICLES = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'i', 'da', 'do', 'dos', 'von', 'van', 'der', 'den', 'di', 'le']);

/**
 * Nombre de autor para mostrar: "BARNES, AYAX" → "Barnes, Ayax". Cambia los
 * nombres escritos enteros en mayúsculas; el resto queda como vino. No
 * reordena apellido y nombre: sin una lista de nombres no se puede saber si
 * "García, Pérez" son dos apellidos o apellido y nombre.
 */
export function presentAuthorName(author) {
  if (author === null || author === undefined) return '';
  const text = String(author).replace(/\s+,/g, ',').replace(/,(?=\S)/g, ', ').replace(/\s{2,}/g, ' ').trim();
  if (/\p{Ll}/u.test(text) || !/\p{Lu}{3}/u.test(text)) return text;
  // Una sola palabra corta en mayúsculas es una sigla ("RAE", "OMS").
  if (/^\p{Lu}{2,5}$/u.test(text)) return text;
  let first = true;
  return text.replace(/[\p{L}\p{M}]+/gu, (word, offset, whole) => {
    const lower = word.toLocaleLowerCase('es');
    const isInitial = word.length === 1 && whole.charAt(offset + 1) === '.';
    const keepLower = !first && NAME_PARTICLES.has(lower);
    first = false;
    if (isInitial) return word;
    if (keepLower) return lower;
    return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
  });
}

/**
 * Signos de apertura: "¿ A Quién Mata ?" → "¿A Quién Mata?" y
 * "¿qué Hace…" → "¿Qué Hace…". Mercado Libre pone en mayúscula el primer
 * carácter del título, que en estos casos es el signo y no la letra.
 */
export function tidyOpeningMarks(text) {
  return String(text)
    .replace(/([¿¡])[ \t]+(?=\S)/g, '$1')
    .replace(/(\S)[ \t]+([?!])(?=\s|$)/g, '$1$2')
    .replace(/(^|[\s(«"“—-])([¿¡]+)(\p{Ll})/gu, (match, before, marks, letter) => before + marks + letter.toLocaleUpperCase('es'));
}

/**
 * Devuelve el título con los conectores en minúscula, salvo:
 * - la primera palabra del título o de un subtítulo (después de ":", "-",
 *   "—", ".", "?", "!", "(", "|" o "/");
 * - palabras en mayúsculas sostenidas (siglas o títulos enteros en mayúscula);
 * - números y cualquier palabra que no sea conector.
 */
export function presentBookTitle(title) {
  if (title === null || title === undefined) return '';
  const tidy = tidyBookTitle(title);
  // Sin ruido que quitar, el título sigue tal cual vino (espacios incluidos).
  const text = tidyOpeningMarks(tidy === String(title).trim() ? String(title) : tidy);
  // Un título entero en mayúsculas se deja como está: bajar sólo los
  // conectores lo dejaría peor.
  if (!/\p{Ll}/u.test(text)) return text;

  const parts = text.split(/(\s+)/u);
  let segmentStart = true;
  let properName = false;
  return parts.map(part => {
    if (!part || /^\s+$/u.test(part)) return part;
    if (DASH_ONLY.test(part)) {
      segmentStart = true;
      properName = false;
      return part;
    }
    const lead = (part.match(LEADING_PUNCT) || [''])[0];
    const trail = (part.slice(lead.length).match(TRAILING_PUNCT) || [''])[0];
    const core = part.slice(lead.length, part.length - trail.length);
    let output = part;
    const isConnector = Boolean(core) && CONNECTORS.has(core.toLocaleLowerCase('es'));
    if (
      !segmentStart
      && !properName
      && !lead.includes('(')
      && isConnector
      && isTitleCaseWord(core)
    ) {
      output = lead + core.toLocaleLowerCase('es') + trail;
    }
    segmentStart = OPENS_SEGMENT_AFTER.test(part) || (!core && Boolean(lead));
    // La protección cubre los conectores que siguen al marcador hasta la
    // primera palabra del nombre ("Editorial El Ateneo", "De La Flor").
    if (PROPER_NAME_MARKERS.has(plainKey(core)) && !trail) properName = true;
    else if (properName && !isConnector) properName = false;
    if (segmentStart) properName = false;
    return output;
  }).join('');
}
