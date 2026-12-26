// Arma la lista de libros listos para publicar desde el catálogo leído: node scripts/librerias/exportar.mjs <salida.json> [--max=N]
// Entra un libro si la librería lo tiene en stock, se leyó en los últimos tres días, tiene ISBN, precio y peso (creíble o estimado con la regla de la librería), y no cae en
// lo que cada librería deja afuera (fuentes.mjs). El filtro de propiedad intelectual lo aplica después el publicador, como a todo.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {d1Client} from '../vintage-cloud/d1.mjs';
import {FUENTES} from './fuentes.mjs';
import {TABLA} from './catalogo.mjs';
import {precioLibreria, pesoCreible, pesoDe} from './precio.mjs';

const DIA = 86400000;
// Un libro de cada librería por vuelta: el cupo del día se reparte y ninguna espera a que se termine la anterior.
export function intercalar(libros) {
  const colas = new Map();
  for (const l of libros) { if (!colas.has(l.compra)) colas.set(l.compra, []); colas.get(l.compra).push(l); }
  const out = [];
  for (let i = 0; out.length < libros.length; i++) for (const c of colas.values()) if (c[i]) out.push(c[i]);
  return out;
}
export function armarLista(filas, {fuentes = FUENTES, ahora = Date.now()} = {}) {
  const libros = new Map(), afuera = {};
  const no = m => { afuera[m] = (afuera[m] ?? 0) + 1; };
  // Peso de otra librería para el mismo ISBN: sirve cuando la que lo vende no lo publica.
  const pesos = new Map();
  for (const f of filas) if (f.isbn && pesoCreible(f.peso_g, f.paginas) && !pesos.has(f.isbn)) pesos.set(f.isbn, f.peso_g);
  for (const f of filas) {
    const fuente = fuentes[f.fuente];
    if (!fuente?.publica) continue;
    if (!f.disponible) { no('sin_stock'); continue; }
    if (ahora - f.leido_at > 3 * DIA) { no('lectura_vieja'); continue; }
    if (!f.isbn || !f.titulo || !(f.pvp > 0)) { no('datos_incompletos'); continue; }
    if (fuente.excluir?.test([f.titulo, f.materia].filter(Boolean).join(' | '))) { no('tema_excluido'); continue; }
    const pesoG = pesoDe(f, pesos.get(f.isbn), fuente.peso);
    if (!pesoG) { no('sin_peso_verificado'); continue; }
    const precio = precioLibreria({pvp: f.pvp, pesoG, envioEur: fuente.envio_eur});
    const previo = libros.get(f.isbn);
    if (previo && previo.precio <= precio) continue; // el mismo libro en dos librerías: queda la que deja mejor precio
    libros.set(f.isbn, {ean: f.isbn, titulo: f.titulo, autor: f.autor ?? '', editorial: f.editorial ?? '', precio, peso_g: pesoG, compra: f.fuente, ...(f.tapa ? {url_portada: [f.tapa]} : {})});
  }
  return {libros: intercalar([...libros.values()]), afuera};
}

// Los que nadie tiene (Seba, 24/12/2026): libros que el publicador ya buscó y no tienen ficha en Mercado Libre Uruguay. Van primero los
// que tampoco están en las listas de los proveedores que cualquiera puede comprar (Arnoia, Celesa, novedades). Solo las librerías con
// "tapa: true" en fuentes.mjs, que son las que tienen arreglado el uso de sus tapas.
export function sinFicha(libros, publicadas, deProveedores = new Set(), fuentes = FUENTES) {
  const van = libros.filter(l => { const p = publicadas[`arnoia:${l.ean}`]; return p?.sin_catalogo && !p.item_id && l.url_portada && l.autor && l.editorial && fuentes[l.compra]?.tapa; });
  return [...van.filter(l => !deProveedores.has(l.ean)), ...van.filter(l => deProveedores.has(l.ean))];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , salida, ...flags] = process.argv, max = Number(flags.find(f => f.startsWith('--max='))?.slice(6) || 5000);
  const query = d1Client(), filas = [];
  for (let desde = ''; ;) { // de a tandas, para no pasar el tamaño de respuesta de la base
    const t = await query(`SELECT url,fuente,isbn,titulo,autor,editorial,paginas,enc,materia,pvp,disponible,peso_g,leido_at,tapa FROM ${TABLA} WHERE estado='leido' AND isbn IS NOT NULL AND url>? ORDER BY url LIMIT 2000`, [desde]);
    filas.push(...t);
    if (t.length < 2000) break;
    desde = t.at(-1).url;
  }
  const {libros: todos, afuera} = armarLista(filas), datos = flags.find(f => f.startsWith('--sin-ficha='))?.slice(12);
  let libros = todos;
  if (datos) {
    const conocidos = new Set();
    for (const n of ['arnoia-catalogo-19-11', 'arnoia-catalogo-22-11', 'celesa-catalogo-22-11', 'novedades-2026-12-13']) for (const l of JSON.parse(await fs.readFile(new URL(`../../hermes-monitor/data/${n}.json`, import.meta.url), 'utf8')).libros) conocidos.add(l.ean);
    libros = sinFicha(todos, JSON.parse(await fs.readFile(datos, 'utf8')), conocidos);
    afuera.nadie_los_tiene = libros.filter(l => !conocidos.has(l.ean)).length;
  }
  await fs.writeFile(salida, JSON.stringify({libros: libros.slice(0, max)}));
  console.log(JSON.stringify({librerias_lista: {leidas: filas.length, listas: libros.length, afuera}}));
}
