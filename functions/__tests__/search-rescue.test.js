// Página sin resultados: secciones del tema, parecidos y país del ISBN.
import assert from 'node:assert/strict';
import test from 'node:test';

import { isbnInfo, nearMatches, topicSuggestions } from '../_shared/search-rescue.js';

const CATEGORIES = [
  { id: 'literatura-ficcion', name: 'Literatura y ficción', subcategories: [
    { id: 'novela', name: 'Novela' }, { id: 'policial-suspenso', name: 'Policial y suspenso' }] },
  { id: 'psicologia', name: 'Psicología', subcategories: [{ id: 'psicologia-infantil', name: 'Psicología infantil' }] },
  { id: 'infantil-juvenil', name: 'Infantil y juvenil', subcategories: [] },
  { id: 'desarrollo-personal', name: 'Desarrollo personal', subcategories: [] },
  { id: 'medicina-salud', name: 'Medicina y salud', subcategories: [] },
  { id: 'ciencia-tecnologia', name: 'Ciencia y tecnología', subcategories: [] },
  { id: 'filosofia-ciencias-sociales', name: 'Filosofía y ciencias sociales', subcategories: [] },
  { id: 'historia', name: 'Historia', subcategories: [{ id: 'historia-argentina-uruguay', name: 'Historia de Argentina y Uruguay' }] },
];

const names = list => list.map(t => t.name);

test('un tema lleva a la sección del catálogo aunque se escriba distinto', () => {
  assert.deepEqual(names(topicSuggestions('oftalmologia', CATEGORIES)), ['Medicina y salud']);
  assert.deepEqual(names(topicSuggestions('autoayuda desarrollo personal', CATEGORIES)), ['Desarrollo personal']);
  assert.deepEqual(topicSuggestions('oftalmologia', CATEGORIES)[0].href, '/catalogo?categoria=medicina-salud');
});

test('«ciencias» sola no manda a Filosofía y ciencias sociales', () => {
  const result = names(topicSuggestions('ciencias naturales y medicas', CATEGORIES));
  assert.ok(result.includes('Medicina y salud'));
  assert.ok(result.includes('Ciencia y tecnología'));
  assert.ok(!result.includes('Filosofía y ciencias sociales'));
});

test('la subsección exacta va primero', () => {
  const result = topicSuggestions('historia del uruguay', CATEGORIES);
  assert.equal(result[0].name, 'Historia de Argentina y Uruguay');
  assert.equal(result[0].href, '/catalogo?categoria=historia&subcategoria=historia-argentina-uruguay');
  assert.equal(topicSuggestions('psicologia infantil', CATEGORIES)[0].name, 'Psicología infantil');
});

test('un título o un autor no inventa secciones', () => {
  assert.deepEqual(topicSuggestions('perrault charles', CATEGORIES), []);
  assert.deepEqual(topicSuggestions('notre dame de paris', CATEGORIES), []);
  assert.deepEqual(topicSuggestions('9788417558055', CATEGORIES), []);
  assert.deepEqual(topicSuggestions('oftalmologia', []), []);
});

test('nunca más de tres secciones', () => {
  assert.ok(topicSuggestions('novela policial historia psicologia medicina', CATEGORIES).length <= 3);
});

const BOOKS = [
  { id: 'MLU1', title: 'Nuestra Señora de París', author: 'Victor Hugo' },
  { id: 'MLU2', title: 'Notre Dame de los milagros', author: 'Varios' },
  { id: 'MLU3', title: 'Cuentos', author: 'Perrault, Gilles' },
  { id: 'MLU4', title: 'El jorobado de Notre Dame', author: 'Disney' },
];

test('parecidos: todas las palabras menos una', () => {
  assert.deepEqual(nearMatches(BOOKS, 'jorobado notre dame paris').map(b => b.id), ['MLU4']);
});

test('con tres palabras útiles o menos no se ofrecen parecidos', () => {
  assert.deepEqual(nearMatches(BOOKS, 'perrault charles'), []);
  assert.deepEqual(nearMatches(BOOKS, 'notre dame'), []);
  // «de» no cuenta: son tres palabras útiles, y con dos aparecían objetos
  // que solo compartían «notre dame».
  assert.deepEqual(nearMatches([...BOOKS, { id: 'V1', title: 'Postales Notre Dame', author: '' }], 'notre dame de paris'), []);
});

test('respeta el límite y no repite', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `M${i}`, title: `Jorobado de Notre Dame ${i}`, author: '' }));
  const result = nearMatches(many, 'jorobado notre dame paris', { limit: 5 });
  assert.equal(result.length, 5);
  assert.equal(new Set(result.map(b => b.id)).size, 5);
});

test('ISBN: país de la edición', () => {
  assert.deepEqual(isbnInfo('9788417558055'), { isbn13: '9788417558055', country: 'España' });
  assert.deepEqual(isbnInfo('978-84-376-0494-7'), { isbn13: '9788437604947', country: 'España' });
  assert.equal(isbnInfo('843760494X').isbn13, '9788437604947');
  assert.equal(isbnInfo('9789974000000')?.country ?? 'invalido', 'invalido');
  assert.equal(isbnInfo('9789871138685').country, 'Argentina');
});

test('lo que no es un ISBN válido no se toma como ISBN', () => {
  assert.equal(isbnInfo('9788417558056'), null);
  assert.equal(isbnInfo('harry potter'), null);
  assert.equal(isbnInfo('1234567890'), null);
});
