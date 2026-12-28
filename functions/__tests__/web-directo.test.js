import { cargarListasFicticias } from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { cargar, medir, motivoNo, precioDirecto, tapaMediana, temaPorRubro, tituloWeb, autorWeb, limpiarSinopsis } from '../../scripts/vintage-cloud/web-directo.mjs';
import { quoteMercadoLibre } from '../../worker-sync/publication-policy.js';
import { vintageCompetitivePolicy } from '../../worker-sync/vintage-pricing.js';
import { fetchDirecto } from '../_shared/libros-directos.js';
import { permanentImageUrl } from '../../shared/image-variants.js';

cargarListasFicticias();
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
    assert.equal(motivoNo(fila(0, { stock: '0' }), vacio), 'sin_stock');
    assert.equal(motivoNo(fila(0), vacio), null);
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

const TIENDA = 'https://sbslibreria.vteximg.com.br/arquivos/ids/77/a.jpg?v=1';
const producto = (isbn, extra = {}) => ({ ISBN: [isbn], Idioma: ['Español'], Tapa: ['Rústica'], 'Cantidad de páginas': ['176'], categories: ['/Historia y arqueología/Historia/', '/Historia y arqueología/'], items: [{ ean: isbn, images: [{ imageUrl: TIENDA }], sellers: [{ sellerId: '1', commertialOffer: { IsAvailable: true, AvailableQuantity: 3 } }] }], ...extra });
const tienda = (cambios = {}) => { const pedidos = []; return { pedidos, fetcher: async url => { const i = new URL(url).searchParams.get('ft'); pedidos.push(i); return cambios[i] === 'caida' ? new Response('', { status: 503 }) : Response.json([producto(i, cambios[i])]); } }; };
const relleno = Array.from({ length: 1000 }, (_, i) => fila(0, { isbn: `x${i}` }));
const correr = (b, t, extra = {}) => cargar({ real: true, query: b.query, ahora: AHORA, enLaWeb: async () => new Set(), filtroListo: () => true, pausa: 0, fetcher: t.fetcher, log: () => {}, ...extra });

test('la carga guarda el libro completo, la web lo lee y el simulacro no escribe', async () => {
    const b = base([...relleno, fila(0), fila(1), fila(2)]), t = tienda({ [ISBN[1]]: { items: [{ images: [], sellers: [] }] } });
    b.db.prepare('INSERT INTO librerias_libros VALUES(?,?,?)').run(ISBN[2], 'Texto propio del libro. '.repeat(12), null);
    const seco = await correr(b, t, { real: false });
    assert.deepEqual(b.escrituras.filter(x => !/^CREATE (TABLE|INDEX) IF NOT EXISTS/i.test(x.trim())), []); assert.ok(!b.escrituras.some(x => /web_directo/.test(x))); assert.equal(seco.res.nuevos, 2); assert.equal(seco.res.con_sinopsis, 1); assert.deepEqual(seco.res.no_sirvieron, { sin_tapa: 1 });
    assert.equal(t.pedidos[0], ISBN[2]); // primero el que tiene sinopsis
    const { res } = await correr(b, t);
    assert.equal(res.nuevos, 2);
    const ctx = { env: { ORDERS_DB: { prepare: s => ({ bind: (...p) => ({ first: async () => b.db.prepare(s).get(...p) ?? null }) }) } }, data: {} };
    const item = await fetchDirecto(ctx, 'LIB' + ISBN[2], { now: AHORA });
    assert.equal(item.price, precioDirecto(fila(2), vintageCompetitivePolicy(POLITICA)));
    assert.equal(item.plazo_dias, 18); assert.equal(item.indexable, true); assert.equal(item.pages, 176); assert.equal(item.bibliographic.format, 'Tapa blanda');
    assert.deepEqual(item.categorias[0][0], 'historia'); assert.match(item.pictures[0], /77-700-auto/);
    const antes = t.pedidos.length, otra = await correr(b, t);
    assert.equal(otra.res.nuevos, 0); assert.equal(otra.res.ya_cargados, 2); assert.equal(t.pedidos.length, antes); // ni los cargados ni los descartados se vuelven a consultar
});

test('al día siguiente cambia el precio, retira lo que ya no corresponde y deja a consultar lo que salió de la lista', async () => {
    const b = base([...relleno, fila(0), fila(1), fila(2)]), t = tienda();
    await correr(b, t);
    b.db.prepare('UPDATE sbs_supplier_stock SET data_json=? WHERE isbn=?').run(JSON.stringify(fila(0, { listArs: 120000 })), ISBN[0]);
    b.db.prepare('DELETE FROM sbs_supplier_stock WHERE isbn=?').run(ISBN[1]);
    const { res } = await correr(b, t, { ahora: AHORA + 3600e3, enLaWeb: async () => new Set([ISBN[2]]) });
    assert.equal(res.salen, 1); assert.equal(res.cambian_precio, 2); assert.equal(res.sin_precio_hoy, 1);
    const f = Object.fromEntries(b.db.prepare('SELECT isbn,precio_web,visto_at FROM web_directo').all().map(x => [x.isbn, x]));
    assert.equal(f[ISBN[0]].precio_web, precioDirecto(fila(0, { listArs: 120000 }), vintageCompetitivePolicy(POLITICA)));
    assert.equal(f[ISBN[0]].visto_at, AHORA + 3600e3); assert.equal(f[ISBN[1]].precio_web, 0); assert.equal(f[ISBN[2]], undefined);
});

