#!/usr/bin/env node
// Guarda, con fecha, en qué puesto sale amadolibros.com en Brave para las
// ocho preguntas del control mensual.
//
// Uso:
//   BRAVE_API_KEY=... node scripts/visibilidad/posicion-buscadores.mjs
//
// Sin BRAVE_API_KEY no consulta nada y deja escrito "sin medir": nunca
// completa posiciones que no midió. Bing no ofrece hoy una vía automática
// para consultar sus resultados; su columna se llena a mano desde un
// navegador (ver docs/visibilidad/medicion.md).
//
// Variables: BRAVE_API_KEY, VISIBILIDAD_SALIDA (carpeta, por defecto
// artifacts/visibilidad).

import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { DOMINIO, PREGUNTAS, fechaIso, posicionEnResultados, tablaMarkdown } from './medicion.mjs';

const BRAVE_URL = 'https://api.search.brave.com/res/v1/web/search';
const RESULTADOS = 20;
const PAUSA_MS = 1200; // el plan gratuito de Brave admite una consulta por segundo

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

async function buscarEnBrave(pregunta, clave) {
  const url = `${BRAVE_URL}?${new URLSearchParams({ q: pregunta, count: String(RESULTADOS), country: 'ALL', search_lang: 'es' })}`;
  const respuesta = await fetch(url, {
    headers: { accept: 'application/json', 'x-subscription-token': clave },
  });
  if (!respuesta.ok) throw new Error(`Brave respondió ${respuesta.status}`);
  const datos = await respuesta.json();
  return (datos?.web?.results || []).map(item => ({ url: item.url, title: item.title }));
}

async function main() {
  const clave = process.env.BRAVE_API_KEY || '';
  const salida = process.env.VISIBILIDAD_SALIDA || 'artifacts/visibilidad';
  const fecha = fechaIso();
  const filas = [];

  for (const pregunta of PREGUNTAS) {
    if (!clave) {
      filas.push({ pregunta, medido: false, motivo: 'falta la clave de Brave' });
      continue;
    }
    try {
      const resultados = await buscarEnBrave(pregunta, clave);
      filas.push({ pregunta, medido: true, ...posicionEnResultados(resultados) });
    } catch (error) {
      filas.push({ pregunta, medido: false, motivo: String(error?.message || error) });
    }
    await esperar(PAUSA_MS);
  }

  const medidas = filas.filter(fila => fila.medido);
  const presentes = medidas.filter(fila => fila.posicion != null);
  const resumen = medidas.length
    ? `Amado Libros aparece en ${presentes.length} de ${medidas.length} preguntas (primeros ${RESULTADOS} resultados de Brave).`
    : 'Sin medir: falta la clave de Brave (BRAVE_API_KEY).';

  const tabla = tablaMarkdown(
    ['Pregunta', 'Puesto en Brave', 'Página que sale', 'Quiénes salen arriba'],
    filas.map(fila => [
      fila.pregunta,
      !fila.medido ? `sin medir (${fila.motivo})` : (fila.posicion ?? `fuera de los ${fila.revisados}`),
      fila.url || '',
      (fila.primeros || []).join(', '),
    ]),
  );
  const markdown = `## Posición en buscadores, ${fecha}\n\n${resumen}\n\n${tabla}\n`;

  await mkdir(salida, { recursive: true });
  await writeFile(path.join(salida, `posicion-buscadores-${fecha}.json`), `${JSON.stringify({ fecha, dominio: DOMINIO, buscador: 'brave', filas }, null, 2)}\n`);
  await writeFile(path.join(salida, `posicion-buscadores-${fecha}.md`), markdown);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  process.stdout.write(markdown);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
