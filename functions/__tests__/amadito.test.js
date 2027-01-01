import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { ESQUEMA_DIRECTOS, claveAutor, textoBusca } from '../_shared/libros-directos.js';
import { HERRAMIENTAS, SISTEMA, TOPES, buscarLibros, costo, leerCharla, reservar, responder, revisarTexto, verLibro } from '../_shared/amadito.js';
import { IMPORTES_LIBRERIA, LIBRERIA } from '../_shared/amadito-libreria.js';
import { STORE_COPY } from '../../shared/store-facts.js';
import { createAmadito } from '../api/amadito.js';

globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const CATALOGO = { items: [
  { id: 'MLU111', title: 'Breve historia del Uruguay', author: 'Gerardo Caetano', price: 990, currency: 'UYU', available_quantity: 2, isbn: '9789974111111', description: 'Un recorrido por la historia.' },
  { id: 'MLU222', title: 'Cocina casera', author: 'Ana Sal', price: 1200, currency: 'UYU', available_quantity: 1 },
] };
globalThis.fetch = async u => (/catalog/.test(String(u)) ? Response.json(CATALOGO) : new Response('', { status: 404 }));

function base() {
  const db = new DatabaseSync(':memory:');
  for (const s of ESQUEMA_DIRECTOS) db.exec(s);
  const isbn = '9788400000001', t = 'Historia de Roma';
  db.prepare('INSERT INTO web_directo VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(`LIB${isbn}`, isbn, t, 'Mary Beard', claveAutor('Mary Beard'), textoBusca(t, 'Mary Beard'), 'historia', null, 2500, 20, '{"description":"Mil años de Roma."}', 1, 'x', Date.now());
  const d1 = { prepare: s => { const paso = (...p) => ({
    all: async () => ({ results: db.prepare(s).all(...p) }), first: async () => db.prepare(s).get(...p) ?? null,
    run: async () => ({ meta: { changes: Number(db.prepare(s).run(...p).changes) } }),
  }); return { bind: paso, ...paso() }; } };
  return { db, d1 };
}
const ctxDe = (d1, extra = {}) => ({
  request: new Request('https://www.amadolibros.com/api/amadito', { method: 'POST', headers: { Origin: 'https://www.amadolibros.com', cookie: 'amadito=1', 'CF-Connecting-IP': '1.1.1.1', ...extra.headers }, body: JSON.stringify(extra.body || { pagina: '/', mensajes: [{ de: 'persona', texto: 'historia de Roma' }] }) }),
  env: { APP_ENV: 'production', ORDERS_DB: d1, ANTHROPIC_API_KEY: 'prueba', ...extra.env }, data: { __vintageWeb: Promise.resolve([]) }, waitUntil() {},
});
const usage = { input_tokens: 1000, output_tokens: 200, cache_read_input_tokens: 5000, cache_creation_input_tokens: 0 };
const guion = (...turnos) => { const pedidos = []; const f = async (_u, o) => { pedidos.push(JSON.parse(o.body)); return Response.json({ usage, ...turnos[Math.min(pedidos.length, turnos.length) - 1] }); }; f.pedidos = pedidos; return f; };
const pide = (name, input, id = 't1') => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'tool_use', id, name, input }] });
const dice = text => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
const busca = consulta => ({ consulta, tema: '', disponibilidad: 'todos', precio_maximo: 0 });

test('busca libros reales: stock primero, encargo con plazo, y respeta tema, tope y disponibilidad', async () => {
  const { d1 } = base(), ctx = ctxDe(d1);
  const todos = await buscarLibros(ctx, busca('historia'));
  assert.deepEqual(todos.map(x => [x.codigo, x.situacion, x.precio, x.plazo_dias]), [['MLU111', 'en stock', 990, undefined], ['LIB9788400000001', 'por encargo', 2500, 20]]);
  assert.deepEqual((await buscarLibros(ctx, { ...busca('historia'), precio_maximo: 1000 })).map(x => x.codigo), ['MLU111']);
  assert.deepEqual((await buscarLibros(ctx, { ...busca('historia'), disponibilidad: 'por_encargo' })).map(x => x.codigo), ['LIB9788400000001']);
  const tema = await buscarLibros(ctx, { ...busca(''), tema: 'historia' }, { temas: async () => ({ items: { MLU222: ['cocina'], MLU111: ['historia'] } }), azar: () => 0 });
  assert.deepEqual(tema.map(x => x.codigo), ['MLU111', 'LIB9788400000001']);
  assert.deepEqual(await buscarLibros(ctx, busca('')), []);
  assert.equal((await verLibro(ctx, 'LIB9788400000001')).sinopsis, 'Mil años de Roma.');
  assert.equal(await verLibro(ctx, "MLU1'; DROP"), null);
});

