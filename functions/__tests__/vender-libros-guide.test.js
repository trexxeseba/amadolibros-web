// Página para que nos ofrezcan libros: la foto del estante es la entrada, se
// avisa qué queda afuera y las promesas son pocas.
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

test('el mensaje de WhatsApp dice que quiere vender y pide zona, cantidad y temas', () => {
  const message = guideWhatsAppMessage(guide);
  assert.match(message, /Quiero vender libros/);
  assert.match(message, /cantidad.*barrio o ciudad.*temas/);
});

test('la frase de búsqueda va en el título y no en el texto a la vista', () => {
  assert.match(html, /<title>Dónde vender libros usados y antiguos en Uruguay/);
  assert.match(main, /<h1>Compramos libros, revistas viejas y cómics<\/h1>/);
  assert.doesNotMatch(main, /dónde vender/i);
  assert.doesNotMatch(main, /display:\s*none|visibility:\s*hidden|<[a-z]+[^>]* hidden/i, 'nada de texto escondido');
});

test('avisa qué queda afuera y qué hacer con el resto', () => {
  assert.match(main, /<h2>Qué dejamos afuera por ahora<\/h2>/);
  assert.match(main, /enciclopedias/);
  assert.match(main, /textos escolares y liceales/);
  assert.match(main, /donarlos a una biblioteca o a una escuela/);
});

test('las promesas son pocas: sin plazo y sin tasar', () => {
  assert.match(main, /nos los traés o vamos a domicilio, y te pagamos al recibirlos/);
  assert.match(main, /oferta de compra, no una tasación/);
  assert.doesNotMatch(main, /días hábiles|cómo lo pensamos|90 días|te lo devolvemos/);
  assert.doesNotMatch(guidePlainText(guide), /US\$|€|\d+ pesos|nos ocupamos de toda|rematamos/, 'sin precios');
});

test('los rótulos salen en negrita y el texto escapado', () => {
  assert.match(main, /<li><strong>Elegimos:<\/strong> /);
  assert.doesNotMatch(main, /undefined|\[object/);
});

test('las demás guías conservan sus enlaces de compra', () => {
  const other = renderGuidePage(guideById('primeras-ediciones-raros'), [], false);
  assert.match(other, /<a href="\/catalogo">Ver el catálogo<\/a> · <a href="\/pedir-libro\/">Pedir un libro<\/a>/);
  assert.doesNotMatch(other, /shelf-photo/);
});

test('la página tiene los apartados acordados y ninguno más', () => {
  assert.deepEqual(guide.sections.map(section => section.title), [
    'Cómo funciona',
    'Qué compramos',
    'Qué dejamos afuera por ahora',
    '¿Y los libros que no elegimos?',
    '¿Por qué vendernos a nosotros?',
  ]);
  assert.equal(guide.sections[1].items.length, 4, 'pocos temas y generales');
});
