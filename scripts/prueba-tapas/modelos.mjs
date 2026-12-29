// Modelos que compara la prueba y la forma de llamar a cada proveedor.
//
// Identificadores y precios: documentación oficial de Anthropic (platform.claude.com/docs, páginas «Models overview»
// y «Pricing»), consultada el 28/12/2026. Los cuatro aceptan imágenes. Precios en USD por millón de tokens.
// Antes de una corrida nueva conviene volver a mirar esas dos páginas: si cambió un precio, se corrige acá.
import { leerTapa } from '../../functions/_shared/buscar-foto.js';

export const PRECIOS_CONSULTADOS = '2026-12-28';

// Del más barato al más capaz. La prueba corre en este orden para que el tope de gasto corte primero al más caro.
export const MODELOS = [
  { id: 'claude-haiku-5-5', nombre: 'Claude Haiku 5.5', proveedor: 'anthropic', precio: { entrada: 0.10, salida: 0.50 } },
  { id: 'claude-sonnet-5-6', nombre: 'Claude Sonnet 5.6', proveedor: 'anthropic', precio: { entrada: 2, salida: 10 } },
  { id: 'claude-opus-5-6', nombre: 'Claude Opus 5.6', proveedor: 'anthropic', precio: { entrada: 4, salida: 20 }, nota: 'el que usa hoy la función' },
  { id: 'claude-fable-5-2', nombre: 'Claude Fable 5.2', proveedor: 'anthropic', precio: { entrada: 8, salida: 40 } },
];

// Tope de salida que fija leerTapa en producción (max_tokens). Lo usa el cálculo del peor caso; el test verifica
// que siga siendo el mismo número que manda la función.
export const MAX_SALIDA = 2000;

const espera = ms => new Promise(r => setTimeout(r, ms));
const REINTENTAR = new Set([429, 500, 502, 503, 529]);

/**
 * Anthropic: usa leerTapa tal cual está en producción (mismas instrucciones, mismo formato de salida, misma
 * validación). Lo único que cambia es el modelo: el fetch que se le pasa reescribe ese campo del pedido, mide el
 * tiempo y guarda la respuesta cruda. `fetchBase` permite simular sin salir a la red.
 */
async function leerConAnthropic({ modelo, tipo, bytes, clave, fetchBase = fetch, timeoutMs = 90_000 }) {
  const r = { status: 0, ms: 0, intentos: 0, cruda: null, pedido: null };
  const fetchFn = async (url, init) => {
    const cuerpo = JSON.parse(init.body);
    cuerpo.model = modelo.id;
    r.pedido = { model: cuerpo.model, max_tokens: cuerpo.max_tokens, fallbacks: cuerpo.fallbacks, effort: cuerpo.output_config?.effort };
    const body = JSON.stringify(cuerpo);
    for (let intento = 1; ; intento += 1) {
      const t0 = performance.now();
      const res = await fetchBase(url, { ...init, body, signal: AbortSignal.timeout(timeoutMs) });
      const texto = await res.text();
      r.ms = Math.round(performance.now() - t0);
      r.status = res.status;
      r.intentos = intento;
      if (REINTENTAR.has(res.status) && intento < 3) { await espera(2500 * intento); continue; }
      try { r.cruda = JSON.parse(texto); } catch { r.cruda = { texto: texto.slice(0, 2000) }; }
      return new Response(texto, { status: res.status, headers: { 'content-type': 'application/json' } });
    }
  };
  try {
    const { lectura, motivo } = await leerTapa({ apiKey: clave, tipo, bytes, fetchFn });
    return { ...r, lectura, motivo, error: '' };
  } catch (e) {
    return { ...r, lectura: null, motivo: '', error: String(e?.message || e).slice(0, 200) };
  }
}

/**
 * Un proveedor es una función `leer({ modelo, tipo, bytes, clave, fetchBase })` que devuelve
 * { status, ms, intentos, cruda, lectura, motivo, error }, con `cruda.usage` ({ input_tokens, output_tokens }),
 * `cruda.model` y `lectura` en el formato de validarLectura. Para sumar otro proveedor: agregar acá su función y la
 * variable de entorno de su clave, y sus modelos a MODELOS con ese `proveedor`. Hoy el proyecto tiene clave de
 * Anthropic y de ningún otro, así que es el único que está.
 */
export const PROVEEDORES = {
  anthropic: { claveEnv: 'ANTHROPIC_API_KEY', leer: leerConAnthropic },
};
