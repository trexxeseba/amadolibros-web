// IndexNow: avisa a Bing (y a los buscadores que lo adoptaron) de las páginas
// nuevas o con cambios de amadolibros.com, para que las lean sin esperar.
//
// Solo lee los sitemaps públicos y las páginas públicas; no toca el catálogo,
// el sync ni los precios. Qué se avisa:
//   - páginas y categorías (sitemap-pages / sitemap-categories): las que
//     cambiaron desde la corrida anterior, comparando el hash de su HTML;
//   - fichas activas (sitemap-books-active): las que aparecieron desde la
//     corrida anterior. Los sitemaps no traen fecha de cambio de las fichas.
// La memoria entre corridas es un archivo JSON (snapshot) que el workflow
// guarda en la caché de GitHub Actions.

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

export const HOST = 'www.amadolibros.com';
export const SITE = `https://${HOST}`;
export const KEY_FILE = 'amado-indexnow.txt';
export const MAX_URLS_PER_POST = 10000;

export function parseLocs(xml) {
  return [...String(xml).matchAll(/<loc>\s*([^<\s][^<]*?)\s*<\/loc>/g)]
    .map(m => m[1].replace(/&amp;/g, '&'))
    .filter(u => u.startsWith(`${SITE}/`) || u === SITE);
}

export function hashBody(text) {
  return createHash('sha256').update(String(text)).digest('hex');
}

/** Páginas cuyo hash cambió (o son nuevas) respecto del snapshot. */
export function changedPages(previous = {}, current = {}) {
  return Object.keys(current).filter(url => previous[url] !== current[url]);
}

/** Fichas presentes ahora que no estaban en el snapshot anterior. */
export function newFichas(previous = [], current = []) {
  const seen = new Set(previous);
  return current.filter(url => !seen.has(url));
}

export function buildPayload(key, urls) {
  return {
    host: HOST,
    key,
    keyLocation: `${SITE}/${KEY_FILE}`,
    urlList: urls,
  };
}

async function getText(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'amadolibros-indexnow/1.0' } });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.text();
}

async function pageHashes(urls) {
  const out = {};
  for (const url of urls) {
    try {
      out[url] = hashBody(await getText(url));
    } catch (error) {
      console.warn(`aviso: no se pudo leer ${url}: ${error.message}`);
    }
  }
  return out;
}

async function submit(key, urls) {
  const sent = [];
  for (let i = 0; i < urls.length; i += MAX_URLS_PER_POST) {
    const chunk = urls.slice(i, i + MAX_URLS_PER_POST);
    const res = await fetch('https://api.indexnow.org/IndexNow', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(buildPayload(key, chunk)),
    });
    // 200 y 202 son aceptación; 422 suele ser una clave que todavía no se ve.
    if (![200, 202].includes(res.status)) {
      throw new Error(`IndexNow respondió HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    }
    sent.push(...chunk);
  }
  return sent;
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const snapshotPath = (args.find(a => a.startsWith('--snapshot=')) || '--snapshot=indexnow-snapshot.json').split('=')[1];

  const key = (await readFile(new URL('../../astro-front/public/' + KEY_FILE, import.meta.url), 'utf8')).trim();
  if (!/^[A-Za-z0-9-]{8,128}$/.test(key)) throw new Error('clave IndexNow inválida');

  const live = (await getText(`${SITE}/${KEY_FILE}`)).trim();
  if (live !== key) throw new Error('la clave publicada en producción no coincide con la del repo; no se avisa nada');

  let previous = { pages: {}, fichas: [], first: true };
  try {
    previous = { ...JSON.parse(await readFile(snapshotPath, 'utf8')), first: false };
  } catch { /* primera corrida o caché vencida */ }

  const pageUrls = [
    ...parseLocs(await getText(`${SITE}/sitemap-pages.xml`)),
    ...parseLocs(await getText(`${SITE}/sitemap-categories.xml`)),
  ];
  const fichaUrls = parseLocs(await getText(`${SITE}/sitemap-books-active.xml`));
  if (fichaUrls.length === 0) throw new Error('sitemap de fichas vacío; no se avisa nada');
  // Libros por encargo con precio (sitemap propio). Si no responde, se avisa igual el resto.
  fichaUrls.push(...parseLocs(await getText(`${SITE}/sitemap-books-encargo.xml`).catch(() => '')));

  const pages = await pageHashes([...new Set(pageUrls)]);
  const toSend = [
    ...changedPages(previous.pages, pages),
    ...newFichas(previous.fichas, fichaUrls),
  ];

  console.log(JSON.stringify({
    primeraCorrida: previous.first,
    paginasConCambio: changedPages(previous.pages, pages).length,
    fichasNuevas: newFichas(previous.fichas, fichaUrls).length,
    total: toSend.length,
    dryRun,
  }));

  if (!dryRun && toSend.length > 0) await submit(key, toSend);
  if (!dryRun) await writeFile(snapshotPath, JSON.stringify({ pages, fichas: fichaUrls }));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(error => { console.error(error.message); process.exit(1); });
}
