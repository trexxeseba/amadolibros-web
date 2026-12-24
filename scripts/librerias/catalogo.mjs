// Catálogo central de las librerías: una fila por ficha, en la base de Cloudflare (D1). De acá salen después las altas en
// Amado Vintage y la web. Guarda datos del libro (no textos de la librería) y cuándo se leyó cada uno.
import {isbn13} from './lectores.mjs';

export const TABLA = 'librerias_libros';
export const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS ${TABLA} (url TEXT PRIMARY KEY,fuente TEXT NOT NULL,lastmod TEXT,estado TEXT NOT NULL DEFAULT 'pendiente',fallos INTEGER NOT NULL DEFAULT 0,visto_at INTEGER NOT NULL,leido_at INTEGER,isbn TEXT,titulo TEXT,autor TEXT,editorial TEXT,anio INTEGER,paginas INTEGER,enc TEXT,idioma TEXT,materia TEXT,pvp REAL,disponible INTEGER,cantidad INTEGER,peso_g INTEGER,tapa TEXT)`,
  `CREATE INDEX IF NOT EXISTS ${TABLA}_cola ON ${TABLA}(fuente,estado,leido_at)`,
  `CREATE INDEX IF NOT EXISTS ${TABLA}_isbn ON ${TABLA}(isbn)`,
];
export const DATOS = ['isbn', 'titulo', 'autor', 'editorial', 'anio', 'paginas', 'enc', 'idioma', 'materia', 'pvp', 'disponible', 'cantidad', 'peso_g', 'tapa'];
const DIA = 86400000;

export async function preparar(query) { for (const sql of ESQUEMA) await query(sql); }

// Direcciones de fichas que publica la propia librería en su mapa del sitio (lo que ella ofrece a los buscadores).
export function urlsDeMapa(xml, patron) {
  const out = [];
  for (const m of String(xml).matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const url = m[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1], lastmod = m[1].match(/<lastmod>\s*([^<\s]+)/)?.[1] ?? null;
    if (url && patron.test(url)) out.push({url, lastmod});
  }
  return out;
}
export const mapasDeIndice = (xml, patron) => [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => m[1]).filter(u => patron.test(u));

export async function guardarUrls(query, fuente, urls, ahora = Date.now()) {
  const grupos = [];
  for (let i = 0; i < urls.length; i += 24) grupos.push(urls.slice(i, i + 24));
  let sig = 0; // varias consultas a la vez: de a una, 30.000 direcciones tardaban más de diez minutos
  await Promise.all(Array.from({length: Math.min(8, grupos.length)}, async () => {
    for (let g; (g = grupos[sig++]);) await query(`INSERT INTO ${TABLA}(url,fuente,lastmod,visto_at) VALUES ${g.map(() => '(?,?,?,?)').join(',')} ON CONFLICT(url) DO UPDATE SET lastmod=excluded.lastmod,visto_at=excluded.visto_at`, g.flatMap(u => [u.url, fuente, u.lastmod, ahora]));
  }));
  return urls.length;
}
export async function hayQueDescubrir(query, fuente, ahora = Date.now()) {
  const [r] = await query(`SELECT MAX(visto_at) v FROM ${TABLA} WHERE fuente=?`, [fuente]);
  return !r?.v || ahora - r.v > 7 * DIA;
}
// Qué leer ahora: primero lo nunca leído (lo más nuevo adelante); después, lo que hace más tiempo que no se mira,
// empezando por lo que estaba disponible, que es donde importa saber si se agotó.
export async function proximas(query, fuente, n, ahora = Date.now()) {
  const nuevas = await query(`SELECT url FROM ${TABLA} WHERE fuente=? AND estado='pendiente' AND fallos<3 ORDER BY lastmod DESC LIMIT ?`, [fuente, n]);
  if (nuevas.length >= n) return nuevas.map(r => r.url);
  const viejas = await query(`SELECT url FROM ${TABLA} WHERE fuente=? AND estado='leido' AND leido_at<? ORDER BY disponible DESC,leido_at ASC LIMIT ?`, [fuente, ahora - DIA, n - nuevas.length]);
  return [...nuevas, ...viejas].map(r => r.url);
}
export async function guardarFicha(query, url, ficha, ahora = Date.now()) {
  if (!ficha) return query(`UPDATE ${TABLA} SET fallos=fallos+1 WHERE url=?`, [url]);
  if (ficha.estado) return query(`UPDATE ${TABLA} SET estado=?,disponible=0,leido_at=? WHERE url=?`, [ficha.estado, ahora, url]);
  const v = {...ficha, isbn: isbn13(ficha.isbn), disponible: ficha.disponible ? 1 : 0, peso_g: ficha.peso_fuente ?? null};
  return query(`UPDATE ${TABLA} SET estado='leido',fallos=0,leido_at=?,${DATOS.map(c => `${c}=?`).join(',')} WHERE url=?`, [ahora, ...DATOS.map(c => v[c] ?? null), url]);
}
export async function resumen(query, fuente) {
  const [r] = await query(`SELECT COUNT(*) fichas,SUM(estado='leido') leidas,SUM(estado='pendiente') pendientes,SUM(estado='leido' AND disponible=1) disponibles,SUM(estado='leido' AND disponible=1 AND peso_g>0) con_peso FROM ${TABLA} WHERE fuente=?`, [fuente]);
  return r;
}
