// Control diario de stock de Agrícola Jerez (Seba, 23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { correr, leerEstado, librosPublicados } from '../../hermes-monitor/jerez-stock.mjs';

const ean = n => `97884000000${String(n).padStart(2, '0')}`;
const html = (n, dice, precio = '19,50') => `<li>ISBN: ${ean(n)}</li><li><span>Disponibilidad:</span> <strong class="label">${dice}</strong></li><span class="price-new">${precio} €</span>`;
const libros = Array.from({ length: 10 }, (_, n) => ({ item_id: `MLU${n}`, ean: ean(n), titulo: `Libro ${n}`, url: `u${n}` }));

function armar({ dice = {}, precio = {}, seller = 2341378249, putFalla = false } = {}) {
    const db = new DatabaseSync(':memory:'), items = Object.fromEntries(libros.map(l => [l.item_id, { id: l.item_id, seller_id: seller, status: 'active' }]));
    const puts = [], mails = [], esperas = [], lecturas = {};
    return { items, puts, mails, esperas, dice, precio, op: {
        libros, log() {}, real: true, query: async (sql, p = []) => db.prepare(sql).all(...p),
        esperar: async ms => { esperas.push(ms); },
        leer: async u => { const n = Number(u.slice(1)); lecturas[n] = (lecturas[n] ?? 0) + 1; const d = [dice[n] ?? 'Disponible'].flat(); const v = d[Math.min(lecturas[n], d.length) - 1]; return typeof v === 'number' ? { status: v, html: '' } : { status: 200, html: html(n, v, precio[n]) }; },
        enviar: async m => { mails.push(m); return 'enviado'; },
        ml: { get: async p => (p === '/users/me' ? { id: 2341378249 } : { ...items[p.split('/').pop()] }), put: async (p, b) => { if (putFalla) throw Object.assign(new Error('x'), { code: 'http_500' }); puts.push([p, b]); Object.assign(items[p.split('/').pop()], b); } },
    } };
}

test('lee el estado solo de la ficha del mismo libro', () => {
    assert.deepEqual(leerEstado({ status: 200, html: html(1, 'Disponible', '1.119,50') }, ean(1)), { estado: 'disponible', pvp: 1119.5 });
    assert.equal(leerEstado({ status: 200, html: html(1, 'Agotado') }, ean(1)).estado, 'agotado');
    assert.equal(leerEstado({ status: 200, html: html(1, 'Bajo petición') }, ean(1)).estado, 'bajo_peticion');
    assert.equal(leerEstado({ status: 404, html: '' }, ean(1)).estado, 'sin_ficha');
    for (const r of [{ status: 200, html: html(2, 'Agotado') }, { status: 403, html: html(1, 'Agotado') }, { status: 200, html: 'verificación' }, { status: 0 }, { status: 200, html: html(1, 'Otra cosa') }]) assert.equal(leerEstado(r, ean(1)).estado, 'ilegible');
});

test('solo mira lo publicado con fuente jerez', () => {
    const lista = [{ ean: ean(1), titulo: 'Uno', url_portada: ['tapas-jerez/x.jpg', 'https://www.agricolajerez.com/es/products/uno/image-max'] }];
    const r = librosPublicados({ a: { item_id: 'MLU1', fuente: 'jerez', ean: ean(1) }, b: { item_id: 'MLU2', fuente: 'celesa', ean: ean(1) }, c: { omitido: 'x', fuente: 'jerez', ean: ean(1) } }, lista);
    assert.deepEqual(r, [{ item_id: 'MLU1', ean: ean(1), titulo: 'Uno', url: 'https://www.agricolajerez.com/product/uno' }]);
});

test('pausa lo agotado, lo que está bajo petición y lo que perdió la ficha; espera 10 segundos y avisa una sola vez', async () => {
    const a = armar({ dice: { 1: 'Agotado', 2: 'Bajo petición', 3: 404 } });
    const r = await correr(a.op);
    assert.deepEqual(a.puts.map(p => p[0]), ['/items/MLU1', '/items/MLU2', '/items/MLU3']);
    assert.ok(a.puts.every(p => p[1].status === 'paused'));
    assert.deepEqual(r.res.pausas, { pausada: 3 });
    assert.ok(a.esperas.length === 12 && a.esperas.every(ms => ms === 10000));
    assert.equal(a.mails.length, 1);
    await correr(a.op);
    assert.deepEqual([a.puts.length, a.mails.length], [3, 1], 'lo ya pausado no se repite');
});

test('una lectura aislada no pausa y sin --real no se escribe nada', async () => {
    const a = armar({ dice: { 1: ['Agotado', 'Disponible'], 2: [500, 'Agotado'] } });
    await correr(a.op);
    assert.equal(a.puts.length, 0);
    const b = armar({ dice: { 1: 'Agotado' } });
    const r = await correr({ ...b.op, real: false });
    assert.deepEqual([r.res.pausas, b.puts.length, b.mails.length], [{ se_pausaria: 1 }, 0, 0]);
});

test('si la web de Jerez no se lee bien o todo figura agotado, no pausa nada y avisa', async () => {
    const a = armar({ dice: Object.fromEntries(libros.map((_, n) => [n, 403])) });
    const r = await correr(a.op);
    assert.deepEqual([r.res.raro, a.puts.length, a.mails.length, r.filas.length], ['no_se_pudo_leer', 0, 1, 5], 'a las cinco seguidas deja de insistir');
    const b = armar({ dice: Object.fromEntries(libros.map((_, n) => [n, 'Agotado'])) });
    assert.deepEqual([(await correr(b.op)).res.raro, b.puts.length], ['demasiados_agotados', 0]);
});

test('si vuelve o cambia de precio avisa, sin reactivar ni tocar el precio', async () => {
    const a = armar({ dice: { 1: 'Agotado' } });
    await correr(a.op);
    a.dice[1] = 'Disponible'; a.precio[2] = '25,00';
    const r = await correr(a.op);
    assert.deepEqual([r.res.vuelven, r.res.precio_cambio, a.puts.length, a.items.MLU1.status], [1, 1, 1, 'paused']);
    assert.match(a.mails[1].texto, /de nuevo: Libro 1[\s\S]*de 19\.5 a 25 euros/);
    assert.equal((await correr(a.op)).avisos.length, 0, 'no repite el aviso');
});

test('si no se pudo pausar lo dice y lo reintenta; nunca toca otra cuenta', async () => {
    const a = armar({ dice: { 1: 'Agotado' }, putFalla: true });
    assert.match((await correr(a.op)).avisos[0], /NO se pudo pausar/);
    assert.equal((await correr(a.op)).avisos.length, 1);
    const b = armar({ dice: { 1: 'Agotado' }, seller: 440298103 });
    await assert.rejects(correr(b.op), { code: 'publicacion_en_cuenta_equivocada' });
    assert.equal(b.puts.length, 0);
});
