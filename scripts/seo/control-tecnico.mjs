// Control técnico semanal de SEO, sin IA y de solo lectura.
// Mira el sitio público como lo ve Google: redirecciones, robots.txt, mapas del sitio, llms.txt,
// página de error y una muestra de páginas que rota cada semana (portada, categorías y fichas).
// No usa claves, no escribe en ningún lado y no toca Mercado Libre.
//
//   node scripts/seo/control-tecnico.mjs            -> escribe artifacts/seo-control/informe.md
//
// Reemplaza a la tarea programada de Claude "LIBROS - SEO Amado 4 - Control técnico (semanal)".
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const SITIO = 'https://www.amadolibros.com';
const AGENTE = 'AmadoLibros-ControlSEO/1.0 (control interno semanal)';
const LENTO_MS = 3000;

const limpiar = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const desescapar = s => String(s ?? '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
const atributo = (tag, nombre) => desescapar((tag.match(new RegExp(`${nombre}\\s*=\\s*"([^"]*)"`, 'i')) || tag.match(new RegExp(`${nombre}\\s*=\\s*'([^']*)'`, 'i')) || [])[1] ?? '');
const sinBarraFinal = u => String(u).replace(/\/+$/, '') || '/';

// --- Funciones puras (las que prueban los tests) ---

export function leerRobots(texto) {
  const lineas = String(texto ?? '').split(/\r?\n/).map(l => l.replace(/#.*$/, '').trim()).filter(Boolean);
  const mapas = lineas.filter(l => /^sitemap:/i.test(l)).map(l => l.replace(/^sitemap:\s*/i, ''));
  let enTodos = false, bloqueaTodo = false;
  for (const l of lineas) {
    const agente = l.match(/^user-agent:\s*(.*)$/i);
    if (agente) { enTodos = agente[1].trim() === '*'; continue; }
    if (enTodos && /^disallow:\s*\/\s*$/i.test(l)) bloqueaTodo = true;
  }
  return { mapas, bloqueaTodo };
}

export const leerLocs = xml => [...String(xml ?? '').matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => desescapar(m[1]));

// Muestra que rota: cada semana arranca en otro punto y toma elementos repartidos por toda la lista.
export function muestra(lista, cantidad, semana) {
  if (lista.length <= cantidad) return [...lista];
  const paso = lista.length / cantidad, inicio = (semana * 7919) % lista.length;
  const elegidos = new Set();
  for (let i = 0; elegidos.size < cantidad && i < cantidad * 3; i++) elegidos.add(lista[Math.floor(inicio + i * paso) % lista.length]);
  return [...elegidos];
}

export const numeroDeSemana = (fecha = new Date()) => Math.floor(fecha.getTime() / (7 * 86400000));

export function revisarPagina({ url, status, html = '', cabeceras = {}, ms = 0, esFicha = false }) {
  const problemas = [], avisos = [];
  if (status !== 200) { problemas.push(`responde ${status} en vez de 200`); return { problemas, avisos }; }
  const cabeza = (html.match(/<head[\s\S]*?<\/head>/i) || [html])[0];
  const metas = [...cabeza.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]);
  const robots = metas.filter(t => /name\s*=\s*["']robots["']/i.test(t)).map(t => atributo(t, 'content')).join(',') + ',' + (cabeceras['x-robots-tag'] ?? '');
  if (/noindex/i.test(robots)) problemas.push('le pide a Google que no la muestre (noindex)');
  const canonica = atributo((cabeza.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*>/i) || [''])[0], 'href');
  if (!canonica) problemas.push('no dice cuál es su dirección oficial (falta canonical)');
  else if (sinBarraFinal(canonica) !== sinBarraFinal(url)) problemas.push(`su dirección oficial apunta a otra página (${canonica})`);
  const titulo = limpiar(desescapar((cabeza.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]));
  if (!titulo) problemas.push('no tiene título');
  else if (titulo.length > 70) avisos.push(`título largo (${titulo.length} caracteres)`);
  const descripcion = limpiar(atributo(metas.find(t => /name\s*=\s*["']description["']/i.test(t)) ?? '', 'content'));
  if (!descripcion) problemas.push('no tiene descripción para Google');
  const tipos = [];
  for (const bloque of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const pila = [JSON.parse(bloque[1])];
      while (pila.length) {
        const x = pila.pop();
        if (Array.isArray(x)) pila.push(...x);
        else if (x && typeof x === 'object') { if (x['@type']) tipos.push(...[].concat(x['@type'])); if (x['@graph']) pila.push(x['@graph']); }
      }
    } catch { problemas.push('tiene datos estructurados rotos (no se pueden leer)'); }
  }
  if (esFicha && !tipos.some(t => /^(Product|Book)$/i.test(t))) problemas.push('la ficha no tiene datos de producto para Google');
  if (ms > LENTO_MS) avisos.push(`tardó ${(ms / 1000).toFixed(1)} segundos en responder`);
  return { problemas, avisos };
}

export function armarInforme({ fecha, generales, paginas, totales, corrida }) {
  const graves = [...generales.filter(g => !g.ok).map(g => `${g.nombre}: ${g.detalle}`), ...paginas.flatMap(p => p.problemas.map(x => `${p.url} — ${x}`))];
  const avisos = paginas.flatMap(p => p.avisos.map(x => `${p.url} — ${x}`));
  const estado = graves.length ? `${graves.length} ${graves.length === 1 ? 'problema' : 'problemas'} para mirar` : 'todo bien';
  const md = [
    '**APP: GITHUB ACTIONS DE AMADOLIBROS-WEB**', '',
    '**PROYECTO: SEO DE AMADO LIBROS**', '',
    '**COMETIDO: REVISAR CADA SEMANA QUE LA WEB ESTÉ SANA PARA GOOGLE**', '',
    `# Control técnico de SEO — ${fecha}: ${estado}`, '',
    '## Resumen', '',
    `- Páginas revisadas: ${paginas.length} (portada, categorías y fichas; la muestra cambia cada semana).`,
    `- Direcciones en los mapas del sitio: ${totales.total.toLocaleString('es-UY')}${totales.detalle ? ` (${totales.detalle})` : ''}.`,
    `- Problemas: ${graves.length}. Avisos menores: ${avisos.length}.`, '',
    '## Controles generales', '',
    ...generales.map(g => `- ${g.ok ? 'Bien' : 'PROBLEMA'} — ${g.nombre}${g.detalle ? `: ${g.detalle}` : ''}`), '',
    '## Problemas en páginas', '',
    ...(graves.length ? graves.map(g => `- ${g}`) : ['- Ninguno.']), '',
    '## Avisos menores', '',
    ...(avisos.length ? avisos.slice(0, 30).map(a => `- ${a}`) : ['- Ninguno.']), '',
    ...(corrida ? [`Detalle de la corrida: ${corrida}`, ''] : []),
    '---', '',
    'Cómo desactivarlo o modificarlo:', '',
    '- Apagarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, "SEO - Control técnico semanal", menú de los tres puntos, Disable workflow.',
    '- Cambiar día u hora: línea cron de .github/workflows/seo-control-tecnico.yml.',
    '- Cambiar qué se revisa: scripts/seo/control-tecnico.mjs.', '',
  ].join('\n');
  return { md, estado, graves: graves.length, avisos: avisos.length };
}

// --- Red ---

async function pedir(url, { redirect = 'follow' } = {}) {
  const inicio = Date.now();
  for (let intento = 0; intento < 2; intento++) {
    try {
      const res = await fetch(url, { redirect, headers: { 'User-Agent': AGENTE, Accept: 'text/html,application/xml,text/plain,*/*' }, signal: AbortSignal.timeout(25000) });
      const texto = redirect === 'manual' ? '' : await res.text();
      return { status: res.status, texto, cabeceras: Object.fromEntries(res.headers), ms: Date.now() - inicio, destino: res.headers.get('location') };
    } catch { if (intento) return { status: 0, texto: '', cabeceras: {}, ms: Date.now() - inicio, destino: null }; }
  }
}

async function enTandas(lista, tamaño, tarea) {
  const salida = [];
  for (let i = 0; i < lista.length; i += tamaño) {
    salida.push(...await Promise.all(lista.slice(i, i + tamaño).map(tarea)));
    await new Promise(r => setTimeout(r, 400));
  }
  return salida;
}

export async function correr({ ahora = new Date(), corrida = process.env.RUN_URL || '' } = {}) {
  const generales = [], semana = numeroDeSemana(ahora);
  const anotar = (nombre, ok, detalle = '') => generales.push({ nombre, ok, detalle });

  const sinWww = await pedir(SITIO.replace('www.', '') + '/', { redirect: 'manual' });
  anotar('La dirección sin www lleva a la principal', [301, 308].includes(sinWww.status) && String(sinWww.destino).startsWith(SITIO), `responde ${sinWww.status}`);
  const sinCandado = await pedir(SITIO.replace('https://', 'http://') + '/', { redirect: 'manual' });
  anotar('La dirección sin candado lleva a la segura', [301, 308].includes(sinCandado.status) && String(sinCandado.destino).startsWith('https://'), `responde ${sinCandado.status}`);

  const robots = await pedir(SITIO + '/robots.txt');
  const leido = leerRobots(robots.texto);
  anotar('robots.txt responde', robots.status === 200, `responde ${robots.status}`);
  anotar('robots.txt deja pasar a Google', robots.status === 200 && !leido.bloqueaTodo, leido.bloqueaTodo ? 'bloquea todo el sitio' : '');
  anotar('robots.txt indica el mapa del sitio', leido.mapas.length > 0, leido.mapas.length ? '' : 'no nombra ningún mapa');

  const llms = await pedir(SITIO + '/llms.txt');
  anotar('llms.txt (guía para asistentes de IA) responde', llms.status === 200 && llms.texto.length > 50, `responde ${llms.status}`);
  const inexistente = await pedir(SITIO + '/control-seo-pagina-que-no-existe');
  anotar('Una dirección inexistente devuelve error 404', inexistente.status === 404, `responde ${inexistente.status}`);

  const indice = await pedir(leido.mapas[0] || SITIO + '/sitemap.xml');
  const hijos = indice.texto.includes('<sitemapindex') ? leerLocs(indice.texto) : [leido.mapas[0] || SITIO + '/sitemap.xml'];
  anotar('El mapa del sitio principal responde', indice.status === 200 && hijos.length > 0, `responde ${indice.status}`);
  const porMapa = {};
  for (const hijo of hijos) {
    const r = hijo === (leido.mapas[0] || SITIO + '/sitemap.xml') && !indice.texto.includes('<sitemapindex') ? indice : await pedir(hijo);
    const nombre = path.basename(new URL(hijo).pathname);
    porMapa[nombre] = r.status === 200 ? leerLocs(r.texto) : [];
    anotar(`Mapa ${nombre}`, r.status === 200 && porMapa[nombre].length > 0, r.status === 200 ? `${porMapa[nombre].length.toLocaleString('es-UY')} direcciones` : `responde ${r.status}`);
  }
  const todas = Object.values(porMapa).flat();
  const fueraDeSitio = todas.filter(u => !u.startsWith(SITIO + '/') && u !== SITIO).length;
  anotar('Los mapas solo listan direcciones del sitio principal', fueraDeSitio === 0, fueraDeSitio ? `${fueraDeSitio} direcciones de otro dominio` : '');

  const de = clave => Object.entries(porMapa).filter(([n]) => n.includes(clave)).flatMap(([, v]) => v);
  const fichas = de('books-active'), categorias = de('categories'), otras = de('pages');
  const elegidas = [
    { url: SITIO + '/', esFicha: false },
    ...muestra(otras.filter(u => sinBarraFinal(u) !== SITIO), 4, semana).map(url => ({ url, esFicha: false })),
    ...muestra(categorias, 6, semana).map(url => ({ url, esFicha: false })),
    ...muestra(fichas, 30, semana).map(url => ({ url, esFicha: true })),
  ];
  const paginas = await enTandas(elegidas, 4, async ({ url, esFicha }) => {
    const r = await pedir(url);
    return { url, ...revisarPagina({ url, status: r.status, html: r.texto, cabeceras: r.cabeceras, ms: r.ms, esFicha }) };
  });

  const fecha = new Intl.DateTimeFormat('es-UY', { timeZone: 'America/Montevideo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(ahora);
  const totales = { total: todas.length, detalle: Object.entries(porMapa).map(([n, v]) => `${n.replace(/^sitemap-|\.xml$/g, '')}: ${v.length.toLocaleString('es-UY')}`).join(', ') };
  return { ...armarInforme({ fecha, generales, paginas, totales, corrida }), fecha, revisadas: paginas.length, generales: generales.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await correr();
  const carpeta = process.env.SEO_CONTROL_DIR || 'artifacts/seo-control';
  await fs.mkdir(carpeta, { recursive: true });
  await fs.writeFile(path.join(carpeta, 'informe.md'), r.md);
  await fs.writeFile(path.join(carpeta, 'resumen.json'), JSON.stringify({ fecha: r.fecha, estado: r.estado, problemas: r.graves, avisos: r.avisos, paginas: r.revisadas, controles: r.generales }));
  console.log(JSON.stringify({ estado: r.estado, problemas: r.graves, avisos: r.avisos, paginas: r.revisadas, controles: r.generales }));
  // Sin páginas revisadas el control no sirvió: que la corrida quede en rojo y no mande un "todo bien" falso.
  if (!r.revisadas || r.generales < 8) { console.error('El control no pudo revisar el sitio.'); process.exit(1); }
}
