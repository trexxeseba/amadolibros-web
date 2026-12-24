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
// Peso estimado por páginas y tapa, siempre para arriba (Seba, 24/12/2026: "Usar la regla de peso"). Medido contra 5.919 pesos reales de
// Marcial Pons (medir-peso.mjs): con 150 + 1,6 por página alcanza en el 95,6 % y en 99 de cada 100 faltan $ 340 o menos.
// Sin páginas no se estima. Cada librería dice su regla en fuentes.mjs.
export const esDura = enc => /dura|carton|cartoné|tela|piel/i.test(String(enc ?? ''));
export const estimar = ({paginas, enc}, {base, gPag, dura, minimo}) => (paginas > 0 ? Math.max(minimo, Math.ceil((base + paginas * gPag + (esDura(enc) ? dura : 0)) / 50) * 50) : null);
// El peso con el que se calcula el precio: el de la librería, el de otra que tenga el mismo ISBN, o el estimado. Null = no se publica.
export function pesoDe(f, pesoOtra, regla) {
  if (pesoCreible(f.peso_g, f.paginas)) return f.peso_g;
  if (pesoCreible(pesoOtra, f.paginas)) return pesoOtra;
  return (regla && estimar(f, regla)) || null;
}
