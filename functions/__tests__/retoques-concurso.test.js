// Retoques de la revisión previa al concurso (2/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { presentBookTitle, tidyOpeningMarks } from '../../shared/book-title-presentation.js';
import { SITE_HEADER_STYLES } from '../_shared/site-header.js';
import { faviconHeadHtml } from '../_shared/brand.js';
import { onRequest } from '../especialidades/[[path]].js';
import { SEO_SPECIALTIES, specialtyPath } from '../_shared/seo-specialties.js';
import { CATALOG_URL } from '../_shared/catalog.js';

test('títulos: la letra que sigue a "¿" o "¡" va en mayúscula y los signos quedan pegados', () => {
    assert.equal(presentBookTitle('¿qué Hace un Psicoanalista?'), '¿Qué Hace un Psicoanalista?');
    assert.equal(presentBookTitle('¿tener o Ser?'), '¿Tener o Ser?');
    assert.equal(tidyOpeningMarks('¡toc, Toc! ¿hay Alguién Ahí?'), '¡Toc, Toc! ¿Hay Alguién Ahí?');
    assert.equal(tidyOpeningMarks('¿ A Quién Mata el Asesino ?'), '¿A Quién Mata el Asesino?');
});

test('títulos: los que ya están bien no cambian', () => {
    for (const title of ['¿Quién Mató a John Lennon?', 'El Libro Rojo', 'Qué Es la Filosofía?', 'Hola! Mundo', 'C++ para Todos']) {
        assert.equal(tidyOpeningMarks(title), title);
    }
});

test('menú: la pestaña activa y destacada usa el color claro (contraste sobre fondo oscuro)', () => {
    const active = SITE_HEADER_STYLES.indexOf('.site-nav-link.is-highlight[aria-current="page"]{color:#fff8f0}');
    assert.ok(active > SITE_HEADER_STYLES.indexOf('.site-nav-link.is-highlight{color:#b4442a}'));
});

test('head común: define el color de la barra del navegador', () => {
    assert.match(faviconHeadHtml(), /<meta name="theme-color" content="#1b1714">/);
});

test('especialidades: usan el encabezado común del sitio, con menú, buscador y carrito', async () => {
    const previousCaches = globalThis.caches;
    globalThis.caches = { default: {
        async match(request) {
            if (request.url !== CATALOG_URL) return null;
            return Response.json({ items: [{ id: 'MLU1', title: 'Manual de medicina clínica', author: 'Autora Médica', price: 2100, available_quantity: 1, status: 'active', thumbnail: 'https://img.example/1.jpg' }] });
        },
        async put() {},
    } };
    let html;
    try {
        const id = SEO_SPECIALTIES[0].id;
        const response = await onRequest({
            request: new Request(`https://www.amadolibros.com${specialtyPath(id)}`),
            params: { path: [id] }, env: { APP_ENV: 'production' }, data: {}, waitUntil() {},
        });
        assert.equal(response.status, 200);
        html = await response.text();
    } finally { globalThis.caches = previousCaches; }
    assert.match(html, /<header class="site-header">/);
    assert.doesNotMatch(html, /<header class="head">/);
    assert.match(html, /class="site-nav-link[^"]*" href="\/temas" aria-current="page"/);
    assert.equal((html.match(/<header/g) || []).length, 1);
});
