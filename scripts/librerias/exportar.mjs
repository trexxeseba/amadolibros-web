// Arma la lista de libros listos para publicar desde el catálogo leído: node scripts/librerias/exportar.mjs <salida.json> [--max=N]
// Entra un libro si la librería lo tiene en stock, se leyó en los últimos tres días, tiene ISBN, precio y un peso creíble, y no cae en
// lo que cada librería deja afuera (fuentes.mjs). El filtro de propiedad intelectual lo aplica después el publicador, como a todo.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {d1Client} from '../vintage-cloud/d1.mjs';
import {FUENTES} from './fuentes.mjs';
import {TABLA} from './catalogo.mjs';
import {precioLibreria, pesoCreible} from './precio.mjs';

const DIA = 86400000;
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
    const pesoG = pesoCreible(f.peso_g, f.paginas) ? f.peso_g : pesos.get(f.isbn);
    if (!pesoG) { no('sin_peso_verificado'); continue; }
    const precio = precioLibreria({pvp: f.pvp, pesoG, envioEur: fuente.envio_eur});
    const previo = libros.get(f.isbn);
    if (previo && previo.precio <= precio) continue; // el mismo libro en dos librerías: queda la que deja mejor precio
    libros.set(f.isbn, {ean: f.isbn, titulo: f.titulo, autor: f.autor ?? '', editorial: f.editorial ?? '', precio, peso_g: pesoG, compra: f.fuente});
  }
  return {libros: [...libros.values()], afuera};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , salida, ...flags] = process.argv, max = Number(flags.find(f => f.startsWith('--max='))?.slice(6) || 5000);
  const query = d1Client(), filas = [];
  for (let desde = ''; ;) { // de a tandas, para no pasar el tamaño de respuesta de la base
    const t = await query(`SELECT url,fuente,isbn,titulo,autor,editorial,paginas,materia,pvp,disponible,peso_g,leido_at FROM ${TABLA} WHERE estado='leido' AND isbn IS NOT NULL AND url>? ORDER BY url LIMIT 2000`, [desde]);
    filas.push(...t);
    if (t.length < 2000) break;
    desde = t.at(-1).url;
  }
  const {libros, afuera} = armarLista(filas);
  await fs.writeFile(salida, JSON.stringify({libros: libros.slice(0, max)}));
  console.log(JSON.stringify({librerias_lista: {leidas: filas.length, listas: libros.length, afuera}}));
}
