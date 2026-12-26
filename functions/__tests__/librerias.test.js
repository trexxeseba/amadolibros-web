// Sistema de librerías de España: lectores de fichas, catálogo central y lector cortés (Seba, 23/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { leerTrevenque, leerDesvan, leerTiendanube, isbn10a13, leerPons, leerFichaTecnica, isbn13 } from '../../scripts/librerias/lectores.mjs';
import { correr, reglasRobots, permitida } from '../../scripts/librerias/leer.mjs';
import { TABLA, DATOS } from '../../scripts/librerias/catalogo.mjs';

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

const fichaD = (x = {}) => `<meta property="og:image" content="https://d.test/datos/1.jpg" /><p><label>Referencia:</label><span>DV0000009</span></p><p><label>Autor:</label><span><a href="#!">PRESTON, PAUL</a></span></p>
<p><label>Título:</label><span>ARQUITECTOS DEL TERROR</span></p>${x.isbn === null ? '' : `<p><label>ISBN:</label><span> ${x.isbn ?? '978-84-18056-31-4'} </span></p>`}<p><label>Colección:</label><span><a href="/c">DEBATE</a></span></p>
<p><label>Año:</label><span> 2021 </span></p><p><label>Encuadernación:</label><span>TAPA DURA</span></p><p><label>Peso:</label><span>1 KG</span></p><p><label>Estado:</label><span>BUEN ESTADO</span></p>
<p><label>Tienda:</label><span>DESVÁN DEL LIBRO. Telf: +34 915776854</span></p><div>${x.vendido ? 'No disponible' : '<span>13,50 €</span><a href="/addCarrito/x">Comprar</a>'}</div><script>var a='99,00 €'</script>`;
test('Desván del Libro: un ejemplar usado, con su estado; vendido dice "No disponible"; su "1 KG" no es el peso', () => {
    const f = leerDesvan(fichaD());
    assert.deepEqual([f.isbn, f.titulo, f.autor, f.editorial, f.anio, f.enc, f.pvp, f.disponible, f.cantidad, f.peso_fuente], ['9788418056314', 'ARQUITECTOS DEL TERROR', 'PRESTON, PAUL', 'DEBATE', 2021, 'TAPA DURA · BUEN ESTADO', 13.5, true, 1, null]);
    const v = leerDesvan(fichaD({ vendido: true }));
    assert.deepEqual([v.isbn, v.disponible, v.pvp], ['9788418056314', false, null]);
    assert.equal(leerDesvan(fichaD({ isbn: '84-7339-349-X' })).isbn, isbn10a13('847339349X'));
    assert.equal(isbn10a13('84-670-1261-7'), '9788467012613');
    assert.deepEqual(leerDesvan(fichaD({ isbn: null })), { estado: 'sin_isbn' });
    assert.equal(leerDesvan('<h1>Ocurrió un error</h1>'), null);
});
test('una web sin mapa y con fichas numeradas: anota las últimas referencias y lee primero la más nueva', async () => {
    const db = new DatabaseSync(':memory:'), pedidos = [];
    const web = { 'https://d.test/robots.txt': 'User-agent: *\nDisallow:', 'https://d.test/ultimas': '<a href="https://d.test/libro/DV0000007">a</a><a href="https://d.test/libro/DV0000009">b</a>',
        'https://d.test/libro/DV0000009': fichaD(), 'https://d.test/libro/DV0000008': fichaD({ vendido: true }), 'https://d.test/libro/DV0000007': fichaD({ isbn: null }) };
    let t = 1e12;
    const fuente = { nombre: 'D', host: 'd.test', lector: 'desvan', espera_s: 10, activa: true, publica: false, serie: { novedades: '/ultimas', patron: /\/libro\/DV(\d{7})\b/g, prefijo: '/libro/DV', cifras: 7, cuantas: 4 } };
    const r = await correr({ id: 'd', fuente, log() {}, ahora: () => (t += 1000), query: async (s, p = []) => db.prepare(s).all(...p), esperar: async () => {}, leer: async u => { pedidos.push(u); return web[u] === undefined ? { status: 404, html: '' } : { status: 200, html: web[u] }; } });
    assert.deepEqual([r.descubiertas, r.leidas, r.sin_isbn, r.sin_ficha, r.corte], [4, 2, 1, 1, 'al_dia']);
    assert.deepEqual(pedidos.slice(2), [9, 8, 7, 6].map(n => 'https://d.test/libro/DV000000' + n));
    assert.equal(db.prepare(`SELECT disponible FROM ${TABLA} WHERE url LIKE '%8'`).get().disponible, 0);
});

