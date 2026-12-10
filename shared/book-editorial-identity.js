// Título y autor editoriales para MOSTRAR, buscados por ISBN.
//
// Los títulos de las publicaciones traen autor, editorial y palabras de
// búsqueda mezclados ("Jung- Psicología Y Alquimia-santiago Rueda Editres").
// Para los ISBN que figuran en catálogos bibliográficos (Biblioteca Nacional
// de España, Library of Congress, Deutsche Nationalbibliothek, Google Books,
// Open Library) se guarda el título de la obra y el nombre del autor en
// `book-editorial-identity-data.js`, que genera
// `scripts/catalog/build-editorial-identity.mjs`.
//
// Es SÓLO presentación, igual que `book-title-presentation.js`: el título
// fuente sigue mandando en slugs, <title>, JSON-LD, feeds, carrito y búsqueda.
//
// Cada uso comprueba, publicación por publicación, que el título editorial
// esté contenido palabra por palabra y en orden en el título de la
// publicación, y que lo que queda fuera sea el autor o palabras de
// publicación. Si sobra un número de tomo, una palabra de conjunto
// ("pack", "kit") o algo que no se explica, se muestra el título de siempre.

import { tidyBookTitle, presentBookTitle, presentAuthorName, cutAuthorTail } from './book-title-presentation.js';
import EDITORIAL_IDENTITY from './book-editorial-identity-data.js';

export function identityTokens(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

/** Posición donde `needle` aparece completo y en orden dentro de `haystack`. */
export function findTokenSpan(haystack, needle) {
  if (!needle.length || needle.length > haystack.length) return -1;
  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    let match = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[start + offset] !== needle[offset]) { match = false; break; }
    }
    if (match) return start;
  }
  return -1;
}

// Lo que queda fuera del título editorial no puede cambiar de qué producto se
// trata: un número (tomo, nivel, edición) o una palabra de conjunto.
const SET_WORDS = new Set([
  'pack', 'kit', 'combo', 'lote', 'set', 'pedido', 'coleccion', 'saga', 'trilogia', 'serie',
  'tomo', 'tomos', 'volumen', 'vol', 'parte', 'libros', 'mazo', 'cartas', 'caja', 'estuche',
  'cuaderno', 'workbook', 'agenda', 'calendario', 'juego', 'oraculo', 'tarot',
]);
const YEAR = /^(?:19|20)\d{2}$/;

export function leftoverChangesProduct(leftover, titleTokens = []) {
  const own = new Set(titleTokens);
  return leftover.some(token => !own.has(token)
    && ((/\d/.test(token) && !YEAR.test(token)) || SET_WORDS.has(token)));
}

// Palabras que las publicaciones suman para el buscador y no son del título.
const NOISE = new Set([
  'de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'en', 'a', 'al', 'con', 'para', 'por',
  'sin', 'sobre', 'un', 'una', 'que', 'se', 'su', 'sus', 'lo', 'como', 'the', 'of', 'and', 'by',
  'libro', 'nuevo', 'nueva', 'original', 'tapa', 'blanda', 'dura', 'pasta', 'rustica', 'bolsillo',
  'editorial', 'edit', 'ed', 'edicion', 'ediciones', 'edition', 'espanol', 'castellano',
  'envio', 'gratis', 'tp', 'td', 'autor', 'autores', 'varios', 'isbn', 'ilustrado',
  'ilustrada', 'novela', 'cuento', 'cuentos', 'infantil', 'juvenil', 'comic', 'manga', 'ensayo',
  'poesia', 'relatos', 'biografia', 'autoayuda', 'psicologia', 'psicoanalisis', 'filosofia',
  'espiritualidad', 'esoterismo', 'crianza', 'maternidad', 'superacion', 'fantasia',
]);
const ARTICLES = new Set(['el', 'la', 'los', 'las', 'un', 'una']);

/**
 * Ubica el título editorial dentro del título de la publicación. Devuelve lo
 * que queda fuera y el artículo que la fuente omitió ("Silla vacía" en una
 * publicación que dice "La silla vacía"), o null si no está contenido.
 */
export function locateEditorialTitle(itemTitle, editorial) {
  const haystack = identityTokens(tidyBookTitle(itemTitle));
  const needle = identityTokens(editorial);
  if (needle.join('').length < 3) return null;
  const start = findTokenSpan(haystack, needle);
  if (start < 0) return null;
  const before = haystack.slice(0, start);
  const article = before.length && ARTICLES.has(before[before.length - 1]) && !ARTICLES.has(needle[0])
    ? before[before.length - 1]
    : '';
  return {
    leftover: [...before, ...haystack.slice(start + needle.length)],
    article,
    last: haystack[haystack.length - 1],
    needle,
  };
}

