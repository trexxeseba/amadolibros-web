import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PREGUNTAS,
  ROBOTS,
  agruparRobots,
  posicionEnResultados,
  resumenReferidos,
  robotDeIdentificacion,
  ultimosDias,
} from '../visibilidad/medicion.mjs';

test('el control tiene ocho preguntas distintas', () => {
  assert.equal(PREGUNTAS.length, 8);
  assert.equal(new Set(PREGUNTAS).size, 8);
});

test('posición: encuentra amadolibros.com con o sin www y avisa cuando falta', () => {
  const resultados = [
    { url: 'https://www.buscalibre.com.uy/' },
    { url: 'https://www.amadolibros.com/libros-importados-de-espana-uruguay' },
    { url: 'https://amadolibros.com.otro.com/' },
  ];
  const encontrada = posicionEnResultados(resultados);
  assert.equal(encontrada.posicion, 2);
  assert.match(encontrada.url, /libros-importados-de-espana/);
  assert.deepEqual(encontrada.primeros.slice(0, 2), ['buscalibre.com.uy', 'amadolibros.com']);

  const ausente = posicionEnResultados([{ url: 'https://amadolibros.com.otro.com/' }, { url: 'no es una dirección' }]);
  assert.equal(ausente.posicion, null);
  assert.equal(ausente.revisados, 2);
  assert.equal(posicionEnResultados(undefined).posicion, null);
});

test('robots: reconoce a cada uno por su identificación', () => {
  assert.equal(robotDeIdentificacion('Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)').nombre, 'ClaudeBot');
  assert.equal(robotDeIdentificacion('Mozilla/5.0 (compatible; Claude-SearchBot/1.0)').nombre, 'Claude-SearchBot');
  assert.equal(robotDeIdentificacion('Mozilla/5.0; compatible; OAI-SearchBot/1.0').nombre, 'OAI-SearchBot');
  assert.equal(robotDeIdentificacion('Mozilla/5.0 (compatible; GPTBot/1.2)').nombre, 'GPTBot');
  assert.equal(robotDeIdentificacion('Mozilla/5.0 (Windows NT 10.0) Chrome/126 Safari/537.36'), null);
  assert.equal(robotDeIdentificacion(''), null);
  for (const robot of ROBOTS) assert.equal(robotDeIdentificacion(`x ${robot.contiene}/1.0`).nombre, robot.nombre);
});

test('robots: suma visitas y separa respondidas de frenadas', () => {
  const resumen = agruparRobots([
    { fecha: '2026-12-01', userAgent: 'GPTBot/1.2', estado: 200, visitas: 10 },
    { fecha: '2026-12-02', userAgent: 'GPTBot/1.2', estado: 403, visitas: 4 },
    { fecha: '2026-12-02', userAgent: 'ClaudeBot/1.0', estado: 301, visitas: 2 },
    { fecha: '2026-12-02', userAgent: 'Chrome', estado: 200, visitas: 99 },
  ]);
  const gpt = resumen.find(item => item.robot === 'GPTBot');
  assert.deepEqual([gpt.visitas, gpt.respondidas, gpt.frenadas], [14, 10, 4]);
  assert.deepEqual(gpt.porDia, { '2026-12-01': 10, '2026-12-02': 4 });
  assert.equal(resumen.find(item => item.robot === 'ClaudeBot').respondidas, 2);
  assert.equal(resumen[0].robot, 'GPTBot');
  assert.equal(resumen.reduce((suma, item) => suma + item.visitas, 0), 16);
});

test('referidos: agrupa por origen', () => {
  const resumen = resumenReferidos({ rows: [
    { dimensions: { sessionSource: 'chatgpt.com', sessionMedium: 'referral' }, metrics: { sessions: '5', totalUsers: '4' } },
    { dimensions: { sessionSource: 'ChatGPT.com', sessionMedium: '(not set)' }, metrics: { sessions: '2', totalUsers: '2' } },
    { dimensions: { sessionSource: 'perplexity.ai', sessionMedium: 'referral' }, metrics: { sessions: '1', totalUsers: '1' } },
  ] });
  assert.deepEqual(resumen, [
    { fuente: 'chatgpt.com', sesiones: 7, personas: 6 },
    { fuente: 'perplexity.ai', sesiones: 1, personas: 1 },
  ]);
  assert.deepEqual(resumenReferidos(null), []);
});

test('últimos días: siete días completos, sin incluir hoy', () => {
  const dias = ultimosDias(7, new Date('2026-12-08T15:00:00Z'));
  assert.equal(dias.length, 7);
  assert.equal(dias[0], '2026-12-01');
  assert.equal(dias[6], '2026-12-07');
});

