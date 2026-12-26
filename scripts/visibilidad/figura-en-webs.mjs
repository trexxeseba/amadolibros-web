#!/usr/bin/env node
// Revisa, con fecha, en cuáles de las webs de docs/visibilidad/kit-altas.md
// ya figura Amado Libros. Solo lee: no carga ni pide ninguna alta.
//
// Tres caminos, según la web:
//   - página de lista pública (por ejemplo los socios de la Cámara del Libro);
//   - consulta abierta de Wikidata y Wikipedia;
//   - el resto, buscando el nombre dentro del sitio con Brave (BRAVE_API_KEY).
// Lo que no se pudo revisar queda "sin medir": nunca se anota "no figura" sin
// haberlo leído.
//
// Variables: BRAVE_API_KEY (opcional), VISIBILIDAD_SALIDA.

import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { fechaIso, tablaMarkdown } from './medicion.mjs';
import { WEBS, evaluarBuscador, evaluarPagina, evaluarWikidata, evaluarWikipedia, resumenWebs } from './webs-analisis.mjs';

const BRAVE_URL = 'https://api.search.brave.com/res/v1/web/search';
const AGENTE = 'control-visibilidad/1.0 (medicion semanal de una libreria)';
const PAUSA_MS = 1200;
const ESPERA_MS = 20000;

const esperar = ms => new Promise(resolve => setTimeout(resolve, ms));

async function pedir(url, headers = {}) {
  const respuesta = await fetch(url, {
    headers: { 'user-agent': AGENTE, ...headers },
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!respuesta.ok) throw new Error(`respondió ${respuesta.status}`);
  return respuesta;
}

async function revisar(web, clave) {
  if (web.pagina) {
    const html = await (await pedir(web.pagina)).text();
    return { camino: 'página', ...evaluarPagina(html, web.testigo) };
  }
  if (web.api === 'wikidata') {
    const url = `https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: 'wbsearchentities', search: 'Amado Libros', language: 'es', format: 'json' })}`;
    return { camino: 'consulta abierta', ...evaluarWikidata(await (await pedir(url)).json()) };
  }
  if (web.api === 'wikipedia') {
    const url = `https://es.wikipedia.org/w/api.php?${new URLSearchParams({ action: 'query', list: 'search', srsearch: '"Amado Libros" librería', format: 'json' })}`;
    return { camino: 'consulta abierta', ...evaluarWikipedia(await (await pedir(url)).json()) };
  }
  if (!clave) return { camino: 'buscador', medido: false, motivo: 'falta la clave de Brave' };
  const url = `${BRAVE_URL}?${new URLSearchParams({ q: `"Amado Libros" site:${web.sitio}`, count: '10', country: 'ALL', search_lang: 'es' })}`;
  const datos = await (await pedir(url, { accept: 'application/json', 'x-subscription-token': clave })).json();
  await esperar(PAUSA_MS);
  return { camino: 'buscador', ...evaluarBuscador((datos?.web?.results || []), web.sitio) };
}

async function main() {
  const clave = process.env.BRAVE_API_KEY || '';
  const salida = process.env.VISIBILIDAD_SALIDA || 'artifacts/visibilidad';
  const fecha = fechaIso();
  const filas = [];

  for (const web of WEBS) {
    try {
      filas.push({ ...web, ...(await revisar(web, clave)) });
    } catch (error) {
      filas.push({ ...web, medido: false, motivo: String(error?.message || error) });
    }
  }

  const tabla = tablaMarkdown(
    ['Web', 'Tipo', '¿Figura?', 'Dónde'],
    filas.map(fila => [
      fila.nombre,
      fila.tipo,
      !fila.medido ? `sin medir (${fila.motivo})` : (fila.figura ? 'sí' : 'todavía no'),
      fila.url || (fila.medido && fila.figura ? fila.pagina || '' : ''),
    ]),
  );
  const markdown = `## En qué webs figura Amado Libros, ${fecha}\n\n${resumenWebs(filas)}\n\n${tabla}\n`;

  await mkdir(salida, { recursive: true });
  await writeFile(path.join(salida, `figura-en-webs-${fecha}.json`), `${JSON.stringify({ fecha, filas }, null, 2)}\n`);
  await writeFile(path.join(salida, `figura-en-webs-${fecha}.md`), markdown);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  process.stdout.write(markdown);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
