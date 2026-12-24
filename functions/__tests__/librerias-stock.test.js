// Librerías de España: lista de altas, precio y stock que sube y baja (Seba, 23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { armarLista, sinFicha } from '../../scripts/librerias/exportar.mjs';
import { precioLibreria, pesoCreible } from '../../scripts/librerias/precio.mjs';
import { FUENTES } from '../../scripts/librerias/fuentes.mjs';
import { guardarUrls, guardarFicha, preparar, proximas, TABLA, TABLA_PUBLICADAS } from '../../scripts/librerias/catalogo.mjs';
import { correr } from '../../scripts/librerias/stock.mjs';

const DIA = 86400000, T = 1e12;
const isbn = n => { const b = `97884000${String(n).padStart(4, '0')}`; return b + (10 - [...b].reduce((a, c, i) => a + c * (i % 2 ? 3 : 1), 0) % 10) % 10; };

test('precio: $ 1.300 limpios después de libro, envíos, flete y comisión', () => {
    const p = precioLibreria({ pvp: 19.5, pesoG: 400, envioEur: 7 });
    const queda = p * (1 - 0.183) - (19.5 + 7) * 46.49 - 0.5 * 16 * 42.5 - 230;
    assert.ok(queda >= 1300 && queda < 1310, String(queda));
    assert.equal(precioLibreria({ pvp: 19.5, pesoG: 0, envioEur: 7 }), null, 'sin peso no hay precio');
    assert.deepEqual([pesoCreible(400, 300), pesoCreible(40, 300), pesoCreible(5000, 200), pesoCreible(null, 200)], [true, false, false, false]);
});

test('la lista toma solo lo que tiene stock, lectura reciente, peso y tema que sirve', () => {
    const f = (n, x = {}) => ({ fuente: 'marcialpons', isbn: isbn(n), titulo: `Libro ${n}`, autor: 'A', editorial: 'E', paginas: 300, materia: 'Economía', pvp: 20, disponible: 1, peso_g: 400, leido_at: T, ...x });
    const { libros, afuera } = armarLista([f(1), f(2, { disponible: 0 }), f(3, { leido_at: T - 4 * DIA }), f(4, { peso_g: null }), f(5, { titulo: 'Código Penal 2026' }), f(6, { materia: 'Derecho / Oposiciones' }),
        f(7, { fuente: 'sanz', peso_g: null, pvp: 18 }), f(7, { disponible: 0 }), f(1, { fuente: 'sanz', pvp: 30 }), f(8, { fuente: 'otra' })], { ahora: T });
    assert.deepEqual(libros.map(l => [l.ean, l.compra, l.peso_g]), [[isbn(1), 'marcialpons', 400], [isbn(7), 'sanz', 400]], 'el peso puede venir de otra librería con el mismo ISBN');
    assert.deepEqual(afuera, { sin_stock: 2, lectura_vieja: 1, sin_peso_verificado: 1, tema_excluido: 2 });
    assert.ok(Object.values(FUENTES).every(x => x.espera_s >= 10), 'nunca menos de 10 segundos entre pedidos');
});

