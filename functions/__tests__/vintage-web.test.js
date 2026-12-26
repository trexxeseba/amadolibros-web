import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { correr, fijosDe, elegir, fila, motivoNo, precioWeb, ESQUEMA, CUPO } from '../../scripts/vintage-cloud/web.mjs';
import { fetchVintageIndex, fetchVintageItem, sinRepetir, esEncargoConPrecio, VIGENCIA_MS } from '../_shared/vintage-web.js';
import { encargoSitemapEntries } from '../sitemap-books-encargo.xml.js';
import { renderPage } from '../libro/[[path]].js';

const AHORA = 1_800_000_000_000;
const ISBN = ['9788415140153', '9788499809991', '9788491050292'];
const libro = (n, extra = {}) => ({
    id: `MLU90${n}`, seller_id: 2341378249, status: 'active', available_quantity: 1, title: `Libro ${n}`, price: 1000 + n,
    currency_id: 'UYU', condition: 'new', domain_id: 'MLU-BOOKS', catalog_product_id: `MLU70${n}`, pictures: [{ secure_url: `https://http2.mlstatic.com/D_${n}-O.jpg` }],
    sale_terms: [{ id: 'MANUFACTURING_TIME', value_name: '18 días' }],
    attributes: [{ id: 'GTIN', value_name: ISBN[n] }, { id: 'AUTHOR', value_name: 'Autora Real' }, { id: 'BOOK_PUBLISHER', value_name: 'Sello' }], ...extra,
});
const sinFiltro = { filtro: () => null };

function base() {
    const db = new DatabaseSync(':memory:');
    const query = async (sql, p = []) => db.prepare(sql).all(...p);
    const d1 = { prepare: sql => ({ bind: (...p) => ({ all: async () => ({ results: db.prepare(sql).all(...p) }), first: async () => db.prepare(sql).get(...p) ?? null }) }) };
    return { db, query, d1 };
}
function mlFalso(items) {
    const pedidos = [];
    return {
        pedidos,
        get: async p => {
            pedidos.push(p);
            if (p.includes('/items/search')) return { results: items.filter(i => i.status === 'active').map(i => i.id), scroll_id: null };
            if (p.startsWith('/items/bulk')) return items.filter(i => p.includes(i.id)).map(body => ({ status_code: 200, body }));
            if (p.startsWith('/products/')) return { short_description: { content: 'Sinopsis del libro. '.repeat(15) } };
            throw new Error('ruta ' + p);
        },
    };
}

test('el precio web es el de Vintage más 20 %, en pesos enteros', () => {
    assert.equal(precioWeb(1000), 1200);
    assert.equal(precioWeb(1293), 1552);
});

test('solo va a la web un libro nuevo, activo, con stock, plazo, ISBN, autor, foto y que pasa el filtro', () => {
    assert.equal(motivoNo(libro(0), sinFiltro), null);
    assert.equal(motivoNo(libro(0, { seller_id: 440298103 }), sinFiltro), 'otra_cuenta');
    assert.equal(motivoNo(libro(0, { status: 'paused' }), sinFiltro), 'no_activa');
    assert.equal(motivoNo(libro(0, { available_quantity: 0 }), sinFiltro), 'sin_stock');
    assert.equal(motivoNo(libro(0, { sale_terms: [] }), sinFiltro), 'sin_plazo');
    assert.equal(motivoNo(libro(0, { domain_id: 'MLU-VINYL_RECORDS' }), sinFiltro), 'no_libro');
    assert.equal(motivoNo(libro(0, { pictures: [] }), sinFiltro), 'sin_foto');
    assert.equal(motivoNo(libro(0, { title: 'Título Ãâroto' }), sinFiltro), 'datos_rotos', 'un título roto no corta la tanda');
    assert.equal(motivoNo(libro(0), { filtro: () => 'editorial_educativa' }), 'filtro');
    assert.equal(motivoNo(libro(0), { ...sinFiltro, isbnsBloqueados: new Set([ISBN[0]]) }), 'bloqueada');
});

test('la tanda no repite ISBN y prefiere lo que ya vendió', () => {
    const r = elegir([libro(0), libro(1, { sold_quantity: 3 }), libro(0, { id: 'MLU999' })], CUPO);
    assert.equal(r.length, 2);
    assert.equal(r[0].id, 'MLU901');
});

