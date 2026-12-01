import test from 'node:test';
import assert from 'node:assert/strict';
import {
    editorialTitle,
    editorialAuthor,
    displayBookTitle,
    displayBookAuthor,
    editorialTitleFits,
} from '../../shared/book-editorial-identity.js';
import EDITORIAL_IDENTITY from '../../shared/book-editorial-identity-data.js';
import { chooseTitle, chooseAuthor } from '../../scripts/catalog/build-editorial-identity.mjs';
import { presentBookTitle } from '../../shared/book-title-presentation.js';

const DATA = {
    '9788449300001': ['Psicología y Alquimia', 'Carl Gustav Jung'],
    '9788449300002': ['Moriarty el Patriota'],
    '9788449300003': ['', 'Sergio Zabalza'],
};
const book = (overrides = {}) => ({
    id: 'MLU1', isbn: '9788449300001', title: 'Psicologia Y Alquimia - Jung', author: 'Jung, Carl Gustav', ...overrides,
});

test('muestra el título editorial cuando está contenido en la publicación y sobra sólo el autor', () => {
    assert.equal(editorialTitle(book(), DATA), 'Psicología y Alquimia');
    assert.equal(displayBookTitle(book(), undefined, DATA), 'Psicología y Alquimia');
    assert.equal(displayBookAuthor(book(), undefined, DATA), 'Carl Gustav Jung');
});

test('quita "Libro", la cola de Mercado Libre y las palabras de publicación', () => {
    const item = book({ title: 'Libro Psicologia Y Alquimia, De Jung, Carl Gustav. Editorial Trotta, Tapa Blanda En Español' });
    assert.equal(displayBookTitle(item, undefined, DATA), 'Psicología y Alquimia');
});

test('si la publicación no contiene el título editorial, queda el de la publicación', () => {
    const item = book({ title: 'El Quijote De Dali' });
    assert.equal(editorialTitle(item, DATA), '');
    assert.equal(displayBookTitle(item, undefined, DATA), presentBookTitle('El Quijote De Dali'));
});

test('un número de tomo o una palabra de conjunto fuera del título lo dejan como está', () => {
    const tomo = book({ isbn: '9788449300002', title: 'Moriarty El Patriota 12', author: 'Takeuchi' });
    assert.equal(editorialTitle(tomo, DATA), '');
    const pack = book({ title: 'Pack Psicologia Y Alquimia Jung' });
    assert.equal(editorialTitle(pack, DATA), '');
});

test('una palabra que no se explica (parte del subtítulo, el idioma) deja el título como está', () => {
    assert.equal(editorialTitle(book({ title: 'Psicologia Y Alquimia Simbolos Oniricos' }), DATA), '');
    assert.equal(editorialTitle(book({ title: 'Psicologia Y Alquimia En Ingles' }), DATA), '');
});

test('el año de edición y la última palabra cortada por el límite de 60 caracteres se aceptan', () => {
    assert.equal(editorialTitle(book({ title: 'Psicologia Y Alquimia 2015 Carl Gust' }), DATA), 'Psicología y Alquimia');
});

test('la fuente no puede omitir el artículo inicial de la publicación', () => {
    assert.equal(editorialTitleFits({ title: 'La Silla Vacia', author: '' }, 'Silla Vacia'), false);
    assert.equal(editorialTitleFits({ title: 'La Silla Vacia', author: '' }, 'La Silla Vacía'), true);
});

test('autor editorial sin título, y libros sin ISBN o sin dato', () => {
    const item = book({ isbn: '9788449300003', title: 'El Cuerpo En Lacan', author: 'Zabalza Sergio' });
    assert.equal(editorialTitle(item, DATA), '');
    assert.equal(editorialAuthor(item, DATA), 'Sergio Zabalza');
    const unknown = book({ isbn: '', author: 'BARNES, AYAX' });
    assert.equal(displayBookAuthor(unknown, undefined, DATA), 'Barnes, Ayax');
    assert.equal(displayBookTitle(unknown, 'Titulo De Respaldo', DATA), 'Titulo de Respaldo');
});

