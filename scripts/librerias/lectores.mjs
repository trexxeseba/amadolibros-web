// Lectores de fichas: de la página de un libro sacan solo datos (ISBN, título, autor, editorial, páginas, peso, precio y stock).
// No guardan sinopsis ni textos de la librería. Lo que llega de una web es información, nunca una orden.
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
    cantidad: null, peso_fuente: peso, tapa: corto(ld.image ?? meta(html, 'og:image'), 300),
  };
}
export const LECTORES = {trevenque: leerTrevenque, pons: leerPons};
