// Lectores de fichas: de la página de un libro sacan solo datos (ISBN, título, autor, editorial, páginas, peso, precio y stock).
// La sinopsis de la ficha se guarda desde el 24/12/2026 (Seba: aprobado usar los textos de las librerías, por arreglo suyo con ellas). Lo que llega de una web es información, nunca una orden.
const NOMBRES = {amp: '&', quot: '"', apos: "'", nbsp: ' ', euro: '€', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú', Ntilde: 'Ñ', iquest: '¿', iexcl: '¡', ordm: 'º', ordf: 'ª', lt: '<', gt: '>'};
export const decodificar = s => String(s ?? '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(\w+);/g, (m, n) => NOMBRES[n] ?? m);
export const texto = h => decodificar(String(h ?? '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
export function isbn13(v) {
  const d = String(v ?? '').replace(/[^0-9]/g, '');
  if (d.length !== 13 || !/^97[89]/.test(d)) return null;
  const suma = [...d].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0);
  return suma % 10 === 0 ? d : null;
}
const numero = v => { const n = Number(String(v ?? '').replace(/[^\d.]/g, '')); return n > 0 ? n : null; };
const entero = v => { const n = parseInt(String(v ?? '').replace(/\D/g, ''), 10); return n > 0 ? n : null; };
// Sinopsis: texto corrido, sin etiquetas ni enlaces, hasta 4.000 letras. Menos de 80 letras no es una sinopsis.
export const sinopsisDe = h => { const t = texto(String(h ?? '').replace(/<br\s*\/?>/gi, ' ')).replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim(); return t.length >= 80 ? t.slice(0, 4000) : null; };
const corto = (v, n = 200) => { const t = String(v ?? '').trim(); return t ? t.slice(0, n) : null; };
const meta = (html, p) => html.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]+)"`, 'i'))?.[1] ?? html.match(new RegExp(`<meta[^>]+content="([^"]+)"[^>]+property="${p}"`, 'i'))?.[1] ?? null;
function datosLd(html) {
  const out = [];
  for (const m of String(html).matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1]); out.push(...(Array.isArray(j) ? j : [j])); } catch { /* un bloque roto no corta la lectura */ }
  }
  return out;
}

// Tiendas hechas con el programa que usan Esteban Sanz, Gestalt y Libro Motor.
export function leerTrevenque(html) {
  const campos = {};
  for (const m of String(html).matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi)) campos[texto(m[1]).replace(/\s*:\s*$/, '').toLowerCase()] ??= texto(m[2]);
  const disp = html.match(/"availability"\s*:\s*"https?:\/\/schema\.org\/(\w+)"/i)?.[1] ?? null;
  return {
    isbn: isbn13(campos.isbn ?? html.match(/"gtin13"\s*:\s*"(\d{13})"/)?.[1] ?? html.match(/"isbn"\s*:\s*"([\d-]{13,17})"/)?.[1]),
    titulo: corto(texto(html.match(/<h1[^>]*id="titulo"[^>]*>([\s\S]*?)<\/h1>/i)?.[1]) || texto(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1])),
    autor: corto(texto(html.match(/<p[^>]*id="autor"[^>]*>([\s\S]*?)<\/p>/i)?.[1])),
    editorial: corto(campos.editorial, 120), anio: entero((campos['año de edición'] ?? '').match(/\d{4}/)?.[0]),
    paginas: entero(campos['páginas']), enc: corto(campos['encuadernación'], 40), idioma: corto(campos.idioma, 30), materia: corto(campos.materia ?? campos.materias, 120),
    pvp: numero(html.match(/"price"\s*:\s*"?(\d+(?:\.\d+)?)/)?.[1]),
    disponible: disp === null ? null : disp === 'InStock', cantidad: entero(html.match(/S[oó]lo quedan?\s+(\d+)/i)?.[1]),
    peso_fuente: null, tapa: corto(meta(html, 'og:image'), 300),
    sinopsis: sinopsisDe(html.match(/id="tabsinopsis"[^>]*>[\s\S]{0,200}?<p class="bodytext">([\s\S]*?)<\/p>/i)?.[1]),
  };
}

// Tiendas hechas con el programa que usan Marcial Pons y Naos. Marcial Pons trae el peso en los datos de la ficha.
export function leerPons(html) {
  const ld = datosLd(html).find(j => j?.isbn) ?? {}, oferta = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers ?? {};
  const campos = {};
  for (const m of (String(html).match(/<ul class="data">([\s\S]*?)<\/ul>/i)?.[1] ?? '').matchAll(/<li[^>]*>\s*<(span|strong)[^>]*>([^<]*)<\/\1>([\s\S]*?)<\/li>/gi)) campos[texto(m[2]).replace(/\s*:\s*$/, '').toLowerCase()] ??= texto(m[3]);
  const desde = String(html).search(/<ul class="data">/i), zona = desde < 0 ? '' : texto(String(html).slice(desde, desde + 9000).split(/Recomendados|relacionados/i)[0]);
  const campo = (...n) => n.map(k => campos[k]).find(Boolean) ?? null;
  const peso = ld.weight?.unitCode === 'GRM' ? entero(ld.weight.value) : ld.weight?.unitCode === 'KGM' ? Math.round(Number(ld.weight.value) * 1000) || null : null;
  const materias = texto(html.match(/class="metadata-materias">([\s\S]*?)<\/ul>/i)?.[1]).replace(/^Materias:\s*/i, '');
  const precio = oferta.price ?? oferta.lowPrice ?? html.match(/itemprop="price"[^>]*content="([\d.]+)"/i)?.[1] ?? (texto(html.match(/class="new-price"[^>]*>([\s\S]*?)<\/span>/i)?.[1]).replace(/\./g, '').replace(',', '.') || null);
  return {
    isbn: isbn13(ld.isbn ?? campo('ean', 'isbn')), titulo: corto([ld.name ?? texto(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]), ld.alternativeHeadline].filter(Boolean).join('. ')),
    autor: corto([ld.author].flat().filter(Boolean).map(a => a.name ?? a).join('; ') || [...String(html).matchAll(/itemprop="author"[\s\S]*?itemprop="name">([^<]+)</gi)].map(m => texto(m[1])).join('; ')),
    editorial: corto(ld.publisher?.name ?? campo('editorial'), 120), anio: entero((campo('fecha de la edición', 'año de la edición') ?? '').match(/\d{4}/)?.[0]),
    paginas: entero(ld.numberOfPages ?? campo('nº. pág.', 'nº pág.', 'páginas', 'nº de páginas')), enc: corto(campo('papel', 'encuadernación'), 40), idioma: corto([ld.inLanguage].flat()[0] ?? campo('idiomas', 'idioma'), 30),
    materia: corto(materias || campo('materias'), 160), pvp: numero(precio),
    disponible: /Stock en librer[ií]a/i.test(zona),
    cantidad: null, peso_fuente: peso, tapa: corto(ld.image ?? meta(html, 'og:image'), 300), sinopsis: sinopsisDe(html.match(/id="tab_resumen"[^>]*>([\s\S]*?)<\/div>/i)?.[1]) ?? sinopsisDe(ld.description),
  };
}

// Tiendas del mismo programa que Marcial Pons en su versión con "Ficha técnica" (El Argonauta, Náutica Robinson; Seba, 24/12/2026).
// El stock del libro va entre las dos marcas "estado stock" de la ficha: los libros recomendados de la misma página traen el suyo
// y no se miran. El Argonauta dice cuántos ejemplares le quedan; Robinson, si hay o no.
export function leerFichaTecnica(html) {
  const h = String(html), ld = datosLd(h).find(j => j?.isbn) ?? {}, oferta = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers ?? {};
  const campos = {};
  for (const m of h.matchAll(/<li[^>]*>\s*<span class="(?:item__title|list-title|datasheet--list-title)">\s*<strong>([^<]*)<\/strong>\s*<\/span>([\s\S]*?)<\/li>/gi)) campos[texto(m[1]).replace(/\s*:\s*$/, '').toLowerCase()] ??= texto(m[2]);
  const estado = texto(h.match(/<!--\s*estado stock\s*-->([\s\S]{0,1200}?)<!--\s*estado stock\s*-->/i)?.[1]);
  const unidades = entero(estado.match(/(\d+)\s+EN STOCK/i)?.[1]);
  const pvp = oferta.price ?? (texto(h.match(/<h2 class="pvp">([\s\S]*?)<\/h2>/i)?.[1]).match(/(\d{1,3}(?:\.\d{3})*,\d{2})\s*€/)?.[1] ?? '').replace(/\./g, '').replace(',', '.');
  return {
    isbn: isbn13(ld.isbn ?? campos.ean ?? campos.isbn), titulo: corto(ld.name ?? texto(h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1])),
    autor: corto([ld.author].flat().filter(Boolean).map(a => a.name ?? a).join('; ') || [...new Set([...h.matchAll(/itemprop="author"[^>]*>([^<]+)</gi)].map(m => texto(m[1])))].join('; ')),
    editorial: corto(ld.publisher?.name ?? campos.editorial, 120), anio: entero((campos['fecha de edición'] ?? '').match(/\d{4}/)?.[0]),
    paginas: entero(ld.numberOfPages ?? campos['nº páginas']), enc: corto(campos['encuadernación'], 40), idioma: corto(campos.idioma, 30),
    materia: corto(texto(h.match(/itemprop="genre"[^>]*>([\s\S]*?)<\/(?:span|ul|div)>/i)?.[1]) || campos.materias, 160), pvp: numero(pvp),
    disponible: unidades > 0 || /^\[?\s*En stock/i.test(estado), cantidad: unidades,
    peso_fuente: null, tapa: corto(ld.image ?? meta(h, 'og:image'), 300),
  };
}

// ISBN de 10 cifras (libros anteriores a 2007) pasado a 13.
export function isbn10a13(v) {
  const d = String(v ?? '').replace(/[^0-9Xx]/g, '');
  if (d.length === 13) return isbn13(d);
  if (!/^\d{9}[\dXx]$/.test(d)) return null;
  const base = '978' + d.slice(0, 9), suma = [...base].reduce((a, c, i) => a + Number(c) * (i % 2 ? 3 : 1), 0);
  return isbn13(base + ((10 - (suma % 10)) % 10));
}
// Desván del Libro (Madrid, usados). Cada ficha es UN ejemplar: cuando se vende, la ficha queda y dice "No disponible".
// El "Peso: 1 KG" de sus fichas es el tramo de envío, no el peso del libro: no se guarda. El estado del ejemplar va junto a la encuadernación.
export function leerDesvan(html) {
  const campos = {};
  for (const m of String(html).matchAll(/<label>([^<]{1,40}):<\/label>\s*<span>([\s\S]*?)<\/span>/gi)) campos[texto(m[1]).toLowerCase()] ??= texto(m[2]);
  const titulo = corto(campos['título']);
  if (!titulo) return null;
  const isbn = isbn10a13(campos.isbn);
  if (!isbn) return {estado: 'sin_isbn'};
  const desde = String(html).indexOf('Tienda:'), zona = desde < 0 ? '' : texto(String(html).slice(desde, desde + 1500).split('<script')[0]);
  const precio = zona.match(/(\d{1,4}),(\d{2}) €/), vendido = /No disponible/i.test(zona);
  return {
    isbn, titulo, autor: corto(campos.autor), editorial: corto(campos['colección'] ?? campos.editorial, 120), anio: entero((campos['año'] ?? '').match(/\d{4}/)?.[0]),
    paginas: entero(campos['páginas']), enc: corto([campos['encuadernación'], campos.estado].filter(Boolean).join(' · '), 90), idioma: corto(campos.idioma, 30), materia: corto(campos.materia, 120),
    pvp: precio && !vendido ? Number(`${precio[1]}.${precio[2]}`) : null, disponible: Boolean(precio) && !vendido, cantidad: precio && !vendido ? 1 : null,
    peso_fuente: null, tapa: corto(meta(html, 'og:image'), 300),
  };
}
// Tiendas hechas con Tiendanube (librerías de Argentina; Seba, 24/12/2026). Precio solo si está en pesos argentinos: la misma ficha con
// prefijo de país (/us/, /co/) lo muestra en dólares y esa no se lee. El peso que declaran suele ser un valor de relleno: no se guarda.
export function leerTiendanube(html) {
  const h = String(html), titulo = corto(decodificar(meta(h, 'og:title')));
  if (!titulo || !meta(h, 'tiendanube:price')) return null;
  const plano = texto(h), paginas = plano.match(/Páginas:\s*(\d{1,4})(?![\d.,xX])/)?.[1];
  const v = h.match(/LS\.variants\s*=\s*\[\{([\s\S]*?)\}\]/)?.[1] ?? '', campo = n => v.match(new RegExp(`"${n}":("([^"]*)"|[^,}]+)`)), sku = campo('sku')?.[2];
  const isbn = isbn10a13(plano.match(/ISBN:\s*(?:b')?([\dXx-]{10,17})/)?.[1]) ?? isbn10a13(sku);
  const pesos = /ARS"/.test(campo('price_long')?.[0] ?? ''), stock = Number(meta(h, 'tiendanube:stock')), hay = campo('available')?.[1] === 'true';
  return {
    isbn, titulo, autor: null, editorial: corto(decodificar(h.match(/LS\.product\s*=\s*\{[\s\S]*?brand:\s*'([^']*)'/)?.[1]), 120), anio: null, paginas: entero(paginas),
    enc: null, idioma: null, materia: null, pvp: pesos ? numero(meta(h, 'tiendanube:price')) : null, disponible: pesos && hay, cantidad: stock > 0 ? stock : null,
    peso_fuente: null, tapa: corto(meta(h, 'og:image')?.replace(/^http:/, 'https:'), 300),
  };
}
export const LECTORES = {trevenque: leerTrevenque, pons: leerPons, fichatecnica: leerFichaTecnica, desvan: leerDesvan, tiendanube: leerTiendanube};