test('corrida completa: agrega, actualiza el precio, saca lo pausado y no escribe en Mercado Libre', async () => {
    const { query, d1 } = base();
    const items = [libro(0), libro(1), libro(2)];
    const op = { real: true, query, ahora: AHORA, enLaWeb: async () => new Set([ISBN[2]]), filtroListo: () => true, log() {} };
    const ml = mlFalso(items);
    const a = await correr({ ...op, ml });
    assert.equal(a.res.altas, 2);
    assert.equal(a.res.descartes.ya_en_la_web, 1);
    assert.equal(Object.hasOwn(ml, 'put'), false);
    items[0].price = 2000; items[1].status = 'paused';
    const b = await correr({ ...op, ml: mlFalso(items), ahora: AHORA + 1000 });
    assert.equal(b.res.precio_cambiado, 1);
    assert.deepEqual(b.res.sacadas, { no_activa: 1 });
    const ctx = { env: { ORDERS_DB: d1 } };
    const lista = await fetchVintageIndex(ctx, { now: AHORA + 2000 });
    assert.deepEqual(lista.map(x => [x.id, x.price, x.status, x.available_quantity]), [['MLU900', 2400, 'paused', 0]]);
    const uno = await fetchVintageItem(ctx, 'MLU900', { now: AHORA + 2000 });
    assert.equal(uno.plazo_dias, 18);
    assert.equal(uno.permalink, null);
    assert.ok(esEncargoConPrecio(uno));
    const viejo = await fetchVintageItem(ctx, 'MLU900', { now: AHORA + 1000 + VIGENCIA_MS + 1 });
    assert.deepEqual([viejo.price, viejo.indexable], [null, false], 'con la lista vieja no se ofrece precio');
    assert.deepEqual(await fetchVintageIndex({ env: { ORDERS_DB: d1 } }, { now: AHORA + 1000 + VIGENCIA_MS + 1 }), []);
    const pausado = await fetchVintageItem(ctx, 'MLU901', { now: AHORA + 2000 });
    assert.equal(pausado.price, null, 'el que dejó de venderse queda a consultar, no da 404');
    assert.equal(encargoSitemapEntries(lista).length, 1);
    assert.match(encargoSitemapEntries(lista)[0].loc, /\/libro\/MLU900\/libro-0$/);
});

test('renovar cambia los que no tienen sinopsis por otros que sí, sin pasar el tope', async () => {
    const { query } = base();
    const items = [libro(0, { sold_quantity: 9 }), libro(1)];
    const soloDe = id => ({ ...mlFalso(items), get: async p => (p.startsWith('/products/') && !p.endsWith(id) ? {} : mlFalso(items).get(p)) });
    const op = { real: true, query, ahora: AHORA, cupo: 1, enLaWeb: async () => new Set(), filtroListo: () => true, log() {} };
    await correr({ ...op, ml: soloDe('ninguno') });
    assert.deepEqual((await query('SELECT item_id,indexable FROM vintage_web')).map(r => ({ ...r })), [{ item_id: 'MLU900', indexable: 0 }]);
    const igual = await correr({ ...op, ml: soloDe('ninguno'), renovar: true });
    assert.deepEqual([igual.res.altas, igual.guardar.map(g => g.item_id)], [0, ['MLU900']], 'si no hay mejores, queda el que estaba');
    await correr({ ...op, ml: soloDe('MLU701'), renovar: true });
    assert.deepEqual((await query('SELECT item_id,indexable FROM vintage_web')).map(r => ({ ...r })), [{ item_id: 'MLU901', indexable: 1 }]);
});

