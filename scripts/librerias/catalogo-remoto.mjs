// Catálogo de librerías visto desde el servidor: las mismas funciones que catalogo.mjs, pero cada una es un pedido al
// acceso limitado de Cloudflare (worker-librerias). El servidor no tiene la clave de la base: sólo la llave de ese acceso.
import {FUENTES} from './fuentes.mjs';

const pausa = ms => new Promise(r => setTimeout(r, ms));
const falla = code => Object.assign(new Error(code), {code});


export function catalogoRemoto({url = process.env.LIBRERIAS_URL, token = process.env.LIBRERIAS_TOKEN, fetcher = fetch, esperar = pausa} = {}) {
  if (!/^https:\/\/[^/]+$/.test(url ?? '') || !token) throw falla('falta_acceso_librerias');
  async function op(nombre, args = {}) {
    let ultimo = 'sin_respuesta';
    for (let intento = 0; intento < 4; intento++) {
      if (intento) await esperar(5000 * intento);
      const res = await fetcher(`${url}/op`, {method: 'POST', headers: {authorization: `Bearer ${token}`, 'content-type': 'application/json'}, body: JSON.stringify({op: nombre, args}), signal: AbortSignal.timeout(60000)}).catch(() => null);
      if (!res) { ultimo = 'transporte'; continue; }
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) return body.resultado;
      // El error nombra el motivo que dio el acceso; nunca la llave ni lo que se mandó.
      ultimo = `acceso_${res.status}_${String(body?.error ?? 'sin_detalle').slice(0, 60)}`;
      if (res.status < 500 && res.status !== 429) break;
    }
    throw falla(ultimo);
  }
  // Quién tiene el turno de cada librería (lo anota al tomarlo) y el número de cada lectura. El número se decide una
  // vez por lectura, antes de mandarla: si hay que reintentar, viaja el mismo y el acceso la guarda una sola vez.
  const duenos = new Map();
  let seq = 0;
  const fuenteDe = url => { const h = new URL(url).host; return Object.keys(FUENTES).find(k => FUENTES[k].host === h); };
  const duenoDe = fuente => { const d = duenos.get(fuente); if (!d) throw falla('sin_turno_tomado'); return d; };
  // Misma firma que catalogo.mjs: el primer argumento (la consulta) y la hora no se usan, la hora la pone el acceso.
  return {
    // Las tablas las crea y cambia el lector de GitHub, que tiene la clave de la base. Desde acá no se puede.
    preparar: async () => true,
    hayQueDescubrir: (_q, fuente, _ahora, dias = 7) => op('hayQueDescubrir', {fuente, dias}),
    async guardarUrls(_q, fuente, urls) {
      const dueno = duenoDe(fuente);
      for (let i = 0; i < urls.length; i += 500) await op('guardarUrls', {fuente, dueno, urls: urls.slice(i, i + 500)});
      return urls.length;
    },
    proximas: (_q, fuente, n) => op('proximas', {fuente, n}),
    guardarFicha(_q, url, ficha) {
      const dueno = duenoDe(fuenteDe(url));
      seq = Math.max(seq + 1, Date.now());
      return op('guardarFicha', {url, ficha: ficha ?? null, dueno, seq});
    },
    resumen: (_q, fuente) => op('resumen', {fuente}),
    async tomarTurno(_q, fuente, dueno, ms) {
      const mio = await op('tomarTurno', {fuente, dueno, ms});
      if (mio) duenos.set(fuente, dueno);
      return mio;
    },
    latido: (_q, fuente, dueno) => op('latido', {fuente, dueno}),
    soltarTurno: (_q, fuente, dueno, ultimo) => op('soltarTurno', {fuente, dueno, ultimo}).finally(() => duenos.delete(fuente)),
  };
}
