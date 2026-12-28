// Lector de una librería: node scripts/librerias/leer.mjs <fuente> [--minutos=300] [--max=N]
//
// Va despacio (la pausa de fuentes.mjs o la que pida el robots.txt, la mayor), respeta lo que el robots.txt no deja leer y, si la
// web contesta que no (403, 429) o falla cinco veces seguidas, corta sin insistir. Solo lee: no publica ni toca Mercado Libre.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {pathToFileURL} from 'node:url';
import {d1Client} from '../vintage-cloud/d1.mjs';
import {FUENTES} from './fuentes.mjs';
import {EN_SERVIDOR} from './corre-en.mjs';
import {LECTORES} from './lectores.mjs';
import * as cat from './catalogo.mjs';

const execFileP = promisify(execFile);
const pausa = ms => new Promise(r => setTimeout(r, ms));
// Diez "no existe" seguidos en fichas que la librería ofrece en su mapa: la web está contestando mal, no se agotaron todas juntas.
export const MAX_NO_EXISTE = 10;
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

// catalogo: de dónde sale y adónde va lo leído. Por defecto la base directa; en el servidor, el acceso limitado (catalogo-remoto.mjs).
// dueno: quien lee. Con dueño se pide el turno de la librería y, si lo tiene otro lector, no se lee.
export async function correr({id, fuente = FUENTES[id], query, catalogo = null, dueno = null, leer = bajar, esperar = pausa, minutos = 300, max = Infinity, ahora = () => Date.now(), log = console.log}) {
  const C = catalogo ? {...cat, ...catalogo} : cat;
  if (!fuente?.activa) return {motivo: 'fuente_inactiva'};
  const fin = ahora() + minutos * 60000, base = `https://${fuente.host}`, res = {fuente: id, leidas: 0, sin_ficha: 0, sin_isbn: 0, ilegibles: 0, vedadas: 0, corte: null};
  await C.preparar(query);
  if (dueno && !await C.tomarTurno(query, id, dueno, (minutos + 15) * 60000, ahora())) { res.corte = 'otro_lector'; log(JSON.stringify({librerias: res})); return res; }
  try {
  let robots = await leer(`${base}/robots.txt`);
  // Un corte de conexión suelto (sin respuesta) no puede dejar a la librería seis horas sin lectura. Un 403 o un 429 no se reintenta.
  for (let i = 0; robots.status === 0 && i < 3; i++) { await esperar(120000); robots = await leer(`${base}/robots.txt`); }
  if (![200, 404].includes(robots.status)) { res.corte = `robots_${robots.status}`; log(JSON.stringify({librerias: res})); return res; }
  const reglas = reglasRobots(robots.status === 200 ? robots.html : ''), espera = Math.max(fuente.espera_s, reglas.espera_s) * 1000;
  if (fuente.serie && await C.hayQueDescubrir(query, id, ahora(), 1)) {
    // Sin mapa del sitio: las fichas están numeradas y lo último entra con el número más alto. Se anotan las últimas N referencias.
    await esperar(espera);
    const p = await leer(base + fuente.serie.novedades), s = fuente.serie;
    const ultimo = p.status === 200 ? Math.max(0, ...[...p.html.matchAll(s.patron)].map(m => Number(m[1]))) : 0;
    if (ultimo) {
      const urls = Array.from({length: Math.min(s.cuantas, ultimo)}, (_, i) => { const n = String(ultimo - i).padStart(s.cifras, '0'); return {url: base + s.prefijo + n, lastmod: n}; });
      res.descubiertas = await C.guardarUrls(query, id, urls, ahora());
    } else res.sin_novedades = p.status;
  } else if (!fuente.serie && await C.hayQueDescubrir(query, id, ahora())) {
    const directo = fuente.mapa_directo ? await (async () => { await esperar(espera); return leer(base + fuente.mapa_directo); })() : null;
    const mapaUrl = robots.html.match(/^\s*sitemap:\s*(\S+)/im)?.[1] ?? `${base}/sitemap.xml`;
    if (!directo) await esperar(espera);
    const indice = directo ? {status: 0} : await leer(mapaUrl);
    let urls = directo?.status === 200 ? C.urlsDeMapa(directo.html, fuente.ficha) : [];
    for (const m of indice.status === 200 ? C.mapasDeIndice(indice.html, fuente.mapa) : []) {
      await esperar(espera);
      const sub = await leer(m);
      if (sub.status === 200) urls.push(...C.urlsDeMapa(sub.html, fuente.ficha));
    }
    urls = urls.filter(u => new URL(u.url).host === fuente.host);
    if (fuente.max_mapa) urls = urls.sort((a, b) => String(b.lastmod).localeCompare(String(a.lastmod))).slice(0, fuente.max_mapa);
    res.descubiertas = await C.guardarUrls(query, id, urls, ahora());
  }
  let seguidas = 0, noExiste = 0;
  bucle: while (ahora() < fin && res.leidas + res.sin_ficha + res.sin_isbn + res.ilegibles < max) {
    if (dueno && !await C.latido(query, id, dueno, ahora())) { res.corte = 'turno_perdido'; break; }
    const tanda = await C.proximas(query, id, 40, ahora());
    if (!tanda.length) { res.corte = 'al_dia'; break; }
    for (const url of tanda) {
      if (ahora() >= fin || res.leidas + res.sin_ficha + res.sin_isbn + res.ilegibles >= max) break bucle;
      if (!permitida(reglas, url)) { res.vedadas++; await C.guardarFicha(query, url, {estado: 'vedada'}, ahora()); continue; }
      await esperar(espera);
      const r = await leer(url);
      if ([403, 429].includes(r.status)) { res.corte = `la_web_dijo_${r.status}`; break bucle; }
      let ficha = [404, 410].includes(r.status) ? {estado: 'sin_ficha'} : r.status === 200 ? LECTORES[fuente.lector](r.html) : null;
      // Se leyó bien pero no es un libro con ISBN (revistas, manuales de taller, láminas): se anota y no cuenta como falla de la web.
      if (ficha && !ficha.estado && !ficha.isbn && ficha.titulo && ficha.pvp) ficha = {estado: 'sin_isbn'};
      const sirve = ficha?.estado || (ficha?.isbn && ficha.titulo);
      await C.guardarFicha(query, url, sirve ? ficha : null, ahora());
      if (ficha?.estado) res[ficha.estado]++; else if (sirve) res.leidas++; else res.ilegibles++;
      seguidas = sirve ? 0 : seguidas + 1;
      // Las numeradas (fuente.serie) saltean números: ahí un 404 es normal. En las demás se corta, para no dar por agotado lo publicado.
      noExiste = ficha?.estado === 'sin_ficha' ? noExiste + 1 : 0;
      if (!fuente.serie && noExiste >= MAX_NO_EXISTE) { res.corte = 'la_web_dijo_404'; break bucle; }
      if (seguidas >= 5) { res.corte = 'cinco_fallas_seguidas'; break bucle; }
    }
  }
  res.corte ??= 'tiempo';
  res.catalogo = await C.resumen(query, id);
  } finally {
    if (dueno) await C.soltarTurno(query, id, dueno, {corte: res.corte, leidas: res.leidas, ilegibles: res.ilegibles}, ahora()).catch(() => {});
  }
  log(JSON.stringify({librerias: res}));
  return res;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [, , id, ...flags] = process.argv, num = n => { const v = flags.find(f => f.startsWith(`--${n}=`)); return v ? Number(v.split('=')[1]) : undefined; };
  if (!FUENTES[id]) { console.error('fuente desconocida'); process.exit(1); }
  // Una librería mudada al servidor no se lee desde GitHub (corre-en.mjs). Volver atrás es sacarla de esa lista.
  if (flags.includes('--donde=github') && EN_SERVIDOR.includes(id)) { console.log(JSON.stringify({librerias: {fuente: id, corte: 'corre_en_el_servidor'}})); process.exit(0); }
  correr({id, query: d1Client(), dueno: `github-${process.env.GITHUB_RUN_ID ?? 'local'}-${id}`, minutos: num('minutos') ?? 300, max: num('max') ?? Infinity})
    .then(r => { if (/^(la_web_dijo|cinco_fallas|robots_)/.test(r.corte ?? '')) process.exitCode = 1; })
    .catch(e => { console.error('fallo', e.code ?? e.message); process.exit(1); });
}
