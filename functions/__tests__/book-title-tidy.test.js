// Limpieza de presentación: el ruido que Mercado Libre agrega a los títulos
// y los autores en mayúsculas no llegan a la pantalla. Los casos salen del
// catálogo real.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { tidyBookTitle, presentBookTitle, presentAuthorName } from '../../shared/book-title-presentation.js';
import { cleanBookDescription } from '../_shared/book-display-cleanup.js';
import { buildAutomaticProductShowcase } from '../_shared/automatic-product-showcase.js';

const TIDY = [
  ['Juventud, De Coetzee, J. M.. Editorial Debolsillo, Tapa Blanda En Español', 'Juventud'],
  ['Libro La Guerra De Las Dos Reinas - Jennifer L. Armentrout, De Jennifer L. Armentrout., Vol. 1. Editorial Puck, Tapa Blanda, Edición 1 En Español, 2022',
    'La Guerra De Las Dos Reinas - Jennifer L. Armentrout'],
  ['Libro De San Cipriano, De Sufurino, Jonas, Tapa Blanda', 'Libro De San Cipriano'],
  ['Libro Rojo, El, De Jung, Carl Gustav. Editorial El Hilo De Ariadna, Tapa Blanda En Español, 2019', 'El Libro Rojo'],
  ['Libro Ecologia , La, De Emilie Beaumont. Editorial Fleurus, Tapa Blanda', 'La Ecologia'],
  ['Libro - Matematica Escolar,la', 'La Matematica Escolar'],
  ['Mesias De Las Plantas,el - Carlos Magdalena', 'El Mesias De Las Plantas - Carlos Magdalena'],
  ['Libro: Fun Skills', 'Fun Skills'],
  ['Libro el Hombre y sus Símbolos - Carl G. Jung - Paidós', 'El Hombre y sus Símbolos - Carl G. Jung - Paidós'],
  ['Libro Humanizar La Educacion Cesar Bona Envio Gratis', 'Libro Humanizar La Educacion Cesar Bona'],
  ['Jugar - Un Derecho De La Infancia -', 'Jugar - Un Derecho De La Infancia'],
  ['El Desván De Las Letras - Aprende El Abecedario Con ......', 'El Desván De Las Letras - Aprende El Abecedario Con'],
];

for (const [input, expected] of TIDY) {
  test(`tidyBookTitle: ${input.slice(0, 60)}`, () => {
    assert.equal(tidyBookTitle(input), expected);
  });
}

test('tidyBookTitle no toca títulos donde "Libro" es parte del nombre', () => {
  for (const title of [
    'Libro Tibetano De Los Muertos',
    'Libro De Los Abrazos',
    'Libro Para Colorear Una Corte De Espinas Y Rosas - Sara Maas',
    'Libro Negro De Los Veterinarios - Ziegler,jutta',
    'Cien Años De Soledad',
    'Pan De Campo De Germán Torres Editorial Planeta',
    'Respira, Aqui Y Ahora',
  ]) assert.equal(tidyBookTitle(title), title);
});

test('tidyBookTitle nunca deja un título vacío', () => {
  assert.equal(tidyBookTitle('Libro - '), 'Libro -');
  assert.equal(tidyBookTitle(''), '');
  assert.equal(tidyBookTitle(null), '');
});

test('presentBookTitle limpia y después baja los conectores', () => {
  assert.equal(
    presentBookTitle('Estudios De Jung En Astrologia,los, De Greene, Liz. Editorial Obelisco En Español'),
    'Los Estudios de Jung en Astrologia',
  );
});

test('presentAuthorName pasa a nombre propio los autores en mayúsculas', () => {
  assert.equal(presentAuthorName('BARNES, AYAX'), 'Barnes, Ayax');
  assert.equal(presentAuthorName('ALICIA OIBERMAN ,MANSILLA Y PAOLINI.'), 'Alicia Oiberman, Mansilla y Paolini.');
  assert.equal(presentAuthorName('NEYLON, M.'), 'Neylon, M.');
  assert.equal(presentAuthorName('SIMONE DE BEAUVOIR'), 'Simone de Beauvoir');
});

test('presentAuthorName deja como vino lo que ya tiene minúsculas o es una sigla', () => {
  assert.equal(presentAuthorName('Tullet, Hervé'), 'Tullet, Hervé');
  assert.equal(presentAuthorName('María del Carmen Díez'), 'María del Carmen Díez');
  assert.equal(presentAuthorName('RAE'), 'RAE');
  assert.equal(presentAuthorName(null), '');
});

test('cleanBookDescription quita la firma de la tienda y los separadores', () => {
  assert.equal(
    cleanBookDescription('Una Biblia de gran formato.\n\nAmado Libros — Gracias por elegirnos. Esperamos que disfrutes mucho de tu lectura.'),
    'Una Biblia de gran formato.',
  );
  assert.equal(
    cleanBookDescription('Texto del libro.\n///////////////////////////////////////////////\n¡GRACIAS POR ELEGIRNOS!'),
    'Texto del libro.',
  );
});

test('cleanBookDescription conserva un agradecimiento que es parte del texto', () => {
  const text = 'El autor escribe: gracias por elegirnos como familia.\nY el relato sigue en la página siguiente.';
  assert.equal(cleanBookDescription(text), text);
});

test('la ficha ampliada conserva los renglones de la descripción y no muestra la firma', () => {
  const config = buildAutomaticProductShowcase({
    id: 'MLU1',
    title: 'Biblia Rvr60 Letra Súper Gigante, De Varios. Editorial Sbu, Tapa Blanda',
    author: 'Varios autores',
    description: 'SANTA BIBLIA REINA-VALERA 1960\nUna edición pensada para facilitar la lectura con letra grande.\n\nCARACTERÍSTICAS PRINCIPALES\nVersión: Reina-Valera 1960.\nIdioma: Español.\n\nAmado Libros — Gracias por elegirnos.',
  });
  const text = config.summary.join('\n');
  assert.match(text, /CARACTERÍSTICAS PRINCIPALES\nVersión: Reina-Valera 1960\.\nIdioma: Español\./);
  assert.doesNotMatch(text, /Gracias por elegirnos/i);
  assert.equal(config.introHeading, '¿De qué trata Biblia Rvr60 Letra Súper Gigante?');
});