test('respeta el cupo y, si la tienda se cae, no descarta libros', async () => {
    const b = base([...relleno, fila(0), fila(1), fila(2)]);
    assert.equal((await correr(b, tienda(), { cupo: 1 })).res.nuevos, 1);
    const d = base([...relleno, fila(0), fila(1), fila(2)]);
    await correr(d, tienda(), { cupo: 2 });
    assert.equal((await correr(d, tienda(), { cupo: 2, ahora: AHORA + 3600e3 })).res.nuevos, 0); // el cupo es por día
    assert.equal((await correr(d, tienda(), { cupo: 2, ahora: AHORA + 86400e3 })).res.nuevos, 1);
    const c = base([...relleno, fila(0)]), r = await correr(c, tienda({ [ISBN[0]]: 'caida' }));
    assert.deepEqual(r.res.no_sirvieron, { la_tienda_no_respondio: 1 });
    assert.equal(c.db.prepare('SELECT COUNT(*) n FROM web_directo_sondeo').get().n, 0);
});

test('tema por rubro, tapa a 700 px y miniaturas del número propio', () => {
    assert.equal(temaPorRubro(['/Sociedad y ciencias sociales/', '/Sociedad y ciencias sociales/Psicología/']), 'psicologia');
    assert.equal(temaPorRubro(['/compromislibros/ILSE/']), null);
    assert.equal(tapaMediana(TIENDA), 'https://sbslibreria.vteximg.com.br/arquivos/ids/77-700-auto/a.jpg?v=1');
    assert.equal(tapaMediana('https://sbslibreria.vteximg.com.br/arquivos/ids/77-55-55/a.jpg'), 'https://sbslibreria.vteximg.com.br/arquivos/ids/77-700-auto/a.jpg');
    assert.match(permanentImageUrl(`https://www.amadolibros.com/book-cover/LIB${ISBN[0]}/cover.jpg`, { width: 240 }), /variant=v1-240-q85/);
});

test('títulos en mayúsculas y autores con el apellido adelante', () => {
    assert.equal(tituloWeb('LOS QUE DUERMEN II (PB)'), 'Los Que Duermen II');
    assert.equal(tituloWeb("GUERRA CIVIL, L'AMOUR"), "Guerra Civil, L'amour");
    assert.equal(tituloWeb('La casa del río'), 'La casa del río');
    assert.equal(tituloWeb('Naturaleza De La Conciencia, La 2/Ed.'), 'La Naturaleza De La Conciencia');
    assert.equal(tituloWeb('BARCO EBRIO Y OTROS POEMAS, EL'), 'El Barco Ebrio Y Otros Poemas');
    assert.equal(tituloWeb('Mundo Y Niña Mariposa - Td'), 'Mundo Y Niña Mariposa');
    assert.equal(autorWeb('CONVERTINI, HORACIO'), 'Horacio Convertini');
    assert.equal(autorWeb('PEREZ, ANA / GOMEZ, LUIS'), 'Perez, Ana / Gomez, Luis');
});

test('sinopsis de la ficha: se limpia, se guarda y completa los que entraron sin ella', async () => {
    const cuerpo = 'Una novela sobre una casa junto al agua y la familia que la habita. '.repeat(5).trim(), f = { title: 'CASA DEL RIO, LA', isbn: ISBN[0] };
    assert.equal(limpiarSinopsis(`LA CASA DEL RÍO - 978-84-15140-15-3\n\n${cuerpo}\nEdad recomendada: Adultos.`, f), cuerpo);
    assert.equal(limpiarSinopsis(`${cuerpo}\nEdad recomendada: A partir de 14 años.`, f), `${cuerpo}\nEdad recomendada: A partir de 14 años.`);
    assert.equal(limpiarSinopsis('Muy corta.', f), null);
    for (const malo of ['Comprala en SBS.', 'Ver www.sitio.com', 'A $ 500']) assert.equal(limpiarSinopsis(`${cuerpo} ${malo}`, f), null);
    const b = base([...relleno, fila(0), fila(1)]);
    await correr(b, tienda());
    assert.equal(b.db.prepare('SELECT SUM(indexable) n FROM web_directo').get().n, 0);
    b.db.exec("UPDATE web_directo SET datos=json_remove(datos,'$.sinopsis_buscada')"); // como quedaron las dos primeras tandas
    const t = tienda({ [ISBN[0]]: { Sinopsis: [cuerpo] } });
    const { res } = await correr(b, t);
    assert.equal(res.sinopsis_completadas, 1); assert.equal(res.sinopsis_no_hay, 1);
    const r = b.db.prepare("SELECT indexable,json_extract(datos,'$.description') d,json_extract(datos,'$.publisher') p FROM web_directo WHERE isbn=?").get(ISBN[0]);
    assert.equal(r.indexable, 1); assert.equal(r.d, cuerpo); assert.equal(r.p, 'Sello');
    const antes = t.pedidos.length; await correr(b, t); assert.equal(t.pedidos.length, antes); // una sola vez
    const c = base([...relleno, fila(0)]);
    assert.equal((await correr(c, tienda({ [ISBN[0]]: { Sinopsis: [cuerpo] } }))).res.con_sinopsis, 1);
});
