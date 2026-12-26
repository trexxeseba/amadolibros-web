// CF-CATEGORÍAS-2C — filtro de categoría/subcategoría + orden por relevancia
// en /catalogo, exclusivo de Preview.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest as catalogRequest } from '../catalogo.js';
import { CATALOG_URL, PAUSED_MANIFEST_URL, PRODUCTION_MANIFEST_URL, R2_BASE } from '../_shared/catalog.js';

const CATALOG = {
  total: 5,
  items: [
    {
      id: 'MLU1', title: 'El Género En Disputa', author: 'Judith Butler',
      isbn: '9780415924993', price: 1000, status: 'active', available_quantity: 2,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU1',
    },
    {
      id: 'MLU2', title: 'Tarot De Los Ángeles', author: 'Doreen Virtue',
      isbn: '2', price: 900, status: 'active', available_quantity: 1,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU2',
    },
    {
      id: 'MLU3', title: 'Tarot Egipcio Oráculo Clásico', author: 'Autora Desconocida',
      isbn: '3', price: 800, status: 'active', available_quantity: 1,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU3',
    },
    {
      id: 'MLU4', title: 'Sin categoría conocida', author: 'Nadie Reconocido',
      isbn: '4', price: 500, status: 'active', available_quantity: 1,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU4',
    },
    {
      id: 'MLU5', title: 'Vinilo The Beatles Abbey Road', author: '',
      isbn: '5', price: 700, status: 'active', available_quantity: 1,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU5',
    },
    // Débil/parcial para "eva luna" — MLU7 (pausada, exacta) debe ganarle.
    {
      id: 'MLU8', title: 'Eva Luna Historias De Mujeres Varias', author: 'Otro Autor',
      isbn: '8', price: 600, status: 'active', available_quantity: 1,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU8',
    },
    {
      id: 'MLU9', title: 'Manual De Filosofía Estoica', author: 'Autor Nueve',
      isbn: '9', price: 650, status: 'active', available_quantity: 1,
      thumbnail: '', pictures: [], permalink: 'https://x/MLU9',
    },
  ],
};

const ACTIVE_CATEGORIES = {
  schema_version: 2,
  generated_at: '2026-08-02T00:00:00.000Z',
  taxonomy_version: 2,
  rules_version: 8,
  categories: [
    { id: 'filosofia-ciencias-sociales', name: 'Filosofía y ciencias sociales', count: 3, subcategories: [] },
    {
      id: 'esoterismo-tarot', name: 'Esoterismo y tarot', count: 2,
      subcategories: [{ id: 'tarot-oraculos', name: 'Tarot y oráculos', count: 2 }],
    },
    {
      id: 'otros-productos', name: 'Otros productos', count: 1,
      subcategories: [{ id: 'discos-vinilos', name: 'Discos y vinilos', count: 1 }],
    },
    { id: 'idiomas-aprendizaje', name: 'Idiomas y aprendizaje', count: 1, subcategories: [] },
    { id: 'literatura-ficcion', name: 'Literatura y ficción', count: 2, subcategories: [] },
  ],
  items: {
    MLU1: [['filosofia-ciencias-sociales'], ['literatura-ficcion']],
    MLU2: ['esoterismo-tarot', 'tarot-oraculos'],
    MLU3: ['esoterismo-tarot', 'tarot-oraculos'],
    MLU5: ['otros-productos', 'discos-vinilos'],
    MLU6: ['idiomas-aprendizaje'],
    MLU7: ['literatura-ficcion'],
    MLU8: ['literatura-ficcion'],
    MLU9: ['filosofia-ciencias-sociales'],
    MLU10: ['filosofia-ciencias-sociales'],
  },
};

// CF-CATEGORÍAS-2D: fixtures de pausadas (misma forma que expandPausedIndex
// en functions/_shared/catalog.js) — usadas para probar inclusión pública,
// tratamiento comercial ("Disponible por encargo"/"Pedir este libro") y
// desempate de ranking por estado comercial.
const PAUSED_MANIFEST = {
  schema_version: 1,
  current: {
    version: 'v1',
    index_key: 'stock1-preview/index.json',
    block_prefix: 'stock1-preview/blocks',
    block_count: 1,
  },
};

