import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {
    ESQUEMA_DIRECTOS, TABLA_DIRECTOS, VIGENCIA_DIRECTO_MS, textoBusca, claveAutor, buscarDirectos, paginaConDirectos, resumenDirectos,
    cuantosDirectos, conTemasDirectos, fetchDirecto, directosDelAutor, directosParaGoogle,
} from '../_shared/libros-directos.js';
import { conTemasDeVintage, esEncargoConPrecio } from '../_shared/vintage-web.js';
import { fetchPausedItem } from '../_shared/catalog.js';
import { bookCoverUrl } from '../_shared/cloudflare-images.js';
import { coverSources } from '../book-cover/[[path]].js';
import { renderPage } from '../libro/[[path]].js';
import { itemMatchesQuery, tokenize, onlyDigits } from '../_shared/catalog-search.js';

const AHORA = Date.now();
const isbnDe = n => { const s = '978' + String(n).padStart(9, '0'); return s + ((10 - [...s].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0) % 10) % 10); };
const TAPA = 'https://sbslibreria.vteximg.com.br/arquivos/ids/1234-600-auto';
function base(filas) {
    const db = new DatabaseSync(':memory:');
    for (const s of ESQUEMA_DIRECTOS) db.exec(s);
    const ins = db.prepare(`INSERT INTO ${TABLA_DIRECTOS} VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
    db.exec('BEGIN');
    for (const f of filas) ins.run('LIB' + f.isbn, f.isbn, f.titulo, f.autor ?? 'Autora Real', claveAutor(f.autor ?? 'Autora Real'), textoBusca(f.titulo, f.autor ?? 'Autora Real'), f.tema ?? 'historia', f.subtema ?? null, f.precio ?? 2000, 18, JSON.stringify({ pictures: [TAPA], publisher: 'Sello', description: null }), f.indexable ?? 0, AHORA, f.visto ?? AHORA);
    db.exec('COMMIT');
    const d1 = { prepare: sql => { const st = p => ({ all: async () => ({ results: db.prepare(sql).all(...p) }), first: async () => db.prepare(sql).get(...p) ?? null }); return { bind: (...p) => st(p), ...st([]) }; } };
    return { db, ctx: () => ({ env: { ORDERS_DB: d1, APP_ENV: 'production' }, data: {} }) };
}
const libro = (n, extra = {}) => ({ isbn: isbnDe(n), titulo: `Relato número ${n}`, ...extra });
const precioDe = b => (Number(b.price) > 0 ? Number(b.price) : null);

test('la búsqueda en D1 da lo mismo que la regla estricta del catálogo', async () => {
    const b = base([libro(1, { titulo: 'Historia de la Música' }), libro(2, { titulo: 'Músicos de barrio', autor: 'Ana Pérez' }), libro(3, { titulo: 'Amúsica' }), libro(4, { titulo: 'Vieja música', visto: AHORA - VIGENCIA_DIRECTO_MS - 1 })]);
    for (const q of ['musica', 'MÚSIC', 'perez ana', isbnDe(2), 'nada de nada', "o'brien % _"]) {
        const r = (await buscarDirectos(b.ctx(), q)).map(x => x.id).sort();
        const espero = [1, 2, 3].map(n => ({ id: 'LIB' + isbnDe(n), isbn: isbnDe(n), title: ['Historia de la Música', 'Músicos de barrio', 'Amúsica'][n - 1], author: n === 2 ? 'Ana Pérez' : 'Autora Real' }))
            .filter(x => itemMatchesQuery(x, tokenize(q), onlyDigits(q))).map(x => x.id).sort();
        assert.deepEqual(r, espero, q);
    }
});

test('la paginación recorre todo una sola vez, con y sin orden de precio', async () => {
    const filas = Array.from({ length: 130 }, (_, i) => libro(i + 1, { precio: 1920 + (i * 37) % 900 }));
    const b = base(filas), propios = [...[3000, 2500, 2100, 100].map((price, i) => ({ id: `MLU${i}`, price })), { id: 'MLU8', price: null }, { id: 'MLU9', price: null }];
    for (const orden of ['', 'precio-asc', 'precio-desc']) {
        const lista = orden === 'precio-asc' ? [...propios.slice(0, 4).reverse(), ...propios.slice(4)] : propios;
        const todo = [];
        for (let desde = 0; desde < 144; desde += 48) todo.push(...await paginaConDirectos(b.ctx(), lista, { orden, desde, limite: 48, precioDe }));
        assert.equal(todo.length, 136, orden); assert.equal(new Set(todo.map(x => x.id)).size, 136, orden);
        const precios = todo.map(precioDe);
        if (orden) {
            const con = precios.filter(x => x !== null);
            assert.deepEqual(con, [...con].sort((x, y) => (orden === 'precio-asc' ? x - y : y - x)));
            assert.deepEqual(precios.slice(-2), [null, null]);
        } else assert.deepEqual(todo.slice(0, 6), lista);
    }
});

test('contadores por tema: los directos se suman una sola vez y no crean temas', async () => {
    const b = base([libro(1), libro(2, { subtema: 'uruguay' }), libro(3, { tema: 'arte' }), libro(4, { tema: 'inexistente' })]);
    const res = await resumenDirectos(b.ctx());
    assert.equal(res.total, 4); assert.equal(cuantosDirectos(res, { tema: 'historia' }), 2); assert.equal(cuantosDirectos(res, { tema: 'historia', subtema: 'uruguay' }), 1);
    const cats = [{ id: 'historia', count: 10, subcategories: [{ id: 'uruguay', count: 3 }] }];
    const hallados = await buscarDirectos(b.ctx(), 'relato');
    const paso = conTemasDeVintage(cats, {}, hallados);
    assert.ok(paso.categoryItems['LIB' + isbnDe(1)]);
    const fin = conTemasDirectos(paso.categories, res);
    assert.equal(fin.length, 1); assert.equal(fin[0].count, 12); assert.equal(fin[0].subcategories[0].count, 4);
});

test('la ficha y la tapa funcionan con el número propio y no muestran el origen', async () => {
    const id = 'LIB' + isbnDe(1), b = base([libro(1, { precio: 2388 }), libro(2, { indexable: 1 }), libro(3, { visto: AHORA - VIGENCIA_DIRECTO_MS - 1 })]);
    const item = await fetchPausedItem(b.ctx(), id.toLowerCase());
    assert.equal(item.id, id); assert.equal(item.price, 2388); assert.equal(esEncargoConPrecio(item), true);
    assert.deepEqual(coverSources(item), [TAPA]);
    assert.deepEqual(coverSources({ pictures: ['https://sbslibreria.vteximg.com.br/otra/cosa.jpg', 'https://malo.example/arquivos/ids/1'] }), []);
    assert.equal(bookCoverUrl(id), `https://www.amadolibros.com/book-cover/${id}/cover.jpg`);
    const relacionados = await directosDelAutor(b.ctx(), item, 4);
    assert.deepEqual(relacionados.map(x => x.id), ['LIB' + isbnDe(2)]);
    const html = renderPage(item, 'relato-numero-1', false, 'clave', '', relacionados, null, [bookCoverUrl(id)]);
    assert.match(html, /2\.388/); assert.match(html, new RegExp(`/book-cover/${id}/cover\\.jpg`)); assert.match(html, /noindex/);
    assert.doesNotMatch(html, /sbslibreria|vteximg|proveedor/i);
    assert.equal((await fetchDirecto(b.ctx(), 'LIB' + isbnDe(3))).price, null); // vencido: a consultar, sin error
    assert.equal(await fetchDirecto(b.ctx(), 'LIB123'), null);
    assert.deepEqual((await directosParaGoogle(b.ctx())).map(x => x.id), ['LIB' + isbnDe(2)]);
});

test('sin tabla o sin base el sitio sigue como antes', async () => {
    const db = new DatabaseSync(':memory:');
    const rota = { env: { ORDERS_DB: { prepare: s => ({ bind: (...p) => ({ all: async () => ({ results: db.prepare(s).all(...p) }), first: async () => db.prepare(s).get(...p) }) }) } }, data: {} };
    for (const ctx of [rota, { env: {}, data: {} }]) {
        assert.deepEqual(await buscarDirectos(ctx, 'algo'), []); assert.equal((await resumenDirectos(ctx)).total, 0);
        assert.deepEqual(await paginaConDirectos(ctx, [{ id: 'MLU1' }], { desde: 0, limite: 48, precioDe }), [{ id: 'MLU1' }]);
        assert.equal(await fetchDirecto(ctx, 'LIB' + isbnDe(1)), null); assert.equal(ctx.data?.vintageWebFalla, undefined);
    }
});
