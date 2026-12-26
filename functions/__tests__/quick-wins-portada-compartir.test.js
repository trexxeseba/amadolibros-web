import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { goneResponse } from '../_shared/gone.js';
import { WHATSAPP_NUMBER } from '../../shared/whatsapp-messages.js';

const root = rel => fileURLToPath(new URL('../../' + rel, import.meta.url));
const read = rel => readFileSync(root(rel), 'utf8');

test('la portada tiene WhatsApp en el encabezado fijo y el aviso único', () => {
  const home = read('astro-front/src/pages/index.astro');
  const header = read('astro-front/src/components/HomeHeader.astro');
  assert.match(home, /<HomeHeader \/>/);
  assert.match(home, /<HomeAviso \/>/);
  assert.match(header, /whatsappHref\(buildWhatsAppMessage\(/);
  assert.match(header, /position: sticky/);
  // WhatsApp ya está siempre a la vista en el encabezado: sin botón flotante duplicado.
  assert.doesNotMatch(home, /<WAFloat \/>/);
});

test('el aviso de Navidad lleva a /regalos y se apaga el 25 de diciembre', () => {
  const band = read('astro-front/src/components/HomeAviso.astro');
  assert.match(band, /href="\/regalos"/);
  assert.match(band, /Date\.UTC\(year, 11, 25, 3\)/);
  assert.match(band, /data-navidad-hasta/);
  assert.doesNotMatch(band, /únicamente|sólo/i);
});

test('la imagen para compartir existe, es JPG y pesa poco', () => {
  const file = root('astro-front/public/images/compartir-amado-libros.jpg');
  const bytes = readFileSync(file);
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
  assert.ok(statSync(file).size < 200 * 1024);
});

test('el layout usa la imagen para compartir 1200x630 cuando la página no trae una propia', () => {
  const layout = read('astro-front/src/layouts/BaseLayout.astro');
  assert.match(layout, /images\/compartir-amado-libros\.jpg/);
  assert.match(layout, /usesDefaultImage \? 1200/);
  assert.match(layout, /usesDefaultImage \? 630/);
});

test('ninguna página comparte el logo .png, que no existe en el sitio publicado', () => {
  for (const rel of [
    'functions/_shared/author-page.js',
    'functions/_shared/guide-page.js',
    'functions/_shared/te-lo-traemos.js',
    'functions/catalogo.js',
    'functions/temas.js',
    'functions/liquidacion.js',
    'functions/libros-agotados-importados-uruguay.js',
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /og:image" content="\$\{BASE\}\/images\/logo-amado\.png/, rel);
    assert.match(src, /og:image" content="\$\{BASE\}\/images\/compartir-amado-libros\.jpg"/, rel);
    assert.match(src, /og:image:width" content="1200"/, rel);
  }
});

test('la página de dirección vieja (410) ofrece pedir el libro y WhatsApp', async () => {
  const response = goneResponse();
  const html = await response.text();
  assert.equal(response.status, 410);
  assert.match(html, /\/catalogo"/);
  assert.match(html, /\/pedir-libro\/\?tipo=exacto"/);
  assert.match(html, new RegExp(`https://wa\\.me/${WHATSAPP_NUMBER}\\?text=`));
  assert.match(html, /Busco%20un%20libro/);
});

test('la página no encontrada (404) ofrece pedir el libro', () => {
  const page = read('astro-front/src/pages/404.astro');
  assert.match(page, /href="\/pedir-libro\/\?tipo=exacto">Pedir un libro</);
  assert.match(page, /<WAFloat \/>/);
});
