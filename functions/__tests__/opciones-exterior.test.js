// Búsqueda sin resultados: opciones del exterior (Open Library) para elegir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest, pickOptions } from '../api/opciones-exterior.js';

const DOCS = [
  { title: 'Learning Java', author_name: ['Patrick Niemeyer'], first_publish_year: 2000, cover_i: 1, language: ['eng'] },
  { title: 'Oscar Niemeyer', author_name: ['Oscar Niemeyer'], first_publish_year: 1956, cover_i: 2, language: ['spa', 'por'] },
  { title: 'Oscar  Niemeyer', author_name: ['Oscar Niemeyer'], first_publish_year: 1960, cover_i: 3, language: ['spa'] },
  { title: 'Niemeyer', author_name: ['Oscar Niemeyer'], first_publish_year: 1977, language: ['por'] },
  { title: 'Oscar Niemeyer', author_name: ['Roberto Dulio'], first_publish_year: 2007, cover_i: 4, language: ['eng'] },
  { title: 'Sin autor', cover_i: 5, language: ['spa'] },
  { title: 'The work of Oscar Niemeyer', author_name: ['Stamo Papadaki'], cover_i: 6, language: ['eng'] },
  { title: '', author_name: ['X'] },
];

test('elige hasta 5, sin repetidos, primero con tapa y en español', () => {
  const options = pickOptions(DOCS);
  assert.equal(options.length, 5);
  assert.equal(options[0].title, 'Oscar Niemeyer');
  assert.equal(options[0].author, 'Oscar Niemeyer');
  assert.equal(options[0].cover, 'https://covers.openlibrary.org/b/id/2-M.jpg');
  assert.equal(options.filter(o => o.title.replace(/\s+/g, ' ') === 'Oscar Niemeyer' && o.author === 'Oscar Niemeyer').length, 1);
  assert.ok(options.every(o => o.title));
  assert.ok(options.every(o => !('price' in o)));
});

test('consulta corta no sale a buscar', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('no debería llamar'); };
  try {
    const res = await onRequest({ request: new Request('https://amadolibros.com/api/opciones-exterior?q=a') });
    assert.deepEqual(await res.json(), { options: [] });
  } finally { globalThis.fetch = original; }
});

test('devuelve opciones de la fuente y no se cae si falla', async () => {
  const original = globalThis.fetch;
  try {
    let asked = '';
    globalThis.fetch = async (url) => { asked = url; return new Response(JSON.stringify({ docs: DOCS })); };
    const ok = await onRequest({ request: new Request('https://amadolibros.com/api/opciones-exterior?q=niemeyer') });
    assert.match(asked, /openlibrary\.org\/search\.json\?q=niemeyer/);
    assert.equal((await ok.json()).options.length, 5);
    assert.match(ok.headers.get('cache-control'), /max-age=86400/);

    globalThis.fetch = async () => { throw new Error('caída'); };
    const down = await onRequest({ request: new Request('https://amadolibros.com/api/opciones-exterior?q=niemeyer') });
    assert.equal(down.status, 200);
    assert.deepEqual(await down.json(), { options: [] });
  } finally { globalThis.fetch = original; }
});

test('lo buscado en el título sube primero', () => {
  const options = pickOptions(DOCS, 5, 'niemeyer');
  assert.notEqual(options[0].title, 'Learning Java');
  assert.match(options[0].title, /Niemeyer/);
});
