// Sistema de librerías de España: lectores de fichas, catálogo central y lector cortés (Seba, 23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { leerTrevenque, leerPons, isbn13 } from '../../scripts/librerias/lectores.mjs';
import { correr, reglasRobots, permitida } from '../../scripts/librerias/leer.mjs';
import { TABLA } from '../../scripts/librerias/catalogo.mjs';

const fichaT = (isbn, extra = '') => `<h1 id="titulo">Libro de prueba &amp; m&aacute;s</h1><p id="autor"><span>Ana Autora</span></p>${extra}
 <dl><dt><i></i> Editorial:</dt><dd><span>Sello Uno</span></dd><dt>Año de edición: </dt><dd>2024</dd><dt>ISBN:</dt><dd>${isbn}</dd><dt>Páginas:</dt><dd>305</dd><dt>Materia</dt><dd>Fútbol</dd></dl>
 <script type="application/ld+json">{"@type":"Product","gtin13":"x","offers":{"price":"29.90","availability":"http://schema.org/InStock"}}</script><meta property="og:image" content="https://l.test/t.webp">`;
const fichaP = `<script type="application/ld+json">{"@type":"Book","isbn":"9788499285153","name":"Tratado","alternativeHeadline":"parte general","weight":{"unitCode":"GRM","value":2100},"author":[{"name":"Pérez, Juan"}],"publisher":{"name":"Sello Dos"},"numberOfPages":"1420","image":"https://p.test/t.jpg","offers":{"price":"117.83"}}</script>
 <ul class="data"><li><span>Fecha de la edición: </span>2026</li><li><span>Idiomas: </span> Español </li></ul><span class="name">Papel: Rústica</span><span class="available">Stock en librería. Envío en 24/48 horas</span>`;

test('lector de las tiendas tipo Esteban Sanz: datos del libro, precio y stock', () => {
    const f = leerTrevenque(fichaT('978-84-9928-515-3', '<div>Sólo quedan 4</div>'));
    assert.deepEqual([f.isbn, f.titulo, f.autor, f.editorial, f.anio, f.paginas, f.materia, f.pvp, f.disponible, f.cantidad, f.peso_fuente], ['9788499285153', 'Libro de prueba & más', 'Ana Autora', 'Sello Uno', 2024, 305, 'Fútbol', 29.9, true, 4, null]);
    assert.equal(leerTrevenque(fichaT('978-84-9928-515-3').replace('InStock', 'OutOfStock')).disponible, false);
    assert.equal(leerTrevenque('<h1>Página de espera</h1>').isbn, null);
});

test('lector de las tiendas tipo Marcial Pons: trae el peso y no confunde el stock de otros libros', () => {
    const f = leerPons(fichaP);
    assert.deepEqual([f.isbn, f.titulo, f.autor, f.editorial, f.anio, f.paginas, f.pvp, f.disponible, f.peso_fuente], ['9788499285153', 'Tratado. parte general', 'Pérez, Juan', 'Sello Dos', 2026, 1420, 117.83, true, 2100]);
    assert.equal(leerPons(fichaP.replace('Stock en librería. Envío en 24/48 horas', 'Sin stock. Envío en 7/10 días') + '<h3>Recomendados</h3><span>Stock en librería</span>').disponible, false);
});

test('un ISBN mal escrito no entra', () => {
    assert.equal(isbn13('978-84-9928-515-3'), '9788499285153');
    for (const v of ['9788499285154', '8499285153', '', null, '1234567890123']) assert.equal(isbn13(v), null);
});

test('robots.txt: toma la pausa pedida y lo vedado para todos', () => {
    const r = reglasRobots('User-agent: OtroBot\nDisallow: /\n\nUser-agent: *\nCrawl-delay: 20\nDisallow: /cesta/\nDisallow: /*?orden\n');
    assert.equal(r.espera_s, 20);
    assert.deepEqual(['https://l.test/libro/a_1', 'https://l.test/cesta/x', 'https://l.test/libro/a_1?orden=2'].map(u => permitida(r, u)), [true, false, false]);
});