const PAUSED_INDEX = {
  schema_version: 1,
  fields: ['id', 'title', 'author', 'isbn', 'image'],
  derived_fields: { slug: 'slugify-v1', status: 'paused', block: 'numeric-id-mod-block-count' },
  block_count: 1,
  items: [
    ['MLU6', 'Diccionario Inglés Avanzado', 'Autor Encargo', '111', ''],
    // Exacta pausada — debe superar a una débil activa (MLU8) para "eva luna".
    ['MLU7', 'Eva Luna', 'Isabel Allende', '222', ''],
    ['MLU10', 'Ensayo De Filosofía Moderna', 'Autor Encargo Dos', '333', ''],
  ],
};

function context(url, appEnv = 'preview') {
  return {
    request: new Request(url),
    params: {},
    env: { APP_ENV: appEnv },
    waitUntil() {},
  };
}

test.beforeEach(() => {
  globalThis.caches = {
    default: {
      async match(request) {
        if (request.url === CATALOG_URL) return Response.json(CATALOG);
        // manifestUrlFor() usa PAUSED_MANIFEST_URL en Preview y
        // PRODUCTION_MANIFEST_URL en producción. Preview resuelve al
        // manifest real de pausadas de estos fixtures; producción sigue
        // anulado para forzar fetchCatalog() (mock de arriba) — nunca
        // pausadas en producción en este lote.
        if (request.url === PAUSED_MANIFEST_URL) return Response.json(PAUSED_MANIFEST);
        if (request.url === PRODUCTION_MANIFEST_URL) return Response.json({ current: null, previous: null });
        if (request.url === `${R2_BASE}/${PAUSED_MANIFEST.current.index_key}`) {
          return Response.json(PAUSED_INDEX);
        }
        if (request.url.endsWith('/data/active-categories.json')) {
          return Response.json(ACTIVE_CATEGORIES);
        }
        return null;
      },
      async put() {},
    },
  };
});

test('categoría válida filtra solo esa categoría', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot'));
  const html = await res.text();
  assert.match(html, /Tarot de los Ángeles/);
  assert.match(html, /Tarot Egipcio/);
  assert.doesNotMatch(html, /El Género en Disputa/);
  assert.doesNotMatch(html, /Sin categoría conocida/);
});

test('un libro con rutas V2 aparece en más de una categoría sin duplicarse', async () => {
  const philosophy = await catalogRequest(context('https://preview.example/catalogo?categoria=filosofia-ciencias-sociales'));
  const literature = await catalogRequest(context('https://preview.example/catalogo?categoria=literatura-ficcion'));
  const philosophyHtml = await philosophy.text();
  const literatureHtml = await literature.text();

  assert.match(philosophyHtml, /El Género en Disputa/);
  assert.match(literatureHtml, /El Género en Disputa/);
  assert.equal((literatureHtml.match(/El Género en Disputa/g) || []).length, 1); // una sola card
});

test('subcategoría válida filtra dentro de la categoría', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot&subcategoria=tarot-oraculos'));
  const html = await res.text();
  assert.match(html, /Tarot de los Ángeles/);
  assert.match(html, /<option value="tarot-oraculos" selected>/);
});

test('subcategoría inválida para la categoría elegida vuelve a "Todas" (no rompe, no excluye todo)', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot&subcategoria=no-existe'));
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.match(html, /Tarot de los Ángeles/);
  assert.match(html, /Tarot Egipcio/);
});

test('subcategoría sin categoría se ignora', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?subcategoria=tarot-oraculos'));
  const html = await res.text();
  // Sin categoria válida, cae en "sin filtro" -> índice completo.
  assert.match(html, /El Género en Disputa/);
});

test('categoría inválida vuelve a "Todos" (sin filtrar, sin error)', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=no-existe'));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /El Género en Disputa/);
  assert.match(html, /Tarot de los Ángeles/);
  assert.match(html, /Sin categoría conocida/);
});

test('búsqueda + categoría se combinan (AND, no OR)', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot&categoria=esoterismo-tarot'));
  const html = await res.text();
  assert.match(html, /Tarot de los Ángeles/);
  assert.match(html, /Tarot Egipcio/);
  assert.doesNotMatch(html, /El Género en Disputa/);
});

