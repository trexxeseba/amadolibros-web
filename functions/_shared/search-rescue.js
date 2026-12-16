/**
 * functions/_shared/search-rescue.js
 *
 * Qué mostrar cuando una búsqueda del catálogo no encontró nada, para que la
 * persona no se vaya con las manos vacías:
 *   - temas: secciones del catálogo que coinciden con lo buscado
 *     («oftalmologia» → Medicina y salud);
 *   - parecidos: libros que tienen todas las palabras buscadas menos una
 *     («notre dame de paris» sin «paris»);
 *   - ISBN: de qué país es la edición, para que el pedido salga mejor dirigido.
 *
 * Todo es local y sin red: se calcula con el catálogo ya cargado.
 */
import { normalizeText, tokenize, itemMatchesQuery } from './catalog-search.js';

// Palabras que no ayudan a identificar un libro.
const STOPWORDS = new Set([
    'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'y', 'e', 'o', 'u', 'a', 'al',
    'en', 'con', 'por', 'para', 'que', 'se', 'su', 'sus', 'lo', 'mi', 'tu', 'the', 'of', 'and', 'an',
    'to', 'in', 'libro', 'libros', 'edicion', 'tomo', 'vol', 'volumen',
]);

// Temas que la gente escribe con otras palabras que las de nuestras secciones.
// La clave es el comienzo de una palabra normalizada (sin tildes).
const TOPIC_SYNONYMS = [
    ['oftalmolog', 'medicina-salud'], ['medic', 'medicina-salud'], ['cardiolog', 'medicina-salud'],
    ['pediatr', 'medicina-salud'], ['cirug', 'medicina-salud'], ['farmac', 'medicina-salud'],
    ['odontolog', 'medicina-salud'], ['ginecolog', 'medicina-salud'], ['neurolog', 'medicina-salud'],
    ['psiquiatr', 'psicologia'], ['salud', 'medicina-salud'], ['fisiolog', 'medicina-salud'],
    ['autoayuda', 'desarrollo-personal'], ['superacion', 'desarrollo-personal'], ['motivac', 'desarrollo-personal'],
    ['autoestima', 'desarrollo-personal'], ['coaching', 'desarrollo-personal'],
    ['novela', 'literatura-ficcion', 'novela'], ['cuento', 'literatura-ficcion', 'cuento'],
    ['poesia', 'literatura-ficcion', 'poesia'], ['poema', 'literatura-ficcion', 'poesia'],
    ['policial', 'literatura-ficcion', 'policial-suspenso'], ['thriller', 'literatura-ficcion', 'policial-suspenso'],
    ['fantasia', 'literatura-ficcion', 'ciencia-ficcion-fantasia'], ['infantil', 'infantil-juvenil'],
    ['ninos', 'infantil-juvenil'], ['juvenil', 'infantil-juvenil'], ['crianza', 'familia-crianza'],
    ['maternidad', 'familia-crianza'], ['embarazo', 'familia-crianza'],
    ['biblia', 'religion-espiritualidad', 'biblia'], ['catolic', 'religion-espiritualidad'],
    ['cristian', 'religion-espiritualidad'], ['meditac', 'religion-espiritualidad', 'yoga-meditacion'],
    ['yoga', 'religion-espiritualidad', 'yoga-meditacion'], ['tarot', 'esoterismo-tarot', 'tarot-oraculos'],
    ['astrolog', 'esoterismo-tarot', 'astrologia'], ['esoter', 'esoterismo-tarot'],
    ['ciencias naturales', 'ciencia-tecnologia'], ['ciencia', 'ciencia-tecnologia'],
    ['matematic', 'ciencia-tecnologia', 'matematica'], ['fisica', 'ciencia-tecnologia', 'fisica-quimica'],
    ['quimica', 'ciencia-tecnologia', 'fisica-quimica'], ['biolog', 'ciencia-tecnologia', 'biologia'],
    ['programac', 'ciencia-tecnologia', 'programacion'], ['informatic', 'ciencia-tecnologia', 'informatica-software'],
    ['economia', 'negocios-economia'], ['finanzas', 'negocios-economia'], ['marketing', 'negocios-economia'],
    ['negocio', 'negocios-economia'], ['empresa', 'negocios-economia'], ['abogac', 'derecho'], ['juridic', 'derecho'],
    ['leyes', 'derecho'], ['pedagog', 'educacion', 'pedagogia'], ['docente', 'educacion', 'formacion-docente'],
    ['filosof', 'filosofia-ciencias-sociales', 'filosofia'], ['sociolog', 'filosofia-ciencias-sociales', 'sociologia-antropologia'],
    ['antropolog', 'filosofia-ciencias-sociales', 'sociologia-antropologia'], ['politica', 'filosofia-ciencias-sociales', 'ciencia-politica'],
    ['cocina', 'cocina-gastronomia'], ['receta', 'cocina-gastronomia'], ['gastronom', 'cocina-gastronomia'],
    ['comic', 'comics-manga'], ['manga', 'comics-manga'], ['historieta', 'comics-manga'],
    ['arte', 'arte-diseno-fotografia'], ['diseno', 'arte-diseno-fotografia'], ['fotograf', 'arte-diseno-fotografia'],
    ['arquitect', 'arte-diseno-fotografia'], ['futbol', 'deportes', 'futbol'], ['deporte', 'deportes'],
    ['ingles', 'idiomas-aprendizaje', 'ingles'], ['idioma', 'idiomas-aprendizaje'], ['animal', 'naturaleza-animales'],
    ['caballo', 'naturaleza-animales', 'caballos-equitacion'], ['perro', 'naturaleza-animales', 'zoologia-animales'],
    ['psicoanalisis', 'psicologia', 'psicoanalisis'], ['lacan', 'psicologia', 'psicoanalisis'],
    ['autismo', 'psicologia', 'autismo-neurodesarrollo'], ['historia', 'historia'],
];

