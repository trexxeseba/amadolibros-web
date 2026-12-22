import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';
import { SITE_HEADER_NAV } from '../_shared/site-header.js';
import { consulta } from '../../astro-front/src/lib/oraculos/consulta.js';
import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';

const read = path => readFileSync('astro-front/src/' + path, 'utf8');
const catalogo = JSON.parse(read('lib/oraculos/catalogo.json'));

test('Oráculos tiene una ruta canónica y accesos en los menús', () => {
  const url = 'https://www.amadolibros.com/oraculos/';
  assert.ok(STATIC_SITEMAP_PAGES.includes(url));
  assert.ok(SITE_HEADER_NAV.some(link => link.href === '/oraculos/' && link.label === 'Oráculos'));
  assert.equal(read('components/HomeV2Header.astro').split('href="/oraculos/">Oráculos').length, 3);
  assert.equal(read('components/HomeBuscador.astro').split('href="/oraculos/">Oráculos').length, 2);
  assert.ok(read('components/Header.astro').includes("href: '/oraculos/'"));
  const page = read('pages/oraculos.astro');
  assert.ok(page.includes('canonical="' + url + '"'));
  assert.ok(page.includes('Llegada estimada en 17 días'));
});

test('Oráculos usa fichas sin precios y fotos locales del mismo ISBN', () => {
  assert.ok(catalogo.length > 0);
  assert.equal(new Set(catalogo.map(item => item.isbn)).size, catalogo.length);
  for (const [index, item] of catalogo.entries()) {
    assert.equal(item.i, index);
    assert.match(item.isbn, /^97[89]\d{10}$/);
    assert.ok(item.t && item.desc && item.pics.length);
    assert.equal(item.pics[0][0], item.isbn + '.webp');
    for (const [file, caption] of item.pics) {
      assert.ok(caption);
      assert.match(file, new RegExp('^' + item.isbn + '(-[0-9]+)?[.]webp$'));
      assert.ok(statSync('astro-front/public/oraculos/imagenes/' + file).size > 0);
    }
    assert.doesNotMatch(JSON.stringify(item), /precio|price|costo|\$|[<>]/i);
  }
});

test('Cada consulta de WhatsApp incluye los títulos y los ISBN correctos', () => {
  for (const items of [...catalogo.map(item => [item]), catalogo.slice(0, 10)]) {
    const url = new URL(consulta(items));
    assert.equal(url.origin, 'https://wa.me');
    assert.equal(url.pathname, '/' + WHATSAPP_NUMBER);
    const texto = url.searchParams.get('text');
    for (const item of items) {
      assert.ok(texto.includes(item.t));
      assert.ok(texto.includes(item.isbn));
    }
  }
});
