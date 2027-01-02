import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { ESQUEMA_DIRECTOS, claveAutor, textoBusca } from '../_shared/libros-directos.js';
import { fraseLlegada, llegadaEstimada } from '../_shared/encargo-llegada.js';
import { MESAS, MESA_MINIMO, librosDeMesas, mesaPath } from '../_shared/encargo-mesas.js';
import { TEMAS_ENCARGO } from '../_shared/encargo-temas.js';
import { listaWaHtml, onMesa, onMesas, onTema } from '../libros-por-encargo.js';
import { onRequest as sitemap } from '../sitemap-categories.xml.js';
import { renderPage } from '../libro/[[path]].js';

globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const TERAPIA = MESAS[0];
/** Una base con los primeros `n` libros de la mesa de terapia y, si se pide, sin vigencia. */
function ctxDe(url, n = 10, { viejo = false } = {}) {
    const db = new DatabaseSync(':memory:'), ahora = Date.now(), visto = viejo ? ahora - 10 * 24 * 3600e3 : ahora;
    for (const s of ESQUEMA_DIRECTOS) db.exec(s);
    TERAPIA.isbns.slice(0, n).forEach((isbn, i) => db.prepare('INSERT INTO web_directo VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(`LIB${isbn}`, isbn, `Calma ${i}`, 'Ana Mar', claveAutor('Ana Mar'), textoBusca(`Calma ${i}`, 'Ana Mar'), 'psicologia', null, 2000 + i, 18, '{}', 1, ahora, visto));
    const ORDERS_DB = { prepare: s => ({ bind: (...p) => ({ all: async () => ({ results: db.prepare(s).all(...p) }), first: async () => db.prepare(s).get(...p) ?? null }), all: async () => ({ results: db.prepare(s).all() }) }) };
    return { request: new Request(url), env: { APP_ENV: 'production', ORDERS_DB }, data: {}, waitUntil() {} };
}
const U = 'https://www.amadolibros.com/libros-para';

test('la fecha estimada suma el plazo en hora de Montevideo y evita el fin de semana', () => {
    // Sábado 2/1/2027 a las 01:30 UTC todavía es viernes 1/1 en Montevideo: 18 días después es martes 19.
    assert.deepEqual(llegadaEstimada(18, Date.UTC(2027, 0, 2, 1, 30)), { iso: '2027-01-19', texto: 'martes 19 de enero' });
    // Lunes 4/1 + 19 días cae sábado 23: pasa al lunes 25. Y + 20 cae domingo 24: también lunes 25.
    assert.equal(llegadaEstimada(19, Date.UTC(2027, 0, 4, 15)).iso, '2027-01-25');
    assert.equal(llegadaEstimada(20, Date.UTC(2027, 0, 4, 15)).texto, 'lunes 25 de enero');
    assert.equal(llegadaEstimada(18, Date.UTC(2027, 7, 20, 15)).texto, 'martes 7 de setiembre');
    for (const sinPlazo of [0, null, undefined, 'x', -3, 400]) { assert.equal(llegadaEstimada(sinPlazo), null); assert.equal(fraseLlegada(sinPlazo), ''); }
    assert.equal(fraseLlegada(18, Date.UTC(2027, 0, 4, 15)), 'Si lo encargás hoy, lo recibimos cerca del viernes 22 de enero (unos 18 días)');
});

test('las mesas son listas cuidadas: sin repetidos, con tema válido y texto en positivo', () => {
    assert.ok(MESAS.length >= 6);
    assert.equal(new Set(MESAS.map(m => m.slug)).size, MESAS.length);
    for (const m of MESAS) {
        assert.match(m.slug, /^quien-[a-z-]+$/); assert.ok(TEMAS_ENCARGO.has(m.tema), m.slug);
        assert.ok(m.isbns.length >= 12, m.slug); assert.equal(new Set(m.isbns).size, m.isbns.length, m.slug);
        for (const isbn of m.isbns) assert.match(isbn, /^97[89]\d{10}$/);
        assert.doesNotMatch(`${m.nombre} ${m.bajada}`, /únicamente|sólo|\bsolo\b|garantiz/i);
    }
});

test('una mesa muestra sus libros a la venta, en el orden elegido, con fecha y alta a la lista', async () => {
    const r = await onMesa(ctxDe(`${U}/${TERAPIA.slug}`), TERAPIA.slug), h = await r.text();
    assert.equal(r.status, 200);
    assert.deepEqual([...h.matchAll(/<h2><a href="\/libro\/LIB(\d+)\//g)].map(m => m[1]), TERAPIA.isbns.slice(0, 10));
    assert.match(h, /<h1>Libros para quien empieza terapia<\/h1>/); assert.match(h, /Son 10 libros/); assert.match(h, /\$2\.000/);
    assert.match(h, /Si lo encargás hoy, lo recibimos cerca del (lunes|martes|miércoles|jueves|viernes) \d+ de [a-z]+ \(unos 18 días\)/);
    assert.match(h, /content="index, follow"/); assert.match(h, new RegExp(`rel="canonical" href="https://www.amadolibros.com${mesaPath(TERAPIA)}"`));
    assert.match(h, /Novedades de psicología por WhatsApp/); assert.match(h, /href="\/libros-por-encargo\/psicologia"/);
    assert.doesNotMatch(h, /únicamente|sólo|garantizad|AggregateRating|undefined/);
    for (const m of h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) JSON.parse(m[1]);
    assert.equal((await onMesa(ctxDe(`${U}/x`), 'inventada')).status, 404);
    const pocos = await onMesa(ctxDe(`${U}/${TERAPIA.slug}`, MESA_MINIMO - 1), TERAPIA.slug);
    assert.equal(pocos.status, 503, 'con pocos libros a la venta la mesa no se ofrece'); assert.equal(pocos.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal((await onMesa(ctxDe(`${U}/${TERAPIA.slug}`, 10, { viejo: true }), TERAPIA.slug)).status, 503, 'una lista vieja no ofrece precio');
    assert.equal((await onMesa({ request: new Request(U), env: {} }, TERAPIA.slug)).status, 503, 'sin base no rompe');
});

test('la portada de mesas, el tema y el mapa del sitio ofrecen las mesas que tienen libros', async () => {
    const r = await onMesas(ctxDe(U)), h = await r.text();
    assert.equal(r.status, 200); assert.match(h, new RegExp(`href="${mesaPath(TERAPIA)}"`));
    assert.doesNotMatch(h, new RegExp(`href="${mesaPath(MESAS[2])}"`), 'una mesa sin libros no se enlaza');
    assert.equal((await onMesas(ctxDe(U, 0))).status, 503);
    const tema = await (await onTema(ctxDe('https://www.amadolibros.com/libros-por-encargo/psicologia'), 'psicologia')).text();
    assert.match(tema, new RegExp(`href="${mesaPath(TERAPIA)}"`)); assert.match(tema, /id="lista-title">Novedades de psicología por WhatsApp/);
    const x = await (await sitemap(ctxDe(U))).text();
    assert.match(x, /\/libros-para</); assert.match(x, new RegExp(`${mesaPath(TERAPIA)}<`)); assert.doesNotMatch(x, new RegExp(`${mesaPath(MESAS[2])}<`));
    assert.doesNotMatch(await (await sitemap(ctxDe(U, 0))).text(), /libros-para/);
    const libros = await librosDeMesas(ctxDe(U, 3));
    assert.equal(libros.get(TERAPIA.slug).length, 3); assert.equal(libros.get(MESAS[1].slug).length, 0);
});

test('el alta a la lista sale con el pedido escrito por la persona y la ficha la enlaza', () => {
    const h = listaWaHtml('psicología', 'https://www.amadolibros.com/libros-por-encargo/psicologia?utm_source=x');
    const href = decodeURIComponent(/href="(https:\/\/wa\.me\/59899841325\?text=[^"]+)"/.exec(h)[1]);
    assert.match(href, /Motivo: Sumarme a la lista de novedades de psicología/); assert.match(href, /Quiero que me avisen por WhatsApp/);
    assert.doesNotMatch(href, /utm_source/); assert.match(h, /te das de baja cuando quieras/);
    const item = { id: 'LIB9788433948939', title: 'Missitalia', author: 'Claudia Durastanti', isbn: '9788433948939', price: 3672, currency: 'UYU', condition: 'new', status: 'paused', available_quantity: 0, plazo_dias: 18, indexable: true, origen_web: 'directo', categorias: [['literatura-ficcion']] };
    const ficha = renderPage(item, 'missitalia', false, '', '', [], null, []);
    assert.match(ficha, /Si lo encargás hoy, lo recibimos cerca del [a-zé]+ \d+ de [a-z]+ \(unos 18 días\) y coordinamos la entrega con vos\./);
    assert.match(ficha, /href="\/libros-por-encargo\/literatura-ficcion#lista-title">Recibir novedades de literatura y ficción por WhatsApp/);
});
