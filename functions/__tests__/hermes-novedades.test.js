// Prueba de novedades de Vintage (Seba, 13/12/2026): precio, peso, exclusiones, tope y lista armada.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {NOVEDADES, pesoNovedad, precioNovedad, noEsNovedadSimple, PILOTO_NOVEDADES, pilotoNovedadesVigente, TOPES_FUERA_DE_CATALOGO, TOPE_ARNOIA, TOPE_DIARIO_COMPARTIDO, SBS_RESERVA_DIARIA, cupoParaOtros} from '../../hermes-monitor/lib.mjs';

test('precio de novedad: costo + flete + envío + ganancia, sobre 0,83, redondeo a 10 y mínimo $1.200', () => {
  const libro = 10 * NOVEDADES.eurUyu, flete = 0.55 * 16 * NOVEDADES.usdUyu;
  const esperado = Math.round((libro + flete + 230 + 500) / 0.83 / 10) * 10; // 25 % de $472 queda bajo el piso de $500
  assert.equal(precioNovedad(10, 450), esperado);
  assert.equal(precioNovedad(1, 100), 1200);
  assert.ok(precioNovedad(30, 900) > precioNovedad(30, 300), 'el peso sube el precio');
});

test('peso de novedad: real, si no por páginas (con tapa dura), si no por franja de precio', () => {
  assert.equal(pesoNovedad({pesoReal: 512, paginas: 100}), 512);
  assert.equal(pesoNovedad({paginas: 300}), 390);
  assert.equal(pesoNovedad({paginas: 300, tapaDura: true}), 540);
  assert.equal(pesoNovedad({pvpEur: 11}), 320);
  assert.equal(pesoNovedad({pvpEur: 45}), 900);
});

test('fuera de la prueba: estuches, packs, obras en varios tomos y libros de actividades', () => {
  for (const t of ['Harry Potter. Estuche', 'Pack Agatha Christie', 'Historia de Roma 3 volúmenes', '(estuche).sapiens:una historia.(4 vol)', 'Coleccion mafalda:11 tomos en una lata', 'Mi libro de pegatinas']) assert.ok(noEsNovedadSimple(t), t);
  // un tomo suelto de una serie es un libro solo
  for (const t of ['La sombra del viento', 'Marshal Bass integral volumen 3', 'Las legiones malditas (Trilogía Africanus 2)', 'Dune vol. 2', 'Los tomos de la vida']) assert.equal(noEsNovedadSimple(t), false, t);
});

test('novedades y Celesa: 300 por día cada una, sin fecha de corte (Seba, 15/12/2026)', () => {
  assert.deepEqual(TOPES_FUERA_DE_CATALOGO, {novedades: 300, celesa: 400, jerez: 50, librerias: 20});
  // 23/12/2026 (Seba): Arnoia a 400 por día, dentro de lo que queda después de la reserva de SBS.
  assert.equal(TOPE_ARNOIA, 400);
  assert.ok(TOPE_ARNOIA <= TOPE_DIARIO_COMPARTIDO - SBS_RESERVA_DIARIA);
  assert.equal(PILOTO_NOVEDADES.hasta, null);
  assert.equal(pilotoNovedadesVigente('2027-06-01'), true);
  assert.equal(TOPE_DIARIO_COMPARTIDO, 1600);
  assert.equal(SBS_RESERVA_DIARIA, 800);
  assert.equal(cupoParaOtros(800, 0), 800);
});

test('la lista de novedades no lleva costo de compra ni datos del cliente, y va de lo más nuevo a lo más viejo', () => {
  const d = JSON.parse(fs.readFileSync(new URL('../../hermes-monitor/data/novedades-2026-12-13.json', import.meta.url), 'utf8'));
  assert.ok(d.libros.length > 1000);
  const campos = new Set(d.libros.flatMap(l => Object.keys(l)));
  assert.deepEqual([...campos].sort(), ['autor', 'compra', 'ean', 'editorial', 'fecha', 'peso_g', 'precio', 'titulo', 'url_portada']);
  for (const l of d.libros) {
    assert.match(l.ean, /^\d{13}$/);
    assert.ok(Array.isArray(l.url_portada) && l.url_portada.length === 3, l.ean);
    assert.ok(l.autor && l.precio >= 1200 && ['arnoia', 'azeta'].includes(l.compra), l.ean);
  }
  for (let i = 1; i < d.libros.length; i++) assert.ok(d.libros[i - 1].fecha >= d.libros[i].fecha);
});

test('los retenidos por ficha sin formato se vuelven a evaluar en las fuentes de papel (14/12/2026)', () => {
  const pub = fs.readFileSync(new URL('../../hermes-monitor/publicar.mjs', import.meta.url), 'utf8');
  assert.match(pub, /anotadoVigente = p => Boolean\(p\) && !\(arnoia && p\.omitido === 'ficha_formato_ausente'\)/);
});

test('la lista de Agrícola Jerez trae precio y peso verificados, sin costos ni datos de contacto (Seba, 23/12/2026)', () => {
  const d = JSON.parse(fs.readFileSync(new URL('../../hermes-monitor/data/jerez-2026-12-23.json', import.meta.url), 'utf8'));
  assert.ok(d.libros.length > 0 && d.libros.length <= TOPES_FUERA_DE_CATALOGO.jerez);
  assert.equal(new Set(d.libros.map(l => l.ean)).size, d.libros.length);
  assert.deepEqual([...new Set(d.libros.flatMap(l => Object.keys(l)))].sort(), ['autor', 'compra', 'ean', 'editorial', 'peso_g', 'precio', 'sinopsis', 'titulo', 'url_portada']);
  for (const l of d.libros) {
    assert.match(l.ean, /^97884\d{8}$|^97913[789]\d{7}$/);
    assert.ok(l.titulo && l.editorial && l.precio >= 3000 && l.peso_g >= 150 && l.peso_g <= 2200 && l.compra === 'jerez', l.ean);
    for (const u of l.url_portada) if (u.startsWith('tapas-')) assert.ok(fs.statSync(new URL('../../hermes-monitor/data/' + u, import.meta.url)).size > 8000, u);
    assert.doesNotMatch(l.sinopsis ?? '', /https?:|www\.|@|WhatsApp/i, l.ean);
  }
});