test('la sinopsis de la ficha se lee entera, sin etiquetas ni enlaces, y se guarda', async () => {
    const largo = 'Un estudio completo sobre el tema, pensado para quien quiere entenderlo a fondo. '.repeat(3);
    const t = leerTrevenque(`<h1 id="titulo">Uno</h1><div id="tabsinopsis" ><p class="bodytext">${largo}<BR><BR>Más en https://ejemplo.test/x <b>fin</b></p></div>`);
    assert.equal(t.sinopsis, `${largo.trim()} Más en fin`);
    assert.equal(leerTrevenque('<h1 id="titulo">Uno</h1><div id="tabsinopsis"><p class="bodytext">Corto.</p></div>').sinopsis, null);
    const p = leerPons(`<script type="application/ld+json">{"isbn":"9788494039348","description":"cortado..."}</script><div class="tab-pane active" id="tab_resumen"><p>${largo}</p><p>Segundo párrafo.</p></div>`);
    assert.equal(p.sinopsis, `${largo.trim()} Segundo párrafo.`);
    assert.ok(DATOS.includes('sinopsis'));
});

const fichaN = (x = {}) => `<meta property="og:title" content="Arena movediza" /><meta property="og:image" content="http://cdn.test/a.jpg" /><meta property="tiendanube:price" content="${x.precio ?? '28500'}" /><meta property="tiendanube:stock" content="${x.stock ?? 2}" />
<script>LS.product = { id : 1, name : 'x', brand: 'Blatt &amp; Ríos', tags : [] }; LS.variants = [{"product_id":1,"price_long":"${x.largo ?? '$28.500,00 ARS'}","stock":${x.stock ?? 2},"sku":"${x.sku ?? '134345'}","available":${x.hay ?? true}}];</script>
<span>Páginas:</span> <span>124</span> <span>Formato:</span> 14 x 20 cm. <span>Peso:</span> 0.3 kgs. ${x.sinIsbn ? '' : `<span>ISBN:</span> ${x.isbn ?? '9789873616587'} `}<p>En Arena movediza hay</p>`;
test('tiendas de Argentina (Tiendanube): pesos argentinos, stock e ISBN; en dólares o agotado no ofrece precio', () => {
    const f = leerTiendanube(fichaN());
    assert.deepEqual([f.isbn, f.titulo, f.editorial, f.paginas, f.pvp, f.disponible, f.cantidad, f.peso_fuente, f.tapa], ['9789873616587', 'Arena movediza', 'Blatt & Ríos', 124, 28500, true, 2, null, 'https://cdn.test/a.jpg']);
    assert.equal(leerTiendanube(fichaN({ isbn: "b'9789873616587'" })).isbn, '9789873616587');
    assert.equal(leerTiendanube(fichaN({ sinIsbn: true, sku: '9789873616587' })).isbn, '9789873616587', 'el ISBN puede estar en el código del producto');
    assert.equal(leerTiendanube(fichaN({ sinIsbn: true, sku: '9,78987E+12' })).isbn, null);
    assert.deepEqual((({ pvp, disponible }) => [pvp, disponible])(leerTiendanube(fichaN({ largo: '$11.67 USD', precio: '11.67' }))), [null, false]);
    assert.equal(leerTiendanube(fichaN({ hay: false, stock: 0 })).disponible, false);
    assert.equal(leerTiendanube(fichaN().replace('<span>124</span>', '')).paginas, null, 'sin páginas no toma el número del formato');
    assert.equal(leerTiendanube('<h1>nada</h1>'), null);
});
test('un mapa del sitio sin índice: toma solo las fichas de la tienda, sin las copias por país', async () => {
    const db = new DatabaseSync(':memory:'), pedidos = [];
    const web = { 'https://n.test/robots.txt': 'User-agent: *\nDisallow: /admin/', 'https://n.test/sitemap.xml': ['https://n.test/', 'https://n.test/productos/uno/', 'https://n.test/us/productos/uno/', 'https://n.test/productos/'].map(u => `<url><loc>${u}</loc><lastmod>2026-10-01</lastmod></url>`).join(''), 'https://n.test/productos/uno/': fichaN() };
    let t = 1e12;
    const fuente = { nombre: 'N', host: 'n.test', lector: 'tiendanube', espera_s: 10, activa: true, publica: false, mapa_directo: '/sitemap.xml', ficha: /^https:\/\/[^/]+\/productos\/[^/]+\/$/ };
    const r = await correr({ id: 'n', fuente, log() {}, ahora: () => (t += 1000), query: async (s, p = []) => db.prepare(s).all(...p), esperar: async () => {}, leer: async u => { pedidos.push(u); return web[u] === undefined ? { status: 404, html: '' } : { status: 200, html: web[u] }; } });
    assert.deepEqual([r.descubiertas, r.leidas, r.corte], [1, 1, 'al_dia']);
    assert.deepEqual(pedidos, ['https://n.test/robots.txt', 'https://n.test/sitemap.xml', 'https://n.test/productos/uno/']);
    assert.equal(db.prepare(`SELECT pvp FROM ${TABLA} WHERE fuente='n'`).get().pvp, 28500);
});