test('sin clave de Brave el script deja "sin medir" y no completa posiciones', () => {
  const fuente = readFileSync(new URL('../visibilidad/posicion-buscadores.mjs', import.meta.url), 'utf8');
  assert.match(fuente, /if \(!clave\) \{\s+filas\.push\(\{ pregunta, medido: false/);
});

// ── Control de las ocho preguntas en Claude ──────────────────────────────
const { analizarRespuesta, resumenControl } = await import('../visibilidad/control-analisis.mjs');

const respuestaConAmado = [
  { type: 'server_tool_use', name: 'web_search', input: { query: 'libros importados España Uruguay' } },
  { type: 'web_search_tool_result', content: [
    { type: 'web_search_result', url: 'https://www.buscalibre.com.uy/', title: 'Buscalibre' },
    { type: 'web_search_result', url: 'https://www.amadolibros.com/libros-importados-de-espana-uruguay', title: 'Amado' },
  ] },
  { type: 'text', text: 'Podés probar en Buscalibre. ' },
  { type: 'text', text: 'También Amado Libros, con entrega en el día en Montevideo y WhatsApp 099 841 325.',
    citations: [{ type: 'web_search_result_location', url: 'https://www.amadolibros.com/libros-importados-de-espana-uruguay' }] },
  { type: 'text', text: ' Otra opción es Escaramuza.' },
];

test('control: detecta nombre, lugar, datos, búsquedas y fuentes', () => {
  const r = analizarRespuesta(respuestaConAmado);
  assert.equal(r.nombraAmado, true);
  assert.equal(r.lugar, 2);
  assert.equal(r.daWhatsapp, true);
  assert.equal(r.daEntregaEnElDia, true);
  assert.equal(r.encontroLaWeb, true);
  assert.equal(r.citaLaWeb, true);
  assert.deepEqual(r.otrasTiendas, ['Buscalibre', 'Escaramuza']);
  assert.deepEqual(r.busquedas, ['libros importados España Uruguay']);
  assert.deepEqual(r.sitiosLeidos, ['buscalibre.com.uy', 'amadolibros.com']);
  assert.deepEqual(r.paginasDeAmado, ['https://www.amadolibros.com/libros-importados-de-espana-uruguay']);
});

test('control: respuesta que no nombra a Amado, y búsqueda con error', () => {
  const r = analizarRespuesta([
    { type: 'server_tool_use', name: 'web_search', input: { query: 'librerías Montevideo' } },
    { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'max_uses_exceeded' } },
    { type: 'text', text: 'Puro Verso y Escaramuza hacen entregas en el día.' },
  ]);
  assert.equal(r.nombraAmado, false);
  assert.equal(r.lugar, null);
  assert.equal(r.daEntregaEnElDia, false);
  assert.equal(r.encontroLaWeb, false);
  assert.deepEqual(r.sitiosLeidos, []);
  assert.equal(analizarRespuesta(undefined).nombraAmado, false);
});

test('control: el resumen cuenta sobre las preguntas medidas', () => {
  const resumen = resumenControl([
    { medido: true, ...analizarRespuesta(respuestaConAmado) },
    { medido: true, ...analizarRespuesta([{ type: 'text', text: 'Puro Verso.' }]) },
    { medido: false, motivo: 'sin clave' },
  ]);
  assert.deepEqual(
    [resumen.preguntas, resumen.medidas, resumen.nombraAmado, resumen.daWhatsapp, resumen.encontroLaWeb],
    [3, 2, 1, 1, 1],
  );
  assert.deepEqual(resumen.sitiosMasCitados, [{ sitio: 'amadolibros.com', veces: 1 }]);
});

test('control: usa el modelo pedido, búsqueda web y no manda instrucciones extra', () => {
  const fuente = readFileSync(new URL('../visibilidad/control-claude.mjs', import.meta.url), 'utf8');
  assert.match(fuente, /'claude-fable-5-2'/);
  assert.match(fuente, /web_search_20260318/);
  assert.doesNotMatch(fuente, /\bsystem:/);
});

test('el control en Claude ubica en Montevideo sin mandar el código de país que la API rechaza', async () => {
  const { readFile } = await import('node:fs/promises');
  const codigo = await readFile(new URL('../visibilidad/control-claude.mjs', import.meta.url), 'utf8');
  const ubicacion = codigo.match(/user_location: \{[^}]*\}/)[0];
  assert.match(ubicacion, /city: 'Montevideo'/);
  assert.doesNotMatch(ubicacion, /country/);
});