test('búsqueda + categoría + subcategoría se combinan', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot&categoria=esoterismo-tarot&subcategoria=tarot-oraculos'));
  const html = await res.text();
  assert.match(html, /Tarot de los Ángeles/);
});

test('búsqueda que no matchea la categoría elegida da cero resultados, no ignora la categoría', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=genero&categoria=esoterismo-tarot'));
  const html = await res.text();
  assert.doesNotMatch(html, /El Género en Disputa/);
  assert.match(html, /No encontramos resultados/);
});

test('el selector conserva q al elegir categoría (value del input persiste)', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot&categoria=esoterismo-tarot'));
  const html = await res.text();
  assert.match(html, /value="tarot"/);
  assert.match(html, /<option value="esoterismo-tarot" selected>/);
});

test('el selector conserva categoria y subcategoria al buscar', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot&subcategoria=tarot-oraculos'));
  const html = await res.text();
  assert.match(html, /<option value="esoterismo-tarot" selected>/);
  assert.match(html, /<option value="tarot-oraculos" selected>/);
});

test('"Limpiar filtros" aparece con categoría activa y conserva q', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot&categoria=esoterismo-tarot'));
  const html = await res.text();
  assert.match(html, /Limpiar filtros/);
  assert.match(html, /href="\/catalogo\?q=tarot"/);
});

test('"Limpiar filtros" no aparece sin categoría/subcategoría activa', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot'));
  const html = await res.text();
  assert.doesNotMatch(html, /Limpiar filtros/);
});

test('chips muestran los filtros activos claramente', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot&categoria=esoterismo-tarot&subcategoria=tarot-oraculos'));
  const html = await res.text();
  assert.match(html, /class="filter-chip"[^>]*>[^<]*tarot/i);
  assert.match(html, /Esoterismo y tarot/);
  assert.match(html, /Tarot y oráculos/);
});

test('catálogo sin ningún filtro muestra "Todos" seleccionado y todos los títulos incluidos', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo'));
  const html = await res.text();
  assert.match(html, /<option value=""\s*selected>Todos<\/option>/);
  assert.match(html, /El Género en Disputa/);
  assert.match(html, /Tarot de los Ángeles/);
  assert.match(html, /Sin categoría conocida/);
  assert.match(html, /Vinilo The Beatles/);
});

test('solo aparecen en el selector categorías con libros activos', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo'));
  const html = await res.text();
  assert.match(html, /Filosofía y ciencias sociales/);
  assert.match(html, /Esoterismo y tarot/);
  assert.doesNotMatch(html, /Cocina y gastronomía/);
});

test('objetos (otros-productos) quedan visibles en su categoría, no excluidos', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=otros-productos'));
  const html = await res.text();
  assert.match(html, /Vinilo The Beatles/);
});

// CF-CATEGORÍAS-2C/2D aprobado para producción (PR #52): el filtro de
// categoría ya no se limita a Preview.
test('en producción, el filtro de categoría también funciona', async () => {
  const res = await catalogRequest(context('https://www.amadolibros.com/catalogo?categoria=esoterismo-tarot', 'production'));
  const html = await res.text();
  assert.match(html, /<select/);
  assert.match(html, /Tarot de los Ángeles/);
  assert.doesNotMatch(html, /El Género en Disputa/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/www\.amadolibros\.com\/catalogo">/);
});

test('muestra cantidad de resultados', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot'));
  const html = await res.text();
  assert.match(html, /2 resultados\./);
});

// ── Orden de relevancia (CF-CATEGORÍAS-2C punto 5) ─────────────────────────

test('ISBN exacto aparece primero', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=9780415924993'));
  const html = await res.text();
  const firstCard = html.indexOf('<article class="rc-card');
  assert.ok(firstCard !== -1, 'no se renderizó ninguna card');
  assert.match(html.slice(firstCard, firstCard + 500), /El Género en Disputa/);
});

test('título exacto aparece primero que una coincidencia parcial', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot+de+los+angeles'));
  const html = await res.text();
  const idxExact = html.indexOf('Tarot de los Ángeles');
  const idxOther = html.indexOf('Tarot Egipcio');
  assert.ok(idxExact !== -1);
  assert.ok(idxOther === -1 || idxExact < idxOther, 'el título exacto debería aparecer antes');
});

