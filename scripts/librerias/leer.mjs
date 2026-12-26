// Lector de una librería: node scripts/librerias/leer.mjs <fuente> [--minutos=300] [--max=N]
//
// Va despacio (la pausa de fuentes.mjs o la que pida el robots.txt, la mayor), respeta lo que el robots.txt no deja leer y, si la
// web contesta que no (403, 429) o falla cinco veces seguidas, corta sin insistir. Solo lee: no publica ni toca Mercado Libre.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {d1Client} from '../vintage-cloud/d1.mjs';
import {FUENTES} from './fuentes.mjs';
import {LECTORES} from './lectores.mjs';
import * as cat from './catalogo.mjs';

const execFileP = promisify(execFile);
const pausa = ms => new Promise(r => setTimeout(r, ms));
export const AGENTE = 'AmadoCatalogo/1.0'; // nombre propio y corto: el cortafuegos de varias librerías rechaza nombres largos

export async function bajar(url) {
  try {
    const {stdout} = await execFileP('curl', ['-sS', '-L', '--max-redirs', '3', '--proto', '=https', '--compressed', '-m', '40', '-A', AGENTE, '-w', '\n%{http_code}', url], {maxBuffer: 2e8});
    const i = stdout.lastIndexOf('\n');
    return {status: Number(stdout.slice(i + 1)), html: stdout.slice(0, i)};
  } catch { return {status: 0, html: ''}; }
}
// Reglas del robots.txt que nos tocan (grupo "*"): pausa pedida y caminos vedados.
export function reglasRobots(txt) {
  const out = {espera_s: 0, vedados: []};
  let aplica = false, cabecera = false;
  for (const linea of String(txt ?? '').split(/\r?\n/)) {
    const [, clave, valor] = linea.replace(/#.*/, '').match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/) ?? [];
    if (!clave) continue;
    const k = clave.toLowerCase();
    if (k === 'user-agent') { aplica = cabecera ? aplica || valor === '*' : valor === '*'; cabecera = true; continue; }
    cabecera = false;
    if (!aplica) continue;
    if (k === 'crawl-delay') out.espera_s = Math.max(out.espera_s, Number(valor) || 0);
    if (k === 'disallow' && valor) out.vedados.push(new RegExp('^' + valor.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')));
  }
  return out;
}
export const permitida = (reglas, url) => { const u = new URL(url), camino = u.pathname + u.search; return !reglas.vedados.some(r => r.test(camino)); };

export async function correr({id, fuente = FUENTES[id], query, leer = bajar, esperar = pausa, minutos = 300, max = Infinity, ahora = () => Date.now(), log = console.log}) {
  if (!fuente?.activa) return {motivo: 'fuente_inactiva'};
  const fin = ahora() + minutos * 60000, base = `https://${fuente.host}`, res = {fuente: id, leidas: 0, sin_ficha: 0, sin_isbn: 0, ilegibles: 0, vedadas: 0, corte: null};
  await cat.preparar(query);
  let robots = await leer(`${base}/robots.txt`);
  // Un corte de conexión suelto (sin respuesta) no puede dejar a la librería seis horas sin lectura. Un 403 o un 429 no se reintenta.
  for (let i = 0; robots.status === 0 && i < 3; i++) { await esperar(120000); robots = await leer(`${base}/robots.txt`); }
  if (![200, 404].includes(robots.status)) { res.corte = `robots_${robots.status}`; log(JSON.stringify({librerias: res})); return res; }
  const reglas = reglasRobots(robots.status === 200 ? robots.html : ''), espera = Math.max(fuente.espera_s, reglas.espera_s) * 1000;
  if (fuente.serie && await cat.hayQueDescubrir(query, id, ahora(), 1)) {
    // Sin mapa del sitio: las fichas están numeradas y lo último entra con el número más alto. Se anotan las últimas N referencias.
    await esperar(espera);
    const p = await leer(base + fuente.serie.novedades), s = fuente.serie;
    const ultimo = p.status === 200 ? Math.max(0, ...[...p.html.matchAll(s.patron)].map(m => Number(m[1]))) : 0;
    if (ultimo) {
      const urls = Array.from({length: Math.min(s.cuantas, ultimo)}, (_, i) => { const n = String(ultimo - i).padStart(s.cifras, '0'); return {url: base + s.prefijo + n, lastmod: n}; });
      res.descubiertas = await cat.guardarUrls(query, id, urls, ahora());
    } else res.sin_novedades = p.status;
  } else if (fuente.listado && await cat.hayQueDescubrir(query, id, ahora())) {
    // Sin mapa del sitio ni fichas numeradas: se recorre el listado general hasta la primera página que no trae fichas nuevas.
    const vistas = new Set(), l = fuente.listado;
    for (let p = 1; p <= l.max_paginas && ahora() < fin; p++) {
      const url = base + l.camino + p;
      if (!permitida(reglas, url)) break;
      await esperar(espera);
      const r = await leer(url);
      if (r.status !== 200) break;
      const antes = vistas.size;
      for (const m of r.html.matchAll(/href="([^"]+)"/g)) { let u; try { u = new URL(m[1].replace(/&amp;/g, '&'), base); } catch { continue; } if (u.host === fuente.host && fuente.ficha.test(u.pathname)) vistas.add(u.origin + u.pathname); }
      if (vistas.size === antes) break;
    }
    if (vistas.size) res.descubiertas = await cat.guardarUrls(query, id, [...vistas].map(url => ({url, lastmod: null})), ahora());
    else res.sin_listado = true;
  } else if (!fuente.serie && !fuente.listado && await cat.hayQueDescubrir(query, id, ahora())) {
    const directo = fuente.mapa_directo ? await (async () => { await esperar(espera); return leer(base + fuente.mapa_directo); })() : null;
    const mapaUrl = robots.html.match(/^\s*sitemap:\s*(\S+)/im)?.[1] ?? `${base}/sitemap.xml`;
    if (!directo) await esperar(espera);
    const indice = directo ? {status: 0} : await leer(mapaUrl);
    let urls = directo?.status === 200 ? cat.urlsDeMapa(directo.html, fuente.ficha) : [];
    for (const m of indice.status === 200 ? cat.mapasDeIndice(indice.html, fuente.mapa) : []) {
      await esperar(espera);
      const sub = await leer(m);
      if (sub.status === 200) urls.push(...cat.urlsDeMapa(sub.html, fuente.ficha));
    }
    urls = urls.filter(u => new URL(u.url).host === fuente.host);
    if (fuente.max_mapa) urls = urls.sort((a, b) => String(b.lastmod).localeCompare(String(a.lastmod))).slice(0, fuente.max_mapa);
    res.descubiertas = await cat.guardarUrls(query, id, urls, ahora());
  }
  let seguidas = 0;
  bucle: while (ahora() < fin && res.leidas + res.sin_ficha + res.sin_isbn + res.ilegibles < max) {
    const tanda = await cat.proximas(query, id, 40, ahora());
    if (!tanda.length) { res.corte = 'al_dia'; break; }
    for (const url of tanda) {
      if (ahora() >= fin || res.leidas + res.sin_ficha + res.sin_isbn + res.ilegibles >= max) break bucle;
      if (!permitida(reglas, url)) { res.vedadas++; await cat.guardarFicha(query, url, {estado: 'vedada'}, ahora()); continue; }
      await esperar(espera);
      const r = await leer(url);
      if ([403, 429].includes(r.status)) { res.corte = `la_web_dijo_${r.status}`; break bucle; }
      let ficha = [404, 410].includes(r.status) ? {estado: 'sin_ficha'} : r.status === 200 ? LECTORES[fuente.lector](r.html) : null;
      // Se leyó bien pero no es un libro con ISBN (revistas, manuales de taller, láminas): se anota y no cuenta como falla de la web.
      if (ficha && !ficha.estado && !ficha.isbn && ficha.titulo && ficha.pvp) ficha = {estado: 'sin_isbn'};
      const sirve = ficha?.estado || (ficha?.isbn && ficha.titulo);
      await cat.guardarFicha(query, url, sirve ? ficha : null, ahora());
      if (ficha?.estado) res[ficha.estado]++; else if (sirve) res.leidas++; else res.ilegibles++;
      seguidas = sirve ? 0 : seguidas + 1;
      if (seguidas >= 5) { res.corte = 'cinco_fallas_seguidas'; break bucle; }
    }
  }
  res.corte ??= 'tiempo';
  res.catalogo = await cat.resumen(query, id);
  log(JSON.stringify({librerias: res}));
  return res;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , id, ...flags] = process.argv, num = n => { const v = flags.find(f => f.startsWith(`--${n}=`)); return v ? Number(v.split('=')[1]) : undefined; };
  if (!FUENTES[id]) { console.error('fuente desconocida'); process.exit(1); }
  correr({id, query: d1Client(), minutos: num('minutos') ?? 300, max: num('max') ?? Infinity})
    .then(r => { if (/^(la_web_dijo|cinco_fallas|robots_)/.test(r.corte ?? '')) process.exitCode = 1; })
    .catch(e => { console.error('fallo', e.code ?? e.message); process.exit(1); });
}