test('los libros fijos (Agrícola Jerez) van además del tope, con su sinopsis, y pasan los mismos controles', async () => {
    const { query } = base();
    const items = [libro(0), libro(1), libro(2)], sinopsis = 'Texto propio del libro. '.repeat(15);
    const fijos = fijosDe({ a: { item_id: 'MLU901', fuente: 'jerez', ean: ISBN[1] }, b: { item_id: 'MLU902', fuente: 'jerez', ean: ISBN[2] }, c: { item_id: 'MLU900', fuente: 'celesa', ean: ISBN[0] } }, [{ ean: ISBN[1], sinopsis }, { ean: ISBN[2] }]);
    assert.deepEqual([...fijos.keys()], ['MLU901', 'MLU902']);
    const op = { real: true, query, ml: mlFalso(items), cupo: 1, filtroListo: () => true, log() {} };
    const a = await correr({ ...op, ahora: AHORA, fijos, enLaWeb: async () => new Set([ISBN[2]]) });
    assert.deepEqual([a.res.fijos.nuevos, a.res.fijos.descartes], [1, { ya_en_la_web: 1 }]);
    assert.deepEqual(a.guardar.map(g => g.item_id).sort(), ['MLU900', 'MLU901']);
    assert.equal(JSON.parse(a.guardar.find(g => g.item_id === 'MLU901').datos).description, sinopsis);
    // La corrida siguiente los mantiene y los fijos no ocupan lugar del tope.
    const b = await correr({ ...op, ahora: AHORA + 1, fijos, enLaWeb: async () => new Set([ISBN[2]]) });
    assert.deepEqual([b.res.altas, b.guardar.length], [0, 2]);
    // Los controles de siempre (motivoNo) también corren para los fijos.
    const vacia = base();
    const c = await correr({ ...op, query: vacia.query, cupo: 0, ahora: AHORA, fijos: new Map([['MLU903', '']]), ml: mlFalso([libro(0, { id: 'MLU903', seller_id: 1 })]), enLaWeb: async () => new Set() });
    assert.deepEqual([c.res.fijos.nuevos, c.res.fijos.descartes], [0, { otra_cuenta: 1 }]);
});

test('la elección prefiere el libro con sinopsis aunque otro haya vendido', () => {
    const r = elegir([libro(0, { sold_quantity: 9 }), libro(1)], 1, { sinopsis: new Map([['MLU901', 'x'.repeat(250)]]) });
    assert.equal(r[0].id, 'MLU901');
});

test('sin las listas del filtro no corre; sin --real no escribe', async () => {
    const { query } = base();
    const op = { query, ml: mlFalso([libro(0)]), ahora: AHORA, enLaWeb: async () => new Set(), log() {} };
    await assert.rejects(correr({ ...op, real: true, filtroListo: () => false }), { code: 'listas_pi_no_cargadas' });
    const r = await correr({ ...op, real: false, filtroListo: () => true });
    assert.equal(r.res.altas, 1);
    assert.equal((await query("SELECT name FROM sqlite_master WHERE name='vintage_web'")).length, 0);
});

test('si Mercado Libre no contesta, no saca ni agrega libros', async () => {
    const { query } = base();
    const op = { real: true, query, enLaWeb: async () => new Set(), filtroListo: () => true, log() {} };
    await correr({ ...op, ml: mlFalso([libro(0)]), ahora: AHORA });
    const r = await correr({ ...op, ml: { get: async () => { throw new Error('caido'); } }, ahora: AHORA + 1 });
    assert.equal(r.res.sin_leer, 1);
    assert.deepEqual([r.sacar.length, r.res.altas], [0, 0]);
});

test('sin base o con la tabla ausente el sitio sigue: lista vacía y ficha null', async () => {
    const { d1 } = base();
    assert.deepEqual(await fetchVintageIndex({ env: {} }), []);
    assert.deepEqual(await fetchVintageIndex({ env: { ORDERS_DB: d1 } }), []);
    assert.equal(await fetchVintageItem({ env: { ORDERS_DB: d1 } }, 'MLU900'), null);
});

test('una falla pasajera de la base se anota para responder 503 y no 404', async () => {
    const ctx = { env: { ORDERS_DB: { prepare: () => { throw new Error('D1 caido'); } } } };
    assert.equal(await fetchVintageItem(ctx, 'MLU900'), null);
    assert.equal(ctx.data.vintageWebFalla, true);
});

test('no repite un ISBN que ya está en la web', () => {
    assert.deepEqual(sinRepetir([{ isbn: ISBN[0] }, { isbn: ISBN[1] }], [{ isbn: '978-84-15140-15-3' }]), [{ isbn: ISBN[1] }]);
});

