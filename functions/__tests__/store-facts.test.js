// Los datos de la librería se escriben una sola vez (shared/store-facts.js) y
// los robots de búsqueda con permiso explícito no se pierden en un retoque.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STORE_FACTS, STORE_COPY, STORE_PHONE } from '../../shared/store-facts.js';
import { CONTACT, footerHtml } from '../_shared/brand.js';
import { SITE_ANNOUNCEMENT } from '../_shared/site-header.js';
import { llmsTxt } from '../llms.txt.js';

const read = rel => readFileSync(fileURLToPath(new URL('../../' + rel, import.meta.url)), 'utf8');

test('los datos compartidos coinciden con el contacto oficial', () => {
  assert.equal(STORE_PHONE, `+${CONTACT.whatsappNumber}`);
  assert.equal(STORE_FACTS.email, CONTACT.email);
  assert.equal(STORE_FACTS.contactPoint.url, `https://wa.me/${CONTACT.whatsappNumber}`);
  assert.equal(STORE_FACTS.address.streetAddress, undefined);
  assert.equal(STORE_FACTS.contactPoint.hoursAvailable.opens, '08:00');
  assert.equal(STORE_FACTS.contactPoint.hoursAvailable.closes, '17:00');
  assert.equal(STORE_COPY.freeShipping, SITE_ANNOUNCEMENT);
});

test('portada, contacto, quiénes somos y agotados usan los mismos datos', () => {
  for (const file of [
    'astro-front/src/pages/index.astro',
    'astro-front/src/pages/contacto.astro',
    'astro-front/src/pages/quienes-somos.astro',
    'functions/libros-agotados-importados-uruguay.js',
  ]) {
    const source = read(file);
    assert.match(source, /\.\.\.STORE_FACTS/, `${file} debe usar STORE_FACTS`);
    assert.doesNotMatch(source, /telephone: '\+598/, `${file} no debe copiar el teléfono a mano`);
  }
});

test('el pie dice la entrega en el día en texto, en Astro y en SSR', () => {
  assert.ok(footerHtml(2031).includes(`${STORE_COPY.delivery}. ${STORE_COPY.shipping}.`));
  assert.match(read('astro-front/src/components/Footer.astro'), /STORE_COPY\.delivery\}\. \{STORE_COPY\.shipping\}/);
  assert.match(STORE_COPY.delivery, /^Libros en stock con entrega en el día en Montevideo/);
});

test('llms.txt trae WhatsApp, entrega, envíos, pagos y retiro', () => {
  const text = llmsTxt();
  for (const value of Object.values(STORE_COPY)) assert.ok(text.includes(value), value);
  assert.ok(text.includes(CONTACT.whatsappDisplay));
});

test('el copy público evita las palabras vetadas', () => {
  for (const value of Object.values(STORE_COPY)) {
    assert.doesNotMatch(value, /únicamente|sólo|solo con|inteligencia artificial/i);
  }
});

test('robots.txt da permiso explícito a los robots de búsqueda y conserva las reglas', () => {
  const a = read('astro-front/public/robots.txt');
  assert.equal(a, read('public/robots.txt'), 'las dos copias deben ser iguales');
  for (const bot of ['OAI-SearchBot', 'ChatGPT-User', 'GPTBot', 'ClaudeBot', 'Claude-SearchBot',
    'Claude-User', 'Google-Extended', 'PerplexityBot', 'Applebot-Extended']) {
    assert.match(a, new RegExp(`User-agent: ${bot}\\nAllow: /\\n`), bot);
  }
  assert.match(a, /User-agent: \*\nAllow: \/\nDisallow: \/api\/\nDisallow: \/admin\/\nDisallow: \/panel\n/);
  assert.match(a, /Sitemap: https:\/\/www\.amadolibros\.com\/sitemap\.xml/);
});

test('la dirección exacta figura en Contacto y en ninguna otra página', () => {
  assert.match(read('astro-front/src/pages/contacto.astro'), /streetAddress: 'Rincón 608'/);
  assert.doesNotMatch(llmsTxt(), /Rinc[oó]n 608/);
  assert.doesNotMatch(footerHtml(2031), /Rinc[oó]n 608/);
  for (const file of [
    'shared/store-facts.js',
    'astro-front/src/pages/index.astro',
    'astro-front/src/pages/quienes-somos.astro',
    'astro-front/src/components/Footer.astro',
    'functions/libros-agotados-importados-uruguay.js',
  ]) {
    assert.doesNotMatch(read(file), /Rinc[oó]n 608/, file);
  }
});

test('la ficha en stock dice en texto que el libro está disponible en Uruguay', () => {
  const source = read('functions/libro/[[path]].js');
  assert.match(source, /Disponible en Uruguay: en stock, con entrega en el día en Montevideo/);
  assert.match(source, /Envío \$250 · Gratis desde \$1\.500/);
});