test('autor exacto se encuentra y aparece en los resultados', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=judith+butler'));
  const html = await res.text();
  assert.match(html, /El Género en Disputa/);
});

test('normalización de tildes: buscar sin tilde encuentra título con tilde', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=angeles'));
  const html = await res.text();
  assert.match(html, /Tarot de los Ángeles/);
});

test('tolerancia liviana a errores de tipeo (distancia 1) cuando la búsqueda estricta no encuentra nada', async () => {
  // "angelas" en vez de "angeles" — un solo carácter de diferencia.
  const res = await catalogRequest(context('https://preview.example/catalogo?q=angelas'));
  const html = await res.text();
  assert.match(html, /Tarot de los Ángeles/);
});

test('sin duplicados: cada MLU aparece una sola vez en la grilla', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot'));
  const html = await res.text();
  const count = (html.match(/Tarot de los Ángeles/g) || []).length;
  assert.equal(count, 1);
});

test('regeneración reproducible: misma request da la misma respuesta', async () => {
  const res1 = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot'));
  const html1 = await res1.text();
  const res2 = await catalogRequest(context('https://preview.example/catalogo?categoria=esoterismo-tarot'));
  const html2 = await res2.text();
  assert.equal(html1, html2);
});

// ── CF-CATEGORÍAS-2D: pausadas visibles, tratamiento comercial, ranking ────

test('ausencia del fallback textual: "Todos" siempre renderiza cards, nunca la lista <ul> de texto', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo'));
  const html = await res.text();
  assert.match(html, /<article class="rc-card/);
  assert.match(html, /class="rc-img"/);
  assert.match(html, /class="rc-body"/);
  // La vieja rama de "sin filtro" renderizaba <ul><li><a> en dos columnas —
  // esa estructura no debe volver a aparecer.
  assert.doesNotMatch(html, /<ul>\s*<li>/);
});

test('pausadas visibles públicamente junto a las activas en "Todos"', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo'));
  const html = await res.text();
  assert.match(html, /Diccionario Inglés Avanzado/);
  assert.match(html, /El Género en Disputa/); // activa, sigue presente
});

test('"Todos" = universo público exacto (activas + pausadas, sin fantasmas)', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo'));
  const html = await res.text();
  const cardCount = (html.match(/<article class="rc-card/g) || []).length;
  assert.equal(cardCount, CATALOG.items.length + PAUSED_INDEX.items.length);
});

test('pausada muestra "Disponible por encargo" y CTA "Pedir este libro", nunca "pausado"/"paused"/needsReview', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=diccionario+ingles'));
  const html = await res.text();
  assert.match(html, /Disponible por encargo/);
  assert.match(html, /Pedir este libro/);
  assert.doesNotMatch(html, /Entrega en el día/);
  assert.doesNotMatch(html, /\bpaused\b/i);
  assert.doesNotMatch(html, /\bpausado\b/i);
  assert.doesNotMatch(html, /needsReview/);
  assert.doesNotMatch(html, /confidence/);
});

test('pausada no entra al checkout: sin "Ver ficha", CTA apunta a WhatsApp con mensaje autocompletado', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=diccionario+ingles'));
  const html = await res.text();
  const cardStart = html.indexOf('<article class="rc-card');
  const cardHtml = html.slice(cardStart, html.indexOf('</article>', cardStart) + '</article>'.length);
  assert.match(cardHtml, /Diccionario Inglés Avanzado/);
  assert.doesNotMatch(cardHtml, /Ver ficha/);
  assert.match(cardHtml, /wa\.me/);
  const waHrefMatch = cardHtml.match(/href="([^"]*wa\.me[^"]*)"/);
  assert.ok(waHrefMatch, 'no se encontró el link de WhatsApp');
  const decoded = decodeURIComponent(waHrefMatch[1]);
  assert.match(decoded, /Diccionario Inglés Avanzado/);
  assert.match(decoded, /Autor Encargo/);
  assert.match(decoded, /MLU6/);
});

