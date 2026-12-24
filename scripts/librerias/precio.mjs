// Precio de venta de un libro traído de una librería de España (regla de Seba para Agrícola Jerez, 23/12/2026: $ 1.300 limpios por libro).
//   precio = (libro + envío de la librería a Madrid + flete a Uruguay + envío local + ganancia) / (1 - comisión), redondeado hacia arriba a $ 10.
// La comisión es la medida en las liquidaciones (18,3 %), para que la ganancia sea de verdad limpia.
export const REGLA = {eurUyu: 46.49, usdUyu: 42.5, fleteUsdKg: 16, embalajeKg: 0.1, envioLocal: 230, ganancia: 1300, comision: 0.183};
export function precioLibreria({pvp, pesoG, envioEur}, r = REGLA) {
  if (!(pvp > 0) || !(pesoG > 0) || !(envioEur >= 0)) return null;
  const costo = (pvp + envioEur) * r.eurUyu + (pesoG / 1000 + r.embalajeKg) * r.fleteUsdKg * r.usdUyu + r.envioLocal + r.ganancia;
  return Math.ceil(costo / (1 - r.comision) / 10) * 10;
}
// Un peso que no cierra con las páginas no se usa: 300 páginas no pesan 40 gramos ni 6 kilos.
export function pesoCreible(pesoG, paginas) {
  if (!(pesoG >= 60 && pesoG <= 6000)) return false;
  if (!(paginas > 0)) return true;
  const porPagina = pesoG / paginas;
  return porPagina >= 0.6 && porPagina <= 12;
}
