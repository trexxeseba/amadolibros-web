#!/usr/bin/env node
// Resume las visitas de personas que llegaron desde un asistente
// (chatgpt.com, claude.ai, gemini.google.com, perplexity.ai, copilot) a
// partir de la salida de scripts/ga4-export.js.
//
// Variables: GA4_OUTPUT_DIR (donde quedó ai-referral-sources.json),
// VISIBILIDAD_SALIDA.

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { fechaIso, resumenReferidos, tablaMarkdown } from './medicion.mjs';

async function main() {
  const entrada = process.env.GA4_OUTPUT_DIR || 'artifacts/ga4';
  const salida = process.env.VISIBILIDAD_SALIDA || 'artifacts/visibilidad';
  const fecha = fechaIso();
  let markdown;
  let datos = { fecha, medido: false, fuentes: [] };

  try {
    const reporte = JSON.parse(await readFile(path.join(entrada, 'ai-referral-sources.json'), 'utf8'));
    const fuentes = resumenReferidos(reporte);
    const total = fuentes.reduce((suma, item) => suma + item.sesiones, 0);
    datos = { fecha, medido: true, periodo: reporte.dateRange, total, fuentes };
    const tabla = fuentes.length
      ? tablaMarkdown(['Desde', 'Visitas', 'Personas'], fuentes.map(item => [item.fuente, item.sesiones, item.personas]))
      : 'Ninguna visita registrada desde asistentes en el período.';
    markdown = `## Personas que llegaron desde asistentes, ${reporte.dateRange?.startDate} a ${reporte.dateRange?.endDate}\n\nTotal: ${total} visitas.\n\n${tabla}\n`;
  } catch (error) {
    markdown = `## Personas que llegaron desde asistentes\n\nSin medir: no se pudo leer la analítica (${String(error?.message || error).slice(0, 160)}).\n`;
  }

  await mkdir(salida, { recursive: true });
  await writeFile(path.join(salida, `referidos-${fecha}.json`), `${JSON.stringify(datos, null, 2)}\n`);
  await writeFile(path.join(salida, `referidos-${fecha}.md`), markdown);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  process.stdout.write(markdown);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
