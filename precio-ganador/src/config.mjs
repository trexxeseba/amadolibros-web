// Configuración de Precio Ganador. Un solo código para las dos cuentas.
// Nada de credenciales acá: el token de Mercado Libre se lee de D1 (lo mantiene
// el Worker o el panel) por la API de Cloudflare, con secretos de Actions.

export const ML_ORIGIN = 'https://api.mercadolibre.com';
export const TIMEZONE = 'America/Montevideo';

// Regla de negocio (cerrada por Seba el 04/11/2026).
export const UMBRAL_UYU = 360;          // diferencia máxima que se acepta bajar
// Tope de porcentaje (Seba, 04/11/2026): nunca bajar más del 30 % del precio original.
export const TOPE_PCT = 0.30;
export const STOCK_DEMANDA_DEFAULT = 5; // stock fijo en las a demanda al bajarles el precio
export const MAX_CAMBIOS_POR_CORRIDA = 400; // freno de seguridad: más que esto, se corta

export const CUENTAS = {
  libros: {
    clave: 'libros',
    nombre: 'Amado Libros',
    sellerId: '440298103',
    // Fila de ml_oauth que renueva el Worker de sync (cron cada 5 min).
    token: { tabla: 'ml_oauth', appId: '4741021817925208' },
    // Libros: el stock no se toca nunca (tiene libros de estantería mezclados).
    tocarStockDemanda: false,
    // Ganarles siempre (Seba, 12/11/2026: "todas, incluida Mister Fox, ganémosle siempre,
    // sigamos bajando"): sin freno de pesos ni de porcentaje. Queda un solo piso: nunca
    // por debajo de $500.
    umbral: 1e9,
    topePct: null,
    minimo: 500,
    // Subir sólo si el salto es de 10 pesos o más (con la subida con memoria, 07/11/2026).
    pasoMinimoSubida: 10,
    // Las que comparten el primer lugar bajan 1 % para ganar solas (Seba, 11/11/2026).
    ganarCompartida: true,
    // Un precio cambiado a mano no se vuelve a tocar (Seba, 23/12/2026). Ver a-mano.mjs.
    respetarAMano: true,
    habilitada: true,
  },
  // Vintage corre acá desde el 05/11/2026 (Seba): el motor de la PC no está andando.
  // Si el motor se vuelve a prender, apagar una de las dos cosas: se pisarían.
  vintage: {
    clave: 'vintage',
    nombre: 'Amado Vintage',
    sellerId: '2341378249',
    // Fila de ml_oauth_sellers que renueva el panel (meli-vintage-token.js).
    token: { tabla: 'ml_oauth_sellers', appId: '4741021817925208' },
    // Stock fijo en las a demanda (Seba, 05/11/2026): al bajarle el precio a una
    // publicación a demanda, stock 5, conservando sus días de disponibilidad. Al volver
    // al precio original se restaura el stock que tenía.
    tocarStockDemanda: true,
    // Regla de Vintage (decisión de Seba, 05/11/2026): en todas las publicaciones
    // que pierden contra un competidor A DEMANDA (no de entrega inmediata), quedar
    // más baratos. Si el ganador está por debajo y la diferencia es menor o igual a
    // 400, bajar al 99 % del precio del ganador (redondeado hacia abajo). Si el
    // ganador tiene entrega inmediata, o no se pudo leer su plazo, no tocar.
    // Piso UYU 1.200 (antes 1.500). Sin tope de porcentaje ni piso por costo.
    umbral: 400,
    umbralInclusivo: true,
    descuento: 0.01,
    soloContraDemanda: true,
    // Vendedores con los que no se compite (por apodo, sin distinguir mayúsculas).
    // POCHOLIB: precios muy bajos (Seba, 21/11/2026). Si el ganador de la ficha es uno
    // de ellos no se baja el precio; las ya bajadas contra él vuelven hacia el original.
    vendedoresExcluidos: ['pocholib'],
    topePct: null,
    minimo: 1200,
    pisoPorCosto: false,
    // Freno: la regla nueva puede tocar unas 4.000 en la primera corrida.
    maxCambios: 5000,
    // Subir sólo si el salto es de 10 pesos o más: no mover precios por 1 peso.
    pasoMinimoSubida: 10,
    // Modo sombra (Seba, 21/11/2026): una semana calculando, sin escribir precios, qué haría
    // la regla "queda >= 18 % sobre costo" frente a la actual, con los frenos de edición,
    // 2 corridas seguidas y una bajada por día. Ver src/sombra.mjs. No cambia la regla real.
    sombra: { dias: 7, margen: 18, corridasSeguidas: 2, revisar: 100 },
    habilitada: true,
  },
};

// D1 amadolibros-orders-production (worker-sync/wrangler.toml).
export const D1_DATABASE_ID = '6dc8dc3a-2d4f-4045-b428-14323c7b0bcd';

export function fechaMontevideo(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function horaMontevideo(d = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TIMEZONE, hour: '2-digit', hour12: false }).format(d));
}