test('a igual relevancia, la activa aparece antes que la pausada', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?categoria=filosofia-ciencias-sociales'));
  const html = await res.text();
  const idxActive = html.indexOf('Manual de Filosofía Estoica'); // MLU9, activa
  const idxPaused = html.indexOf('Ensayo de Filosofía Moderna'); // MLU10, pausada
  assert.ok(idxActive !== -1 && idxPaused !== -1);
  const activeCard = html.match(/<article class="rc-card">[\s\S]*?Manual de Filosofía Estoica[\s\S]*?<\/article>/)?.[0];
  assert.match(activeCard || '', /Entrega en el día/);
  assert.match(activeCard || '', /Montevideo/);
  assert.ok(idxActive < idxPaused, 'la activa debería listarse antes que la pausada en empate de relevancia');
});

test('una coincidencia exacta pausada supera a una coincidencia débil activa', async () => {
  const res = await catalogRequest(context('https://preview.example/catalogo?q=eva+luna'));
  const html = await res.text();
  const idxExactPaused = html.indexOf('>Eva Luna<'); // MLU7, título exacto, pausada
  const idxWeakActive = html.indexOf('Eva Luna Historias de Mujeres Varias'); // MLU8, activa, parcial
  assert.ok(idxExactPaused !== -1 && idxWeakActive !== -1);
  assert.ok(idxExactPaused < idxWeakActive, 'la coincidencia exacta (aunque pausada) debe ir primero');
});

// El manifest de pausadas de producción de este fixture está anulado
// (PRODUCTION_MANIFEST_URL -> current/previous null) — sin manifest válido,
// fetchPausedIndex devuelve null y no rompe /catalogo (mismo criterio que
// en Preview): no es que producción excluya pausadas por diseño, es que
// este fixture no simula un manifest real de producción.
test('en producción, un manifest de pausadas ausente/inválido no rompe /catalogo', async () => {
  const res = await catalogRequest(context('https://www.amadolibros.com/catalogo', 'production'));
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.doesNotMatch(html, /Diccionario Inglés Avanzado/);
  assert.match(html, /El Género en Disputa/);
});

test('selector de categorías: alfabético, sin «Otros libros», comodines al final y sin vacías', async () => {
  const { sortCategoriesForSelect } = await import('../catalogo.js');
  const sorted = sortCategoriesForSelect([
    { id: 'otros-libros', name: 'Otros libros', count: 9 },
    { id: 'psicologia', name: 'Psicología', count: 3 },
    { id: 'otros-productos', name: 'Otros productos', count: 2 },
    { id: 'arte-diseno-fotografia', name: 'Arte, diseño y fotografía', count: 1 },
    { id: 'derecho', name: 'Derecho', count: 0 },
    { id: 'educacion', name: 'Educación', count: 4 },
  ]);
  assert.deepEqual(sorted.map(c => c.id), ['arte-diseno-fotografia', 'educacion', 'psicologia', 'otros-productos']);
  const withSelected = sortCategoriesForSelect([
    { id: 'otros-libros', name: 'Otros libros', count: 9 },
    { id: 'psicologia', name: 'Psicología', count: 3 },
  ], 'otros-libros');
  assert.deepEqual(withSelected.map(c => c.id), ['psicologia', 'otros-libros']);
});

test('catálogo: encabezado de marca y temas a la vista en vez de «← Amado Libros»', async () => {
  const { topicNavHtml } = await import('../catalogo.js');
  const { siteHeaderHtml } = await import('../_shared/site-header.js');
  const header = siteHeaderHtml({ current: 'libros', showSearch: false });
  assert.match(header, /href="\/temas">Temas</);
  assert.match(header, /href="\/catalogo" aria-current="page">Libros</);
  assert.match(header, /href="\/carrito"/);
  assert.doesNotMatch(header, /class="header-search"/);
  const cats = [
    { id: 'historia', name: 'Historia', count: 5, subcategories: [{ id: 'historia-mundial', name: 'Historia mundial', count: 2 }, { id: 'vacia', name: 'Vacía', count: 0 }] },
    { id: 'psicologia', name: 'Psicología', count: 9, subcategories: [] },
    { id: 'otros-libros', name: 'Otros libros', count: 50, subcategories: [] },
    { id: 'derecho', name: 'Derecho', count: 0, subcategories: [] },
  ];
  const index = topicNavHtml({ categories: cats, disponibilidad: 'encargo' });
  assert.match(index, /Explorá por tema/);
  assert.ok(index.indexOf('Psicología') < index.indexOf('Historia'), 'los temas más grandes primero');
  assert.match(index, /href="\/catalogo\?categoria=historia&amp;disponibilidad=encargo"/);
  assert.doesNotMatch(index, /Otros libros|Derecho/);
  assert.match(index, /href="#cat-select">Todos los temas/);
  const inside = topicNavHtml({ categories: cats, categoria: 'historia', subcategoria: 'historia-mundial' });
  assert.match(inside, /← Todos los temas/);
  assert.match(inside, /class="topic-chip is-current" href="\/catalogo\?categoria=historia&amp;subcategoria=historia-mundial" aria-current="page">Historia mundial/);
  assert.doesNotMatch(inside, /Vacía/);
});

