// Club Amado — lectura de la planilla de ventas de WhatsApp de Gaby
// ("VENTAS WHATSAPP MATI GABI", una hoja por mes). Lógica pura: recibe las
// filas como las devuelve la API de Google Sheets y decide qué acreditar.
//
// Reglas (Seba, 2/12/2026):
//   - Las filas marcadas "(WEB)" ya suman por la web: no se acreditan acá.
//   - Se acredita cuando el cliente pagó todo: "TOTAL" acredita esa fila;
//     "SEÑA" espera; "SALDO" acredita la seña + el saldo de ese libro.
//   - Lo que no está claro (celular incompleto, monto ilegible, fila que
//     parece repetida, saldo sin su seña) va a revisión para Gaby.
import { createHash } from 'node:crypto';
import { normalizarTelefono } from '../../functions/_shared/club-logic.js';

const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, setiembre: 9, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

/** "Ventas DICIEMBRE 2026" → { anio: 2026, mes: 12 }, o null si la hoja no es de un mes con año. */
export function mesDeHoja(titulo) {
  const t = String(titulo || '').toLowerCase();
  const anio = t.match(/\b(20\d{2})\b/);
  const mes = Object.keys(MESES).find(m => t.includes(m));
  if (!anio || !mes) return null;
  return { anio: Number(anio[1]), mes: MESES[mes] };
}

export function montoDe(valor) {
  const d = String(valor ?? '').replace(/[^\d]/g, '');
  const n = Number(d);
  return d && Number.isFinite(n) && n > 0 ? n : null;
}