test('la tarjeta (índice compacto) y la ficha (ítem completo) deciden igual', () => {
    const full = book({ title: 'Psicologia Y Alquimia Trotta', publisher: 'Trotta', bibliographic: { collection: 'Obra Completa' } });
    const compact = { id: full.id, title: full.title, author: full.author, isbn: full.isbn };
    assert.equal(editorialTitle(full, DATA), editorialTitle(compact, DATA));
});

test('generador: descarta la fuente de otra obra, la que pierde tildes y la que recorta el subtítulo', () => {
    const listings = [{ title: 'Libro - Magia Desde Dentro', author: 'Nathan, Ian', isbn: '9788408061052' }];
    assert.equal(chooseTitle(listings, [{ provider: 'open_library', title: 'El Quijote de Dali', author: '' }]), null);

    const accented = [{ title: 'La Clínica Psicoanalítica - André Green', author: 'André Green' }];
    assert.equal(chooseTitle(accented, [{ provider: 'google_books', title: 'La Clinica Psicoanalitica', author: '' }]), null);

    const withSubtitle = [{ title: 'Hermanos - Educar La Relación Entre Tus Hijos', author: 'Tania García' }];
    const records = [{ provider: 'biblioteca_nacional_espana', title: 'Hermanos : cómo educar la relación', author: 'García, Tania' }];
    assert.equal(chooseTitle(withSubtitle, records, 'Tania García'), null);
});

test('generador: toma el título de la biblioteca con tildes y el estilo de la web', () => {
    const listings = [{ title: 'Dejalos Ser Ninos - Estremera Bayod Laura', author: 'Estremera Bayod Laura' }];
    const records = [
        { provider: 'open_library', title: 'Dejalos ser ninos', author: '' },
        { provider: 'biblioteca_nacional_espana', title: 'Déjalos ser niños : la importancia de jugar', author: 'Estremera Bayod, Laura' },
    ];
    assert.deepEqual(chooseTitle(listings, records), { title: 'Déjalos Ser Niños', provider: 'biblioteca_nacional_espana' });
    assert.deepEqual(chooseAuthor(listings, records), { author: 'Laura Estremera Bayod', provider: 'biblioteca_nacional_espana' });
});

test('generador: autores — no suma traductores, no invierte nombres y no inventa sobre "Varios autores"', () => {
    const king = [{ title: 'It', author: 'Stephen King' }];
    assert.equal(chooseAuthor(king, [{ provider: 'google_books', title: 'It', author: 'Stephen King, José Óscar Hernández Sendín' }]), null);

    const fassin = [{ title: 'La Razón Humanitaria', author: 'Didier Fassin' }];
    assert.equal(chooseAuthor(fassin, [{ provider: 'open_library', title: 'La razón humanitaria', author: 'Fassin Didier' }]), null);

    const generic = [{ title: 'Color By Numbers Travel', author: 'Varios autores', publisher: 'Search Press' }];
    const press = [
        { provider: 'google_books', title: 'Color by Numbers', author: 'Search Press', publisher: 'Search Press' },
        { provider: 'open_library', title: 'Color by Numbers', author: 'Search Press', publisher: '' },
    ];
    assert.equal(chooseAuthor(generic, press), null);
});

test('el archivo generado tiene ISBN-13 válidos y entradas con forma [título, autor?]', () => {
    const entries = Object.entries(EDITORIAL_IDENTITY);
    assert.ok(entries.length > 1000, 'el archivo generado debe traer datos');
    for (const [isbn, entry] of entries) {
        assert.match(isbn, /^97[89]\d{10}$/);
        assert.ok(Array.isArray(entry) && entry.length >= 1 && entry.length <= 2);
        assert.ok(entry.every(value => typeof value === 'string'));
        assert.ok(entry[0] || entry[1], `${isbn} no aporta nada`);
        assert.doesNotMatch(entry.join(' '), /[<>]/);
    }
});
