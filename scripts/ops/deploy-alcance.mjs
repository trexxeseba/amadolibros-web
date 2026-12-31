/**
 * ¿Este cambio llega a www.amadolibros.com, o no hace falta desplegar?
 *
 * El 28/12/2026 hubo 33 despliegues en un día y la mayoría venía de cambios
 * que no entran en lo que se publica: el servidor de Vintage, informes,
 * workflows y pruebas. Cada uno repetía la validación completa y los dos
 * builds para publicar exactamente lo mismo.
 *
 * `FILTRO_DEPLOY` es la misma lista que `on.push.paths` de
 * .github/workflows/deploy.yml (una prueba exige que sean idénticas). La regla
 * es al revés de una lista de permitidos: TODO despliega, salvo lo que está
 * anotado acá como seguro. Una carpeta nueva, un tipo de archivo nuevo o
 * cualquier cosa que nadie clasificó, despliega.
 *
 * Qué defiende a la lista de quedar vieja: functions/__tests__/deploy-alcance.test.js
 * recorre todo lo que se publica (el sitio, las funciones y lo que importan,
 * las migraciones, los scripts que corre deploy.yml) y falla si alguno de esos
 * archivos quedó del lado de «no despliega».
 *
 * Lo usa también scripts/ops/deploy-freshness-check.mjs: si main avanzó con
 * commits que no llegan a la web, producción no está atrasada y no hay que
 * relanzar nada.
 */

import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Se evalúa como en GitHub: gana el último patrón que coincide. Arranca en
 * «todo despliega» y después saca lo seguro. Donde una carpeta mezcla código
 * que la web importa con código que no, se saca la carpeta y se vuelven a
 * sumar las subcarpetas que la web usa.
 */
export const FILTRO_DEPLOY = Object.freeze([
  '**',

  // Servidor de Vintage (Hetzner): se instala solo desde main, no pasa por Pages.
  '!servidor/**',

  // Documentación y notas de trabajo.
  '!docs/**',
  '!*.md',
  '!.claude/**',

  // Otros workflows. deploy.yml sí cuenta: cambia cómo se publica.
  '!.github/**',
  '.github/workflows/deploy.yml',

  // Workers y agentes con despliegue propio, que la web no importa.
  // worker-sync NO está acá: las funciones importan de ahí stock, precios y
  // publicaciones, así que cualquier cambio en esa carpeta despliega.
  '!worker-librerias/**',
  '!worker-vintage-vigia/**',
  '!agentes-ml/**',
  '!hermes-monitor/**',
  '!poda/**',
  '!precio-ganador/**',
  '!precios-amado/**',
  '!ficha-tecnica/**',
  '!vintage-promos/**',

  // Material de trabajo que no se publica.
  '!artifacts/**',
  '!reports/**',
  '!zanah/**',

  // scripts/: de las subcarpetas, la web sólo importa vintage-local. Los
  // archivos sueltos de scripts/ sí cuentan: ahí están los que corre el
  // propio despliegue (validate-ci.sh, generate-home-json.js, los smoke).
  '!scripts/**',
  'scripts/*',
  'scripts/vintage-local/**',

  // Pruebas: corren en cada PR (ci.yml) y no viajan en lo publicado. Van al
  // final para ganarle a cualquier carpeta que se haya vuelto a sumar arriba.
  '!**/__tests__/**',
  '!**/*.test.js',
  '!**/*.test.mjs',
]);

const ESCAPAR = /[.+^${}()|[\]\\]/g;

/**
 * Patrón de filtro de GitHub → expresión regular. Sólo el subconjunto que usa
 * FILTRO_DEPLOY: `**` (cualquier cosa, también `/`), `*` (cualquier cosa menos
 * `/`) y texto literal. Si alguien suma `?`, `[]` o `+`, la prueba lo frena
 * antes de que este traductor los interprete mal.
 */
export function patronARegex(patron) {
  let fuente = '';
  for (let i = 0; i < patron.length; i += 1) {
    if (patron.startsWith('**/', i)) {
      fuente += '(?:.*/)?';
      i += 2;
    } else if (patron.startsWith('**', i)) {
      fuente += '.*';
      i += 1;
    } else if (patron[i] === '*') {
      fuente += '[^/]*';
    } else {
      fuente += patron[i].replace(ESCAPAR, '\\$&');
    }
  }
  return new RegExp(`^${fuente}$`);
}