const FUENTE = { nombre: 'Prueba', host: 'l.test', lector: 'trevenque', espera_s: 10, activa: true, mapa: /sitemaplibros/, ficha: /\/libro\/[^/]+_\d+$/ };
function armar(paginas, robots = 'Sitemap: https://l.test/sitemap.xml\nUser-agent: *\nCrawl-delay: 15\nDisallow: /libro/vedado') {
    const db = new DatabaseSync(':memory:'), pedidos = [], esperas = [];
    const web = { 'https://l.test/robots.txt': robots, 'https://l.test/sitemap.xml': '<loc>https://l.test/sitemaplibros.xml?pag=1</loc><loc>https://l.test/sitemapmaterias.xml</loc>',
        'https://l.test/sitemaplibros.xml?pag=1': Object.keys(paginas).map(u => `<url><loc>${u}</loc><lastmod>2026-12-01</lastmod></url>`).join('') + '<url><loc>https://otra.test/libro/x_9</loc></url><url><loc>https://l.test/</loc></url>', ...paginas };
    let t = 1e12;
    return { db, pedidos, esperas, op: { id: 'prueba', fuente: FUENTE, log() {}, ahora: () => (t += 1000), query: async (s, p = []) => db.prepare(s).all(...p),
        esperar: async ms => { esperas.push(ms); }, leer: async u => { pedidos.push(u); const v = web[u]; return typeof v === 'number' ? { status: v, html: '' } : v === undefined ? { status: 404, html: '' } : { status: 200, html: v }; } } };
}

test('descubre las fichas por el mapa del sitio, las lee despacio y guarda el catálogo', async () => {
    const a = armar({ 'https://l.test/libro/uno_1': fichaT('9788499285153'), 'https://l.test/libro/dos_2': 404, 'https://l.test/libro/vedado_3': fichaT('9788499285153'), 'https://l.test/libro/roto_4': '<h1>nada</h1>' });
    const r = await correr(a.op);
    assert.deepEqual([r.descubiertas, r.leidas, r.sin_ficha, r.ilegibles, r.vedadas, r.corte], [4, 1, 1, 3, 1, 'al_dia']);
    assert.ok(a.esperas.length >= 6 && a.esperas.every(ms => ms === 15000), 'gana la pausa que pide la librería');
    assert.ok(!a.pedidos.includes('https://l.test/libro/vedado_3') && !a.pedidos.some(u => u.includes('otra.test')));
    const fila = a.db.prepare(`SELECT * FROM ${TABLA} WHERE url=?`).get('https://l.test/libro/uno_1');
    assert.deepEqual([fila.estado, fila.isbn, fila.pvp, fila.disponible], ['leido', '9788499285153', 29.9, 1]);
    assert.equal(a.pedidos.filter(u => u.endsWith('roto_4')).length, 3, 'una ficha ilegible se reintenta tres veces y se deja');
    const antes = a.pedidos.length;
    await correr(a.op);
    assert.equal(a.pedidos.length, antes + 1, 'al día: vuelve a mirar el robots y nada más');
});

test('si la web dice que no, o falla cinco veces seguidas, corta sin insistir', async () => {
    const paginas = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`https://l.test/libro/x_${i}`, 403]));
    const a = armar(paginas), r = await correr(a.op);
    assert.deepEqual([r.corte, a.pedidos.filter(u => u.includes('/libro/')).length], ['la_web_dijo_403', 1]);
    const b = armar(Object.fromEntries(Object.keys(paginas).map(u => [u, 500]))), rb = await correr(b.op);
    assert.deepEqual([rb.corte, b.pedidos.filter(u => u.includes('/libro/')).length], ['cinco_fallas_seguidas', 5]);
    const c = armar(paginas, 403), rc = await correr(c.op);
    assert.deepEqual([rc.corte, c.pedidos.length], ['robots_403', 1]);
});

test('una revista o un manual sin ISBN se anota y no frena la lectura', async () => {
    const sin = fichaT('').replace('"gtin13":"x",', '');
    const a = armar(Object.fromEntries([...Array.from({ length: 7 }, (_, i) => [`https://l.test/libro/rev_${i}`, sin]), ['https://l.test/libro/bueno_9', fichaT('9788499285153')]]));
    const r = await correr(a.op);
    assert.deepEqual([r.sin_isbn, r.leidas, r.ilegibles, r.corte], [7, 1, 0, 'al_dia']);
});

test('un corte de conexión suelto al empezar se reintenta; un no de la web, no', async () => {
    const a = armar({ 'https://l.test/libro/uno_1': fichaT('9788499285153') }), leer = a.op.leer;
    let n = 0;
    const r = await correr({ ...a.op, leer: async u => (u.endsWith('robots.txt') && n++ < 2 ? { status: 0, html: '' } : leer(u)) });
    assert.deepEqual([r.leidas, r.corte, n], [1, 'al_dia', 3]);
    let m = 0;
    const c = await correr({ ...a.op, leer: async () => { m++; return { status: 0, html: '' }; } });
    assert.deepEqual([c.corte, m], ['robots_0', 4]);
});
