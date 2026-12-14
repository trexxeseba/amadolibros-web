import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { familyThemeForBook, familyCrossHtml } from '../../shared/amado-family-cross.js';
import { onRequest, familyReviewsPayload } from '../api/familia-resenas.js';
import { GOOGLE_RATING } from '../../shared/google-reviews.js';

test('un libro de tango lleva a Discos y música de Amado Vintage', () => {
  const theme = familyThemeForBook({ title: 'Historia del Tango rioplatense', genre: 'Música' });
  assert.equal(theme.id, 'musica');
  const html = familyCrossHtml(theme);
  assert.match(html, /href="https:\/\/amadovintage\.com\/categoria\/musica\/"/);
  assert.match(html, /De la familia Amado/);
});

test('postales e historia de Montevideo llevan a papel y memoria; cerámica a su rubro', () => {
  assert.equal(familyThemeForBook({ title: 'Historia de Montevideo en postales', subjects: [] }).id, 'papel-memoria');
  assert.equal(familyThemeForBook({ title: 'Manual de cerámica', subjects: ['Artesanía'] }).id, 'ceramica-loza');
  assert.equal(familyThemeForBook({ title: 'Art Déco en el Río de la Plata' }).id, 'mobiliario');
});

test('palabras ambiguas no cruzan libros que no corresponden', () => {
  for (const book of [
    { title: 'Hernias de discos intervertebrales', genre: 'Medicina' },
    { title: 'Cómo opera la mente', genre: 'Psicología' },
    { title: 'El castillo de cristal', genre: 'Novela' },
    { title: 'Derecho civil: bienes muebles e inmuebles' },
    { title: 'Mapas mentales para estudiar' },
    { title: 'El arte de la guerra' },
  ]) assert.equal(familyThemeForBook(book), null, book.title);
  assert.equal(familyCrossHtml(null), '');
});

test('la ficha del libro muestra el cruce antes de los relacionados', () => {
  const src = readFileSync('functions/libro/[[path]].js', 'utf8');
  assert.match(src, /\$\{familyCross\}\n {2}\$\{relatedBooksHtml\}/);
});

test('las reseñas para Vintage salen del mismo dato de Google y se pueden leer desde otro sitio', async () => {
  assert.deepEqual(
    { rating: familyReviewsPayload().rating, count: familyReviewsPayload().count },
    { rating: GOOGLE_RATING.rating, count: GOOGLE_RATING.count },
  );
  const response = onRequest({ request: new Request('https://www.amadolibros.com/api/familia-resenas') });
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), '*');
  const body = await response.json();
  assert.equal(body.brand, 'Amado Libros');
  assert.equal(JSON.stringify(body).includes('reviews'), false, 'no expone reseñas individuales');
  assert.equal(onRequest({ request: new Request('https://x/', { method: 'POST' }) }).status, 405);
});

test('casos reales del catálogo que no deben cruzar', () => {
  for (const book of [
    { title: 'Tarot Art Nouveau Grand Trumps' },
    { title: 'Neon Genesis Evangelion Vol 3 Edición Coleccionista Manga' },
    { title: 'Fuimos Canciones Y Seremos Recuerdos', genre: 'Novela' },
    { title: 'Libro Colorea Y Descubre El Misterio Disney Vitrales' },
    { title: 'Precariedad', genre: 'HISTORIETA,HUMOR Y CURIOSIDADES' },
    { title: 'Fundamentos Del Dibujo Artístico', genre: 'Arte y fotográfia' },
    { title: 'Cuerpo, currículum y discurso. Editorial Montevideo: Ediciones Universitarias' },
  ]) assert.equal(familyThemeForBook(book), null, book.title);
});
