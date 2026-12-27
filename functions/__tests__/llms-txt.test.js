import test from 'node:test';
import assert from 'node:assert/strict';
import { llmsTxt, onRequest } from '../llms.txt.js';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';
import { SEO_SPECIALTIES, specialtyPath } from '../_shared/seo-specialties.js';
import { SEO_AUTHORS } from '../_shared/seo-authors.js';
import { TEMAS_ENCARGO, temaEncargoPath } from '../_shared/encargo-temas.js';
import { CONTACT } from '../_shared/brand.js';

test('llms.txt responde texto plano con el formato de llmstxt.org', async () => {
    const response = await onRequest({ env: {}, data: {} });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/plain; charset=utf-8/);
    const body = await response.text();
    assert.match(body, /^# Amado Libros\n\n> /);
    assert.ok(body.includes('\n## Comprar y buscar\n'));
    assert.doesNotMatch(body, /<[a-z]/i);
});

test('cada enlace de llms.txt es una página del sitemap', () => {
    const known = new Set([...STATIC_SITEMAP_PAGES, 'https://www.amadolibros.com/sitemap.xml',
        // Los temas por encargo van en sitemap-categories.xml, solo cuando tienen libros (encargo-temas.test.js).
        ...[...TEMAS_ENCARGO.keys()].map(t => `https://www.amadolibros.com${temaEncargoPath(t)}`)]);
    const links = [...llmsTxt().matchAll(/\]\((https:[^)]+)\)/g)].map(match => match[1]);
    assert.ok(links.length >= 20);
    for (const href of links) assert.ok(known.has(href), `${href} no está en el sitemap`);
});

test('llms.txt lista todas las especialidades y autores, y el contacto oficial', () => {
    const body = llmsTxt();
    for (const item of SEO_SPECIALTIES) assert.ok(body.includes(specialtyPath(item.id)));
    for (const author of SEO_AUTHORS) assert.ok(body.includes(author.path));
    assert.ok(body.includes(CONTACT.whatsappDisplay));
    assert.equal(CONTACT.whatsappDisplay, '099 841 325');
});

test('llms.txt no trae precios ni palabras vedadas en el copy', () => {
    // El monto del envío gratis es una condición de la tienda, no el precio
    // de un libro: es el único importe que puede figurar.
    const body = llmsTxt().replace('Envío gratis desde $1.500', '');
    assert.doesNotMatch(body, /\$\s?\d/);
    assert.doesNotMatch(body, /únicamente|\bs[oó]lo\b/i);
});