// Palabras de nombres de sección demasiado generales para decidir el tema solas
// («ciencias» está en Ciencia y tecnología y en Filosofía y ciencias sociales).
const GENERIC_SECTION_WORDS = new Set(['ciencia', 'ciencias', 'otros', 'otras', 'libros', 'productos',
    'aprendizaje', 'actividades', 'cuidado', 'piel', 'desarrollo', 'mundial', 'personal']);

function catalogHref(categoryId, subcategoryId = '') {
    const params = new URLSearchParams({ categoria: categoryId });
    if (subcategoryId) params.set('subcategoria', subcategoryId);
    return `/catalogo?${params}`;
}

function significantTokens(query) {
    return tokenize(query).filter(t => t.length >= 2 && !STOPWORDS.has(t));
}

/**
 * Secciones del catálogo que coinciden con el tema buscado (hasta 3). Solo
 * secciones que existen hoy en `categories` (las de active-categories.json).
 */
export function topicSuggestions(query, categories = []) {
    if (!Array.isArray(categories) || categories.length === 0) return [];
    const normalized = normalizeText(query).replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const tokens = significantTokens(query).filter(t => t.length >= 4 && !/^\d+$/.test(t));
    if (!normalized || tokens.length === 0) return [];
    const byId = new Map(categories.map(c => [c.id, c]));
    const out = [];
    const seen = new Set();
    const push = (category, subcategory = null) => {
        if (!category) return;
        const key = subcategory ? `${category.id}/${subcategory.id}` : category.id;
        // Si ya está la subcategoría, la sección madre no suma; y al revés.
        if (seen.has(key) || seen.has(category.id)) return;
        seen.add(key);
        out.push({
            name: subcategory ? subcategory.name : category.name,
            href: catalogHref(category.id, subcategory?.id),
        });
    };

    // 1. Nombre de sección o subsección que aparece en la búsqueda. Primero
    //    las que coinciden en todas sus palabras («Psicología infantil» antes
    //    que «Psicología» o «Infantil y juvenil»).
    const wordHit = nt => tokens.some(qt =>
        (qt.length >= 5 && nt.startsWith(qt)) || (nt.length >= 5 && qt.startsWith(nt)));
    const candidates = [];
    for (const category of categories) {
        const groups = [[category, null], ...(category.subcategories || []).map(s => [category, s])];
        for (const [cat, sub] of groups) {
            const nameTokens = significantTokens(sub ? sub.name : cat.name)
                .filter(t => t.length >= 4 && !GENERIC_SECTION_WORDS.has(t));
            if (nameTokens.length === 0) continue;
            const hits = nameTokens.filter(wordHit).length;
            if (hits > 0) candidates.push({ cat, sub, full: hits === nameTokens.length, hits });
        }
    }
    candidates.sort((a, b) => (b.hits - a.hits) || (b.full - a.full));
    const fullSubs = candidates.filter(c => c.full && c.hits > 1);
    for (const { cat, sub } of (fullSubs.length ? fullSubs : candidates)) push(cat, sub);
    // 2. Sinónimos.
    for (const [stem, categoryId, subcategoryId] of TOPIC_SYNONYMS) {
        const matches = stem.includes(' ')
            ? normalized.includes(stem)
            : tokens.some(t => t.startsWith(stem));
        if (!matches) continue;
        const category = byId.get(categoryId);
        const subcategory = subcategoryId
            ? (category?.subcategories || []).find(s => s.id === subcategoryId) || null
            : null;
        push(category, subcategory);
    }
    return out.slice(0, 3);
}

