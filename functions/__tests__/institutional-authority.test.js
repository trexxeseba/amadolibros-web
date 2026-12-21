import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { FOOTER_LINKS } from '../_shared/brand.js';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';

import { STORE_FACTS } from '../../shared/store-facts.js';

const root = (rel) => fileURLToPath(new URL('../../' + rel, import.meta.url));
const read = (rel) => readFileSync(root(rel), 'utf8');
const page = read('astro-front/src/pages/quienes-somos.astro');

test('la página institucional publica identidad, método y responsable visibles', () => {
  assert.match(page, /librería online uruguaya, familiar y atendida por sus dueños/i);
  assert.match(page, /Cómo verificamos un libro/);
  assert.match(page, /ISBN/);
  assert.match(page, /<strong>Sebastián<\/strong> es librero y dueño de Amado Libros/);
  assert.match(page, /21 de diciembre de 2026/);
  assert.match(page, /impresión a pedido/i);
  assert.match(page, /Unibind/);
  assert.match(page, /descatalogados de libre circulación/);
});

test('la identidad estructurada conecta OnlineStore, WebSite y AboutPage', () => {
  assert.match(page, /'@type': 'OnlineStore'/);
  assert.match(page, /'@type': 'WebSite'/);
  assert.match(page, /'@type': 'AboutPage'/);
  assert.match(page, /reviewedBy/);
  // Dirección y perfiles salen de shared/store-facts.js, igual en todo el sitio.
  assert.match(page, /\.\.\.STORE_FACTS/);
  assert.equal(STORE_FACTS.address.addressLocality, 'Ciudad Vieja, Montevideo');
  assert.ok(STORE_FACTS.sameAs.includes('https://www.mercadolibre.com.uy/tienda/amado-libros-libreria-en-linea'));
  assert.ok(STORE_FACTS.sameAs.includes('https://www.instagram.com/amadolibros.uy/'));
});

test('la página es descubrible desde el footer global y el sitemap', () => {
  assert.ok(FOOTER_LINKS.some(link => link.href === '/quienes-somos/'));
  assert.ok(STATIC_SITEMAP_PAGES.includes('https://www.amadolibros.com/quienes-somos/'));
});
