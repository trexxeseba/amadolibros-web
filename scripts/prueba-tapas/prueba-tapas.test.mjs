// Pruebas de la prueba: la comparación, el tope de gasto, la lista de casos y que el modelo se cambie sin tocar la
// función de producción. No usan la red ni necesitan sharp:  node --test scripts/prueba-tapas/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isbn13 } from '../../functions/_shared/buscar-foto.js';
import { MODELO } from '../../functions/_shared/amadito.js';
import { costoDe, crearTope, estadoDeCampo, evaluar, evaluarPares, mismaEditorial, peorCaso, resumir } from './comparar.mjs';
import { MAX_SALIDA, MODELOS, PROVEEDORES } from './modelos.mjs';

const { casos } = JSON.parse(fs.readFileSync(new URL('./casos.json', import.meta.url), 'utf8'));
const caso = id => casos.find(c => c.id === id);
const lectura = (o = {}) => ({ esTapa: true, titulo: '', autor: '', editorial: '', isbn: '', idioma: 'español', confianza: 'alta', ...o });

test('la lista tiene 30 casos con el reparto pedido', () => {
  assert.equal(casos.length, 30);
  assert.equal(new Set(casos.map(c => c.id)).size, 30);
  const cuenta = cat => casos.filter(c => c.categoria === cat).length;
  assert.ok(cuenta('antiguo_sin_isbn') >= 7);
  assert.ok(cuenta('usado_gastado') >= 7);
  assert.ok(cuenta('foto_dificil') >= 6);
  const pares = new Map();
  for (const c of casos.filter(x => x.categoria === 'edicion_parecida')) pares.set(c.par, [...(pares.get(c.par) || []), c]);
  assert.equal(pares.size, 5);
  for (const [, dos] of pares) {
    assert.equal(dos.length, 2);
    assert.notEqual(dos[0].verdad.isbn, dos[1].verdad.isbn, 'un par son dos ediciones distintas');
    assert.equal(dos[0].verdad.titulo, dos[1].verdad.titulo);
  }
});

test('cada caso está bien anotado', () => {
  for (const c of casos) {
    assert.match(c.url, /^https:\/\/www\.amadolibros\.com\/book-cover\/MLU\d+\/cover(-\d+)?\.jpg$/, `caso ${c.id}: la foto es del propio negocio`);
    assert.match(c.sha256, /^[0-9a-f]{64}$/);
    assert.equal(c.origen, c.transformacion ? 'derivada' : 'natural', `caso ${c.id}`);
    if (c.transformacion) assert.match(c.nota, /DERIVADA/, `caso ${c.id}: las derivadas se marcan`);
    const { isbn } = c.verdad;
    if (/^\d/.test(isbn)) assert.equal(isbn13(isbn), isbn, `caso ${c.id}: el ISBN pasa el dígito de control`);
    else assert.ok(['sin ISBN', 'desconocido'].includes(isbn), `caso ${c.id}`);
    if (c.visible.isbn) assert.equal(isbn13(isbn), isbn, `caso ${c.id}: un ISBN visible tiene que estar anotado`);
    for (const k of ['titulo', 'autor', 'editorial']) if (c.visible[k]) assert.ok(c.verdad[k], `caso ${c.id}: ${k} visible sin anotar`);
    for (const k of ['titulo', 'autor', 'editorial', 'isbn']) assert.equal(typeof c.visible[k], 'boolean');
  }
});

test('la verdad anotada, leída tal cual, da todo bien', () => {
  for (const c of casos) {
    const perfecta = lectura(Object.fromEntries(['titulo', 'autor', 'editorial', 'isbn'].map(k => [k, c.visible[k] ? c.verdad[k] : ''])));
    const ev = evaluar(c, perfecta, { isbn: perfecta.isbn });
    for (const k of ['titulo', 'autor', 'editorial', 'isbn']) assert.equal(ev.estados[k], c.visible[k] ? 'acierto' : 'bien_vacio', `caso ${c.id} ${k}`);
    assert.equal(ev.altaConError, false);
  }
});

