import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = relative => readFileSync(path.join(ROOT, relative), 'utf8');

const homeAstro = read('astro-front/src/pages/index.astro');
const avisoAstro = read('astro-front/src/components/HomeAviso.astro');
const headerAstro = read('astro-front/src/components/HomeHeader.astro');
const buscadorAstro = read('astro-front/src/components/HomeBuscador.astro');
const topicsAstro = read('astro-front/src/components/HomeV2Topics.astro');
const shelfAstro = read('astro-front/src/components/HomeV2Shelf.astro');
const ideasAstro = read('astro-front/src/components/HomeV2Ideas.astro');
const catalogSearchOverlayAstro = read('astro-front/src/components/CatalogSearchOverlay.astro');

// Marcado sin el frontmatter, el bloque <style> ni los <script>: lo que se ve.
const markup = source => source
  .replace(/^---[\s\S]*?\n---/, '')
  .replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<script[\s\S]*?<\/script>/g, '');

test('la portada va en este orden: aviso, encabezado, buscador y recién después el resto', () => {
  const order = [
    '<HomeAviso />', '<HomeHeader />', '<HomeBuscador />', '<HomeV2Shelf />',
    '<GoogleReviews />', '<HomeV2Liquidacion />', '<HomeV2Authors />',
    '<HomeV2Topics />', '<HomeV2Ideas />', '<Footer />',
  ].map(tag => homeAstro.indexOf(tag));
  assert.ok(order.every(position => position >= 0), 'falta algún bloque de la portada');
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.match(homeAstro, /canonical="https:\/\/www\.amadolibros\.com\/"/);
  assert.match(homeAstro, /jsonLd=\{jsonLd\}/);
  assert.doesNotMatch(homeAstro, /indexable=\{false\}|analytics=\{false\}/);
});

test('arriba de todo hay un solo aviso, sin las tres franjas de antes', () => {
  for (const viejo of ['HomeV2Header', 'HomeV2Hero', 'HomeNavidad', 'amadoFamilyHtml', 'v2-topline']) {
    assert.doesNotMatch(homeAstro, new RegExp(viejo), viejo);
  }
  const aviso = markup(avisoAstro);
  assert.equal((aviso.match(/<aside/g) || []).length, 1);
  assert.match(aviso, /STORE_COPY\.freeShipping/);
  assert.match(aviso, /entrega en el día/);
  // Amado Vintage queda como enlace de texto, no como botón de marca.
  assert.match(aviso, /href=\{vintage\.href\}>Visitá Amado Vintage</);
  assert.doesNotMatch(avisoAstro, /amado-family-cats|AMADO_FAMILY_CATS/);
});

test('el encabezado tiene el logo, WhatsApp y el carrito, y nada más', () => {
  const header = markup(headerAstro);
  assert.match(header, /<a class="hs-brand" href="\/"/);
  assert.match(header, /<span>WhatsApp<\/span>/);
  assert.match(header, /<CartIcon label="Carrito" \/>/);
  assert.doesNotMatch(header, /<nav|<button|<form|amado:openCatalogSearch/);
  assert.equal((header.match(/<a\s/g) || []).length, 2, 'dos enlaces: la marca y WhatsApp (el carrito es CartIcon)');
});

test('el buscador es el protagonista: campo grande, rótulo visible y botón con la palabra Buscar', () => {
  const hero = markup(buscadorAstro);
  assert.match(hero, /<form class="hs-search" action="\/catalogo" method="get" role="search">/);
  assert.match(hero, /<label for="hs-search-input">¿Qué libro estás buscando\?<\/label>/);
  assert.match(hero, /id="hs-search-input"\s+name="q"\s+type="search"\s+placeholder="Escribí el título, autor o tema"/);
  assert.match(hero, /<button type="submit">[\s\S]*?Buscar\s*<\/button>/);
  assert.doesNotMatch(buscadorAstro, /sr-only/, 'el rótulo del buscador se ve, no queda oculto');
  // Medidas mínimas: 56 px de alto y 20 px de letra, también en el celular.
  const input = buscadorAstro.match(/\.hs-search input \{[^}]+\}/)[0];
  assert.ok(Number(input.match(/height: (\d+)px/)[1]) >= 56);
  assert.match(input, /font: 500 1\.25rem/);
  const button = buscadorAstro.match(/\.hs-search button \{[^}]+\}/)[0];
  assert.ok(Number(button.match(/height: (\d+)px/)[1]) >= 56);
  assert.match(button, /background: var\(--action\)/);
  // Mismo formulario de siempre: el autocompletado engancha por action y name.
  assert.match(read('astro-front/public/search-autocomplete.js'), /form\[action="\/catalogo"\] input\[name="q"\]/);
});