/**
 * Libros que tienen todas las palabras importantes de la búsqueda menos una.
 * Hace falta que queden al menos tres palabras de 3 letras o más: con dos
 * («notre dame» de «notre dame de paris») aparecían objetos que solo
 * compartían esas palabras, como unas postales de Notre Dame.
 */
export function nearMatches(items, query, { limit = 8 } = {}) {
    if (!Array.isArray(items) || items.length === 0) return [];
    const tokens = [...new Set(significantTokens(query))];
    if (tokens.length < 4) return [];
    const seen = new Set();
    const out = [];
    // Se prueba primero quitando la palabra más corta: suele ser la menos
    // característica.
    const order = tokens.map((t, i) => i).sort((a, b) => tokens[a].length - tokens[b].length);
    for (const skip of order) {
        const kept = tokens.filter((_, i) => i !== skip);
        if (kept.filter(t => t.length >= 3).length < 3) continue;
        for (const book of items) {
            if (out.length >= limit) return out;
            if (seen.has(book.id)) continue;
            if (itemMatchesQuery(book, kept, '')) { seen.add(book.id); out.push(book); }
        }
    }
    return out;
}

// Prefijos de ISBN por país o idioma (registro de agencias ISBN). Más largos
// primero para que 978-9974 gane sobre 978-9.
const ISBN_GROUPS = [
    ['9789974', 'Uruguay'], ['978950', 'Argentina'], ['978987', 'Argentina'], ['978956', 'Chile'],
    ['978958', 'Colombia'], ['978607', 'México'], ['978968', 'México'], ['978970', 'México'],
    ['978612', 'Perú'], ['9789972', 'Perú'], ['978980', 'Venezuela'], ['9789942', 'Ecuador'],
    ['97884', 'España'], ['97885', 'Brasil'], ['97865', 'Brasil'], ['97888', 'Italia'],
    ['9782', 'Francia o países de habla francesa'], ['9783', 'Alemania, Austria o Suiza'],
    ['9780', 'Estados Unidos, Reino Unido u otro país de habla inglesa'],
    ['9781', 'Estados Unidos, Reino Unido u otro país de habla inglesa'],
    ['979', ''],
];

function isbn13Valid(digits) {
    if (!/^97[89]\d{10}$/.test(digits)) return false;
    const sum = [...digits.slice(0, 12)].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === Number(digits[12]);
}

function isbn10Valid(value) {
    if (!/^\d{9}[\dx]$/i.test(value)) return false;
    const sum = [...value].reduce((acc, ch, i) => acc + (ch.toLowerCase() === 'x' ? 10 : Number(ch)) * (10 - i), 0);
    return sum % 11 === 0;
}

/**
 * Si la búsqueda es un ISBN válido, devuelve { isbn13, country }. Country
 * puede ser '' si no sabemos el país.
 */
export function isbnInfo(query) {
    const compact = String(query ?? '').replace(/[\s-]/g, '');
    let isbn13 = '';
    if (isbn13Valid(compact)) isbn13 = compact;
    else if (isbn10Valid(compact)) {
        const base = `978${compact.slice(0, 9)}`;
        const sum = [...base].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
        isbn13 = `${base}${(10 - (sum % 10)) % 10}`;
    }
    if (!isbn13) return null;
    const group = ISBN_GROUPS.find(([prefix]) => isbn13.startsWith(prefix));
    return { isbn13, country: group ? group[1] : '' };
}