/**
 * Lo que sobra se explica con el autor de la publicación o con palabras de
 * publicación ("Libro", "Tapa Blanda", "Novela").
 */
export function leftoverIsExplained(item, located, author = '') {
  const explained = new Set();
  const add = value => identityTokens(value).forEach(token => explained.add(token));
  // Sólo autor: es lo que traen todas las superficies (el índice compacto de
  // la búsqueda no trae editorial ni colección), así la tarjeta y la ficha
  // de un mismo libro muestran siempre el mismo título. El idioma tampoco
  // entra: "en inglés" es un dato que quien compra necesita ver.
  add(item.author);
  add(author);
  return located.leftover.every(token => {
    if (NOISE.has(token) || explained.has(token) || YEAR.test(token)) return true;
    // Mercado Libre corta el título a 60 caracteres: la última palabra puede
    // venir trunca ("Brecci" por "Breccia").
    if (token === located.last && token.length >= 3) {
      for (const known of explained) if (known.startsWith(token)) return true;
    }
    return false;
  });
}

/** El título editorial vale para esta publicación. */
export function editorialTitleFits(item, editorial, author = '') {
  const located = locateEditorialTitle(item?.title, editorial);
  if (!located || located.article) return false;
  return !leftoverChangesProduct(located.leftover, located.needle)
    && leftoverIsExplained(item, located, author);
}

// Excepciones de presentación verificadas contra la portada y el ISBN (PR #987).
// La coincidencia exige la publicación y el texto observado. Si el proveedor
// cambia el título, vuelve a regir la comprobación habitual, incluso para kits.
const VERIFIED_DISPLAY = new Map([
  ['MLU620259420', {
    isbn: '9788433026958',
    source: 'terapia de aceptacion y compromiso para parejas',
    title: 'Terapia de Aceptación y Compromiso',
    author: 'Steven C. Hayes, Kirk D. Strosahl y Kelly G. Wilson',
  }],
  ['MLU684295918', {
    isbn: '9788433027375',
    source: 'manual de terapia sistemica moreno alicia',
    title: 'Manual de Terapia Sistémica',
    author: 'Alicia Moreno Fernández (editora) y colaboradores',
  }],
  ['MLU682432764', {
    isbn: '9788433020185',
    source: 'invitacia n a amar camino a la contemplacia n',
    title: 'Invitación a Amar. Camino a la Contemplación Cristiana',
  }],
]);

function verifiedDisplay(item) {
  const entry = VERIFIED_DISPLAY.get(item?.id);
  if (!entry || String(item.isbn) !== entry.isbn) return null;
  const source = identityTokens(item.title).join(' ').replace(/^libro /, '');
  return source === entry.source ? entry : null;
}

function entryFor(item, data) {
  const isbn = String(item?.isbn ?? '').replace(/[^0-9Xx]/g, '');
  if (!isbn) return null;
  const entry = data[isbn];
  return Array.isArray(entry) ? entry : null;
}

/** Título editorial del libro, o '' cuando no hay uno que aplique. */
export function editorialTitle(item, data = EDITORIAL_IDENTITY) {
  const entry = entryFor(item, data);
  const title = entry && entry[0];
  if (!title || !editorialTitleFits(item, title, entry[1])) return '';
  return title;
}

/** Autor editorial del libro, o '' cuando no hay uno que aplique. */
export function editorialAuthor(item, data = EDITORIAL_IDENTITY) {
  const entry = entryFor(item, data);
  return verifiedDisplay(item)?.author || (entry && entry[1]) || '';
}

/**
 * Título para mostrar en tarjetas y fichas: el editorial cuando aplica y, si
 * no, `fallback` (o el título de la publicación) con la limpieza de siempre.
 */
export function displayBookTitle(item, fallback, data = EDITORIAL_IDENTITY) {
  const editorial = verifiedDisplay(item)?.title || editorialTitle(item, data);
  if (editorial) return presentBookTitle(editorial);
  return presentBookTitle(cutAuthorTail(fallback ?? item?.title, item?.author));
}

/** Autor para mostrar: el editorial cuando existe; si no, el de la publicación. */
export function displayBookAuthor(item, fallback, data = EDITORIAL_IDENTITY) {
  return editorialAuthor(item, data) || presentAuthorName(fallback ?? item?.author);
}
