import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ESQUEMA_DIRECTOS, claveAutor, textoBusca } from '../_shared/libros-directos.js';
import { TEMAS_ENCARGO, temaFrase } from '../_shared/encargo-temas.js';
import { CATEGORIES } from '../../scripts/categorize/taxonomy.js';
import { onTema } from '../libros-por-encargo.js';
import { onRequest as sitemap } from '../sitemap-categories.xml.js';
import { llmsTxt, onRequest as llms } from '../llms.txt.js';
import { renderPage } from '../libro/[[path]].js';

globalThis.caches = { default: { match: async () => null, put: async () => {} } };
function ctxDe(url, n = 60) {
    const db = new DatabaseSync(':memory:'), ahora = Date.now();
    for (const s of ESQUEMA_DIRECTOS) db.exec(s);
    for (let i = 0; i < n; i++) {
        const isbn = `978${String(i).padStart(10, '0')}`, t = `Crónica ${i}`;
        db.prepare('INSERT INTO web_directo VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(`LIB${isbn}`, isbn, t, 'Ana Mar', claveAutor('Ana Mar'), textoBusca(t, 'Ana Mar'), 'historia', null, 2000 + i, 18, '{}', 1, ahora, ahora);
    }
    return { request: new Request(url), env: { APP_ENV: 'production', ORDERS_DB: { prepare: s => ({ bind: (...p) => ({ all: async () => ({ results: db.prepare(s).all(...p) }), first: async () => db.prepare(s).get(...p) ?? null }), all: async () => ({ results: db.prepare(s).all() }) }) } }, data: {}, waitUntil() {} };
}
const U = 'https://www.amadolibros.com/libros-por-encargo/historia';

test('la página de un tema enlaza todos sus libros con precio y plazo', async () => {
    const r1 = await onTema(ctxDe(U), 'historia'), h1 = await r1.text(), h2 = await (await onTema(ctxDe(`${U}?page=2`), 'historia')).text();
    assert.equal(r1.status, 200);
    const ids = h => new Set([...h.matchAll(/\/libro\/(LIB\d+)\//g)].map(m => m[1]));
    assert.equal(new Set([...ids(h1), ...ids(h2)]).size, 60);
    assert.match(h1, /Libros de historia por encargo en Uruguay/); assert.match(h1, /\$2\.000/); assert.match(h1, /unos 18 días/); assert.match(h1, /4,9\/5 en Google/);
    assert.match(h1, /content="index, follow"/); assert.match(h2, /rel="canonical" href="[^"]*historia\?page=2"/);
    assert.doesNotMatch(h1, /únicamente|sólo|garantizad|AggregateRating|undefined|Vintage<\/h/);
    for (const m of h1.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(m[1]);
    const completo = ctxDe(`${U}?page=3`); completo.data.__vintageWeb = Promise.resolve([{ id: 'MLU1', title: 'Otro', price: 900, categorias: [['derecho']] }]);
    assert.equal((await onTema(completo, 'historia')).status, 404);
    const cortado = await onTema(ctxDe(`${U}?page=3`), 'historia');
    assert.equal(cortado.status, 503, 'si una fuente no contestó, la página no se da por inexistente'); assert.equal(cortado.headers.get('retry-after'), '60');
    assert.match(await (await onTema(ctxDe(U, 1), 'historia')).text(), /Reunimos 1 libro de historia/);
    assert.equal((await onTema(ctxDe(U), 'inventado')).status, 404);
    assert.equal((await onTema(ctxDe(`${U}?page=1`), 'historia')).status, 301);
    assert.equal((await onTema(ctxDe(U, 0), 'historia')).status, 503);
});

test('el mapa del sitio y llms.txt ofrecen los temas que tienen libros', async () => {
    const x = await (await sitemap(ctxDe(U))).text(), t = await (await llms(ctxDe(U))).text();
    assert.match(x, /libros-por-encargo\/historia</); assert.doesNotMatch(x, /libros-por-encargo\/derecho/);
    assert.match(t, /libros-por-encargo\/historia\)/); assert.doesNotMatch(t, /libros-por-encargo\/derecho/); assert.match(t, /4,9 de 5 en Google, con \d+ reseñas al \d\d\/\d\d\/\d{4}/);
    assert.match(llmsTxt(), /Libros por encargo/);
    for (const [id, name] of TEMAS_ENCARGO) assert.equal(CATEGORIES.find(c => c.id === id)?.name, name);
    assert.equal(temaFrase('infantil-juvenil'), 'literatura infantil y juvenil');
});

test('la ficha por encargo responde cómo conseguir el libro y muestra la reputación sin marcarla', () => {
    const item = { id: 'LIB9788433948939', title: 'Missitalia', author: 'Claudia Durastanti', isbn: '9788433948939', price: 3672, currency: 'UYU', condition: 'new', status: 'paused', available_quantity: 0, plazo_dias: 18, indexable: true, origen_web: 'directo', categorias: [['literatura-ficcion']] };
    const h = renderPage(item, 'missitalia', false, '', '', [], null, []);
    assert.match(h, /<title>Missitalia, Claudia Durastanti \| Por encargo en Uruguay \| Amado Libros<\/title>/);
    assert.match(h, /Cómo conseguir este libro en Uruguay/); assert.match(h, /4,9\/5 en Google/); assert.match(h, /href="\/libros-por-encargo\/literatura-ficcion"/);
    const ld = [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(m => JSON.parse(m[1]));
    assert.equal(ld[0].offers.deliveryLeadTime.value, 18); assert.equal(ld[0].aggregateRating, undefined); assert.equal(ld[0].review, undefined);
    assert.deepEqual(ld[1].itemListElement.map(x => x.name), ['Inicio', 'Libros por encargo', 'Missitalia']);
    const activo = renderPage({ ...item, id: 'MLU123', origen_web: undefined, status: 'active', available_quantity: 1 }, 'missitalia', false, '', '', [], null, []);
    assert.doesNotMatch(activo, /Cómo conseguir este libro en Uruguay|Por encargo en Uruguay/);
});