// El Argonauta y Náutica Robinson (Seba, 24/12/2026): el stock del libro va entre las dos marcas "estado stock".
const fichaF = (estado, x = {}) => `<h1>Mar adentro</h1><a itemprop="author" href="/a/1/">Sosa, Ana</a><a itemprop="author" href="/a/1/">Sosa, Ana</a>
<ul class="list"><li><span class="item__title"><strong>EAN: </strong> </span><span itemprop="isbn">${x.isbn ?? '9788499285153'}</span></li><li><span class="item__title"><strong>Editorial: </strong></span><a itemprop="publisher">Sello Tres</a></li>
<li><span class="item__title"><strong>Fecha de edición: </strong></span>2026</li><li><span class="item__title"><strong>Encuadernación: </strong></span>Rústica</li><li><span class="list-title"><strong>Nº páginas: </strong></span><span itemprop="numberOfPages">216</span></li></ul>
<!-- estado stock --><div class="availability">${estado}</div><!-- estado stock --><h2 class="pvp"><strong><small>PVP.</small> 1.210,50€</strong></h2>
<h3>Otros libros</h3><div class="availability"><p class="verde">Disponible</p> 7 EN STOCK - dato actualizado</div><h4><strong>[En stock. Entrega en 24 / 48 horas]</strong></h4>`;
test('lector de El Argonauta y Robinson: stock del libro de la ficha, sin mezclarlo con los recomendados', () => {
    const f = leerFichaTecnica(fichaF('<p class="verde">Disponible</p> SÓLO 1 EN STOCK - dato actualizado el 24/12/2026 a las 20:44'));
    assert.deepEqual([f.isbn, f.titulo, f.autor, f.editorial, f.anio, f.paginas, f.enc, f.pvp, f.disponible, f.cantidad, f.peso_fuente], ['9788499285153', 'Mar adentro', 'Sosa, Ana', 'Sello Tres', 2026, 216, 'Rústica', 1210.5, true, 1, null]);
    assert.deepEqual((({ disponible, cantidad }) => [disponible, cantidad])(leerFichaTecnica(fichaF('<p class="verde">Disponible</p> 5 EN STOCK - dato actualizado'))), [true, 5]);
    assert.deepEqual((({ disponible, cantidad }) => [disponible, cantidad])(leerFichaTecnica(fichaF('<strong>[En stock. Entrega en 24 / 48 horas]</strong>'))), [true, null]);
    for (const no of ['<strong>[Sin existencias. Plazo de entrega breve]</strong>', '<p class="verde">Disponible en breve</p> Si se pide hoy, se estima recibir en la librería el 28/12/2026', '<p>No disponible temporalmente</p>', '<p class="verde">Próxima publicación</p> A la espera', 'Sin stock. Si se pide hoy, se estima recibir'])
        assert.equal(leerFichaTecnica(fichaF(no)).disponible, false, no);
    assert.equal(leerFichaTecnica(fichaF('x', { isbn: '2000000646855' })).isbn, null, 'un código interno de la tienda no es un ISBN');
    assert.equal(leerFichaTecnica('<h1>Página de espera</h1>').disponible, false);
});
test('una web sin mapa del sitio: recorre el listado hasta la página que no trae fichas nuevas', async () => {
    const db = new DatabaseSync(':memory:'), pedidos = [];
    const enlace = i => `<a href="/libros/libro-${i}/978849928515${i}/">x</a>`, ok = '<strong>[En stock. Entrega en 24 / 48 horas]</strong>';
    const web = { 'https://r.test/libros/?page=1': enlace(3) + '<a href="/libros/materias/vela/07/">m</a><a href="https://otra.test/libros/a/9788499285153/">o</a>', 'https://r.test/libros/?page=2': enlace(3) + '<a href="/libros/libro-b/9788499285160/#c">y</a>', 'https://r.test/libros/?page=3': enlace(3),
        'https://r.test/libros/libro-3/9788499285153/': fichaF(ok), 'https://r.test/libros/libro-b/9788499285160/': fichaF(ok, { isbn: '9788499285160' }) };
    let t = 1e12;
    const fuente = { nombre: 'R', host: 'r.test', lector: 'fichatecnica', espera_s: 10, activa: true, publica: false, ficha: /\/libros\/[^/]+\/\d{13}\/$/, listado: { camino: '/libros/?page=', max_paginas: 50 } };
    const r = await correr({ id: 'r', fuente, log() {}, ahora: () => (t += 1000), query: async (s, p = []) => db.prepare(s).all(...p), esperar: async () => {}, leer: async u => { pedidos.push(u); return web[u] === undefined ? { status: 404, html: '' } : { status: 200, html: web[u] }; } });
    assert.deepEqual([r.descubiertas, r.leidas, r.corte], [2, 2, 'al_dia']);
    assert.deepEqual(pedidos.slice(0, 4), ['https://r.test/robots.txt', 'https://r.test/libros/?page=1', 'https://r.test/libros/?page=2', 'https://r.test/libros/?page=3'], 'corta en la primera página sin fichas nuevas');
    assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${TABLA} WHERE fuente='r' AND disponible=1`).get().n, 2);
});
