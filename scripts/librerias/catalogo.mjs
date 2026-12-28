// Catálogo central de las librerías: una fila por ficha, en la base de Cloudflare (D1). De acá salen después las altas en
// Amado Vintage y la web. Guarda datos del libro (no textos de la librería) y cuándo se leyó cada uno.
import {isbn13} from './lectores.mjs';

export const TABLA = 'librerias_libros';
// Lo publicado en Amado Vintage desde acá: lo escribe y lo usa stock.mjs; leer.mjs lo mira para leer primero esos libros.
export const TABLA_PUBLICADAS = 'librerias_publicadas';
// Un solo lector por librería, corra donde corra (GitHub o el servidor): quien lee tiene el turno hasta que vence o lo suelta.
// latido_at es la señal de "sigo vivo" y ultimo, el resumen de la última lectura.
export const TABLA_TURNOS = 'librerias_turnos';
export const ESQUEMA = [
  `CREATE TABLE IF NOT EXISTS ${TABLA} (url TEXT PRIMARY KEY,fuente TEXT NOT NULL,lastmod TEXT,estado TEXT NOT NULL DEFAULT 'pendiente',fallos INTEGER NOT NULL DEFAULT 0,visto_at INTEGER NOT NULL,leido_at INTEGER,isbn TEXT,titulo TEXT,autor TEXT,editorial TEXT,anio INTEGER,paginas INTEGER,enc TEXT,idioma TEXT,materia TEXT,pvp REAL,disponible INTEGER,cantidad INTEGER,peso_g INTEGER,tapa TEXT,racha INTEGER NOT NULL DEFAULT 0,obs_dueno TEXT,obs_seq INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ${TABLA_PUBLICADAS} (item_id TEXT PRIMARY KEY,isbn TEXT NOT NULL,fuente TEXT NOT NULL,precio INTEGER,alta_at INTEGER,pausada_at INTEGER,aviso_precio INTEGER)`,
  `CREATE TABLE IF NOT EXISTS ${TABLA_TURNOS} (fuente TEXT PRIMARY KEY,dueno TEXT NOT NULL,vence INTEGER NOT NULL,desde INTEGER NOT NULL,latido_at INTEGER,ultimo TEXT)`,
  `CREATE INDEX IF NOT EXISTS ${TABLA}_cola ON ${TABLA}(fuente,estado,leido_at)`,
  `CREATE INDEX IF NOT EXISTS ${TABLA}_isbn ON ${TABLA}(isbn)`,
];
export const DATOS = ['isbn', 'titulo', 'autor', 'editorial', 'anio', 'paginas', 'enc', 'idioma', 'materia', 'pvp', 'disponible', 'cantidad', 'peso_g', 'tapa', 'sinopsis'];
const DIA = 86400000;

export async function preparar(query) {
  for (const sql of ESQUEMA) await query(sql);
  // racha: cuántas lecturas seguidas dieron el mismo stock. Se agregó después de crear la tabla.
  await query(`ALTER TABLE ${TABLA} ADD COLUMN sinopsis TEXT`).catch(async e => { // se agregó el 24/12/2026
    const [ya] = await query(`SELECT COUNT(*) n FROM pragma_table_info('${TABLA}') WHERE name='sinopsis'`);
    if (!ya?.n) throw e;
  });
  // obs_dueno y obs_seq: de qué lectura salió el dato guardado. Con eso, un guardado que se manda dos veces cuenta una.
  for (const col of ['obs_dueno TEXT', 'obs_seq INTEGER']) {
    const nombre = col.split(' ')[0], esta = async () => (await query(`SELECT COUNT(*) n FROM pragma_table_info('${TABLA}') WHERE name='${nombre}'`))[0]?.n;
    if (!await esta()) await query(`ALTER TABLE ${TABLA} ADD COLUMN ${col}`).catch(async e => { if (!await esta()) throw e; });
  }
  const [r] = await query(`SELECT COUNT(*) n FROM pragma_table_info('${TABLA}') WHERE name='racha'`);
  if (!r?.n) await query(`ALTER TABLE ${TABLA} ADD COLUMN racha INTEGER NOT NULL DEFAULT 0`).catch(async e => {
    const [otra] = await query(`SELECT COUNT(*) n FROM pragma_table_info('${TABLA}') WHERE name='racha'`); // la pudo agregar otro carril a la vez
    if (!otra?.n) throw e;
  });
}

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