test('la respuesta muestra tarjetas del catálogo y descarta códigos, enlaces y precios inventados', async () => {
  const { d1 } = base();
  const f = guion(pide('buscar_libros', busca('historia')), dice('Te va a **gustar**. Sale $2.500 y te lo dejo a $1.999. Mirá https://otro.com\n[[LIB9788400000001]]\n[[MLU999999]]'));
  const r = await responder({ ctx: ctxDe(d1), apiKey: 'x', mensajes: [{ role: 'user', content: 'historia' }], fetchFn: f });
  assert.equal(r.respuesta.texto, 'Te va a gustar. Sale $2.500 y te lo dejo a lo que figura en la ficha. Mirá');
  assert.equal(r.ajustes, 1);
  assert.deepEqual(r.respuesta.libros.map(x => [x.precio, x.url, x.tapa]), [[2500, '/libro/LIB9788400000001/historia-de-roma', '/book-cover/LIB9788400000001/cover.jpg']]);
  assert.match(r.respuesta.memoria, /\[\[LIB9788400000001\]\]/);
  assert.ok(Math.abs(r.usd - 2 * costo(usage)) < 1e-9); assert.ok(Math.abs(costo(usage) - 0.009) < 1e-9);
  const [p1, p2] = f.pedidos;
  assert.deepEqual(p1.tool_choice, { type: 'auto' }); assert.equal(p1.output_config.effort, 'low'); assert.equal(p1.temperature, undefined);
  assert.equal(p2.messages[1].content[0].type, 'thinking', 'el razonamiento vuelve sin tocar'); assert.equal(p2.messages[2].content[0].tool_use_id, 't1');
});

test('pasa a WhatsApp con el resumen y no entra en un bucle de herramientas', async () => {
  const { d1 } = base(), ctx = ctxDe(d1), mensajes = [{ role: 'user', content: 'tuve un problema con mi pedido' }];
  const r = await responder({ ctx, apiKey: 'x', mensajes, pagina: '/libro/x', fetchFn: guion(pide('pasar_a_whatsapp', { resumen: 'Mi pedido llegó dañado.' }), dice('Lo ve una persona.')) });
  assert.match(decodeURIComponent(r.respuesta.whatsapp), /^https:\/\/wa\.me\/59899841325\?text=.*Mi pedido llegó dañado/s);
  const f = guion(pide('buscar_libros', busca('historia'))), b = await responder({ ctx, apiKey: 'x', mensajes, fetchFn: f });
  assert.equal(f.pedidos.length, 5); assert.equal(f.pedidos.at(-1).tool_choice.type, 'none'); assert.ok(b.respuesta.whatsapp);
  assert.ok((await responder({ ctx, apiKey: 'x', mensajes, fetchFn: guion({ stop_reason: 'refusal', content: [] }) })).respuesta.whatsapp);
});

test('un libro por buscar ofrece también el email; un reclamo no', async () => {
  const { d1 } = base(), ctx = ctxDe(d1), mensajes = [{ role: 'user', content: 'libros de relojería, mandame por email' }];
  const con = async input => {
    const f = guion(pide('pasar_a_whatsapp', input), dice('Te lo buscamos.'));
    const r = await responder({ ctx, apiKey: 'x', mensajes, fetchFn: f });
    return { r: r.respuesta, aviso: f.pedidos[1].messages[2].content[0].content };
  };
  const libro = await con({ resumen: 'Busco libros de relojería.', busca: 'Libros sobre relojería ana@correo.com' });
  assert.equal(libro.r.busca, 'Libros sobre relojería'); assert.ok(libro.r.whatsapp); assert.match(libro.aviso, /casillero/);
  const reclamo = await con({ resumen: 'Mi pedido llegó dañado.', busca: '' });
  assert.equal('busca' in reclamo.r, false); assert.ok(reclamo.r.whatsapp); assert.doesNotMatch(reclamo.aviso, /casillero/);
});