test('ficha: precio por encargo, plazo y WhatsApp; sin carrito ni enlace a Mercado Libre', async () => {
    const { query, db, d1 } = base();
    db.exec(ESQUEMA);
    const f = fila(libro(0), 'Sinopsis del libro. '.repeat(15), { ahora: AHORA });
    await query(`INSERT INTO vintage_web(${Object.keys(f).join(',')}) VALUES (${Object.keys(f).map(() => '?').join(',')})`, Object.values(f));
    const item = await fetchVintageItem({ env: { ORDERS_DB: d1 } }, 'MLU900', { now: AHORA });
    const html = renderPage(item, 'libro-0', false, 'clave');
    assert.match(html, /Precio por encargo:<\/span>\s*<strong>\$1\.200 UYU/);
    assert.match(html, /unos 18 días/);
    assert.match(html, /Encargar por WhatsApp/);
    assert.match(html, /"availability":"https:\/\/schema.org\/BackOrder"/);
    assert.match(html, /href="\/libros-por-encargo">Libros por encargo/);
    assert.doesNotMatch(html, /class="btn btn-cart"/);
    assert.doesNotMatch(html, /Comprar en MercadoLibre/);
    assert.doesNotMatch(html, /id="aviso-stock"/);
    assert.match(html, /<meta name="robots" content="index, follow">/);
    assert.match(renderPage({ ...item, indexable: false }, 'libro-0', false, ''), /content="noindex, follow"/);
});

test('capacidad máxima: pasada la base solo entra lo que tiene sinopsis, y lo ya consultado sin sinopsis no se vuelve a consultar', async () => {
    const { query } = base();
    const items = [libro(0)];
    const soloDe = id => { const m = mlFalso(items); return { pedidos: m.pedidos, get: async p => (p.startsWith('/products/') && !p.endsWith(id) ? (m.pedidos.push(p), {}) : m.get(p)) }; };
    const op = { real: true, query, cupo: 3, base: 1, enLaWeb: async () => new Set(), filtroListo: () => true, log() {} };
    const a = await correr({ ...op, ahora: AHORA, ml: soloDe('ninguno') });
    assert.deepEqual([a.res.altas, a.guardar.length], [1, 1], 'hasta la base entra uno sin sinopsis');
    items.push(libro(1), libro(2));
    const b = await correr({ ...op, ahora: AHORA + 1, ml: soloDe('MLU702') });
    assert.deepEqual([b.res.altas, b.guardar.map(g => g.indexable).sort()], [1, [0, 1]], 'después, solo el que tiene sinopsis');
    const ml = soloDe('MLU702'), c = await correr({ ...op, ahora: AHORA + 2, ml });
    assert.deepEqual([c.res.altas, ml.pedidos.filter(p => p.startsWith('/products/')).length], [0, 0], 'el que no tenía sinopsis no se consulta otra vez');
    const d = soloDe('MLU702'); await correr({ ...op, ahora: AHORA + 31 * 86400000, ml: d });
    assert.equal(d.pedidos.filter(p => p.startsWith('/products/')).length, 1, 'a los 30 días se vuelve a mirar');
});

test('la sinopsis guardada de la librería se usa sin consultar a Mercado Libre, también para un libro que ya estaba', async () => {
    const { query } = base();
    const items = [libro(0), libro(1)], texto = 'Sinopsis propia de la librería. '.repeat(10);
    const sinCatalogo = () => { const m = mlFalso(items); return { pedidos: m.pedidos, get: async p => (p.startsWith('/products/') ? (m.pedidos.push(p), {}) : m.get(p)) }; };
    const op = { real: true, query, cupo: 2, base: 1, enLaWeb: async () => new Set(), filtroListo: () => true, log() {} };
    const a = await correr({ ...op, ahora: AHORA, ml: sinCatalogo(), deLibrerias: async () => new Map() });
    assert.deepEqual(a.guardar.map(g => [g.item_id, g.indexable]), [['MLU900', 0]]);
    const ml = sinCatalogo(), b = await correr({ ...op, ahora: AHORA + 1, ml, tramo: 1, deLibrerias: async () => new Map([['MLU900', texto], ['MLU901', texto]]) });
    assert.deepEqual(b.guardar.map(g => [g.item_id, g.indexable]).sort(), [['MLU900', 1], ['MLU901', 1]]);
    assert.equal(JSON.parse(b.guardar.find(g => g.item_id === 'MLU901').datos).description, texto);
    assert.equal(ml.pedidos.filter(p => p.startsWith('/products/')).length, 0);
});