async function armar(n = 10, { seller = 2341378249 } = {}) {
    const db = new DatabaseSync(':memory:'), query = async (s, p = []) => db.prepare(s).all(...p);
    await preparar(query); await preparar(query);
    const url = i => `https://www.marcialpons.es/libros/x/${isbn(i)}/`, items = {}, publicadas = {}, puts = [], mails = [];
    await guardarUrls(query, 'marcialpons', Array.from({ length: n }, (_, i) => ({ url: url(i), lastmod: '2026-12-01' })), T);
    let t = T;
    const leer = async (i, disponible, pvp = 20) => guardarFicha(query, url(i), { isbn: isbn(i), titulo: `Libro ${i}`, pvp, disponible, peso_fuente: 400, paginas: 300 }, t += 1000);
    for (let i = 0; i < n; i++) {
        await leer(i, true); await leer(i, true);
        items[`MLU${i}`] = { id: `MLU${i}`, seller_id: seller, status: 'active' };
        publicadas[`arnoia:${isbn(i)}`] = { item_id: `MLU${i}`, ean: isbn(i), fuente: 'librerias', compra: 'marcialpons', precio: precioLibreria({ pvp: 20, pesoG: 400, envioEur: 5 }), ts: T };
    }
    publicadas.otra = { item_id: 'MLU99', ean: isbn(1), fuente: 'celesa', compra: 'celesa' };
    const ml = { get: async p => (p === '/users/me' ? { id: 2341378249 } : { ...items[p.split('/').pop()] }), put: async (p, b) => { puts.push([p.split('/').pop(), b.status]); Object.assign(items[p.split('/').pop()], b); } };
    const op = { publicadas, ml, query, real: true, log() {}, freno: async () => null, vetados: async () => new Set(), enviar: async m => { mails.push(m); return 'enviado'; } };
    return { db, query, items, puts, mails, leer, url, op, correr: (x = {}) => correr({ ...op, ahora: t, ...x }) };
}

test('baja lo que la librería ya no tiene y lo vuelve a subir cuando vuelve, siempre con dos lecturas', async () => {
    const a = await armar();
    await a.leer(3, false); await a.correr();
    assert.deepEqual(a.puts, [], 'una sola lectura no alcanza');
    await a.leer(3, false); await a.correr();
    assert.deepEqual(a.puts, [['MLU3', 'paused']]);
    await a.correr(); await a.leer(3, true); await a.correr();
    assert.equal(a.puts.length, 1);
    await a.leer(3, true); await a.correr();
    assert.deepEqual(a.puts[1], ['MLU3', 'active']);
    assert.equal(a.db.prepare(`SELECT pausada_at FROM ${TABLA_PUBLICADAS} WHERE item_id='MLU3'`).get().pausada_at, null);
    assert.equal(a.db.prepare(`SELECT COUNT(*) n FROM ${TABLA_PUBLICADAS}`).get().n, 10, 'no sigue lo de otras fuentes');
});

test('no reactiva lo que pausó otro, ni con el freno del vigía, ni un ISBN vetado', async () => {
    const a = await armar();
    a.items.MLU1.status = 'paused'; await a.correr();
    assert.deepEqual(a.puts, []);
    await a.leer(2, false); await a.leer(2, false); await a.correr(); await a.leer(2, true); await a.leer(2, true);
    await a.correr({ freno: async () => ({ motivo: 'x' }) }); await a.correr({ vetados: async () => new Set([isbn(2)]) });
    assert.deepEqual(a.puts, [['MLU2', 'paused']]);
});

test('si falta casi todo de golpe no pausa nada y avisa; en simulacro no escribe en Mercado Libre; nunca toca otra cuenta', async () => {
    const a = await armar(20);
    for (let i = 0; i < 12; i++) { await a.leer(i, false); await a.leer(i, false); }
    const r = await a.correr();
    assert.deepEqual([r.res.raro, a.puts.length, a.mails.length], [['marcialpons'], 0, 1]);
    const b = await armar(); await b.leer(1, false); await b.leer(1, false);
    assert.deepEqual([(await b.correr({ real: false })).res.resultado, b.puts.length, b.mails.length], [{ se_pausaria: 1 }, 0, 0]);
    const c = await armar(10, { seller: 440298103 }); await c.leer(1, false); await c.leer(1, false);
    await assert.rejects(c.correr(), { code: 'publicacion_en_cuenta_equivocada' });
    assert.equal(c.puts.length, 0);
});

test('si el libro encarece avisa una vez y no toca el precio', async () => {
    const a = await armar();
    await a.leer(4, true, 30); await a.correr(); await a.correr();
    assert.equal(a.mails.length, 1);
    assert.match(a.mails[0].texto, /Encareció en Marcial Pons: Libro 4/);
    assert.deepEqual(a.puts, []);
});

