import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { validateBookRequest, EXTERIOR_TYPES, REQUEST_TYPES } from '../api/_book_request_handler.js';
import { buildBookRequestEmail } from '../api/_book_request_email.js';

const page = readFileSync('astro-front/src/pages/encargos-del-exterior.astro', 'utf8');

test('los rubros del exterior se aceptan como tipo de pedido', () => {
  for (const type of EXTERIOR_TYPES) assert.ok(REQUEST_TYPES.includes(type));
  const parsed = validateBookRequest({ request_type: 'exterior-joyas', query: 'Collar de plata', reply_contact: 'lectora@example.com' });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.request_type, 'exterior-joyas');
});

test('un encargo del exterior sin descripción pide qué busca, no qué libro', () => {
  const parsed = validateBookRequest({ request_type: 'exterior-otro', query: '' });
  assert.equal(parsed.ok, false);
  assert.equal(parsed.error, 'Contanos qué estás buscando.');
});

test('el correo distingue un encargo del exterior de una búsqueda de libro', () => {
  const contact = { type: 'email', value: 'lectora@example.com' };
  const exterior = buildBookRequestEmail({ code: 'PL-261213-AAAA', value: {
    request_type: 'exterior-revistas', query: 'Paris Match 1969', author_isbn: null, format: null, language: null,
    budget_uyu: null, details: 'Origen preferido: Francia', reply_contact: contact,
  } });
  assert.match(exterior.subject, /^Nuevo encargo del exterior · Revistas, diarios y papel antiguo · PL-261213-AAAA$/);
  assert.match(exterior.html, /<h1>Nuevo encargo del exterior<\/h1>/);
  assert.match(exterior.text, /Rubro: Revistas, diarios y papel antiguo/);
  assert.match(exterior.text, /Artículo: Paris Match 1969/);

  const libro = buildBookRequestEmail({ code: 'PL-261213-BBBB', value: {
    request_type: 'exacto', query: 'Psicoanálisis', author_isbn: null, format: 'Me sirve cualquier formato', language: 'Español',
    budget_uyu: null, details: null, reply_contact: contact,
  } });
  assert.equal(libro.subject, 'Nueva búsqueda de libro · PL-261213-BBBB');
  assert.match(libro.text, /Libro o búsqueda: Psicoanálisis/);
});

test('cada rubro de la página existe en el servidor', () => {
  const values = [...page.matchAll(/value: '(exterior-[a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(values.sort(), [...EXTERIOR_TYPES].sort());
});

test('la página del exterior no suma eventos de analítica nuevos y respeta el tono', () => {
  assert.equal(/gtag\(/.test(page), false);
  assert.equal(/únicamente|\bs[óo]lo\b/i.test(page.replace(/<style>[\s\S]*<\/style>/, '')), false);
});

test('el nombre del cliente llega arriba en el correo y en el asunto', () => {
  const parsed = validateBookRequest({ request_type: 'exacto', query: 'El día que Nietzsche lloró', contact_name: '  Susana  ', reply_contact: '099 000 022' });
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.contact_name, 'Susana');
  const email = buildBookRequestEmail({ code: 'PL-261213-CCCC', value: { ...parsed.value } });
  assert.equal(email.subject, 'Nueva búsqueda de libro · Susana · PL-261213-CCCC');
  assert.match(email.text, /^Solicitud recibida desde la web de Amado Libros\.\nNombre: Susana\nCódigo: PL-261213-CCCC/);
});

test('sin contacto no se guarda nombre y un nombre muy largo se rechaza', () => {
  assert.equal(validateBookRequest({ request_type: 'exacto', query: 'Libro', contact_name: 'Ana' }).value.contact_name, null);
  assert.equal(validateBookRequest({ request_type: 'exacto', query: 'Libro', contact_name: 'x'.repeat(81), reply_contact: 'a@example.com' }).ok, false);
});
