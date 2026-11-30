// HEADER-FICHA-1: identidad y búsqueda consistentes en la ficha individual.
import test from 'node:test';
import { siteHeaderHtml as headerForBarTest, SITE_ANNOUNCEMENT } from '../_shared/site-header.js';
import { readFileSync as readForBarTest } from 'node:fs';
import assert from 'node:assert/strict';
import { renderPage } from '../libro/[[path]].js';

function render() {
    return renderPage({
        id: 'MLU1', title: 'Un Libro De Prueba', author: 'Autor De Prueba',
        price: 1200, status: 'active', available_quantity: 3,
        condition: 'new', isbn: '9788499809991', publisher: null,
        pages: null, dimensions: null,
        thumbnail: 'https://http2.mlstatic.com/D_1-I.jpg', pictures: [],
        permalink: 'https://articulo.mercadolibre.com.uy/MLU-1-un-libro',
    }, 'un-libro-de-prueba', false, '');
}

test('1. La ficha muestra el logo gráfico real y la marca enlaza al inicio', () => {
    const html = render();
    assert.match(html, /<a href="\/" class="brand-link"[^>]*>/);
    // GLOBAL-SHELL-1: el logo pasa del .png inexistente (devolvia text/html)
    // al .webp real. El <a> que lo envuelve tiene aria-label y el texto
    // visible "Amado Libros", asi que la imagen va con alt="" para que no se
    // lea dos veces (Lighthouse/axe: image-redundant-alt).
    assert.match(html, /<a href="\/" class="brand-link" aria-label="Amado Libros[^"]*">/);
    assert.match(html, /<img src="\/images\/logo-amado-120\.webp" alt="" class="brand-logo"[^>]*fetchpriority="high">/);
    assert.doesNotMatch(html, /logo-amado\.png/);
    assert.match(html, /<span class="brand-name">Amado Libros<\/span>/);
    assert.doesNotMatch(html, />📚 Amado Libros<\/a>/);
});

test('2. El buscador de la ficha envía la consulta al catálogo', () => {
    const html = render();
    assert.match(html, /<form class="header-search" action="\/catalogo" method="get" role="search">/);
    assert.match(html, /<input type="search" name="q"/);
    assert.match(html, /placeholder="Buscar por título, autor, temática o ISBN"/);
    assert.match(html, /<button type="submit" aria-label="Buscar libros">Buscar<\/button>/);
});

test('3. Header conserva el carrito y el orden comercial marca → búsqueda → carrito', () => {
    const html = render();
    const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0] || '';
    const brand = header.indexOf('class="brand-link"');
    const search = header.indexOf('class="header-search"');
    const cart = header.indexOf('id="ssr-cart-link"');
    assert.ok(brand > -1 && search > -1 && cart > -1);
    assert.ok(brand < search && search < cart);
});

test('4. En mobile el buscador ocupa una segunda fila completa sin ocultarse', () => {
    const html = render();
    assert.match(html, /@media\(max-width:760px\)\{[\s\S]*?\.site-header \.header-inner\{grid-template-columns:minmax\(0,1fr\) auto;/);
    assert.match(html, /\.site-header \.header-search\{grid-column:1\/-1;grid-row:2;height:42px\}/);
    // El carrito queda en la primera fila, junto al logo, y no ocupa una fila propia.
    assert.match(html, /\.site-header \.ssr-cart-link\{grid-column:2;grid-row:1;justify-self:end\}/);
    assert.doesNotMatch(html, /@media\(max-width:760px\)[\s\S]*?\.header-search\{[^}]*display:none/);
});

test('5. El header queda disponible al hacer scroll en la ficha', () => {
    const html = render();
    assert.match(html, /\.site-header\{position:sticky;top:0;z-index:50;/);
});

test('6. La ficha usa el encabezado único de la tienda con Libros, Temas, Pedir un libro y Nosotros', () => {
    const html = render();
    const header = html.match(/<header class="site-header">[\s\S]*?<\/header>/)?.[0] || '';
    for (const [label, href] of [['Libros', '/catalogo'], ['Temas', '/temas'], ['Nosotros', '/quienes-somos/']]) {
        assert.match(header, new RegExp(`href="${href.replace(/[/?]/g, '\\$&')}"[^>]*>${label}<`));
    }
    assert.match(header, /Pedir un libro/);
});

test('el encabezado SSR lleva la misma barra superior que el encabezado Astro', () => {
    const header = headerForBarTest();
    assert.match(header, /<aside class="announcement-bar" aria-label="Beneficio de envío"><span>Envío gratis desde \$1\.500<\/span><\/aside>/);
    const astroBar = readForBarTest(new URL('../../astro-front/src/components/AnnouncementBar.astro', import.meta.url), 'utf8');
    assert.ok(astroBar.includes(`<span>${SITE_ANNOUNCEMENT}</span>`), 'el texto debe coincidir con AnnouncementBar.astro');
});

test('el encabezado Astro ofrece el mismo campo de búsqueda que el SSR', () => {
    const astroHeader = readForBarTest(new URL('../../astro-front/src/components/Header.astro', import.meta.url), 'utf8');
    assert.match(astroHeader, /<form class="header-search" action="\/catalogo" method="get" role="search">/);
    assert.match(headerForBarTest(), /<form class="header-search" action="\/catalogo" method="get" role="search">/);
});
