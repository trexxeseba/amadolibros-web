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
  assert.ok(ready.length >= 1);
  for (const author of ready) {
    assert.ok(author.editions.length >= 8, author.slug);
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
  assert.equal((page.match(/<a[^>]+aria-current="page"/g) || []).length, 1);
  assert.match(page, /"@type":"FAQPage"/);
  assert.match(page, /rel="canonical" href="https:\/\/www\.amadolibros\.com\/te-lo-traemos\/juan-carlos-onetti"/);
  const main = page.slice(page.indexOf('<main'), page.indexOf('</main>'));
  assert.doesNotMatch(main, /únicamente|sólo|€|\$\s?\d/);
  const hub = renderTraemosHubPage();
  assert.doesNotMatch(main + hub.slice(hub.indexOf('<main'), hub.indexOf('</main>')), /España|español/i);
  assert.doesNotMatch(page.slice(0, page.indexOf('<style>')), /España/);
});

test('un autor todavía sin página lleva al pedido de libro con su nombre', () => {
  const html = traemosIndexHtml();
  assert.match(html, /href="\/pedir-libro\/\?q=Felisberto%20Hern%C3%A1ndez"/);
  assert.equal(traemosAuthor('felisberto-hernandez'), null);
});

test('las rutas responden: portada, autor y 404', async () => {
  const hub = onRequestGet({ params: {} });
  assert.equal(hub.status, 200);
  assert.match(await hub.text(), /Autores que traemos/);
  assert.equal(onRequestGet({ params: { path: ['juan-carlos-onetti'] } }).status, 200);
  assert.equal(onRequestGet({ params: { path: ['felisberto-hernandez'] } }).status, 404);
  assert.equal(onRequestGet({ params: { path: ['x', 'y'] } }).status, 404);
  assert.match(renderTraemosHubPage(), /Stephen King/);
});

test('el sitemap incluye la portada y las páginas listas', () => {
  assert.ok(STATIC_SITEMAP_PAGES.includes('https://www.amadolibros.com/te-lo-traemos'));
  assert.ok(STATIC_SITEMAP_PAGES.includes('https://www.amadolibros.com/te-lo-traemos/juan-carlos-onetti'));
  assert.ok(!STATIC_SITEMAP_PAGES.some(loc => loc.endsWith('/felisberto-hernandez')));
});
