// Mide qué regla de peso por páginas y tapa conviene, contra los pesos que sí publica una librería (Seba, 24/12/2026: "una forma que no
// haga perder dinero"). Solo lee la base y muestra totales: no publica, no cambia precios ni toca Mercado Libre.
//   node scripts/librerias/medir-peso.mjs
import {pathToFileURL} from 'node:url';
import {d1Client} from '../vintage-cloud/d1.mjs';
import {FUENTES} from './fuentes.mjs';
import {TABLA} from './catalogo.mjs';
import {REGLA, pesoCreible} from './precio.mjs';

export const esDura = enc => /dura|carton|cartoné|tela|piel/i.test(String(enc ?? ''));
// gramos = (base + páginas × gramos por página) y un recargo si la tapa es dura; nunca menos que el mínimo.
export const estimar = ({paginas, enc}, {base, gPag, dura, minimo}) => (paginas > 0 ? Math.max(minimo, Math.ceil((base + paginas * gPag + (esDura(enc) ? dura : 0)) / 50) * 50) : null);
export const REGLAS = [1.4, 1.6, 1.8, 2, 2.2, 2.5].flatMap(gPag => [50, 100, 150].map(base => ({base, gPag, dura: 200, minimo: 300})));
const cuantil = (v, q) => (v.length ? v[Math.min(v.length - 1, Math.floor(v.length * q))] : null);
const pesos = g => Math.round(g / 1000 * REGLA.fleteUsdKg * REGLA.usdUyu);

export function medir(filas, reglas = REGLAS) {
  const conPeso = filas.filter(f => f.paginas > 0 && pesoCreible(f.peso_g, f.paginas));
  const porPagina = {};
  for (const [n, sel] of [['blanda', f => !esDura(f.enc)], ['dura', f => esDura(f.enc)]]) {
    const v = conPeso.filter(sel).map(f => f.peso_g / f.paginas).sort((a, b) => a - b);
    porPagina[n] = {libros: v.length, ...Object.fromEntries([['p50', 0.5], ['p90', 0.9], ['p95', 0.95], ['p99', 0.99]].map(([k, q]) => [k, v.length ? Number(cuantil(v, q).toFixed(2)) : null]))};
  }
  const prueba = reglas.map(r => {
    const dif = conPeso.map(f => estimar(f, r) - f.peso_g).sort((a, b) => a - b);
    const cortos = dif.filter(d => d < 0), n = dif.length || 1;
    return {regla: `${r.base}+${r.gPag}/pag`, alcanza_pct: Number((100 * (1 - cortos.length / n)).toFixed(1)), peor_1_pct_uyu: pesos(cuantil(dif, 0.01) ?? 0), de_mas_tipico_uyu: pesos(cuantil(dif, 0.5) ?? 0),
      promedio_uyu: pesos(dif.reduce((a, d) => a + d, 0) / n), comen_toda_la_ganancia: dif.filter(d => -pesos(d) >= REGLA.ganancia).length};
  });
  return {con_peso_y_paginas: conPeso.length, porPagina, prueba};
}
// Cuántos libros en stock y sin peso entrarían en cada librería si se usa una regla por páginas.
export function alcance(filas, fuentes = FUENTES) {
  const conocidos = new Set(filas.filter(f => pesoCreible(f.peso_g, f.paginas)).map(f => f.isbn)), out = {};
  for (const f of filas) {
    if (!f.disponible || !(f.pvp > 0) || !fuentes[f.fuente]) continue;
    const o = out[f.fuente] ??= {en_stock: 0, con_peso: 0, sin_peso_con_paginas: 0, sin_peso_ni_paginas: 0};
    o.en_stock++;
    o[conocidos.has(f.isbn) ? 'con_peso' : f.paginas > 0 ? 'sin_peso_con_paginas' : 'sin_peso_ni_paginas']++;
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const query = d1Client(), filas = [];
  for (let desde = ''; ;) {
    const t = await query(`SELECT url,fuente,isbn,paginas,enc,pvp,disponible,peso_g FROM ${TABLA} WHERE estado='leido' AND isbn IS NOT NULL AND url>? ORDER BY url LIMIT 3000`, [desde]);
    filas.push(...t);
    if (t.length < 3000) break;
    desde = t.at(-1).url;
  }
  const {prueba, ...r} = medir(filas);
  console.log(JSON.stringify({peso: r}));
  for (const p of prueba) console.log(JSON.stringify({regla: p}));
  console.log(JSON.stringify({alcance: alcance(filas)}));
}