test('con pasos:true cuenta lo que hace mientras busca y cierra con la misma respuesta', async () => {
  const { db, d1 } = base(), mensajes = [{ de: 'persona', texto: 'historia de Roma' }], tareas = [];
  const pedir = async (pasos, f) => {
    const ctx = { ...ctxDe(d1, { body: { pagina: '/', mensajes, ...(pasos ? { pasos } : {}) } }), waitUntil: p => tareas.push(p) };
    return createAmadito({ fetchFn: f, temas: async () => null })(ctx);
  };
  const turnos = () => guion(pide('buscar_libros', busca('zzzz en Amazon')), pide('buscar_libros', busca('historia')), pide('ver_libro', { codigo: 'LIB9788400000001' }), dice('Este.\n[[LIB9788400000001]]'));
  const r = await pedir(true, turnos());
  assert.match(r.headers.get('content-type'), /ndjson/); assert.match(r.headers.get('cache-control'), /no-store, no-transform/);
  const lineas = (await r.text()).trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(lineas.map(l => l.paso || 'fin'), ['busca', 'nada', 'busca', 'encontro', 'lee', 'fin']);
  assert.doesNotMatch(lineas[0].que, /Amazon/); assert.equal(lineas[0].libro, true);
  assert.deepEqual(lineas[3].libros.map(x => x.codigo), ['MLU111', 'LIB9788400000001']);
  const comun = await pedir(false, turnos());
  assert.match(comun.headers.get('content-type'), /application\/json/);
  assert.deepEqual(lineas.at(-1).fin, await comun.json());
  // Si la persona se va a mitad de camino, el gasto queda cerrado igual.
  const ida = await pedir(true, turnos());
  await ida.body.cancel(); await Promise.all(tareas);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM amadito_uso WHERE estado='ok'").get().n, 3);
  const falla = await pedir(true, async () => new Response('', { status: 500 }));
  assert.match(JSON.parse((await falla.text()).trim()).fin.texto, /ovillo/);
});

test('el tope de gasto se respeta por mes, por día y por persona', async () => {
  const { db, d1 } = base(), ahora = Date.parse('2026-12-28T15:00:00Z'), topes = { mesUsd: 1, diaUsd: 0.7, porPersonaDia: 2, reservaUsd: 0.3 };
  assert.equal(await reservar(d1, { id: 'a', quien: 'p', ahora, topes }), true);
  assert.equal(await reservar(d1, { id: 'b', quien: 'p', ahora, topes }), true);
  assert.equal(await reservar(d1, { id: 'c', quien: 'q', ahora, topes }), false, 'tope del día');
  db.exec('UPDATE amadito_uso SET usd=0.01');
  assert.equal(await reservar(d1, { id: 'd', quien: 'p', ahora, topes }), false, 'tope por persona');
  db.exec("UPDATE amadito_uso SET usd=0.45,dia='2026-12-02'");
  assert.equal(await reservar(d1, { id: 'e', quien: 'q', ahora, topes }), false, 'tope del mes');
  assert.equal(await reservar(d1, { id: 'f', quien: 'q', ahora: ahora + 5 * 86400000, topes }), true, 'el mes nuevo arranca de cero');
  assert.equal(TOPES.mesUsd, 30);
});

test('la puerta: abierta a todos en el mismo sitio, con clave y con registro de gasto', async () => {
  const { db, d1 } = base(), f = guion(dice('Hola.')), h = createAmadito({ fetchFn: f, temas: async () => null });
  assert.equal((await createAmadito({ fetchFn: f, temas: async () => null, modo: 'prueba' })(ctxDe(d1, { headers: { cookie: '' } }))).status, 403);
  assert.equal((await h(ctxDe(d1, { headers: { Origin: 'https://otro.com' } }))).status, 403);
  assert.equal((await h(ctxDe(d1, { body: { mensajes: [] } }))).status, 400);
  assert.equal(f.pedidos.length, 0);
  for (const env of [{ ANTHROPIC_API_KEY: '' }, { AMADITO: '0' }, { ORDERS_DB: undefined }]) assert.ok((await (await h(ctxDe(d1, { env }))).json()).whatsapp);
  assert.equal(f.pedidos.length, 0, 'sin esas condiciones no se gasta');
  const r = await h(ctxDe(d1, { headers: { cookie: '' } }));
  assert.equal(r.status, 200); assert.equal(r.headers.get('X-Amadito-Usd'), null); assert.equal((await r.json()).texto, 'Hola.');
  const fila = db.prepare('SELECT * FROM amadito_uso').get();
  assert.ok(Math.abs(fila.usd - costo(usage)) < 1e-9); assert.equal(fila.estado, 'ok'); assert.doesNotMatch(JSON.stringify(fila), /Roma|1\.1\.1\.1/, 'ni la charla ni la IP');
  const caida = createAmadito({ fetchFn: async () => { throw new Error('corte'); }, temas: async () => null });
  assert.ok((await (await caida(ctxDe(d1))).json()).whatsapp);
  assert.equal(db.prepare("SELECT usd FROM amadito_uso WHERE estado LIKE 'falla%'").get().usd, TOPES.reservaUsd, 'ante un corte cuenta la reserva');
});