// turno ({dueno}): si viene, las direcciones se anotan sólo mientras ese lector tenga el turno de la librería,
// comprobado en la misma escritura.
export async function guardarUrls(query, fuente, urls, ahora = Date.now(), turno = null) {
  const grupos = [];
  for (let i = 0; i < urls.length; i += 24) grupos.push(urls.slice(i, i + 24));
  let sig = 0; // varias consultas a la vez: de a una, 30.000 direcciones tardaban más de diez minutos
  await Promise.all(Array.from({length: Math.min(8, grupos.length)}, async () => {
    for (let g; (g = grupos[sig++]);) {
      const valores = g.map(() => '(?,?,?,?)').join(','), datos = g.flatMap(u => [u.url, fuente, u.lastmod, ahora]), alChocar = 'ON CONFLICT(url) DO UPDATE SET lastmod=excluded.lastmod,visto_at=excluded.visto_at';
      if (turno) await query(`INSERT INTO ${TABLA}(url,fuente,lastmod,visto_at) SELECT column1,column2,column3,column4 FROM (VALUES ${valores}) WHERE ${CON_TURNO} ${alChocar}`, [...datos, fuente, turno.dueno, ahora]);
      else await query(`INSERT INTO ${TABLA}(url,fuente,lastmod,visto_at) VALUES ${valores} ${alChocar}`, datos);
    }
  }));
  return urls.length;
}
export async function hayQueDescubrir(query, fuente, ahora = Date.now(), dias = 7) {
  const [r] = await query(`SELECT MAX(visto_at) v FROM ${TABLA} WHERE fuente=?`, [fuente]);
  return !r?.v || ahora - r.v > dias * DIA;
}
// Qué leer ahora: primero lo que tenemos publicado (una vez por día, y enseguida otra vez si cambió de stock); después lo nunca leído
// (lo más nuevo adelante); y al final lo que hace más tiempo que no se mira, empezando por lo que estaba disponible.
export async function proximas(query, fuente, n, ahora = Date.now()) {
  const nuestras = await query(`SELECT url FROM ${TABLA} WHERE fuente=? AND isbn IN (SELECT isbn FROM ${TABLA_PUBLICADAS} WHERE fuente=?) AND (leido_at<? OR (racha<2 AND leido_at<?)) ORDER BY leido_at LIMIT ?`, [fuente, fuente, ahora - DIA * 0.8, ahora - 600000, n]);
  const nuevas = nuestras.length >= n ? [] : await query(`SELECT url FROM ${TABLA} WHERE fuente=? AND estado='pendiente' AND fallos<3 ORDER BY lastmod DESC LIMIT ?`, [fuente, n - nuestras.length]);
  const van = nuestras.length + nuevas.length;
  const viejas = van >= n ? [] : await query(`SELECT url FROM ${TABLA} WHERE fuente=? AND estado='leido' AND leido_at<? ORDER BY disponible DESC,leido_at ASC LIMIT ?`, [fuente, ahora - DIA, n - van]);
  return [...new Set([...nuestras, ...nuevas, ...viejas].map(r => r.url))];
}
const RACHA = 'racha=CASE WHEN disponible IS ? THEN racha+1 ELSE 1 END';
const CON_TURNO = `EXISTS (SELECT 1 FROM ${TABLA_TURNOS} WHERE fuente=? AND dueno=? AND vence>=?)`;
// obs ({fuente, dueno, seq}): la lectura de la que sale el dato. Si viene, se guarda una sola vez aunque el pedido llegue
// repetido (un corte de red hace reintentar), una lectura vieja no pisa a una más nueva del mismo lector, y sólo se
// guarda mientras ese lector tenga el turno. Todo en la misma escritura. Devuelve las filas tocadas (vacío = no se guardó).
export async function guardarFicha(query, url, ficha, ahora = Date.now(), obs = null) {
  const marca = obs ? ',obs_dueno=?,obs_seq=?' : '', pMarca = obs ? [obs.dueno, obs.seq] : [];
  const cuando = obs ? ` AND NOT (obs_dueno IS ? AND obs_seq>=?) AND ${CON_TURNO} RETURNING url` : '', pCuando = obs ? [obs.dueno, obs.seq, obs.fuente, obs.dueno, ahora] : [];
  if (!ficha) return query(`UPDATE ${TABLA} SET fallos=fallos+1${marca} WHERE url=?${cuando}`, [...pMarca, url, ...pCuando]);
  if (ficha.estado) return query(`UPDATE ${TABLA} SET ${RACHA},estado=?,disponible=0,leido_at=?${marca} WHERE url=?${cuando}`, [0, ficha.estado, ahora, ...pMarca, url, ...pCuando]);
  const v = {...ficha, isbn: isbn13(ficha.isbn), disponible: ficha.disponible ? 1 : 0, peso_g: ficha.peso_fuente ?? null};
  return query(`UPDATE ${TABLA} SET ${RACHA},estado='leido',fallos=0,leido_at=?,${DATOS.map(c => `${c}=?`).join(',')}${marca} WHERE url=?${cuando}`, [v.disponible, ahora, ...DATOS.map(c => v[c] ?? null), ...pMarca, url, ...pCuando]);
}
export async function resumen(query, fuente) {
  const [r] = await query(`SELECT COUNT(*) fichas,SUM(estado='leido') leidas,SUM(estado='pendiente') pendientes,SUM(estado='leido' AND disponible=1) disponibles,SUM(estado='leido' AND disponible=1 AND peso_g>0) con_peso FROM ${TABLA} WHERE fuente=?`, [fuente]);
  return r;
}

