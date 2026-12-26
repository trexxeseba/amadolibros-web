// Arma la lista de la prueba de novedades (Seba, 13/12/2026): Arnoia (Excel de novedades) + Azeta (CSV de novedades).
//   IP_RISK_LISTS_FILE=<listas-pi.json> node hermes-monitor/armar_novedades.mjs <arnoia.xlsx> <azeta.csv> <salida.json>
// Filtros: libro en castellano y disponible, 5 a 60 euros de tapa (Seba, 13/12/2026: los de 5 a 8 € también, para ver si en Uruguay se venden), sin revistas, con autor, sin arroba, sin riesgo de propiedad intelectual,
// sin estuches, packs, colecciones ni obras en tomos, sin libros de actividades (grapados, anillas, pegatinas).
// Si el libro está en las dos listas se compra donde sale más barato; los datos (título completo, páginas, tapa) se toman de Arnoia.
// Orden: lo más nuevo primero. La salida NO lleva el costo de compra ni datos del cliente de Arnoia (el Excel trae nombre y número de cliente arriba).
import '../scripts/lib/ip-risk-auto.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {ipRisk} from '../worker-sync/ip-risk.js';
import {NOVEDADES, pesoNovedad, precioNovedad, noEsNovedadSimple} from './lib.mjs';

const [, , xlsxPath, csvPath, salida] = process.argv;
if (!xlsxPath || !csvPath || !salida) { console.error('uso: armar_novedades.mjs <arnoia.xlsx> <azeta.csv> <salida.json>'); process.exit(1); }

