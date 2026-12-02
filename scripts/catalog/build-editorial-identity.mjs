#!/usr/bin/env node
// Genera shared/book-editorial-identity-data.js: título y autor editoriales
// por ISBN, para mostrar en tarjetas y fichas.
//
// Fuentes: los registros por ISBN exacto que ya guarda el repo en
// artifacts/book-intelligence/ (Biblioteca Nacional de España, Library of
// Congress, Deutsche Nationalbibliothek, Google Books y Open Library).
//
// Un título entra sólo si:
//   1. aparece completo, palabra por palabra y en orden, dentro del título de
//      una publicación activa con ese ISBN (así un registro de otra obra, una
//      traducción o un error de tipeo de la fuente no pasan), y
//   2. lo que queda fuera se explica: el autor o palabras de publicación
//      ("Libro", "Tapa Blanda", "Novela"). Un número de tomo, un
//      subtítulo a medias o una palabra que no se explica dejan el título
//      como está.
// La misma comprobación corre al mostrar cada publicación
// (shared/book-editorial-identity.js).
// La fuente aporta el límite del título y la ortografía (tildes).
//
// Uso:
//   node scripts/catalog/build-editorial-identity.mjs --catalog catalog.json [--report informe.json] [--dry-run]
// Sin --catalog lee el catálogo público.

import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { presentBookTitle, presentAuthorName } from '../../shared/book-title-presentation.js';
import { identityTokens, locateEditorialTitle, editorialTitleFits, editorialTitle } from '../../shared/book-editorial-identity.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUTPUT = 'shared/book-editorial-identity-data.js';
const PUBLIC_CATALOG = 'https://pub-b2b408811ae24e3da04cda79c6ff084d.r2.dev/catalog.json';
export const SOURCE_CACHES = [
  'artifacts/book-intelligence/lote-01/source-cache.json',
  'artifacts/book-intelligence/qw3a2-lote-01/source-cache.json.gz',
  'artifacts/book-intelligence/b12-source-cache.json.gz',
];
// Las bibliotecas nacionales catalogan con criterio bibliográfico; van primero.
const SOURCE_PRIORITY = [
  'biblioteca_nacional_espana', 'library_of_congress', 'deutsche_nationalbibliothek',
  'google_books', 'open_library',
];
const LIBRARY_SOURCES = new Set(SOURCE_PRIORITY.slice(0, 3));

const GENERIC_AUTHOR = /^(?:varios(?:\s+autores)?|vv\.?\s*aa\.?|aa\.?\s*vv\.?|no\s+aplica|n\/?a|sin\s+autor|autor(?:es)?|desconocido|-+)?$/iu;

function loadJson(path) {
  const raw = readFileSync(ROOT + path);
  return JSON.parse(path.endsWith('.gz') ? gunzipSync(raw) : raw.toString('utf8'));
}

export function collectSourceRecords(caches = SOURCE_CACHES) {
  const byIsbn = new Map();
  for (const path of caches) {
    for (const [isbn, sources] of Object.entries(loadJson(path).entries || {})) {
      for (const [name, source] of Object.entries(sources || {})) {
        for (const record of source.records || []) {
          if (!record.title || (record.isbn && record.isbn !== isbn)) continue;
          if (record.raw_quality && record.raw_quality.exact_isbn === false) continue;
          const provider = record.source_provider || record.source || name;
          if (!byIsbn.has(isbn)) byIsbn.set(isbn, new Map());
          byIsbn.get(isbn).set(provider, {
            provider,
            title: String(record.title),
            author: String(record.author || ''),
            publisher: String(record.publisher || ''),
            topics: Array.isArray(record.topics) ? record.topics.join(' ') : '',
          });
        }
      }
    }
  }
  return byIsbn;
}

// "Título : subtítulo / mención" → variantes de la más larga a la más corta.
function titleVariants(title) {
  const variants = [];
  const push = value => {
    const text = String(value || '').replace(/\s+/g, ' ').replace(/[\s.:;,/]+$/u, '').trim();
    if (text && !variants.includes(text)) variants.push(text);
  };
  const withoutStatement = title.split(/\s+\/\s+/u)[0];
  push(withoutStatement);
  push(withoutStatement.replace(/\s*\([^)]*\)\s*$/u, ''));
  const main = withoutStatement.split(/\s*:\s+|\s+:\s*/u)[0];
  push(main);
  push(main.replace(/\s*\([^)]*\)\s*$/u, ''));
  return variants;
}

