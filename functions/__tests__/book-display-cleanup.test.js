import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanBookDescription, cleanBookFormat, schemaDescription } from '../_shared/book-display-cleanup.js';

test('no presenta atributos importados como una sinopsis ni inventa encuadernación', () => {
  assert.equal(cleanBookDescription('Formato Libro físico Autor Editorial Biblos Encuadernación Unknown binding Isbn13 9789872605216'), '');
  assert.equal(cleanBookFormat('Unknown binding'), '');
  assert.equal(cleanBookFormat('Tapa dura'), 'Tapa dura');
  assert.equal(cleanBookDescription('Historia de una familia. Encuadernación Unknown binding'), 'Historia de una familia.');
  assert.equal(cleanBookDescription('Unknown es el nombre del protagonista.'), 'Unknown es el nombre del protagonista.');
});

test('la descripción que lee Google nunca pasa de 5.000 caracteres y corta entre palabras', () => {
  assert.equal(schemaDescription('  Una historia breve. '), 'Una historia breve.');
  assert.equal(schemaDescription(null), '');
  assert.equal(schemaDescription('a'.repeat(5000)).length, 5000);
  const long = schemaDescription('palabra '.repeat(800));
  assert.ok(long.length <= 5000 && long.length > 4900);
  assert.match(long, /palabra…$/);
  assert.equal(schemaDescription('a'.repeat(6000)).length, 5000);
});