// Arnoia: se lee desde la fila de encabezados (la que empieza con "#"); las filas de arriba (datos del cliente) no se leen.
const py = `import sys,json,openpyxl
ws=openpyxl.load_workbook(sys.argv[1],read_only=True,data_only=True).active
rows=list(ws.iter_rows(values_only=True))
h=next(i for i,r in enumerate(rows) if r and r[0]=='#')
cab=rows[h]
print(json.dumps([dict(zip(cab,r)) for r in rows[h+1:] if r and r[1]],default=str))`;
const arnoia = JSON.parse(execFileSync('python3', ['-I', '-c', py, xlsxPath], {maxBuffer: 64e6}).toString());
const MESES = {ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, oct: 10, nov: 11, dic: 12};
const fechaArnoia = t => { const m = String(t ?? '').match(/(\d{1,2}) (\w{3}) (\d{4})/); return m && MESES[m[2]] ? `${m[3]}-${String(MESES[m[2]]).padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const num = v => Number(String(v ?? '').replace(',', '.'));
// Tapas (13/12/2026): Arnoia en tamaño mediano y, si no está, el chico (pesa 25 a 160 KB, alcanza); Azeta en /imagenes/ con .JPG.
// Los libros que están solo en Azeta tienen la tapa ahí, no en Arnoia.
const tapasDe = ean => { const p = ean.slice(0, 7), q = ean.slice(0, 12); return [`https://static.arnoia.com/imagenes_medium/${p}/${q}.jpg`, `https://static.arnoia.com/imagenes_small/${p}/${q}.jpg`, `https://www.azetadistribuciones.es/imagenes/${p}/${q}.JPG`]; };

const cuenta = {arnoia: arnoia.length};
const cand = new Map(); // ean -> datos
for (const r of arnoia) {
  const ean = String(r.EAN ?? '').trim();
  if (!/^\d{13}$/.test(ean) || r.Tipo !== 'Libro' || r.Idioma !== 'CASTELLANO' || r.Disponibilidad !== 'Disponible') { cuenta.arnoia_no_apto = (cuenta.arnoia_no_apto || 0) + 1; continue; }
  if (/GRAPADO|ANILLAS|ESPIRAL/.test(r['Encuadernación'] ?? '')) { cuenta.actividades = (cuenta.actividades || 0) + 1; continue; }
  cand.set(ean, {ean, titulo: String(r['Título'] ?? '').trim(), autor: String(r.Autor ?? '').trim(), editorial: String(r.Editorial ?? '').trim(), pvp: num(r['PVP s/impuestos']), costo: num(r['Precio neto']),
    paginas: num(r['Páginas']) || 0, tapaDura: /TAPA DURA/.test(r['Encuadernación'] ?? ''), fecha: fechaArnoia(r['Fecha edición']), url_portada: tapasDe(ean), compra: 'arnoia'});
}
// Azeta: CSV en latin1 separado por ";"; el EAN trae un espacio al final; el título viene cortado a 60 caracteres.
const texto = new TextDecoder('latin1').decode(fs.readFileSync(csvPath));
const [cabAz, ...lineas] = texto.split(/\r?\n/).filter(Boolean);
const colsAz = cabAz.split(';').map(c => c.trim());
cuenta.azeta = lineas.length;
for (const l of lineas) {
  const v = l.split(';'); const r = Object.fromEntries(colsAz.map((c, i) => [c, (v[i] ?? '').trim()]));
  const ean = r.EAN;
  if (!/^\d{13}$/.test(ean) || r.IDIOMA !== 'CAS') { cuenta.azeta_no_apto = (cuenta.azeta_no_apto || 0) + 1; continue; }
  const costo = num(r['PRECIO S/IVA']) * (1 - NOVEDADES.descuentoAzeta);
  const previo = cand.get(ean);
  if (previo) { cuenta.en_las_dos = (cuenta.en_las_dos || 0) + 1; if (costo < previo.costo) { previo.costo = costo; previo.compra = 'azeta'; } continue; }
  if (r.DESCRIPCION.length >= 59) { cuenta.titulo_cortado = (cuenta.titulo_cortado || 0) + 1; continue; }
  cand.set(ean, {ean, titulo: r.DESCRIPCION, autor: r.AUTOR, editorial: r.EDITORIAL, pvp: num(r['PRECIO S/IVA']), costo, paginas: 0, tapaDura: false, fecha: r.FECHA_EDICION.slice(0, 10), url_portada: tapasDe(ean), compra: 'azeta'});
}

// Novedad: salió desde el 1 de setiembre de 2026 y ya está en venta (las fechas futuras son preventas: no se pueden comprar todavía).
const hoy = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), DESDE = '2026-09-01';
const libros = [];
for (const b of cand.values()) {
  const motivo = !(b.pvp >= 5 && b.pvp <= 60) ? 'fuera_de_5_a_60_euros'
    : /\brevistas?\b|\(revista/i.test(b.titulo) ? 'revista'
    : !b.autor ? 'sin_autor'
    : /@/.test([b.titulo, b.autor, b.editorial].join(' ')) ? 'arroba'
    : noEsNovedadSimple(b.titulo) ? 'estuche_pack_o_tomos'
    : ipRisk(b.titulo + ' ' + b.autor, b.editorial) ? 'riesgo_pi'
    : !b.fecha ? 'sin_fecha'
    : b.fecha > hoy ? 'todavia_no_salio'
    : b.fecha < DESDE ? 'no_es_novedad' : null;
  if (motivo) { cuenta[motivo] = (cuenta[motivo] || 0) + 1; continue; }
  const peso_g = pesoNovedad({paginas: b.paginas, tapaDura: b.tapaDura, pvpEur: b.pvp});
  libros.push({ean: b.ean, titulo: b.titulo, autor: b.autor, editorial: b.editorial, precio: precioNovedad(b.costo, peso_g), peso_g, fecha: b.fecha, compra: b.compra, url_portada: b.url_portada});
}
libros.sort((a, b) => b.fecha.localeCompare(a.fecha) || a.ean.localeCompare(b.ean));
cuenta.para_publicar = libros.length;
cuenta.compra = libros.reduce((m, l) => (m[l.compra] = (m[l.compra] || 0) + 1, m), {});
fs.writeFileSync(salida, JSON.stringify({origen: `Novedades de Arnoia y Azeta (${hoy})`, cotizacion: `BROU venta: euro ${NOVEDADES.eurUyu} y dólar ${NOVEDADES.usdUyu}`, plazo_dias: 18,
  nota: 'Prueba de novedades sin ficha de catálogo (Seba, 13/12/2026). Precio con NOVEDADES de lib.mjs; el costo de compra no se guarda acá. "compra" dice a quién pedirlo.', libros}, null, 1) + '\n');
console.log(JSON.stringify(cuenta));