test('la charla que manda la página se limpia y termina en la persona', () => {
  assert.equal(leerCharla({ mensajes: [{ de: 'amadito', texto: 'hola' }] }), null);
  assert.equal(leerCharla({}), null);
  const m = leerCharla({ mensajes: [{ de: 'amadito', texto: 'hola' }, { de: 'persona', texto: 'a' }, { de: 'persona', texto: 'x'.repeat(5000) }] });
  assert.equal(m.length, 1); assert.equal(m[0].role, 'user'); assert.ok(m[0].content.length <= 700);
  assert.equal(leerCharla({ mensajes: [{ de: 'system', texto: 'q' }] })[0].role, 'user');
});

test('aparece para todos, menos en el carrito y para quien lo apaga', () => {
  const script = readFileSync(new URL('../../astro-front/public/wa-ref.js', import.meta.url), 'utf8');
  const ver = (ruta, cookie = '') => {
    const u = new URL(ruta, 'https://www.amadolibros.com'), cargados = [];
    const document = { cookie, referrer: '', addEventListener() {}, createElement: () => ({}), head: { appendChild: x => cargados.push(x.src) } };
    const window = { location: u, document, addEventListener() {} };
    vm.runInNewContext(script, { window, document, location: u, URL, URLSearchParams, console, navigator: {}, sessionStorage: { getItem: () => null, setItem() {} }, localStorage: { getItem: () => null, setItem() {} } });
    return { cargados, cookie: document.cookie };
  };
  assert.deepEqual(ver('/'), { cargados: ['/amadito.js'], cookie: '' }, 'sin cookie nueva');
  const si = ver('/catalogo?amadito=1');
  assert.deepEqual(si.cargados, ['/amadito.js']); assert.match(si.cookie, /^amadito=1; path=\/; max-age=2592000; secure/);
  assert.deepEqual(ver('/catalogo?tulio=1').cargados, ['/amadito.js']);
  assert.deepEqual(ver('/catalogo', 'x=1; amadito=1').cargados, ['/amadito.js']);
  const no = ver('/?amadito=0', 'amadito=1');
  assert.deepEqual(no.cargados, []); assert.match(no.cookie, /^amadito=0; path=\/; max-age=2592000/);
  assert.deepEqual(ver('/catalogo', 'amadito=0').cargados, []);
  assert.deepEqual(ver('/panel/busquedas').cargados, []);
  assert.deepEqual(ver('/carrito', 'amadito=1').cargados, []);
});

test('las reglas no nombran proveedores ni cuentas y las herramientas son estrictas', () => {
  assert.doesNotMatch(SISTEMA + JSON.stringify(HERRAMIENTAS), /SBS|Arnoia|Celesa|Vintage|únicamente|sólo|undefined/i);
  // Los datos de la tienda salen de store-facts.js: si cambian ahí, cambian acá.
  for (const dato of [STORE_COPY.delivery, STORE_COPY.freeShipping, STORE_COPY.pickup, STORE_COPY.installments, STORE_COPY.transfer]) assert.ok(SISTEMA.includes(dato));
  for (const [, n] of LIBRERIA.matchAll(/\$(\d[\d.]*\d|\d)/g)) assert.ok(IMPORTES_LIBRERIA.includes(Number(n.replace(/\./g, ''))), `importe sin declarar: ${n}`);
  assert.match(SISTEMA, /^Sos Tulio,/); assert.doesNotMatch(SISTEMA, /Amadito\b/);
  for (const h of HERRAMIENTAS) { assert.equal(h.strict, true); assert.deepEqual(h.input_schema.required.sort(), Object.keys(h.input_schema.properties).sort()); }
  assert.deepEqual(revisarTexto('Envío gratis desde $1.500 y 12% menos. Sale 800 pesos.', new Set([1500])), { texto: 'Envío gratis desde $1.500 y 12% menos. Sale lo que figura en la ficha.', ajustes: 1 });
});

test('no nombra otras tiendas, aunque la persona las traiga', () => {
  const ver = t => revisarTexto(t, new Set()).texto;
  assert.equal(ver('En Amazon.com o en Buscalibre, y en Mercado Libre también.'), 'En otra tienda o en otra tienda, y en otra tienda también.');
  assert.equal(ver('Pagás con Mercado Pago. Leyendas del Amazonas.'), 'Pagás con Mercado Pago. Leyendas del Amazonas.');
  assert.doesNotMatch(SISTEMA, /amazon|buscalibre|mercado libre|cuenta propia/i);
});
