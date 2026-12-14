/**
 * Cruce por tema entre Amado Libros y Amado Vintage.
 *
 * Una ficha de libro cuyo tema tiene un rubro hermano en Vintage muestra una
 * tarjeta hacia ese rubro (por ejemplo, un libro de tango lleva a "Discos y
 * música"). Las palabras son deliberadamente específicas: se dejan afuera las
 * ambiguas ("discos", "opera", "cristal", "sellos", "mapas", "muebles",
 * "canciones", "coleccionista", "fotografía" a secas) para no cruzar un
 * libro de medicina o una novela con un rubro que no corresponde.
 *
 * El camino inverso (pieza de Vintage hacia libros) vive en amadovintage-web,
 * con los mismos temas.
 */

const VINTAGE = 'https://amadovintage.com';

export const FAMILY_THEMES = Object.freeze([
  {
    id: 'musica',
    words: ['musica', 'musical', 'musicos', 'tango', 'jazz', 'rock', 'candombe', 'folklore', 'murga', 'beatles', 'vinilo', 'partitura', 'partituras', 'cancionero'],
    vintagePath: '/categoria/musica/',
    title: 'Discos y música con historia',
    text: 'Vinilos, ediciones originales y objetos musicales en Amado Vintage, nuestra casa de antigüedades y colección.',
  },
  {
    id: 'papel-memoria',
    words: ['postal', 'postales', 'fotografo', 'fotografos', 'fotografia antigua', 'historia de la fotografia', 'cartografia', 'montevideo antiguo', 'historia de montevideo', 'historia del uruguay', 'historia uruguaya', 'uruguay antiguo', 'publicidad antigua', 'afiches', 'filatelia', 'efemerides'],
    vintagePath: '/categoria/papel-memoria/',
    title: 'Postales, fotos y papeles de época',
    text: 'Documentos, fotografías y postales antiguas en Amado Vintage, nuestra casa de antigüedades y colección.',
  },
  {
    id: 'coleccionables',
    words: ['coleccionismo', 'antiguedades', 'numismatica', 'monedas antiguas', 'juguetes antiguos'],
    vintagePath: '/categoria/coleccionables/',
    title: 'Coleccionables y curiosidades',
    text: 'Piezas únicas para coleccionar en Amado Vintage, nuestra casa de antigüedades y colección.',
  },
  {
    id: 'ceramica-loza',
    words: ['ceramica', 'porcelana', 'loza', 'alfareria'],
    vintagePath: '/categoria/ceramica-loza/',
    title: 'Cerámica, loza y porcelana',
    text: 'Platos, tazas y figuras de época en Amado Vintage, nuestra casa de antigüedades y colección.',
  },
  {
    id: 'vidrio',
    words: ['vidrio soplado', 'cristaleria', 'vitrales', 'vitral'],
    vintagePath: '/categoria/vidrio/',
    title: 'Vidrio y cristal de época',
    text: 'Copas, botellas y floreros con historia en Amado Vintage, nuestra casa de antigüedades y colección.',
  },
  {
    id: 'mobiliario',
    words: ['decoracion', 'interiorismo', 'diseno de interiores', 'mobiliario', 'ebanisteria', 'art deco', 'art nouveau', 'artes decorativas'],
    vintagePath: '/categoria/mobiliario/',
    title: 'Muebles y objetos de época',
    text: 'Mobiliario y piezas decorativas con historia en Amado Vintage, nuestra casa de antigüedades y colección.',
  },
]);

// Libros que nunca cruzan aunque nombren un estilo o un objeto (tarot Art
// Nouveau, libros para colorear vitrales, ediciones de coleccionista).
const EXCLUDED_WORDS = ['tarot', 'oraculo', 'lenormand', 'colorear', 'colorea', 'manga'];

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Devuelve el primer tema de la familia que corresponde al libro, o null. */
export function familyThemeForBook({ title = '', genre = '', subjects = [] } = {}) {
  const haystack = ` ${normalize([title, genre, ...(Array.isArray(subjects) ? subjects : [])].join(' '))} `;
  if (haystack.trim() === '') return null;
  if (EXCLUDED_WORDS.some(word => haystack.includes(` ${word} `))) return null;
  return FAMILY_THEMES.find(theme => theme.words.some(word => haystack.includes(` ${normalize(word)} `))) || null;
}

export function familyCrossHtml(theme) {
  if (!theme) return '';
  return `<style>
.familia-cruce{display:flex;align-items:center;gap:1rem;max-width:100%;margin:2rem 0;padding:1.1rem 1.2rem;border:1px solid #d9e0d6;border-radius:.9rem;background:#f4f6ef;color:#20362c;text-decoration:none;transition:border-color .18s ease,transform .18s ease}
.familia-cruce:hover{border-color:#305e48;transform:translateY(-1px)}
.familia-cruce:focus-visible{outline:3px solid #305e48;outline-offset:3px}
.familia-cruce-icono{flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:#193e30;color:#f7f5ed;font:400 1.3rem/1 Georgia,'Times New Roman',serif}
.familia-cruce-ceja{display:block;color:#60685f;font:700 .66rem/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.08em;text-transform:uppercase}
.familia-cruce strong{display:block;margin-top:.2rem;font:400 1.15rem/1.25 Georgia,'Times New Roman',serif}
.familia-cruce small{display:block;margin-top:.25rem;color:#60685f;font:400 .84rem/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
.familia-cruce-flecha{margin-left:auto;flex:none;color:#193e30;font-size:1.3rem}
</style>
<a class="familia-cruce" href="${VINTAGE}${theme.vintagePath}" data-familia-tema="${theme.id}">
  <span class="familia-cruce-icono" aria-hidden="true">AV</span>
  <span><span class="familia-cruce-ceja">De la familia Amado</span><strong>${theme.title}</strong><small>${theme.text}</small></span>
  <span class="familia-cruce-flecha" aria-hidden="true">→</span>
</a>`;
}
