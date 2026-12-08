// Motor de subidas de Amado Libros (pedido de Seba, 08/12/2026). SÓLO DECIDE: no lee ni escribe en Mercado Libre.
// "En las de catálogo ganar siempre; en las que no son de catálogo, si no hay competencia, ganar un poco más;
//  no quedar abajo si los competidores subieron. Con cuidado de no recibir castigo de Mercado Libre."
//
// La competencia se lee una vez por día desde el Chrome de Seba (la API de ofertas responde 403 desde el
// 23/11/2026) y llega acá ya leída. Decisiones de Seba del 08/12/2026:
//   - sin nadie con entrega inmediata: subir 10 % por escalón, hasta 40 % sobre el precio base;
//   - el escalón siguiente sólo si el libro vendió desde la subida anterior;
//   - si subió y pasan 21 días sin venta, vuelve al precio anterior;
//   - arranca en simulacro (3 días de listas a la vista antes de tocar un precio).
// Cuidados para no molestar a Mercado Libre: un cambio por publicación por día como mucho (Seba, 08/12/2026:
// los precios automáticos de Administrado mueven más seguido sin problema; el freno de 5 días se quitó),
// nunca tocar una publicación con promoción o descuento a la vista (subir antes de una promo
// cuenta como precio inflado), tope de subidas por día y nunca más de 30 % de una vez.

export const REGLAS = {
  piso: 500,                 // Libros: nunca por debajo de $500
  factorBajoCompetidor: 0.99, // quedar 1 % por debajo del competidor
  escalon: 0.10,             // subida por escalón cuando no hay entrega inmediata ajena
  topeSobreBase: 0.40,       // máximo acumulado sobre el precio base
  saltoMaximo: 0.30,         // nunca más de 30 % de una vez
  pasoMinimo: 10,            // no mover por menos de 10 pesos
  diasEntreCambios: 1,       // un cambio por publicación por día (la competencia se lee una vez al día)
  diasSinVentaParaVolver: 21,
  maxSubidasPorDia: 60,
  razonMaxima: 3,            // un competidor 3 veces más caro es otra edición o un usado: no cuenta
};

const dias = (desde, hoy) => Math.floor((Date.parse(hoy) - Date.parse(desde)) / 86400000);

// pub: { id, precio, catalogo, gana, promo, automatizada, variaciones, moneda }
// ofertas: ofertas AJENAS válidas de hoy [{ precio, plazo: 'inmediato'|'demanda'|'sin_dato' }]; null = no se pudo leer
// memoria: { base, anterior, ultimo_cambio, ventas_desde_cambio, subida_por_motor } o undefined
// Devuelve { accion: 'subir'|'volver'|'nada', precio?, motivo }.
export function decidir(pub, ofertas, memoria, hoy, r = REGLAS) {
  const nada = motivo => ({ accion: 'nada', motivo });
  if (pub.moneda && pub.moneda !== 'UYU') return nada('no está en pesos');
  if (pub.variaciones) return nada('tiene variaciones');
  if (pub.promo !== false) return nada(pub.promo ? 'tiene promoción o descuento a la vista' : 'no se pudo confirmar si tiene promoción');
  if (pub.automatizada !== false) return nada('la maneja la automatización de Mercado Libre');
  if (ofertas === null) return nada('no se pudo leer la competencia');
  const m = memoria || {};
  const base = m.base || pub.precio;
  const d = m.ultimo_cambio ? dias(m.ultimo_cambio, hoy) : null;

  // Vuelta atrás: subió el motor y pasaron 21 días sin una venta.
  if (m.subida_por_motor && m.anterior && pub.precio > m.anterior && d !== null && d >= r.diasSinVentaParaVolver && !(m.ventas_desde_cambio > 0))
    return { accion: 'volver', precio: Math.max(m.anterior, r.piso), motivo: `subió y pasó ${d} días sin vender` };
  if (d !== null && d < r.diasEntreCambios) return nada(`se movió hace ${d} días (espera ${r.diasEntreCambios})`);

  const validas = ofertas.filter(o => o.precio > 0 && o.precio <= pub.precio * r.razonMaxima);
  if (validas.some(o => o.plazo === 'sin_dato')) return nada('hay un competidor sin plazo leído');
  const inmediatas = validas.filter(o => o.plazo === 'inmediato');
  const tope = Math.floor(pub.precio * (1 + r.saltoMaximo));
  const subir = (objetivo, motivo) => {
    const precio = Math.min(objetivo, tope);
    return precio - pub.precio >= r.pasoMinimo && precio >= r.piso ? { accion: 'subir', precio, motivo } : nada('no hay lugar para subir');
  };

  if (pub.catalogo) {
    // Catálogo: ganar siempre. Sólo se sube si hoy ganamos, y hasta 1 % por debajo del más barato de los demás.
    if (!pub.gana) return nada('catálogo sin ganar: lo resuelve Precio Ganador');
    if (!validas.length) return nada('catálogo sin otro vendedor: se revisa como sin catálogo cuando haya ficha propia');
    const segundo = Math.min(...validas.map(o => o.precio));
    return subir(Math.floor(segundo * r.factorBajoCompetidor), `ganamos y el siguiente está a ${segundo}`);
  }

  // Sin catálogo. Con alguien de entrega inmediata: acompañarlo 1 % por debajo si quedamos regalados.
  if (inmediatas.length) {
    const masBarato = Math.min(...inmediatas.map(o => o.precio));
    return subir(Math.floor(masBarato * r.factorBajoCompetidor), `el de entrega inmediata más barato está a ${masBarato}`);
  }
  // Nadie entrega ya: escalón de 10 % sobre el base, hasta 40 %. El segundo escalón pide una venta.
  if (m.subida_por_motor && !(m.ventas_desde_cambio > 0)) return nada('ya subió un escalón y todavía no vendió');
  const techo = Math.floor(base * (1 + r.topeSobreBase));
  if (pub.precio >= techo) return nada('ya está en el tope de 40 % sobre el base');
  return subir(Math.min(Math.floor(pub.precio + base * r.escalon), techo), 'nadie lo entrega de inmediato');
}

// Arma la lista del día: decide todas y deja pasar como mucho maxSubidasPorDia subidas (las de más ganancia).
// Las vueltas atrás no tienen tope. filas: [{ pub, ofertas, memoria }]
export function listaDelDia(filas, hoy, r = REGLAS) {
  const todas = filas.map(f => ({ id: f.pub.id, titulo: f.pub.titulo, precio: f.pub.precio, ...decidir(f.pub, f.ofertas, f.memoria, hoy, r) }));
  const sub = filas.map((f, i) => ({ ...todas[i], antes: f.pub.precio })).filter(x => x.accion === 'subir')
    .map(x => ({ ...x, ganancia_por_unidad: x.precio - x.antes })).sort((a, b) => b.ganancia_por_unidad - a.ganancia_por_unidad);
  return {
    subir: sub.slice(0, r.maxSubidasPorDia),
    en_espera: sub.slice(r.maxSubidasPorDia).length,
    volver: todas.filter(x => x.accion === 'volver'),
    sin_cambio: todas.filter(x => x.accion === 'nada').length,
  };
}
