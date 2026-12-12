// Revisión de plataforma previa al concurso (3/12/2026): la ficha de un ID
// que no está en el catálogo armaba <title> y <h1> con el texto de la
// dirección, así que cualquiera podía publicar un enlace del sitio con el
// encabezado que quisiera.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fichaRetiradaHtml, fichaRetiradaResponse } from '../_shared/ficha-retirada.js';

const SLUG = 'llame-ya-al-099-000-000-oferta-falsa';

test('un ID que no está en el catálogo no arma título ni encabezado con el texto de la dirección', () => {
    const html = fichaRetiradaHtml({ slug: SLUG, parecidos: [] });
    assert.match(html, /<title>Libro no disponible — Amado Libros<\/title>/);
    assert.match(html, /<h1>Este libro ya no está en el catálogo<\/h1>/);
    assert.doesNotMatch(html, /<title>[^<]*oferta falsa/i);
    assert.doesNotMatch(html, /<h1>[^<]*oferta falsa/i);
});

test('el texto de la dirección sigue sirviendo para buscar y encargar', () => {
    const html = fichaRetiradaHtml({ slug: SLUG, parecidos: [] });
    assert.match(html, /\/pedir-libro\?tipo=agotado&amp;q=Llame%20ya/);
    assert.match(html, /\/catalogo\?q=Llame%20ya/);
});

test('sigue respondiendo 404 y noindex', async () => {
    const response = fichaRetiradaResponse({ slug: SLUG, parecidos: [] });
    assert.equal(response.status, 404);
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
});