function accentCount(text) {
  return (text.normalize('NFD').match(/[̀-ͯ]/g) || []).length;
}

// La web muestra los títulos con mayúscula inicial en cada palabra (los
// conectores los baja presentBookTitle). El título editorial sigue esa regla
// para que la estantería se lea pareja.
function siteCase(title) {
  const shouting = !/\p{Ll}/u.test(title);
  const cased = title.split(/(\s+)/u).map(part => {
    if (!part.trim()) return part;
    return part.replace(/[\p{L}\p{M}\d]+/gu, (word, offset) => {
      if (offset > 0 && /['’]/u.test(part.charAt(offset - 1))) return word.toLocaleLowerCase('es');
      const isAcronym = !shouting && word.length >= 2 && word.length <= 5
        && word === word.toLocaleUpperCase('es') && /\p{Lu}/u.test(word);
      if (isAcronym) return word;
      const lower = word.toLocaleLowerCase('es');
      return lower.charAt(0).toLocaleUpperCase('es') + lower.slice(1);
    });
  }).join('');
  // Sin marcas registradas ni símbolos: la interfaz no lleva pictogramas.
  const plain = cased.replace(/[®™©]/gu, '').replace(/\s{2,}/gu, ' ').trim();
  return presentBookTitle(plain.replace(/\s+:/gu, ':'));
}

const ACCENT_LOSS = Symbol('la fuente pierde tildes');
const ARTICLE_TEXT = { el: 'El', la: 'La', los: 'Los', las: 'Las', un: 'Un', una: 'Una' };

// Devuelve la variante que vale para la publicación, con el artículo inicial
// que la fuente haya omitido.
function fittingVariant(item, variant, author) {
  const located = locateEditorialTitle(item.title, variant);
  if (!located) return null;
  const text = located.article ? `${ARTICLE_TEXT[located.article]} ${variant}` : variant;
  if (!editorialTitleFits(item, text, author)) return null;
  // Una fuente sin tildes no reemplaza a una publicación que las tiene.
  const own = new Set(identityTokens(text));
  const listedAccents = String(item.title).split(/[^\p{L}\p{M}\d]+/u)
    .filter(word => own.has(identityTokens(word)[0]))
    .reduce((total, word) => total + accentCount(word), 0);
  return accentCount(text) >= listedAccents ? text : ACCENT_LOSS;
}

export function chooseTitle(listings, records, author = '') {
  const ordered = [...records].sort((a, b) => SOURCE_PRIORITY.indexOf(a.provider) - SOURCE_PRIORITY.indexOf(b.provider));
  const accepted = [];
  for (const record of ordered) {
    for (const variant of titleVariants(record.title)) {
      const fitted = listings.map(item => fittingVariant(item, variant, author));
      if (fitted.includes(ACCENT_LOSS)) break;
      const texts = fitted.filter(Boolean);
      if (texts.length) { accepted.push({ provider: record.provider, text: texts[0], fits: texts.length }); break; }
    }
  }
  if (!accepted.length) return null;
  // Gana el título que sirve a más publicaciones; después el más completo
  // (con subtítulo cuando la publicación también lo trae) y el mejor acentuado.
  const length = entry => identityTokens(entry.text).length;
  accepted.sort((a, b) => b.fits - a.fits || length(b) - length(a) || accentCount(b.text) - accentCount(a.text));
  const best = accepted[0];
  return { title: siteCase(best.text), provider: best.provider };
}

function cleanName(name) {
  return name
    .replace(/\([^)]*\)/gu, ' ')
    .replace(/\b\d{4}\s*-\s*(?:\d{4})?/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;]+|[\s,;]+$/gu, '')
    // "Guillebeau, Chris." cierra con punto; "Iyengar, B. K. S." no se toca.
    .replace(/(\p{L}{2,})\.$/u, '$1')
    .trim();
}