test('orden por precio: menor a mayor y mayor a menor, noindex y selector visible', async () => {
  const asc = await (await catalogRequest(context('https://example.com/catalogo?orden=precio-asc', 'production'))).text();
  const titlesAsc = ['Sin categoría conocida', 'Eva Luna Historias De Mujeres Varias', 'Manual De Filosofía Estoica', 'Vinilo The Beatles Abbey Road']
    .map(t => asc.indexOf(t));
  assert.ok(titlesAsc.every(i => i > -1), 'deben aparecer los títulos');
  assert.deepEqual([...titlesAsc].sort((a, b) => a - b), titlesAsc, 'precios 500 < 600 < 650 < 700');
  assert.match(asc, /<meta name="robots" content="noindex, follow">/);
  assert.match(asc, /<select id="sort-select" name="orden"[^>]*>[\s\S]*value="precio-asc" selected/);
  const desc = await (await catalogRequest(context('https://example.com/catalogo?orden=precio-desc', 'production'))).text();
  assert.ok(desc.indexOf('El Género En Disputa') < desc.indexOf('Tarot De Los Ángeles'), '1000 antes que 900');
  const bogus = await (await catalogRequest(context('https://example.com/catalogo?orden=cualquiera', 'production'))).text();
  assert.match(bogus, /<meta name="robots" content="index, follow">/);
});

test('tapas primero: sin imagen o con imagen horizontal quedan después', async () => {
  const { coverTier } = await import('../catalogo.js');
  const flagged = new Set(['MLU2']);
  assert.equal(coverTier({ id: 'MLU1', thumbnail: 'x.jpg' }, flagged), 0);
  assert.equal(coverTier({ id: 'MLU2', thumbnail: 'x.jpg' }, flagged), 1);
  assert.equal(coverTier({ id: 'MLU3', thumbnail: '', pictures: [] }, flagged), 2);
});

// INFORME-ANALITICO: la búsqueda sin resultados queda anotada para el informe
// semanal; con filtros, con resultados o desde un robot, no.
function searchMissContext(url, { userAgent = 'Mozilla/5.0 (iPhone) Safari/604.1' } = {}) {
  const writes = [];
  const pending = [];
  const db = { prepare: sql => ({ bind: (...params) => ({ run: async () => { writes.push({ sql, params }); } }) }) };
  return {
    writes,
    pending,
    ctx: {
      request: new Request(url, { headers: { 'user-agent': userAgent } }),
      params: {},
      env: { APP_ENV: 'preview', ORDERS_DB: db },
      waitUntil(promise) { pending.push(promise); },
    },
  };
}

test('una búsqueda sin resultados se anota normalizada; con resultados, filtro o robot no', async () => {
  const miss = searchMissContext('https://amadolibros.com/catalogo?q=Zzxqv%20Inexistente');
  const response = await catalogRequest(miss.ctx);
  assert.match(await response.text(), /En stock no tenemos &ldquo;/);
  await Promise.all(miss.pending);
  const writes = miss.writes.filter(w => w.sql.includes('search_misses'));
  assert.equal(writes.length, 1);
  assert.equal(writes[0].params[1], 'zzxqv inexistente');

  const hit = searchMissContext('https://amadolibros.com/catalogo?q=eva%20luna');
  await catalogRequest(hit.ctx);
  await Promise.all(hit.pending);
  assert.equal(hit.writes.filter(w => w.sql.includes('search_misses')).length, 0);

  const filtrada = searchMissContext('https://amadolibros.com/catalogo?q=Zzxqv&categoria=literatura-ficcion');
  await catalogRequest(filtrada.ctx);
  await Promise.all(filtrada.pending);
  assert.equal(filtrada.writes.filter(w => w.sql.includes('search_misses')).length, 0);

  const robot = searchMissContext('https://amadolibros.com/catalogo?q=Zzxqv', { userAgent: 'Googlebot/2.1' });
  await catalogRequest(robot.ctx);
  await Promise.all(robot.pending);
  assert.equal(robot.writes.filter(w => w.sql.includes('search_misses')).length, 0);
});