const compilados = new WeakMap();

function compilar(filtro) {
  if (!compilados.has(filtro)) {
    compilados.set(filtro, filtro.map(patron => {
      const niega = patron.startsWith('!');
      return { niega, regex: patronARegex(niega ? patron.slice(1) : patron) };
    }));
  }
  return compilados.get(filtro);
}

function normalizar(ruta) {
  return String(ruta ?? '').trim().replace(/\\/g, '/').replace(/^\.\//, '');
}

/** ¿Un cambio en este archivo tiene que desplegar? Ante la duda, sí. */
export function afectaLaWeb(ruta, filtro = FILTRO_DEPLOY) {
  const limpia = normalizar(ruta);
  if (!limpia) return true;
  let despliega = false;
  for (const { niega, regex } of compilar(filtro)) {
    if (regex.test(limpia)) despliega = !niega;
  }
  return despliega;
}

/**
 * De una lista de archivos cambiados, los que obligan a desplegar. Sin lista
 * (null, o algo que no es un arreglo) no hay cómo saberlo: devuelve null y
 * quien llama tiene que tratarlo como «despliega».
 */
export function archivosQueDespliegan(rutas, filtro = FILTRO_DEPLOY) {
  if (!Array.isArray(rutas)) return null;
  return rutas.map(normalizar).filter(ruta => afectaLaWeb(ruta, filtro));
}

/** La lista `on.push.paths` de un workflow, leída del texto del YAML. */
export function leerFiltroDeWorkflow(yaml) {
  const lineas = String(yaml).split(/\r?\n/);
  const inicio = lineas.findIndex(linea => /^\s+paths:\s*$/.test(linea));
  if (inicio === -1) return null;
  const sangria = lineas[inicio].match(/^\s*/)[0].length;
  const patrones = [];
  for (const linea of lineas.slice(inicio + 1)) {
    if (!linea.trim() || linea.trim().startsWith('#')) continue;
    if (linea.match(/^\s*/)[0].length <= sangria) break;
    const item = linea.trim().match(/^-\s+(['"])(.*)\1\s*$/);
    if (!item) throw new Error(`Línea de paths que no se entiende: ${linea.trim()}`);
    patrones.push(item[2]);
  }
  return patrones;
}

// ── Qué se publica de verdad ────────────────────────────────────────────────
// Lo que sigue lo usan la prueba y el análisis de corridas: recorre desde los
// puntos de entrada de la web todo lo que termina importado.

const CON_IMPORTS = /\.(?:js|mjs|ts|astro)$/;
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(['"])(\.{1,2}\/[^'"\n]+)\1/g;
const EXTENSIONES = ['', '.js', '.mjs', '.ts', '/index.js', '/index.mjs'];

function esArchivo(ruta) {
  return existsSync(ruta) && statSync(ruta).isFile();
}

/** Scripts que deploy.yml ejecuta (`node scripts/x`, `bash scripts/y`). */
export function scriptsDeWorkflow(yaml) {
  return [...String(yaml).matchAll(/\b(?:node|bash)\s+(?:--[\w=-]+\s+)*(scripts\/[\w./-]+)/g)]
    .map(match => match[1]);
}

/**
 * Cierre de importaciones: desde `entradas` (rutas relativas a `raiz`), todos
 * los archivos alcanzados. Devuelve también las importaciones relativas que no
 * se pudieron resolver, para que la prueba falle en vez de dar un cierre
 * incompleto por bueno.
 */
export function cierreDeImportaciones(raiz, entradas) {
  const vistos = new Set();
  const sinResolver = [];
  const cola = entradas.map(normalizar);
  while (cola.length) {
    const actual = cola.pop();
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    if (!CON_IMPORTS.test(actual)) continue;
    const absoluta = path.join(raiz, actual);
    if (!esArchivo(absoluta)) continue;
    const texto = readFileSync(absoluta, 'utf8');
    for (const match of texto.matchAll(IMPORT)) {
      const pedido = match[2].replace(/[?#].*$/, '');
      const base = path.resolve(path.dirname(absoluta), pedido);
      const encontrada = EXTENSIONES.map(ext => base + ext).find(esArchivo);
      if (!encontrada) {
        sinResolver.push(`${actual} → ${match[2]}`);
        continue;
      }
      cola.push(normalizar(path.relative(raiz, encontrada)));
    }
  }
  return { archivos: [...vistos].sort(), sinResolver };
}