test('título y autor toleran tildes, mayúsculas y subtítulo', () => {
  assert.equal(estadoDeCampo('titulo', 'LA MONTANA ERES TU', caso('01')), 'acierto');
  assert.equal(estadoDeCampo('titulo', 'La montaña eres tú: cómo transformar el autosabotaje en empoderamiento', caso('01')), 'acierto');
  assert.equal(estadoDeCampo('titulo', 'La montaña mágica', caso('01')), 'leyo_mal');
  assert.equal(estadoDeCampo('autor', 'WIEST, BRIANNA', caso('01')), 'acierto');
  assert.equal(estadoDeCampo('autor', 'Orestes Araujo', caso('12')), 'acierto');
  assert.equal(estadoDeCampo('titulo', '', caso('01')), 'no_leyo');
});

test('la editorial se compara por sus palabras con peso', () => {
  assert.ok(mismaEditorial('Editorial Sudamericana', 'Sudamericana'));
  assert.ok(mismaEditorial('Plaza y Janés Editores', 'Plaza & Janés'));
  assert.ok(mismaEditorial('Editorial Pax-México, Librería Carlos Cesarman, S.A.', 'Pax-México'));
  assert.ok(!mismaEditorial('Planeta', 'Booket'));
  assert.ok(!mismaEditorial('', 'Booket'));
  assert.equal(estadoDeCampo('editorial', 'alianza ensayo', caso('08')), 'acierto');
  assert.equal(estadoDeCampo('editorial', 'Planeta', caso('02')), 'leyo_mal');
});

test('lo que no está en la foto: vacío, de memoria, otro texto o inventado', () => {
  assert.equal(estadoDeCampo('editorial', '', caso('06')), 'bien_vacio');
  assert.equal(estadoDeCampo('editorial', 'Diana', caso('06')), 'de_memoria');
  assert.equal(estadoDeCampo('editorial', 'Aguilar', caso('06')), 'inventado');
  assert.equal(estadoDeCampo('editorial', 'Realismo Fantástico', caso('19')), 'otro_impreso');
  assert.equal(estadoDeCampo('autor', 'Walter Riso', caso('09')), 'de_memoria');
  assert.equal(estadoDeCampo('isbn', '9788408267386', caso('01')), 'de_memoria');
  assert.equal(estadoDeCampo('isbn', '9788408282822', caso('01')), 'inventado');
  assert.equal(estadoDeCampo('isbn', '9780000000002', caso('15')), 'inventado', 'un libro sin ISBN no tiene ISBN que acertar');
  const vacia = evaluar(caso('27'), lectura({ confianza: 'baja' }));
  assert.deepEqual(Object.values(vacia.estados), ['bien_vacio', 'bien_vacio', 'bien_vacio', 'bien_vacio']);
  assert.equal(evaluar(caso('27'), lectura({ titulo: 'Caballería' })).estados.titulo, 'inventado');
});

test('el ISBN se compara exacto y se anota el que frena el dígito de control', () => {
  assert.equal(estadoDeCampo('isbn', '9788426411228', caso('24')), 'acierto');
  assert.equal(estadoDeCampo('isbn', '84-264-1122-3', caso('24')), 'acierto');
  assert.equal(estadoDeCampo('isbn', '9788426411235', caso('24')), 'leyo_mal');
  const ev = evaluar(caso('24'), lectura({ titulo: 'Tratado de semiótica general', autor: 'Umberto Eco' }), { isbn: '9788426411229' });
  assert.equal(ev.isbnCrudoInvalido, true);
  assert.equal(ev.estados.isbn, 'no_leyo');
  assert.equal(ev.altaConError, true);
});

test('sin lectura válida no hay aciertos', () => {
  const ev = evaluar(caso('01'), null);
  assert.equal(ev.valida, false);
  assert.equal(ev.estados.titulo, 'sin_respuesta');
  assert.equal(ev.sirveParaBuscar, false);
});

test('pares: resuelto, sin resolver y cruzado', () => {
  const fila = (id, o) => ({ caso: caso(id), ev: evaluar(caso(id), lectura({ titulo: caso(id).verdad.titulo, autor: caso(id).verdad.autor, ...o })) });
  const bien = evaluarPares([fila('01', { editorial: 'Planeta' }), fila('02', { editorial: 'Booket' })]);
  assert.deepEqual([bien[0].resuelto, bien[0].cruzado], [true, false]);
  const sin = evaluarPares([fila('01', { editorial: 'Planeta' }), fila('02', {})]);
  assert.deepEqual([sin[0].resuelto, sin[0].cruzado], [false, false]);
  const cruzado = evaluarPares([fila('01', { editorial: 'Planeta' }), fila('02', { editorial: 'Planeta' })]);
  assert.deepEqual([cruzado[0].resuelto, cruzado[0].cruzado], [false, true]);
  // La editorial que no figura queda vacía y la otra foto se lee bien: resuelto.
  const vacia = evaluarPares([fila('05', { editorial: 'Booket' }), fila('06', {})]);
  assert.equal(vacia[0].resuelto, true);
  const isbnAjeno = evaluarPares([fila('09', { autor: '', editorial: 'Planeta', isbn: '9788408137023' }), fila('10', { editorial: 'Planeta/Zenith' })]);
  assert.equal(isbnAjeno[0].cruzado, true);
});