// Bibliotecas: "Apellido, Nombre" (un autor). Google Books y Open Library:
// "Nombre Apellido, Nombre Apellido" (lista).
function authorNames(record) {
  const text = cleanName(record.author);
  if (!text) return [];
  if (LIBRARY_SOURCES.has(record.provider)) {
    const parts = text.split(',').map(part => part.trim()).filter(Boolean);
    if (parts.length === 2) return [`${cleanName(parts[1])} ${cleanName(parts[0])}`];
    return parts.length === 1 ? [parts[0]] : [];
  }
  return text.split(/\s*[,;]\s*/u).map(cleanName).filter(Boolean);
}

const tokenSet = value => new Set(identityTokens(value));
const sameSet = (a, b) => a.size === b.size && [...a].every(token => b.has(token));
const subset = (a, b) => [...a].every(token => b.has(token));

export function chooseAuthor(listings, records) {
  // Google Books y Open Library listan traductores e ilustradores junto al
  // autor: la lista completa vale si coincide con la publicación; si no, se
  // prueba con el primer nombre.
  const candidates = records
    .flatMap(record => {
      const names = authorNames(record);
      const shouting = !/\p{Ll}/u.test(names.join(''));
      const options = names.length > 1 ? [names, [names[0]]] : [names];
      return options.map(option => ({ provider: record.provider, names: option, shouting }));
    })
    .filter(candidate => candidate.names.length && candidate.names.length <= 3 && !candidate.names.some(name => name.includes("&")))
    .map(candidate => ({ ...candidate, tokens: tokenSet(candidate.names.join(' ')) }))
    .filter(candidate => candidate.tokens.size >= 1)
    .sort((a, b) => SOURCE_PRIORITY.indexOf(a.provider) - SOURCE_PRIORITY.indexOf(b.provider));
  if (!candidates.length) return null;

  const agreeing = candidate => candidates.filter(other => sameSet(other.tokens, candidate.tokens)).length;
  const accepted = candidates.filter(candidate => listings.every(item => {
    const listed = String(item.author || '').trim();
    const listedTokens = tokenSet(listed);
    if (GENERIC_AUTHOR.test(listed) || !listedTokens.size) {
      // Sin autor en la publicación hay poco contra qué comparar: hace falta
      // que dos fuentes coincidan, que el nombre no sea la editorial y que lo
      // confirme una biblioteca nacional o el propio título de la publicación.
      const publishers = new Set([item.publisher, ...records.map(record => record.publisher)].flatMap(identityTokens));
      if (candidate.tokens.size < 2 || agreeing(candidate) < 2) return false;
      if (candidate.names.length > 1 || subset(candidate.tokens, publishers)) return false;
      return LIBRARY_SOURCES.has(candidate.provider) || subset(candidate.tokens, tokenSet(item.title));
    }
    // Una fuente en mayúsculas sostenidas pierde grafías como "McKee", y una
    // sin tildes no reemplaza a un nombre que las tiene.
    if (candidate.shouting && /\p{Ll}/u.test(listed)) return false;
    if (accentCount(candidate.names.join(' ')) < accentCount(listed)) return false;
    if (sameSet(listedTokens, candidate.tokens)) {
      if (LIBRARY_SOURCES.has(candidate.provider)) return true;
      // Google Books y Open Library a veces traen "Apellido Nombre": valen
      // si confirman el orden de la publicación o el de "Apellido, Nombre".
      const sequence = identityTokens(candidate.names.join(' ')).join(' ');
      const parts = listed.split(',');
      const inverted = parts.length === 2 ? identityTokens(`${parts[1]} ${parts[0]}`).join(' ') : null;
      return sequence === identityTokens(listed).join(' ') || sequence === inverted;
    }
    // La fuente trae el nombre más completo de ese mismo autor.
    if (candidate.names.length === 1 && listedTokens.size >= 2 && subset(listedTokens, candidate.tokens)
      && candidate.tokens.size - listedTokens.size <= 2) return true;
    // En el campo de autor quedó cargado el subtítulo.
    const titleWords = new Set(records.flatMap(record => identityTokens(record.title)));
    return listedTokens.size >= 3 && subset(listedTokens, titleWords)
      && candidate.tokens.size >= 2 && agreeing(candidate) >= 2;
  }));
  if (!accepted.length) return null;
  const text = candidate => candidate.names.map(name => presentAuthorName(name)).join(', ');
  accepted.sort((a, b) => accentCount(text(b)) - accentCount(text(a)));
  const best = text(accepted[0]);
  // Si la diferencia es de mayúsculas o signos, queda el de la publicación.
  const plain = value => value.toLocaleLowerCase('es').replace(/[^\p{L}\p{M}\d]+/gu, ' ').trim();
  if (listings.every(item => plain(presentAuthorName(item.author || '')) === plain(best))) return null;
  return { author: best, provider: accepted[0].provider };
}

