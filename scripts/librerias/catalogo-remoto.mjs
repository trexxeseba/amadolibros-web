// Catálogo de librerías visto desde el servidor: las mismas funciones que catalogo.mjs, pero cada una es un pedido al
// acceso limitado de Cloudflare (worker-librerias). El servidor no tiene la clave de la base: sólo la llave de ese acceso.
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
  // Misma firma que catalogo.mjs: el primer argumento (la consulta) y la hora no se usan, la hora la pone el acceso.
  return {
    preparar: () => op('preparar'),
    hayQueDescubrir: (_q, fuente, _ahora, dias = 7) => op('hayQueDescubrir', {fuente, dias}),
    async guardarUrls(_q, fuente, urls) {
      for (let i = 0; i < urls.length; i += 500) await op('guardarUrls', {fuente, urls: urls.slice(i, i + 500)});
      return urls.length;
    },
    proximas: (_q, fuente, n) => op('proximas', {fuente, n}),
    guardarFicha: (_q, url, ficha) => op('guardarFicha', {url, ficha: ficha ?? null}),
    resumen: (_q, fuente) => op('resumen', {fuente}),
    tomarTurno: (_q, fuente, dueno, ms) => op('tomarTurno', {fuente, dueno, ms}),
    latido: (_q, fuente, dueno) => op('latido', {fuente, dueno}),
    soltarTurno: (_q, fuente, dueno, ultimo) => op('soltarTurno', {fuente, dueno, ultimo}),
  };
}