test('topic, subtopic and availability links retain query and sort, resetting pagination', async () => {
  for (const suffix of ['', '&categoria=esoterismo-tarot', '&categoria=esoterismo-tarot&subcategoria=tarot-oraculos']) {
    const res = await catalogRequest(context('https://preview.example/catalogo?q=tarot&orden=precio-asc&disponibilidad=disponibles' + suffix));
    const html = await res.text();
    const navs = html.match(/<nav class="(?:topic-nav|availability-tabs)"[\s\S]*?<\/nav>/g) || [];
    assert.equal(navs.length, 2);
    for (const href of navs.join('').matchAll(/href="([^"]+)"/g)) {
      if (href[1].startsWith('#')) continue;
      const url = new URL(href[1].replaceAll('&amp;', '&'), 'https://preview.example');
      assert.equal(url.searchParams.get('q'), 'tarot');
      assert.equal(url.searchParams.get('orden'), 'precio-asc');
      assert.equal(url.searchParams.has('page'), false);
    }
  }
});

test('los libros directos de proveedor aparecen en Todos, en su tema y en la búsqueda, con los contadores correctos', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { ESQUEMA_DIRECTOS, textoBusca } = await import('../_shared/libros-directos.js');
  const db = new DatabaseSync(':memory:');
  for (const s of ESQUEMA_DIRECTOS) db.exec(s);
  const ahora = Date.now();
  for (let n = 0; n < 60; n++) {
    const isbn = `978${String(n).padStart(10, '0')}`, t = `Crónica marina ${n}`;
    db.prepare('INSERT INTO web_directo VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(`LIB${isbn}`, isbn, t, 'Ana Mar', 'ana mar', textoBusca(t, 'Ana Mar'), 'literatura-ficcion', null, 2000 + n, 18, '{}', 0, ahora, ahora);
  }
  const con = url => ({ ...context(url), env: { APP_ENV: 'preview', ORDERS_DB: { prepare: s => ({ bind: (...p) => ({ all: async () => ({ results: db.prepare(s).all(...p) }), first: async () => db.prepare(s).get(...p) ?? null }) }) } } });
  const pedir = async q => { const r = await catalogRequest(con(`https://preview.example/catalogo${q}`)); return { status: r.status, html: await r.text() }; };
  const antes = await (await catalogRequest(context('https://preview.example/catalogo'))).text();
  const cuenta = (html, etiqueta) => Number(new RegExp(`${etiqueta} <span>(\\d+)</span>`).exec(html)[1]);
  const todos = await pedir('');
  assert.equal(cuenta(todos.html, 'Todos'), cuenta(antes, 'Todos') + 60);
  assert.equal(cuenta(todos.html, 'Disponibles ahora'), cuenta(antes, 'Disponibles ahora'));
  assert.match(todos.html, /Literatura y ficción \(62\)/);
  const p2 = await pedir('?page=2');
  assert.equal(p2.status, 200); assert.match(p2.html, /Crónica marina/); assert.match(p2.html, /name="robots" content="noindex, follow"/);
  assert.equal((await pedir('?page=3')).status, 404);
  const tema = await pedir('?categoria=literatura-ficcion&page=2');
  assert.match(tema.html, /Crónica marina 59/);
  const busca = await pedir('?q=cronica%20mar%2059');
  assert.match(busca.html, /Crónica marina 59/); assert.match(busca.html, /2\.059/); assert.match(busca.html, /Literatura y ficción \(62\)/);
  assert.doesNotMatch((await pedir('?disponibilidad=disponibles')).html, /Crónica marina/);
  assert.match((await pedir('?categoria=esoterismo-tarot')).html, /Tarot/); assert.doesNotMatch((await pedir('?categoria=esoterismo-tarot')).html, /Crónica marina/);
});
