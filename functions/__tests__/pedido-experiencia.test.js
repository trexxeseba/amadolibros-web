// Experiencia de pedir un libro: título en español, libros nuestros, fotos de referencia y urgencia.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tituloEnEspanol } from '../_shared/titulos-ingles.js';
import { fotosDeOpciones, tapaDeReferencia } from '../_shared/tapa-referencia.js';
import { elegirObra, pickOurs } from '../api/opciones-exterior.js';
import { validateBookRequest } from '../api/_book_request_handler.js';
import { buildBookRequestEmail, buildCustomerConfirmationEmail } from '../api/_book_request_email.js';
import { buildPendingEmail } from '../../scripts/ops/busquedas-pendientes.mjs';

const libro = (id, title, author, extra = {}) => ({ id, title, author, status: 'active', available_quantity: 1, price: 1000, ...extra });

test('reconoce títulos en inglés, sin confundir palabras sueltas', () => {
  assert.equal(tituloEnEspanol('The Hunger Games'), 'juegos del hambre');
  assert.equal(tituloEnEspanol("The Handmaid's Tale - Atwood"), 'cuento de la criada');
  assert.equal(tituloEnEspanol('games'), '');
  assert.equal(tituloEnEspanol('rayuela'), '');
});

test('ofrece el mismo libro en español y después otros del autor', () => {
  const items = [
    libro('1', 'A Fuego Lento - Paula Hawkins', 'Paula Hawkins'),
    libro('2', 'La Chica Del Tren', 'Paula Hawkins'),
    libro('3', 'La Chica Del Tren', 'Paula Hawkins', { available_quantity: 0 }),
    libro('4', 'Trenes de Uruguay', 'Otro Autor'),
  ];
  const docs = [{ title: 'The Girl on the Train', author_name: ['Paula Hawkins'] }];
  const ours = pickOurs(items, elegirObra(docs, 'the girl on the train'), ['Chica del Tren / Girl on the Train']);
  assert.deepEqual(ours.map(o => [o.href.split('/')[2], o.same]), [['2', true], ['1', false]]);
  assert.equal(elegirObra(docs, 'cocina francesa'), null, 'un resultado que no es lo buscado no sugiere nada');
  assert.equal(elegirObra([{ title: 'Sapiens', author_name: ['Yuval Noah Harari'] }], 'sapiens a brief history').exact, false);
});

test('las fotos que no son del ejemplar se marcan como referencia', () => {
  const fotos = fotosDeOpciones([{ image_url: 'https://x/a.jpg' }, { image_url: '' }, { image_url: 'https://x/isbn/1.jpg' }, { image_url: 'https://x/r.jpg' }, { image_url: 'https://x/r.jpg' }], 'https://x/tapa.jpg');
  assert.deepEqual(fotos.map(f => f.reference), [false, true, true, true, true]);
  assert.equal(fotos[1].image, 'https://x/tapa.jpg');
  assert.deepEqual(fotosDeOpciones([{ image_url: '' }]), [{ image: '', reference: false }]);
});

test('la tapa de referencia sale por título y autor, y una falla no rompe la página', async () => {
  const ok = await tapaDeReferencia({ title: 'El guerrero', author: 'David B. Gil' }, async () => Response.json({ docs: [{ title: 'Otro', cover_i: 1 }, { title: 'El Guerrero', cover_i: 9 }] }));
  assert.equal(ok, 'https://covers.openlibrary.org/b/id/9-M.jpg');
  assert.equal(await tapaDeReferencia({ title: 'X', author: 'Y', isbn: '9788466352840' }, async () => { throw new Error('caída'); }), '');
});

test('el pedido urgente llega marcado al equipo y sin jerga al cliente', () => {
  const base = { request_type: 'sin-resultados', query: 'Rayuela', reply_contact: 'a@example.test', contact_name: 'Ana', details: 'Tapa dura' };
  const value = validateBookRequest({ ...base, urgent: true }).value;
  assert.match(value.details, /^URGENTE: .*Tapa dura$/);
  assert.match(buildBookRequestEmail({ value, code: 'PL-1' }).subject, /^URGENTE · Nueva búsqueda/);
  assert.doesNotMatch(buildCustomerConfirmationEmail({ value, code: 'PL-1' }).text, /URGENTE/);
  assert.equal(validateBookRequest(base).value.details, 'Tapa dura');
  const mail = buildPendingEmail([
    { public_code: 'PL-A', query: 'Uno', created_at: '2026-12-01T00:00:00Z' },
    { public_code: 'PL-B', query: 'Dos', created_at: '2026-12-05T00:00:00Z', details: value.details },
  ]);
  assert.ok(mail.text.indexOf('URGENTE · Dos') < mail.text.indexOf('Uno'));
});
