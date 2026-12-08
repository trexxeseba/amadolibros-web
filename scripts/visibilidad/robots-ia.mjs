#!/usr/bin/env node
// Cuenta las visitas de los robots de asistentes y buscadores a
// amadolibros.com en los últimos siete días, leyendo la analítica de
// Cloudflare (solo lectura). Separa las visitas respondidas de las frenadas
// (403, 429, 503), para ver si alguna protección les cierra la puerta.
//
// Variables: CLOUDFLARE_API_TOKEN (lectura de analítica de la zona),
// VISIBILIDAD_SALIDA, VISIBILIDAD_DIAS (por defecto 7).
//
// Si Cloudflare no deja consultar algún día (el plan guarda pocos días de
// detalle), ese día queda anotado como "sin dato" y no se rellena.

import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { ROBOTS, agruparRobots, fechaIso, tablaMarkdown, ultimosDias } from './medicion.mjs';

const API = 'https://api.cloudflare.com/client/v4';
const ZONA = 'amadolibros.com';

const CONSULTA = `query ($zona: String!, $desde: Time!, $hasta: Time!, $patron: String!) {
  viewer {
    zones(filter: { zoneTag: $zona }) {
      httpRequestsAdaptiveGroups(
        limit: 1000
        filter: { datetime_geq: $desde, datetime_lt: $hasta, userAgent_like: $patron }
        orderBy: [count_DESC]
      ) {
        count
        dimensions { userAgent edgeResponseStatus }
      }
    }
  }
}`;

async function cloudflare(ruta, token, opciones = {}) {
  const respuesta = await fetch(`${API}${ruta}`, {
    ...opciones,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(opciones.headers || {}) },
  });
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw new Error(`Cloudflare respondió ${respuesta.status}`);
  return datos;
}

async function idDeZona(token) {
  const datos = await cloudflare(`/zones?name=${ZONA}`, token);
  const id = datos?.result?.[0]?.id;
  if (!id) throw new Error('no se pudo leer la zona');
  return id;
}

async function filasDelDia(token, zona, dia, robot) {
  const desde = `${dia}T00:00:00Z`;
  const hasta = `${fechaIso(new Date(Date.parse(desde) + 86_400_000))}T00:00:00Z`;
  const datos = await cloudflare('/graphql', token, {
    method: 'POST',
    body: JSON.stringify({ query: CONSULTA, variables: { zona, desde, hasta, patron: `%${robot.contiene}%` } }),
  });
  if (datos.errors?.length) throw new Error(datos.errors.map(error => error.message).join('; '));
  const grupos = datos?.data?.viewer?.zones?.[0]?.httpRequestsAdaptiveGroups || [];
  return grupos.map(grupo => ({
    fecha: dia,
    userAgent: grupo.dimensions.userAgent,
    estado: grupo.dimensions.edgeResponseStatus,
    visitas: grupo.count,
  }));
}

async function main() {
  const token = process.env.CLOUDFLARE_API_TOKEN || '';
  const salida = process.env.VISIBILIDAD_SALIDA || 'artifacts/visibilidad';
  const dias = ultimosDias(Number(process.env.VISIBILIDAD_DIAS) || 7);
  const fecha = fechaIso();
  const filas = [];
  const sinDato = new Map();
  let aviso = '';

  if (!token) {
    aviso = 'Sin medir: falta el acceso de lectura a Cloudflare.';
  } else {
    try {
      const zona = await idDeZona(token);
      for (const dia of dias) {
        for (const robot of ROBOTS) {
          try {
            filas.push(...await filasDelDia(token, zona, dia, robot));
          } catch (error) {
            sinDato.set(dia, String(error?.message || error).slice(0, 200));
          }
        }
      }
    } catch (error) {
      aviso = `Sin medir: ${String(error?.message || error)}.`;
    }
  }

  const diasConDato = dias.filter(dia => !sinDato.has(dia));
  const resumen = agruparRobots(filas);
  const tabla = tablaMarkdown(
    ['Robot', 'De quién es', 'Visitas', 'Respondidas', 'Frenadas'],
    resumen.map(item => [item.robot, item.empresa, item.visitas, item.respondidas, item.frenadas]),
  );
  const notas = [
    aviso,
    !aviso && `Días con dato: ${diasConDato.length} de ${dias.length} (${dias[0]} a ${dias[dias.length - 1]}).`,
    sinDato.size ? `Días sin dato: ${[...sinDato.entries()].map(([dia, motivo]) => `${dia} (${motivo})`).join('; ')}.` : '',
    !aviso && 'Los robots se reconocen por cómo se identifican; alguien puede usar ese nombre sin serlo.',
  ].filter(Boolean).join('\n\n');
  const markdown = `## Visitas de robots, semana al ${fecha}\n\n${notas}\n\n${aviso ? '' : `${tabla}\n`}`;

  await mkdir(salida, { recursive: true });
  await writeFile(path.join(salida, `robots-${fecha}.json`), `${JSON.stringify({ fecha, dias, diasConDato, sinDato: Object.fromEntries(sinDato), aviso, resumen }, null, 2)}\n`);
  await writeFile(path.join(salida, `robots-${fecha}.md`), markdown);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  process.stdout.write(markdown);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
