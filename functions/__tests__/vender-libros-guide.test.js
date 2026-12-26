// Página para que nos ofrezcan libros: la foto del estante es la entrada, la
// comparación con el remate es pareja y no se ofrece un servicio de remate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { guideById, guidePlainText } from '../_shared/seo-guides.js';
import { renderGuidePage, guideWhatsAppMessage } from '../_shared/guide-page.js';

const guide = guideById('vender-libros');
const html = renderGuidePage(guide, [], false);
const main = html.slice(html.indexOf('<main>'), html.indexOf('</main>'));

test('la foto del estante y el botón de WhatsApp están arriba de todo', () => {
  const firstSection = main.indexOf('class="guide-section"');
  assert.ok(main.indexOf('class="shelf-photo"') < firstSection);
  assert.ok(main.indexOf('class="guide-cta"') < firstSection);
  assert.equal((main.match(/class="guide-cta"/g) || []).length, 2);
  assert.doesNotMatch(main.slice(0, firstSection), /\/pedir-libro\/|\/catalogo/, 'arriba no manda a comprar a quien viene a vender');
});

test('el mensaje de WhatsApp dice que quiere vender y pide zona y cantidad', () => {
  const message = guideWhatsAppMessage(guide);
  assert.match(message, /Quiero vender libros/);
  assert.match(message, /barrio o ciudad.*cantidad/);
});

test('compara con el remate de los dos lados y no ofrece llevar libros a remate', () => {
  assert.match(main, /<table class="guide-compare">/);
  assert.match(main, /puede subir mucho o quedar en la base/);
  assert.match(main, /es menor que el precio de venta al público/);
  assert.doesNotMatch(guidePlainText(guide), /nos ocupamos de toda|coordinamos el traslado|rematamos/i);
});

test('empieza por el momento de la persona y cuida lo que es de la familia', () => {
  assert.match(guide.answer, /^¿Te mudás, heredaste una biblioteca o necesitás lugar\?/);
  assert.match(main, /<li><strong>Apartá los que querés guardar:<\/strong>/);
  assert.match(main, /te avisamos y te lo devolvemos/);
  assert.match(main, /oferta de compra, no una tasación/);
  assert.doesNotMatch(guidePlainText(guide), /US\$|€|\d+ pesos/, 'los precios del estudio son de uso interno');
});

test('los rótulos salen en negrita y el texto escapado', () => {
  assert.match(main, /<li><strong>Sacá la foto:<\/strong> /);
  assert.doesNotMatch(main, /undefined|\[object/);
});

test('las demás guías conservan sus enlaces de compra', () => {
  const other = renderGuidePage(guideById('primeras-ediciones-raros'), [], false);
  assert.match(other, /<a href="\/catalogo">Ver el catálogo<\/a> · <a href="\/pedir-libro\/">Pedir un libro<\/a>/);
  assert.doesNotMatch(other, /shelf-photo/);
});

test('no publica qué temas interesan ni por qué vale un libro', () => {
  assert.doesNotMatch(html, /Qué libros buscamos|señales|hallazgo|primera edición|Torres García|Onetti|masoner|charrúa|gaucho|1924|pergamino/i);
});
