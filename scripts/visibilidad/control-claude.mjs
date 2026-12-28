#!/usr/bin/env node
// Control de las ocho preguntas en Claude, automático.
//
// Le hace a Claude cada pregunta tal como la escribiría una persona en
// Uruguay, con búsqueda web y sin ninguna instrucción extra, y guarda con
// fecha: si nombra a Amado Libros, en qué lugar, si da el WhatsApp y la
// entrega en el día, qué buscó, qué sitios leyó y cuáles citó.
//
// Es una medición: se parece mucho a lo que ve una persona en la aplicación
// de Claude, pero no es idéntica (la aplicación suma sus propias
// instrucciones). Sirve para comparar semana contra semana.
//
// Uso (necesita el paquete @anthropic-ai/sdk y una clave de la API):
//   ANTHROPIC_API_KEY=... node scripts/visibilidad/control-claude.mjs
//
// Sin clave no consulta nada y deja escrito "sin medir".
// Variables: ANTHROPIC_API_KEY, VISIBILIDAD_SALIDA, CONTROL_MODELO.

import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { PREGUNTAS, fechaIso, tablaMarkdown } from './medicion.mjs';
import { analizarRespuesta, resumenControl } from './control-analisis.mjs';

const MODELO = process.env.CONTROL_MODELO || 'claude-fable-5-2';
const BUSQUEDAS_POR_PREGUNTA = 5;
const REANUDACIONES = 5;

const HERRAMIENTAS = [{
  type: 'web_search_20260318',
  name: 'web_search',
  max_uses: BUSQUEDAS_POR_PREGUNTA,
  // Sin `country`: la API rechaza UY con un 400 y la medición entera queda en blanco.
  user_location: { type: 'approximate', city: 'Montevideo', region: 'Montevideo', timezone: 'America/Montevideo' },
}];

async function preguntar(client, pregunta) {
  const messages = [{ role: 'user', content: pregunta }];
  const bloques = [];
  let contenedor;
  let respuesta;
  for (let intento = 0; intento <= REANUDACIONES; intento += 1) {
    respuesta = await client.beta.messages.create({
      model: MODELO,
      max_tokens: 16000,
      // Si el modelo declina una pregunta, la API la reintenta sola en otro modelo.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      tools: HERRAMIENTAS,
      messages,
      ...(contenedor ? { container: contenedor } : {}),
    });
    bloques.push(...respuesta.content);
    if (respuesta.container?.id) contenedor = respuesta.container.id;
    if (respuesta.stop_reason !== 'pause_turn') break;
    // Turno en pausa: se devuelve tal cual y el servidor sigue donde quedó.
    messages.push({ role: 'assistant', content: respuesta.content });
  }
  if (respuesta.stop_reason === 'pause_turn') throw new Error('la respuesta quedó en pausa');
  if (respuesta.stop_reason === 'refusal') throw new Error('el modelo no respondió la pregunta');
  return { bloques, modelo: respuesta.model, corte: respuesta.stop_reason, uso: respuesta.usage };
}

async function main() {
  const salida = process.env.VISIBILIDAD_SALIDA || 'artifacts/visibilidad';
  const fecha = fechaIso();
  const filas = [];
  let client = null;
  let aviso = '';

  if (!process.env.ANTHROPIC_API_KEY) {
    aviso = 'Sin medir: falta la clave de la API de Claude (ANTHROPIC_API_KEY).';
  } else {
    try {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      client = new Anthropic();
    } catch (error) {
      aviso = `Sin medir: no se pudo cargar el paquete de la API (${String(error?.message || error).slice(0, 120)}).`;
    }
  }

  for (const pregunta of PREGUNTAS) {
    if (!client) {
      filas.push({ pregunta, medido: false, motivo: aviso });
      continue;
    }
    try {
      const { bloques, modelo, corte, uso } = await preguntar(client, pregunta);
      filas.push({ pregunta, medido: true, modelo, corte, uso, ...analizarRespuesta(bloques) });
    } catch (error) {
      filas.push({ pregunta, medido: false, motivo: String(error?.message || error).slice(0, 200) });
    }
  }

  const resumen = resumenControl(filas);
  const si = valor => (valor ? 'sí' : 'no');
  const tabla = tablaMarkdown(
    ['Pregunta', 'Nombra a Amado', 'Lugar', 'WhatsApp', 'Entrega en el día', 'Leyó la web', 'Otras que nombra'],
    filas.map(fila => (fila.medido
      ? [fila.pregunta, si(fila.nombraAmado), fila.lugar ?? '', si(fila.daWhatsapp), si(fila.daEntregaEnElDia), si(fila.encontroLaWeb), fila.otrasTiendas.join(', ')]
      : [fila.pregunta, `sin medir (${fila.motivo})`, '', '', '', '', ''])),
  );
  const busquedas = filas.filter(fila => fila.medido)
    .map(fila => `- **${fila.pregunta}**: ${fila.busquedas.length ? fila.busquedas.map(texto => `"${texto}"`).join('; ') : 'respondió sin buscar'}`)
    .join('\n');
  const sitios = resumen.sitiosMasCitados.length
    ? tablaMarkdown(['Sitio que citó', 'En cuántas preguntas'], resumen.sitiosMasCitados.map(item => [item.sitio, item.veces]))
    : '';
  const titular = resumen.medidas
    ? `Claude nombra a Amado Libros en ${resumen.nombraAmado} de ${resumen.medidas} preguntas. Da el WhatsApp en ${resumen.daWhatsapp} y la entrega en el día en ${resumen.daEntregaEnElDia}. Leyó la web en ${resumen.encontroLaWeb}.`
    : aviso || 'Sin medir.';
  const markdown = [
    `## Control de las ocho preguntas en Claude, ${fecha}`,
    titular,
    tabla,
    busquedas && `### Qué buscó para responder\n\n${busquedas}`,
    sitios && `### Sitios que más citó\n\n${sitios}`,
  ].filter(Boolean).join('\n\n');

  await mkdir(salida, { recursive: true });
  await writeFile(path.join(salida, `control-claude-${fecha}.json`), `${JSON.stringify({ fecha, modelo: MODELO, resumen, filas }, null, 2)}\n`);
  await writeFile(path.join(salida, `control-claude-${fecha}.md`), `${markdown}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n\n`);
  process.stdout.write(`${markdown}\n`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
