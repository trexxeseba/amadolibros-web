// Sorteo de la prueba de Mercado Ads por libro (Seba, 29/12/2026). No usa la red ni cambia nada.
//
//   node agentes-ml/src/prueba-ads-sorteo.mjs --datos prueba-ads.json --precios corrida.json --salida sorteo.json
//
// datos: salida de prueba-ads-datos.mjs. precios: corrida del diagnóstico del día con publicaciones.candidatas.
// Un "libro" junta todas las publicaciones con el mismo ISBN o que comparten anuncio: van siempre al mismo grupo.
import { readFileSync, writeFileSync } from 'node:fs';

export const REGLAS = { margenMinimo: 400, ventasAnioMaximo: 40, semilla: 20261229, intentos: 2000 };

export function azar(semilla) { // mulberry32: mismo número de semilla, mismo sorteo.
  let a = semilla >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function agrupar(d, precioDe) {
  const padre = new Map();
  const raiz = x => { if (!padre.has(x)) padre.set(x, x); while (padre.get(x) !== x) x = padre.get(x); return x; };
  const unir = (a, b) => { const x = raiz(a), y = raiz(b); if (x !== y) padre.set(x, y); };
  for (const x of d.libros) { raiz(x.id); if (x.isbn) unir(x.id, 'I' + x.isbn); }
  for (const a of d.anuncios) for (const i of a.items) unir(i, 'A' + a.id);
  const anuncios = new Map(), g = new Map();
  for (const a of d.anuncios) { const k = raiz('A' + a.id); anuncios.set(k, [...(anuncios.get(k) ?? []), a]); }
  for (const x of d.libros) { const k = raiz(x.id); g.set(k, [...(g.get(k) ?? []), x]); }
  const suma = (xs, k) => xs.reduce((n, x) => n + (d.ventas[x.id]?.[k] ?? 0), 0);
  const out = [];
  for (const [k, xs] of g) {
    const precios = xs.map(x => precioDe.get(x.id)).filter(p => p > 0), costos = xs.map(x => d.costos[x.isbn]?.costo).filter(Boolean);
    const precio = precios.length ? Math.min(...precios) : null, costo = costos.length ? Math.max(...costos) : null;
    const ads = anuncios.get(k) ?? [];
    out.push({ clave: xs.map(x => x.id).sort()[0], titulo: xs.map(x => x.titulo).sort((a, b) => b.length - a.length)[0], isbn: xs.find(x => x.isbn)?.isbn ?? '',
      publicaciones: xs.map(x => x.id).sort(), precio, costo, margen: precio && costo ? Math.round(precio * (1 - d.comision) - costo) : null,
      stock: Math.max(...xs.map(x => x.stock)), u30: suma(xs, 'u30'), u90: suma(xs, 'u90'), u365: suma(xs, 'u365'), anuncios: ads.map(a => ({ id: a.id, campana: a.campana, estado: a.estado })) });
  }
  return out.sort((a, b) => a.clave < b.clave ? -1 : 1);
}

export const elegible = (b, r = REGLAS) => b.margen !== null && b.margen >= r.margenMinimo && b.stock > 0 && b.anuncios.length > 0 && b.u365 <= r.ventasAnioMaximo;

// Parejas de libros parecidos (ventas y después margen); una moneda decide quién lleva anuncio.
export function parejas(libros) {
  const ritmo = b => b.u365 / 365 + b.u90 / 90, nivel = b => b.u365 === 0 ? 0 : ritmo(b);
  const o = [...libros].sort((a, b) => nivel(b) - nivel(a) || b.margen - a.margen || (a.clave < b.clave ? -1 : 1));
  if (o.length % 2) o.pop();
  const p = []; for (let i = 0; i < o.length; i += 2) p.push([o[i], o[i + 1]]);
  return p;
}
const CLAVES = ['u30', 'u90', 'u365', 'margen', 'precio', 'stock'];
export function desbalance(con, sin) {
  return Math.max(...CLAVES.map(k => { const a = con.reduce((n, b) => n + b[k], 0), s = sin.reduce((n, b) => n + b[k], 0); return Math.abs(a - s) / Math.max(1, a + s); }));
}
// Repite el sorteo completo y se queda con el más parejo en lo que ya se sabe ANTES de empezar.
export function sortear(libros, r = REGLAS) {
  const rnd = azar(r.semilla), p = parejas(libros); let mejor = null;
  for (let i = 0; i < r.intentos; i++) {
    const con = [], sin = [];
    for (const [a, b] of p) if (rnd() < 0.5) { con.push(a); sin.push(b); } else { con.push(b); sin.push(a); }
    const d = desbalance(con, sin); if (!mejor || d < mejor.d) mejor = { d, con, sin };
  }
  return { ...mejor, parejas: p.length };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  const opt = n => process.argv[process.argv.indexOf('--' + n) + 1];
  const d = JSON.parse(readFileSync(opt('datos'))), pub = JSON.parse(readFileSync(opt('precios'))).publicaciones.candidatas;
  const libros = agrupar(d, new Map(pub.map(x => [x.id, x.precio])));
  const s = sortear(libros.filter(b => elegible(b)));
  writeFileSync(opt('salida'), JSON.stringify({ reglas: REGLAS, campanas: d.campanas, con: s.con, sin: s.sin, muyVendidos: libros.filter(b => elegible(b, { ...REGLAS, ventasAnioMaximo: Infinity }) && !elegible(b)) }));
  console.log(`${libros.length} libros, ${s.con.length} con anuncio, ${s.sin.length} sin, desbalance máximo ${(s.d * 100).toFixed(1)} %`);
}
