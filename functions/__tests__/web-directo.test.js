import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { medir, motivoNo, precioDirecto } from '../../scripts/vintage-cloud/web-directo.mjs';
import { quoteMercadoLibre } from '../../worker-sync/publication-policy.js';
import { vintageCompetitivePolicy } from '../../worker-sync/vintage-pricing.js';

const POLITICA = { supplierDiscount: .25, arsPerUyu: 40, usdPerUyu: 42, freightUsdKg: 15, laborUyu: 0, margin: .23, mlFee: .17, deliveryUyu: 270, minimumContributionUyu: 200, minimumSaleUyu: 1600, roundUyu: 10, availabilityDays: 18, additionalPricePct: 0, listingTypeId: 'gold_special', catalogListing: 'required_only' };
const ISBN = ['9788415140153', '9788499809991', '9788491050292'];
const fila = (n, extra = {}) => ({ isbn: ISBN[n], title: `La casa del río ${n}`, author: 'Autora Real', publisher: 'Sello', listArs: 60000, weightKg: .4, stock: '5', ...extra });
const AHORA = Date.parse('2026-12-26T12:00:00Z');

function base(filas, fecha = '2026-12-26T03:00:00Z') {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE ml_vintage_pub_runs(seller_id TEXT,policy_json TEXT,updated_at INTEGER);CREATE TABLE sbs_supplier_feeds(id TEXT,source_date TEXT,expected_rows INTEGER);
      CREATE TABLE sbs_supplier_stock(feed_id TEXT,isbn TEXT,data_json TEXT);CREATE TABLE vintage_web(isbn TEXT);CREATE TABLE vintage_cola(isbn TEXT,estado TEXT,motivo TEXT);
      CREATE TABLE librerias_libros(isbn TEXT,sinopsis TEXT,tapa TEXT)`);
    db.prepare('INSERT INTO ml_vintage_pub_runs VALUES(?,?,1)').run('2341378249', JSON.stringify(POLITICA));
    db.prepare('INSERT INTO sbs_supplier_feeds VALUES(?,?,?)').run('f1', fecha, filas.length);
    for (const f of filas) db.prepare('INSERT INTO sbs_supplier_stock VALUES(?,?,?)').run('f1', f.isbn, JSON.stringify(f));
    const escrituras = [];
    return { db, escrituras, query: async (sql, p = []) => { if (!/^\s*(SELECT|CREATE TABLE IF NOT EXISTS ml_vintage_pi|PRAGMA)/i.test(sql)) escrituras.push(sql); return db.prepare(sql).all(...p); } };
}

test('el precio directo es el de Vintage sin rival más 20 %', () => {
    const politica = vintageCompetitivePolicy(POLITICA), f = fila(0);
    assert.equal(precioDirecto(f, politica), Math.round(quoteMercadoLibre(f, politica).price * 1.2));
    assert.ok(precioDirecto({ ...f, listArs: 10 }, politica) >= 1920); // el mínimo de Vintage también vale
    assert.equal(precioDirecto({ ...f, listArs: NaN }, politica), null);
});

test('no entra lo repetido, lo bloqueado, lo frenado por el filtro ni lo que no tiene autor', () => {
    const ctx = { enWeb: new Set([ISBN[0]]), bloqueados: new Set([ISBN[1]]), frenados: new Set([ISBN[2]]) };
    const vacio = { enWeb: new Set(), bloqueados: new Set(), frenados: new Set() };
    assert.equal(motivoNo(fila(0), ctx), 'ya_en_la_web');
    assert.equal(motivoNo(fila(1), ctx), 'bloqueado');
    assert.equal(motivoNo(fila(2), ctx), 'frenado_por_el_filtro');
    assert.equal(motivoNo(fila(0, { author: '' }), vacio), 'sin_autor');
    assert.equal(motivoNo(fila(0, { isbn: '123' }), vacio), 'sin_isbn_de_libro');
});

test('la medición no imprime costos ni títulos y una lista vieja la frena', async () => {
    const lineas = [];
    const filas = Array.from({ length: 1000 }, (_, i) => fila(0, { isbn: `x${i}` }));
    const b = base([...filas, fila(1), fila(2)]);
    const r = await medir({ query: b.query, ahora: AHORA, enLaWeb: async () => new Set(), filtroListo: () => true, pausa: 0, ficha: async () => ({ pictures: [{}], attributes: [] }), log: l => lineas.push(l) }).catch(e => e);
    if (r instanceof Error) throw r;
    assert.equal(r.en_la_lista, 1002);
    assert.doesNotMatch(lineas.join(''), /casa del|listArs|60000|cost/i);
    await assert.rejects(medir({ query: base([...filas, fila(1)], '2026-12-01T03:00:00Z').query, ahora: AHORA, enLaWeb: async () => new Set(), filtroListo: () => true, log: () => {} }), /sin_lista_sbs_vigente/);
});