test('el lector mira primero lo publicado, y enseguida otra vez si cambió', async () => {
    const a = await armar(4); await a.correr();
    await guardarUrls(a.query, 'marcialpons', [{ url: 'https://www.marcialpons.es/libros/nuevo/1/', lastmod: '2026-12-20' }], T);
    const luego = T + DIA;
    assert.deepEqual((await proximas(a.query, 'marcialpons', 5, luego)).length, 5);
    assert.equal((await proximas(a.query, 'marcialpons', 5, luego)).at(-1), 'https://www.marcialpons.es/libros/nuevo/1/');
    assert.equal(a.db.prepare(`SELECT racha FROM ${TABLA} WHERE url=?`).get(a.url(0)).racha, 2);
});

test('los que nadie tiene: sin ficha comprobada, con tapa permitida, y primero los que no están en los proveedores', () => {
    const l = (n, x = {}) => ({ ean: isbn(n), titulo: 'T', autor: 'A', editorial: 'E', compra: 'marcialpons', url_portada: ['https://p.test/t.jpg'], ...x });
    const publicadas = Object.fromEntries([1, 2, 4, 5, 6].map(n => [`arnoia:${isbn(n)}`, { sin_catalogo: true }]));
    publicadas[`arnoia:${isbn(7)}`] = { sin_catalogo: true, item_id: 'MLU7' };
    const r = sinFicha([l(1), l(2), l(3), l(4, { compra: 'libromotor' }), l(5, { url_portada: undefined }), l(6, { autor: '' }), l(7)], publicadas, new Set([isbn(1)]));
    assert.deepEqual(r.map(x => x.ean), [isbn(2), isbn(1)]);
});

test('SKU neutros: ninguno nombra al proveedor ni a la cuenta, y los controles de costos los reconocen', async () => {
    const { conSku, SKU, armarPayload, armarPayloadTradicional } = await import('../../hermes-monitor/lib.mjs');
    const { readFileSync } = await import('node:fs');
    const { origenDe } = await import('../../vintage-promos/src/costos.mjs');
    const { eanDeSku } = await import('../../precio-ganador/src/costos-proveedores.mjs');
    const e = isbn(1);
    assert.equal(conSku({ price: 1, seller_custom_field: 'x' }, SKU.librerias, e).seller_custom_field, `XNZTRYC-${e}`);
    const ficha = armarPayload({ producto: 'MLU1', precio: 1, categoria: 'MLU1196', nombre: 'T' }).seller_custom_field;
    const normal = armarPayloadTradicional({ ean: e, titulo: 'T', autor: 'A', editorial: 'E', precio: 1, imagenes: ['https://p.test/t.jpg'] }).seller_custom_field;
    assert.deepEqual([ficha, normal], ['VJRO-MLU1', `NOYHA-${e}`]);
    for (const c of Object.values(SKU)) assert.doesNotMatch(c, /arnoia|hermes|sbs|celesa|amado|vintage/i);
    assert.match(readFileSync(new URL('../../hermes-monitor/publicar.mjs', import.meta.url), 'utf8'), /if \(arnoia\) payload = conSku\(payload, librerias \? SKU\.librerias : SKU\.arnoia, isbn\)/);
    assert.deepEqual([normal, `ARNOIA-${e}`].map(x => eanDeSku(x, '(?:ARNOIA|NOYHA)')), [e, e]);
    assert.deepEqual([normal, ficha, `XNZTRYC-${e}`, 'ARNOIA-1', 'HERMES-1'].map(x => origenDe({ seller_custom_field: x })), ['arnoia', 'hermes', 'librerias', 'arnoia', 'hermes']);
});

test('los libros con tapa y los de ficha tienen cada uno su tope del día', async () => {
    const { readFileSync } = await import('node:fs');
    assert.match(readFileSync(new URL('../../hermes-monitor/publicar.mjs', import.meta.url), 'utf8'), /p\.fuente === fuenteConTope && Number\(p\.ts\) >= inicio && \(!librerias \|\| Boolean\(p\.tradicional\) === ambos\)/);
});