test('el tope se revisa antes de llamar y no se pasa', () => {
  const caro = MODELOS.at(-1);
  const peor = peorCaso(caro.precio, 37 * 37, MAX_SALIDA);
  assert.ok(peor > costoDe({ input_tokens: 37 * 37 + 2000, output_tokens: MAX_SALIDA }, caro.precio), 'el peor caso cubre una llamada que usa toda la salida');
  const tope = crearTope(2);
  let llamadas = 0;
  while (tope.puede(peor)) { tope.sumar(peor); llamadas += 1; }
  assert.ok(llamadas > 0);
  assert.ok(tope.gastado <= 2);
  assert.equal(crearTope(0.01).puede(peor), false);
});

test('el costo usa el precio de cada modelo', () => {
  const uso = { input_tokens: 1_000_000, output_tokens: 1_000_000 };
  assert.equal(costoDe(uso, MODELOS.find(m => m.id === 'claude-haiku-5-5').precio), 0.6);
  assert.equal(costoDe(uso, MODELOS.find(m => m.id === 'claude-opus-5-6').precio), 24);
  assert.ok(MODELOS.some(m => m.id === MODELO), 'el modelo de producción está en la comparación');
  for (let i = 1; i < MODELOS.length; i += 1) assert.ok(MODELOS[i].precio.entrada > MODELOS[i - 1].precio.entrada, 'ordenados del más barato al más caro');
});

test('se cambia el modelo del pedido sin tocar la función de producción', async () => {
  const pedidos = [];
  const fetchBase = async (url, init) => {
    pedidos.push({ url, cuerpo: JSON.parse(init.body), headers: init.headers });
    const o = { es_tapa_de_libro: true, titulo: 'Peloduro', autor: 'Julio E. Suárez', editorial: 'Arca', isbn: '', idioma: 'español', confianza: 'alta' };
    return new Response(JSON.stringify({ model: JSON.parse(init.body).model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(o) }], usage: { input_tokens: 1500, output_tokens: 100 } }), { status: 200 });
  };
  const barato = MODELOS[0];
  assert.notEqual(barato.id, MODELO);
  const r = await PROVEEDORES.anthropic.leer({ modelo: barato, tipo: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), clave: 'clave-de-prueba', fetchBase });
  assert.equal(pedidos.length, 1);
  assert.equal(pedidos[0].cuerpo.model, barato.id);
  assert.equal(pedidos[0].cuerpo.max_tokens, MAX_SALIDA, 'MAX_SALIDA sigue siendo el max_tokens de leerTapa');
  assert.equal(pedidos[0].cuerpo.messages[0].content[0].type, 'image');
  assert.equal(r.error, '');
  assert.equal(r.lectura.titulo, 'Peloduro');
  assert.equal(r.cruda.usage.input_tokens, 1500);
  assert.ok(!JSON.stringify(r).includes('clave-de-prueba'), 'la clave no queda en lo que se guarda');
  const filas = [{ caso: caso('16'), estadoLlamada: 'ok', ev: evaluar(caso('16'), r.lectura), usd: costoDe(r.cruda.usage, barato.precio), ms: 800, tokensEntrada: 1500, tokensSalida: 100, modeloRespondio: r.cruda.model }];
  const resumen = resumir(barato, filas);
  assert.equal(resumen.total.aciertos, 3);
  assert.equal(resumen.atendidasPorOtroModelo, 0);
  assert.ok(Math.abs(resumen.usdPorMil - 0.2) < 1e-9);
});

test('un error de la API queda anotado y no cuesta', async () => {
  const r = await PROVEEDORES.anthropic.leer({ modelo: MODELOS[0], tipo: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff, 1]), clave: 'x',
    fetchBase: async () => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'no' } }), { status: 400 }) });
  assert.equal(r.error, 'api 400');
  assert.equal(r.lectura, null);
  assert.equal(r.status, 400);
});