// Turno de lectura. Devuelve true si es nuestro: estaba libre, vencido o ya era de este mismo lector.
// Al tomarlo se borra el resumen de la lectura anterior: mientras no termine ésta, no hay "última lectura" que mostrar.
export async function tomarTurno(query, fuente, dueno, ms, ahora = Date.now()) {
  const r = await query(`INSERT INTO ${TABLA_TURNOS}(fuente,dueno,vence,desde,latido_at) VALUES(?,?,?,?,?) ON CONFLICT(fuente) DO UPDATE SET dueno=excluded.dueno,vence=excluded.vence,desde=excluded.desde,latido_at=excluded.latido_at,ultimo=NULL WHERE ${TABLA_TURNOS}.vence<? OR ${TABLA_TURNOS}.dueno=excluded.dueno RETURNING dueno`, [fuente, dueno, ahora + ms, ahora, ahora, ahora]);
  return r.length > 0;
}
// "Sigo vivo". Devuelve false si el turno ya no es nuestro: hay que dejar de leer.
// extender (ms): si viene, el turno pasa a vencer como mínimo dentro de ese tiempo. Así un turno corto se va renovando
// mientras el lector vive y, si el lector muere, queda libre pronto.
export async function latido(query, fuente, dueno, ahora = Date.now(), extender = 0) {
  const r = await query(`UPDATE ${TABLA_TURNOS} SET latido_at=?,vence=MAX(vence,?) WHERE fuente=? AND dueno=? AND vence>=? RETURNING dueno`, [ahora, extender ? ahora + extender : 0, fuente, dueno, ahora]);
  return r.length > 0;
}
export async function soltarTurno(query, fuente, dueno, ultimo = null, ahora = Date.now()) {
  await query(`UPDATE ${TABLA_TURNOS} SET vence=?,latido_at=?,ultimo=? WHERE fuente=? AND dueno=?`, [ahora, ahora, ultimo ? JSON.stringify(ultimo).slice(0, 2000) : null, fuente, dueno]);
}
export async function turnoVigente(query, fuente, dueno, ahora = Date.now()) {
  return (await query(`SELECT 1 ok FROM ${TABLA_TURNOS} WHERE fuente=? AND dueno=? AND vence>=?`, [fuente, dueno, ahora])).length > 0;
}
// Cómo está el turno de cada librería: quién lo tiene, hasta cuándo, su última señal y cómo terminó la última lectura.
export async function turnos(query) {
  return (await query(`SELECT fuente,dueno,vence,latido_at,ultimo FROM ${TABLA_TURNOS}`)).map(r => {
    let ultimo = null; try { ultimo = r.ultimo ? JSON.parse(r.ultimo) : null; } catch { /* resumen ilegible: se trata como si no hubiera */ }
    return {...r, ultimo};
  });
}
