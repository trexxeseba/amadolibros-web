/**
 * Club Amado — lógica pura (sin red, sin base, sin reloj propio).
 *
 * 1 amadito = $1. Reglas decididas por Seba el 2/12/2026:
 *   - Una compra suma 3 % si es la primera del cliente y 5 % desde la segunda.
 *   - 100 de bienvenida al entrar al club y 100 por cumpleaños.
 *   - Todo vence a los 12 meses. Al usar, se gastan primero los que vencen antes.
 *   - En una compra se puede usar hasta el 25 % del total de libros (el mismo
 *     tope general de descuentos de la tienda).
 *   - Niveles: Lector y Coleccionista, según lo comprado en los últimos 12 meses.
 */

export const TASA_PRIMERA_COMPRA = 0.03;
export const TASA_SIGUIENTES = 0.05;
export const BIENVENIDA = 100;
export const REGALO_CUMPLE = 100;
export const VIGENCIA_MESES = 12;
export const TOPE_USO = 0.25;
/**
 * Regalo único a clientes frecuentes (decidido por Seba el 12/12/2026): un
 * porcentaje de lo que gastaron, con mínimo y tope. Se redondea a 50.
 */
export const REGALO_FRECUENTE_TASA = 0.08;
export const REGALO_FRECUENTE_MIN = 100;
export const REGALO_FRECUENTE_TOPE = 1000;
/** Aviso de "te vencen pronto": cuántos días hacia adelante se miran. */
export const DIAS_AVISO_VENCIMIENTO = 60;

/**
 * Desde cuándo suman las compras. Antes de esta fecha nadie acredita por
 * compras (los clientes de antes reciben la bienvenida). Se fija el día que
 * el club sale a producción.
 */
export const CLUB_INICIO = '2026-12-03T03:00:00.000Z';

/**
 * Compras de los últimos 12 meses (en pesos, lo cobrado en libros) para pasar
 * a Coleccionista. Valor calculado con la planilla de ventas de WhatsApp; ver
 * docs/club-amado.md.
 */
export const UMBRAL_COLECCIONISTA_UYU = 12000;

export const NIVELES = Object.freeze({
  lector: Object.freeze({ id: 'lector', nombre: 'Lector' }),
  coleccionista: Object.freeze({ id: 'coleccionista', nombre: 'Coleccionista' }),
});

const MS_DIA = 86_400_000;

/** Celular o teléfono uruguayo en forma canónica (09XXXXXXX o fijo de 8 cifras). */
export function normalizarTelefono(valor) {
  let d = String(valor ?? '').replace(/\D+/g, '');
  if (d.startsWith('00598')) d = d.slice(5);
  else if (d.startsWith('598') && d.length >= 11) d = d.slice(3);
  if (/^9\d{7}$/.test(d)) d = '0' + d;
  if (/^09\d{7}$/.test(d)) return d;
  if (/^[24]\d{7}$/.test(d)) return d;
  return null;
}

export function normalizarEmail(valor) {
  const e = String(valor ?? '').trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
  return e;
}