test('cada libro de Vintage guarda su tema y entra a los filtros y contadores del catálogo', async () => {
    const { categoriasDe } = await import('../../scripts/vintage-cloud/web.mjs');
    const { conTemasDeVintage } = await import('../_shared/vintage-web.js');
    const f = fila(libro(0, { title: 'Tarot para principiantes' }), null, { ahora: AHORA });
    const rutas = JSON.parse(f.datos).categorias;
    assert.ok(Array.isArray(rutas) && rutas.length >= 1 && typeof rutas[0][0] === 'string');
    assert.deepEqual(rutas, categoriasDe({ id: 'MLU900', title: 'Tarot para principiantes', author: 'Autora Real', publisher: 'Sello', isbn: ISBN[0] }));
    // Un dato imposible de clasificar no frena el alta.
    assert.deepEqual(categoriasDe({}).length >= 0, true);

    const categories = [{ id: 'historia', name: 'Historia', count: 10, subcategories: [{ id: 'uruguay', name: 'Uruguay', count: 4 }] }, { id: 'arte', name: 'Arte', count: 3, subcategories: [] }];
    const propios = { MLU1: [['arte']] };
    const r = conTemasDeVintage(categories, propios, [
        { id: 'MLU900', categorias: [['historia', 'uruguay'], ['arte']] },
        { id: 'MLU901', categorias: [['historia']] },
        { id: 'MLU902', categorias: [['tema-que-no-existe']] },
        { id: 'MLU903', categorias: [] },
        { id: 'MLU1', categorias: [['historia']] }, // el mapa propio gana
    ]);
    assert.equal(r.categories[0].count, 12); assert.equal(r.categories[0].subcategories[0].count, 5); assert.equal(r.categories[1].count, 4);
    assert.deepEqual(r.categoryItems.MLU1, [['arte']]); assert.deepEqual(r.categoryItems.MLU901, [['historia']]);
    assert.equal(r.categories.length, 2); assert.equal(categories[0].count, 10);

    // La web lee el tema guardado; una fila vieja sin tema sigue apareciendo.
    const { db, d1 } = base();
    db.exec(ESQUEMA);
    const poner = (g) => db.prepare('INSERT INTO vintage_web (item_id,isbn,titulo,autor,tapa,precio_vintage,precio_web,plazo_dias,datos,indexable,creado_at,visto_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(g.item_id, g.isbn, g.titulo, g.autor, g.tapa, g.precio_vintage, g.precio_web, g.plazo_dias, g.datos, g.indexable, g.creado_at, g.visto_at);
    poner(f); poner({ ...fila(libro(1), null, { ahora: AHORA }), datos: '{}' });
    const lista = await fetchVintageIndex({ env: { ORDERS_DB: d1 }, data: {} }, { now: AHORA });
    assert.equal(lista.length, 2);
    assert.deepEqual(lista.find(b => b.id === 'MLU900').categorias, rutas);
    assert.deepEqual(lista.find(b => b.id === 'MLU901').categorias, []);
});

test('si el clasificador no encuentra tema, se usa el género que trae Mercado Libre', async () => {
    const { categoriasDe, temaPorGenero } = await import('../../scripts/vintage-cloud/web.mjs');
    const g = (gen, sub) => [{ id: 'BOOK_GENRE', value_name: gen }, ...(sub ? [{ id: 'BOOK_SUBGENRES', value_name: sub }] : [])];
    assert.equal(temaPorGenero(g('Manga y cómic', 'Shonen')), 'comics-manga');
    assert.equal(temaPorGenero(g('Arte y diseño')), 'arte-diseno-fotografia');
    assert.equal(temaPorGenero(g('Académico', 'Psicología')), 'psicologia');
    assert.equal(temaPorGenero(g('Literatura', 'Filosofía')), 'filosofia-ciencias-sociales');
    assert.equal(temaPorGenero(g('Infantil', 'Religión')), 'infantil-juvenil');
    assert.equal(temaPorGenero(g('Académico')), null);
    assert.equal(temaPorGenero(g('Biografías')), null);
    assert.equal(temaPorGenero(undefined), null);
    const base = { id: 'MLU1', title: 'Zzqx Vvkj', author: 'Autora Real', publisher: 'Sello', isbn: ISBN[0] };
    assert.deepEqual(categoriasDe(base), [['otros-libros']]);
    assert.deepEqual(categoriasDe({ ...base, attributes: g('Historia') }), [['historia']]);
    // Con tema propio del clasificador, el género no lo pisa.
    const propio = categoriasDe({ ...base, title: 'Tarot para principiantes' });
    assert.deepEqual(categoriasDe({ ...base, title: 'Tarot para principiantes', attributes: g('Historia') }), propio);
});