/** "5/11/2026" → "2026-11-05". */
export function fechaDe(valor) {
  const m = String(valor ?? '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const anio = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const mes = Number(m[2]);
  const dia = Number(m[1]);
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function tituloNormal(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function esDeLaWeb(titulo) {
  return /\(\s*(de la\s+)?web\s*\)/i.test(String(titulo || '')) || /\bweb\b\s*$/i.test(String(titulo || '').trim());
}

function tipoCobro(valor) {
  const t = String(valor || '').toLowerCase();
  if (t.startsWith('seña') || t.startsWith('sena')) return 'sena';
  if (t.startsWith('saldo')) return 'saldo';
  if (t.startsWith('total') || t.startsWith('pago total')) return 'total';
  return null;
}

function hash(...partes) {
  return createHash('sha256').update(partes.join('|')).digest('hex').slice(0, 24);
}

/** Busca la fila de encabezado (la que dice TITULO) y ubica cada columna. */
export function columnas(filas) {
  for (let i = 0; i < Math.min(filas.length, 6); i++) {
    const fila = (filas[i] || []).map(c => String(c || '').trim().toUpperCase());
    const titulo = fila.findIndex(c => c === 'TITULO' || c === 'TÍTULO');
    if (titulo < 0) continue;
    const idx = pred => fila.findIndex(pred);
    return {
      fila: i,
      titulo,
      fecha: idx(c => c.startsWith('FECHA DE VENTA') || c === 'FECHA'),
      precio: idx(c => c === '$' || c === 'PRECIO'),
      cel: idx(c => c.includes('CEL')),
      tipo: idx(c => c.startsWith('TIPO DE COBRO')),
      cobrado: idx(c => c.startsWith('MONTO COBRADO')),
    };
  }
  return null;
}

/** Todos los celulares de una hoja (para la bienvenida de los clientes de antes). */
export function celularesDeHoja(filas) {
  const col = columnas(filas);
  if (!col || col.cel < 0) return [];
  const out = new Set();
  for (const fila of filas.slice(col.fila + 1)) {
    const tel = normalizarTelefono(fila?.[col.cel]);
    if (tel && tel.startsWith('09')) out.add(tel);
  }
  return [...out];
}

/**
 * Decide qué hacer con las filas de las hojas desde `desde` (YYYY-MM-DD).
 * hojas: [{ titulo, filas }]. Devuelve { creditos, revision, pendientes }:
 *   creditos:  [{ clave, tel, base, fecha, titulo, hoja, fila }]
 *   revision:  [{ clave, hoja, fila, titulo, fecha, monto, tel, motivo }]
 *   pendientes: señas que esperan su saldo.
 */
export function analizarPlanilla(hojas, { desde }) {
  const creditos = [];
  const revision = [];
  const senas = [];
  const vistos = new Map();
  const claves = new Set(); // todo lo que hoy está en la planilla, se acredite o no

  const ordenadas = hojas
    .map(h => ({ ...h, mes: mesDeHoja(h.titulo) }))
    .filter(h => h.mes)
    .sort((a, b) => a.mes.anio - b.mes.anio || a.mes.mes - b.mes.mes);

  for (const hoja of ordenadas) {
    const col = columnas(hoja.filas);
    if (!col) continue;
    hoja.filas.slice(col.fila + 1).forEach((fila, i) => {
      const nro = col.fila + 2 + i; // número de fila como lo ve Gaby
      const titulo = String(fila?.[col.titulo] || '').trim();
      const fecha = fechaDe(fila?.[col.fecha]);
      const crudoTel = String(fila?.[col.cel] ?? '').trim();
      if (!titulo || !fecha) return; // filas vacías, totales del mes, notas
      if (esDeLaWeb(titulo)) return;
      const monto = montoDe(col.cobrado >= 0 ? fila?.[col.cobrado] : null) ?? montoDe(fila?.[col.precio]);
      const tel = normalizarTelefono(crudoTel);
      const tipo = col.tipo >= 0 ? tipoCobro(fila?.[col.tipo]) : 'total';
      if (fecha < desde) {
        // Lo de antes del club no suma, pero una seña de antes sí completa un saldo de después.
        if (tipo === 'sena' && tel && monto) senas.push({ clave: '', hoja: hoja.titulo, fila: nro, titulo, fecha, monto, tel, usada: false, previa: true });
        return;
      }
      const base = hash(fecha, tel || crudoTel, tituloNormal(titulo), monto ?? '');
      const n = (vistos.get(base) || 0) + 1;
      vistos.set(base, n);
      const clave = `${base}:${n}`;
      claves.add(clave);
      const ficha = { clave, hoja: hoja.titulo, fila: nro, titulo, fecha, monto, tel: tel || crudoTel };

      if (n > 1) return revision.push({ ...ficha, motivo: 'Parece repetida: hay otra fila igual (mismo día, celular, libro y monto).' });
      if (!tel || !tel.startsWith('09')) return revision.push({ ...ficha, motivo: 'El celular no es un celular uruguayo completo.' });
      if (!monto) return revision.push({ ...ficha, motivo: 'No se pudo leer el monto.' });
      if (!tipo) return revision.push({ ...ficha, motivo: 'Falta el tipo de cobro (total, seña o saldo).' });
      if (tipo === 'sena') return senas.push({ ...ficha, usada: false });
      if (tipo === 'saldo') {
        const t = tituloNormal(titulo);
        const sena = senas.find(s => !s.usada && s.tel === tel && s.fecha <= fecha
          && (tituloNormal(s.titulo).startsWith(t.slice(0, 12)) || t.startsWith(tituloNormal(s.titulo).slice(0, 12))));
        if (!sena) return revision.push({ ...ficha, motivo: 'Es un saldo y no encontré su seña en la planilla.' });
        sena.usada = true;
        return creditos.push({ ...ficha, base: sena.monto + monto });
      }
      return creditos.push({ ...ficha, base: monto });
    });
  }
  return { creditos, revision, claves, pendientes: senas.filter(s => !s.usada && !s.previa) };
}

/**
 * Compras de antes del club en los 12 meses previos, para el nivel.
 * No dan amaditos. Cuenta cada fila con celular y monto (sin las de la web,
 * que salen de los pedidos). Una venta en seña + saldo cuenta las dos filas,
 * que suman lo que pagó.
 */
export function historialDePlanilla(hojas, { desde, hace12m }) {
  const out = [];
  const vistos = new Map();
  for (const hoja of hojas) {
    if (!mesDeHoja(hoja.titulo)) continue;
    const col = columnas(hoja.filas);
    if (!col || col.cel < 0) continue;
    for (const fila of hoja.filas.slice(col.fila + 1)) {
      const titulo = String(fila?.[col.titulo] || '').trim();
      const fecha = fechaDe(fila?.[col.fecha]);
      if (!titulo || !fecha || fecha >= desde || fecha < hace12m || esDeLaWeb(titulo)) continue;
      const tel = normalizarTelefono(fila?.[col.cel]);
      const monto = montoDe(col.cobrado >= 0 ? fila?.[col.cobrado] : null) ?? montoDe(fila?.[col.precio]);
      if (!tel || !tel.startsWith('09') || !monto) continue;
      const base = hash('hist', fecha, tel, tituloNormal(titulo), monto);
      const n = (vistos.get(base) || 0) + 1;
      vistos.set(base, n);
      out.push({ clave: `${base}:${n}`, tel, fecha, monto });
    }
  }
  return out;
}
