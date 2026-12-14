// "Te lo traemos": páginas por autor con ejemplares para traer por encargo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TRAEMOS_AUTHORS, traemosAuthor, renderTraemosAuthorPage, renderTraemosHubPage,
  traemosIndexHtml, editionWhatsAppMessage,
} from '../_shared/te-lo-traemos.js';
import { onRequestGet } from '../te-lo-traemos/[[path]].js';
import { STATIC_SITEMAP_PAGES } from '../sitemap-pages.xml.js';

test('hay 15 autores y cada página lista tiene ejemplares con foto', () => {
  assert.equal(TRAEMOS_AUTHORS.length, 15);
  assert.equal(new Set(TRAEMOS_AUTHORS.map(author => author.slug)).size, 15);
  const ready = TRAEMOS_AUTHORS.filter(author => author.ready);
  assert.equal(ready.length, 15);
  for (const author of ready) {
    assert.ok(author.editions.length >= 4, author.slug);
    for (const edition of author.editions) {
      assert.ok(fs.existsSync(new URL(`../../astro-front/public${edition.image}`, import.meta.url)), edition.image);
      assert.match(editionWhatsAppMessage(author, edition), new RegExp(author.name));
    }
  }
});

test('la página de Onetti muestra ejemplares, índice con los 15 autores y sin precio', () => {
  const author = traemosAuthor('juan-carlos-onetti');
  const page = renderTraemosAuthorPage(author);
  assert.equal((page.match(/class="tlt-ed"/g) || []).length, author.editions.length);
  assert.equal((page.match(/class="tlt-author[ "]/g) || []).length, 16);
  // Se cuentan los del índice de autores: la franja Familia Amado de la
  // cabecera marca aparte la tienda actual.
  const marcados = (page.match(/<a[^>]+aria-current="page"[^>]*>/g) || []).filter(tag => /tlt-author/.test(tag));
  assert.equal(marcados.length, 1);
  assert.match(page, /"@type":"FAQPage"/);
  assert.match(page, /rel="canonical" href="https:\/\/www\.amadolibros\.com\/te-lo-traemos\/juan-carlos-onetti"/);
  const main = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
  assert.doesNotMatch(main, /únicamente|sólo|€|\$\s?\d/);
  const hub = renderTraemosHubPage();
  assert.doesNotMatch(main + hub.slice(hub.indexOf('<main'), hub.indexOf('</main>')), /España|español/i);
  assert.doesNotMatch(page.slice(0, page.indexOf('<style>')), /España/);
});

test('el índice lleva a la página de cada uno de los 15 autores', () => {
  const html = traemosIndexHtml();
  for (const author of TRAEMOS_AUTHORS) {
    assert.match(html, new RegExp(`href="/te-lo-traemos/${author.slug}"`), author.slug);
  }
  assert.doesNotMatch(html, /pedir-libro\/\?q=/);
  assert.equal(traemosAuthor('autor-inexistente'), null);
});

test('las rutas responden: portada, autor y 404', async () => {
  const hub = onRequestGet({ params: {} });
  assert.equal(hub.status, 200);
  assert.match(await hub.text(), /Autores que traemos/);
  assert.equal(onRequestGet({ params: { path: ['juan-carlos-onetti'] } }).status, 200);
  assert.equal(onRequestGet({ params: { path: ['autor-inexistente'] } }).status, 404);
  assert.equal(onRequestGet({ params: { path: ['x', 'y'] } }).status, 404);
  assert.match(renderTraemosHubPage(), /Stephen King/);
});

test('el sitemap incluye la portada y las páginas listas', () => {
  assert.ok(STATIC_SITEMAP_PAGES.includes('https://www.amadolibros.com/te-lo-traemos'));
  assert.ok(STATIC_SITEMAP_PAGES.includes('https://www.amadolibros.com/te-lo-traemos/juan-carlos-onetti'));
  assert.equal(STATIC_SITEMAP_PAGES.filter(loc => loc.includes('/te-lo-traemos/')).length, 15);
});