export function buildEditorialIdentity(items, byIsbn) {
  const groups = new Map();
  for (const item of items) {
    const isbn = String(item.isbn || '').replace(/[^0-9Xx]/g, '');
    if (!/^97[89]\d{10}$/.test(isbn) || !byIsbn.has(isbn)) continue;
    if (!groups.has(isbn)) groups.set(isbn, []);
    groups.get(isbn).push(item);
  }
  const data = {};
  const report = { isbn_con_registro: groups.size, con_titulo: 0, con_autor: 0, publicaciones: 0, titulos_que_cambian: 0, autores_que_cambian: 0, ejemplos: [] };
  for (const [isbn, listings] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const records = [...byIsbn.get(isbn).values()];
    const author = chooseAuthor(listings, records);
    const title = chooseTitle(listings, records, author ? author.author : '');
    if (!title && !author) continue;
    data[isbn] = author ? [title ? title.title : '', author.author] : [title.title];
    if (title) report.con_titulo += 1;
    if (author) report.con_autor += 1;
    for (const item of listings) {
      report.publicaciones += 1;
      const before = presentBookTitle(item.title);
      const beforeAuthor = presentAuthorName(item.author || '');
      const shown = title ? editorialTitle(item, data) : '';
      const titleChanges = Boolean(shown) && presentBookTitle(shown) !== before;
      const authorChanges = Boolean(author) && author.author !== beforeAuthor;
      if (titleChanges) report.titulos_que_cambian += 1;
      if (authorChanges) report.autores_que_cambian += 1;
      if (titleChanges || authorChanges) {
        report.ejemplos.push({
          id: item.id, isbn,
          titulo_antes: before, titulo_despues: shown ? presentBookTitle(shown) : before, fuente_titulo: title?.provider || null,
          autor_antes: beforeAuthor, autor_despues: author ? author.author : beforeAuthor, fuente_autor: author?.provider || null,
        });
      }
    }
  }
  return { data, report };
}

function renderModule(data) {
  const lines = Object.entries(data).map(([isbn, entry]) => `  ${JSON.stringify(isbn)}: ${JSON.stringify(entry)},`);
  return `// GENERADO por scripts/catalog/build-editorial-identity.mjs. NO EDITAR A MANO.
// ISBN → [título editorial, autor editorial]. Un título vacío o un autor
// ausente significan "mostrar el de la publicación".
export default {
${lines.join('\n')}
};
`;
}

async function main() {
  const args = process.argv.slice(2);
  const option = name => (args.includes(name) ? args[args.indexOf(name) + 1] : null);
  const catalogPath = option('--catalog');
  const catalog = catalogPath
    ? JSON.parse(readFileSync(catalogPath, 'utf8'))
    : await (await fetch(PUBLIC_CATALOG)).json();
  const items = Array.isArray(catalog) ? catalog : catalog.items;
  const { data, report } = buildEditorialIdentity(items, collectSourceRecords());
  if (option('--report')) writeFileSync(option('--report'), JSON.stringify(report, null, 1));
  if (!args.includes('--dry-run')) writeFileSync(ROOT + OUTPUT, renderModule(data));
  const { ejemplos, ...totals } = report;
  console.log(JSON.stringify({ publicaciones_en_catalogo: items.length, ...totals }, null, 1));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