/** Cumpleaños como MM-DD, o null si no es una fecha posible. */
export function normalizarCumple(valor) {
  const m = String(valor ?? '').trim().match(/^(\d{1,2})[-/](\d{1,2})$/);
  if (!m) return null;
  const dia = Number(m[1]);
  const mes = Number(m[2]);
  // Se recibe como DD-MM (como se escribe en Uruguay) y se guarda MM-DD.
  if (mes < 1 || mes > 12 || dia < 1) return null;
  const diasDelMes = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mes - 1];
  if (dia > diasDelMes) return null;
  return `${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function venceDe(fechaIso) {
  const d = new Date(fechaIso);
  d.setUTCMonth(d.getUTCMonth() + VIGENCIA_MESES);
  return d.toISOString();
}

/** Amaditos que suma una compra. comprasPrevias = compras ya acreditadas. */
export function amaditosPorCompra(baseUyu, comprasPrevias) {
  const base = Math.max(0, Math.floor(Number(baseUyu) || 0));
  const tasa = Number(comprasPrevias) > 0 ? TASA_SIGUIENTES : TASA_PRIMERA_COMPRA;
  return Math.floor(base * tasa);
}

/** Cuánto se puede usar en una compra con este total de libros. */
export function usoMaximo(saldo, totalLibrosUyu) {
  const tope = Math.floor(Math.max(0, Number(totalLibrosUyu) || 0) * TOPE_USO);
  return Math.max(0, Math.min(Math.floor(Number(saldo) || 0), tope));
}

/**
 * Amaditos del regalo a clientes frecuentes según lo gastado en total.
 * Sin dato de gasto (cero o inválido) recibe el mínimo.
 */
export function regaloFrecuente(gastadoUyu) {
  const g = Number(gastadoUyu);
  if (!Number.isFinite(g) || g <= 0) return REGALO_FRECUENTE_MIN;
  const crudo = Math.round((g * REGALO_FRECUENTE_TASA) / 50) * 50;
  return Math.max(REGALO_FRECUENTE_MIN, Math.min(REGALO_FRECUENTE_TOPE, crudo));
}

export function nivelPara(compras12mUyu) {
  return Number(compras12mUyu) >= UMBRAL_COLECCIONISTA_UYU ? NIVELES.coleccionista : NIVELES.lector;
}

/**
 * Estado de la cuenta a partir de los movimientos.
 * movs: [{ tipo, monto, fecha, vence_at, base_uyu, cuenta }] — `cuenta` = false
 * para lo que ya no corre: un uso de un pedido web que venció o se canceló, una
 * compra devuelta o un movimiento anulado por el equipo.
 *
 * Los usos se descuentan de los créditos vigentes en la fecha del uso, primero
 * los que vencen antes. Lo que sobra de un crédito vencido se pierde.
 */
export function estadoCuenta(movs, now = new Date()) {
  const ahora = now.getTime();
  const creditos = (movs || [])
    .filter(m => Number(m.monto) > 0 && m.cuenta !== false)
    .map(m => ({ ...m, monto: Number(m.monto), restante: Number(m.monto), t: Date.parse(m.fecha), v: Date.parse(m.vence_at) }))
    .sort((a, b) => a.v - b.v || a.t - b.t);
  const usos = (movs || [])
    .filter(m => Number(m.monto) < 0 && m.cuenta !== false)
    .map(m => ({ monto: -Number(m.monto), t: Date.parse(m.fecha) }))
    .sort((a, b) => a.t - b.t);

  let deficit = 0;
  for (const uso of usos) {
    let falta = uso.monto;
    // Primero los créditos que ya existían y seguían vigentes ese día…
    for (const c of creditos) {
      if (falta <= 0) break;
      if (c.restante <= 0 || !(c.t <= uso.t && c.v > uso.t)) continue;
      const toma = Math.min(c.restante, falta);
      c.restante -= toma;
      falta -= toma;
    }
    // …y si no alcanzó (un dato cargado fuera de orden), cualquiera que siga vigente hoy.
    for (const c of creditos) {
      if (falta <= 0) break;
      if (c.restante <= 0 || c.v <= ahora) continue;
      const toma = Math.min(c.restante, falta);
      c.restante -= toma;
      falta -= toma;
    }
    deficit += falta;
  }

  const vigentes = creditos.filter(c => c.restante > 0 && c.v > ahora);
  const saldo = Math.max(0, vigentes.reduce((s, c) => s + c.restante, 0) - deficit);

  const limiteAviso = ahora + DIAS_AVISO_VENCIMIENTO * MS_DIA;
  const porVencer = [];
  for (const c of vigentes) {
    if (c.v > limiteAviso) continue;
    const dia = new Date(c.v).toISOString().slice(0, 10);
    const previo = porVencer.find(p => p.dia === dia);
    if (previo) previo.monto += c.restante;
    else porVencer.push({ dia, vence_at: c.vence_at, monto: c.restante });
  }

  const desde12m = ahora - 365 * MS_DIA;
  // 'historial' = compras de antes del club: no dan amaditos, sí cuentan para el nivel.
  const compras12m = (movs || [])
    .filter(m => (m.tipo === 'compra' || m.tipo === 'historial') && m.cuenta !== false && Date.parse(m.fecha) >= desde12m)
    .reduce((s, m) => s + (Number(m.base_uyu) || 0), 0);
  const nivel = nivelPara(compras12m);

  return {
    saldo,
    por_vencer: porVencer,
    compras_12m_uyu: compras12m,
    nivel: nivel.id,
    nivel_nombre: nivel.nombre,
    falta_para_coleccionista: nivel.id === 'coleccionista' ? 0 : Math.max(0, UMBRAL_COLECCIONISTA_UYU - compras12m),
  };
}

/** Si el cumpleaños MM-DD cae en la fecha local YYYY-MM-DD. El 29/2 se festeja el 28 en años no bisiestos. */
export function esCumpleHoy(cumple, fechaLocal) {
  if (!cumple || !fechaLocal) return false;
  const [anio, mes, dia] = fechaLocal.split('-').map(Number);
  const [cm, cd] = cumple.split('-').map(Number);
  if (cm === 2 && cd === 29) {
    const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
    return mes === 2 && dia === (bisiesto ? 29 : 28);
  }
  return mes === cm && dia === cd;
}

/** Fecha local de Montevideo (YYYY-MM-DD). */
export function fechaMontevideo(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montevideo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Celular tapado para mostrar en pantalla: 099 *** 049. */
export function telefonoTapado(tel) {
  const t = String(tel || '');
  if (t.length < 6) return t;
  return `${t.slice(0, 3)} *** ${t.slice(-3)}`;
}

/** Correo tapado: se***@gmail.com */
export function emailTapado(email) {
  const [u, d] = String(email || '').split('@');
  if (!d) return '';
  return `${u.slice(0, 2)}***@${d}`;
}