test('debajo del buscador hay una sola ayuda, con WhatsApp para pedirlo por encargo', () => {
  const hero = markup(buscadorAstro);
  assert.match(hero, /¿No lo encontrás\? Te lo conseguimos por encargo\./);
  assert.match(hero, /<a href=\{WA_ENCARGO\} target="_blank" rel="noopener noreferrer">[\s\S]*?Pedirlo por WhatsApp/);
  assert.match(buscadorAstro, /whatsappHref\(buildWhatsAppMessage\(/);
  assert.match(hero, /Libros difíciles de encontrar\./);
  assert.match(hero, /Los conseguimos\./);
  assert.doesNotMatch(hero, /únicamente|sólo|búsqueda humana/i);
});

test('el menú tiene seis accesos en un solo estilo y el resto queda en «Más»', () => {
  const hero = markup(buscadorAstro);
  const start = hero.indexOf('<nav class="hs-menu"');
  const nav = hero.slice(start, hero.indexOf('</nav>', start));
  const main = nav.slice(0, nav.indexOf('<details'));
  assert.deepEqual(
    [...main.matchAll(/<a href="[^"]+">([^<]+)<\/a>/g)].map(match => match[1]),
    ['Libros', 'Temas', 'Autores', 'Regalos', 'Pedir un libro', 'Nosotros'],
  );
  for (const label of ['Oráculos', 'Liquidación', 'Club Amado', 'Recomendados', 'Ideas', 'Amado Vintage']) {
    assert.match(nav.slice(nav.indexOf('<details')), new RegExp(`>${label}<`), label);
  }
  // Un solo estilo: ningún enlace del menú lleva una clase que lo destaque.
  assert.doesNotMatch(nav, /<a class=/);
  assert.doesNotMatch(buscadorAstro, /text-transform: uppercase/);
});

test('la primera pantalla no tiene animaciones, carruseles ni ventanas emergentes', () => {
  for (const source of [avisoAstro, headerAstro, buscadorAstro]) {
    assert.doesNotMatch(source, /@keyframes|animation:|autoplay|<dialog|showModal|setInterval/);
  }
  // Lo que queda a la vista del estante tampoco se mueve en la portada.
  assert.match(homeAstro, /#inicio \.v2-book \{ animation: none; \}/);
  assert.match(homeAstro, /<main id="inicio"/);
});

test('paleta sobria: un solo acento y zonas táctiles de 48 px o más', () => {
  const styles = [avisoAstro, headerAstro, buscadorAstro].join('\n');
  // Ni el naranja saturado, ni el verde de la franja de Navidad, ni los resplandores del hero.
  assert.doesNotMatch(styles, /#ef6844|#ff7651|#1f3a2c|#8959c7|#171310|#ffe1cd/i);
  for (const rule of [
    headerAstro.match(/\.hs-wa,\s*\.hs-header :global\(\.cart-icon-btn\) \{[^}]+\}/)[0],
    buscadorAstro.match(/\.hs-help a \{[^}]+\}/)[0],
    buscadorAstro.match(/\.hs-menu a,\s*\.hs-menu summary \{[^}]+\}/)[0],
  ]) {
    assert.ok(Number(rule.match(/min-height: (\d+)px/)[1]) >= 48, rule.slice(0, 40));
  }
  for (const source of [avisoAstro, headerAstro, buscadorAstro]) assert.match(source, /:focus-visible/);
});

test('el recorrido posterior combina temas, tapas grandes, contenido y confianza', () => {
  assert.match(topicsAstro, /Todo empieza por una curiosidad\./);
  assert.match(topicsAstro, /Literatura y ficción/);
  assert.match(topicsAstro, /Desarrollo personal/);
  assert.match(topicsAstro, /href="\/pedir-libro\/\?tipo=exacto">Pedir una búsqueda/);
  assert.match(topicsAstro, /href="\/temas">Ver todos los temas/);
  assert.match(shelfAstro, /Libros disponibles para comprar\./);
  assert.match(shelfAstro, /responsiveBookCover/);
  assert.match(ideasAstro, /Amado Lee/);
  assert.match(ideasAstro, /Tu búsqueda nos importa\./);
  assert.match(ideasAstro, /No es una respuesta automática/);
});

test('la portada no lleva buscadores en ventana: el suyo está a la vista', () => {
  assert.doesNotMatch(homeAstro, /SearchOverlay/);
});

test('el buscador global del resto del sitio sigue siendo modal', () => {
  assert.match(catalogSearchOverlayAstro, /overlay\.showModal\(\)/);
  assert.match(catalogSearchOverlayAstro, /returnFocus\.focus\(\)/);
  assert.match(catalogSearchOverlayAstro, /¿Qué libro estás buscando\?/);
  assert.match(catalogSearchOverlayAstro, /max-width: 820px/);
});
