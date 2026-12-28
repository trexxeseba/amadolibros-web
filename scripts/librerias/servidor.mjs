// Lector de librerías en el servidor: un solo servicio para todas las tiendas mudadas (corre-en.mjs).
//   node scripts/librerias/servidor.mjs
//
// Mismo ritmo que tenían en GitHub: España lee hasta 320 minutos cada 6 horas; Argentina, hasta 100 cada 8. La pausa
// entre pedidos a cada web no cambia (fuentes.mjs y su robots.txt). Cada tienda tiene un solo lector: el turno lo da
// la base, así que tampoco se pisa con una corrida de GitHub. El avance vive en la base: si el servidor se reinicia,
// sigue donde iba. Solo lee: no publica ni toca Mercado Libre. Guarda por el acceso limitado (catalogo-remoto.mjs).
import {pathToFileURL} from 'node:url';
import {FUENTES} from './fuentes.mjs';
import {EN_SERVIDOR} from './corre-en.mjs';
import {correr as leerTienda} from './leer.mjs';
import {catalogoRemoto} from './catalogo-remoto.mjs';

export const RITMO = {ES: {minutos: 320, cada_min: 360}, AR: {minutos: 100, cada_min: 480}};
const MIN = 60000, pausa = ms => new Promise(r => setTimeout(r, ms));

// Las vueltas salen del reloj, no de la memoria del proceso: un reinicio a mitad de vuelta retoma esa misma vuelta
// con el tiempo que le queda, y nunca arranca una de más. `corrimiento` reparte las tiendas para que no arranquen juntas.
export function vuelta(pais, ahora, corrimiento = 0) {
  const r = RITMO[pais] ?? RITMO.ES, largo = r.cada_min * MIN, inicio = Math.floor((ahora - corrimiento) / largo) * largo + corrimiento;
  return {inicio, fin: inicio + r.minutos * MIN, proxima: inicio + largo};
}

export async function atenderTienda({id, catalogo, dueno, corrimiento = 0, ahora = () => Date.now(), esperar = pausa, correr = leerTienda, log = console.log, seguir = () => true}) {
  while (seguir()) {
    const v = vuelta(FUENTES[id].pais, ahora(), corrimiento), minutos = Math.floor((v.fin - ahora()) / MIN);
    if (minutos >= 5) {
      // Tiempo máximo: el lector corta solo al cumplir sus minutos; si igual se cuelga, se deja de esperarlo y se avisa.
      let aviso;
      const tope = new Promise(r => { aviso = setTimeout(() => r({corte: 'colgada'}), (minutos + 20) * MIN); aviso.unref?.(); });
      const r = await Promise.race([correr({id, catalogo, dueno, minutos, ahora, esperar, log}), tope]).catch(e => ({corte: 'fallo_' + String(e?.code ?? 'desconocido').slice(0, 80)}));
      clearTimeout(aviso);
      if (/^(colgada|fallo_)/.test(r?.corte ?? '')) log(JSON.stringify({librerias: {fuente: id, corte: r.corte}}));
      if (r?.corte === 'colgada') return 'colgada';
    }
    await esperar(Math.max(MIN, v.proxima - ahora()));
  }
  return 'fin';
}

// `arranque`: distinto en cada arranque del servicio. Va en el nombre del lector, así lo que quede en camino de un
// proceso anterior no puede escribir con el turno del nuevo.
export async function servicio({tiendas = EN_SERVIDOR.filter(id => FUENTES[id]?.activa), catalogo = catalogoRemoto(), maquina = 'servidor', arranque = Date.now().toString(36), log = console.log, ...resto} = {}) {
  if (!tiendas.length) { log(JSON.stringify({librerias_servidor: 'sin_tiendas_mudadas'})); return 'sin_tiendas'; }
  log(JSON.stringify({librerias_servidor: 'arranca', tiendas}));
  const fines = await Promise.all(tiendas.map((id, i) => atenderTienda({id, catalogo, dueno: `${maquina}-${id}-${arranque}`, corrimiento: i * 2 * MIN, log, ...resto})));
  return fines.includes('colgada') ? 'colgada' : 'fin';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // Sin tiendas mudadas se queda quieto (systemd no lo relanza en bucle); una lectura colgada reinicia el servicio.
  servicio().then(async fin => { if (fin === 'sin_tiendas') await pausa(24 * 60 * MIN); process.exit(fin === 'colgada' ? 1 : 0); })
    .catch(e => { console.error('fallo', e.code ?? 'desconocido'); process.exit(1); });
}
