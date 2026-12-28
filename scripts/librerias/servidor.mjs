// Lector de librerías en el servidor: un solo servicio para todas las tiendas mudadas (corre-en.mjs).
//   node scripts/librerias/servidor.mjs
//
// Mismo ritmo que tenían en GitHub: España lee hasta 80 minutos cada 6 horas; Argentina, hasta 25 cada 8. La pausa
// entre pedidos a cada web no cambia (fuentes.mjs y su robots.txt). Cada tienda tiene un solo lector: el turno lo da
// la base, así que tampoco se pisa con una corrida de GitHub. El avance vive en la base: si el servidor se reinicia,
// sigue donde iba. Solo lee: no publica ni toca Mercado Libre. Guarda por el acceso limitado (catalogo-remoto.mjs).
import {pathToFileURL} from 'node:url';
import {FUENTES} from './fuentes.mjs';
import {EN_SERVIDOR} from './corre-en.mjs';
import {correr as leerTienda} from './leer.mjs';
import {catalogoRemoto} from './catalogo-remoto.mjs';
import {RITMO, ritmoDe} from './ritmo.mjs';

export {RITMO};
// Una tienda arranca 10 minutos después de la otra: con 25 minutos de lectura, nunca hay más de tres argentinas juntas.
export const SEPARACION_MIN = 10;
const MIN = 60000, pausa = ms => new Promise(r => setTimeout(r, ms));

// Las vueltas salen del reloj, no de la memoria del proceso: un reinicio a mitad de vuelta retoma esa misma vuelta
// con el tiempo que le queda, y nunca arranca una de más. `corrimiento` reparte las tiendas para que no arranquen juntas.
export function vuelta(pais, ahora, corrimiento = 0) {
  const r = ritmoDe(pais), largo = r.cada_min * MIN, inicio = Math.floor((ahora - corrimiento) / largo) * largo + corrimiento;
  return {inicio, fin: inicio + r.minutos * MIN, proxima: inicio + largo};
}

// alVencer(ms, f): avisa cuando pasó el tiempo máximo de una lectura. Devuelve cómo cancelar el aviso.
const reloj = (ms, f) => { const t = setTimeout(f, ms); t.unref?.(); return () => clearTimeout(t); };

export async function atenderTienda({id, catalogo, dueno, corrimiento = 0, ahora = () => Date.now(), esperar = pausa, correr = leerTienda, log = console.log, seguir = () => true, alVencer = reloj}) {
  while (seguir()) {
    const v = vuelta(FUENTES[id].pais, ahora(), corrimiento), minutos = Math.floor((v.fin - ahora()) / MIN);
    if (minutos >= 5) {
      // Tiempo máximo: el lector corta solo al cumplir sus minutos; si igual se cuelga, se deja de esperarlo y se avisa.
      let cancelar;
      const tope = new Promise(r => { cancelar = alVencer((minutos + 20) * MIN, () => r({corte: 'colgada'})); });
      const r = await Promise.race([correr({id, catalogo, dueno, minutos, ahora, esperar, log}), tope]).catch(e => ({corte: 'fallo_' + String(e?.code ?? 'desconocido').slice(0, 80)}));
      cancelar();
      if (/^(colgada|fallo_)/.test(r?.corte ?? '')) log(JSON.stringify({librerias: {fuente: id, corte: r.corte}}));
      if (r?.corte === 'colgada') return 'colgada';
    }
    await esperar(Math.max(MIN, v.proxima - ahora()));
  }
  return 'fin';
}

// `arranque`: distinto en cada arranque del servicio. Va en el nombre del lector, así lo que quede en camino de un
// proceso anterior no puede escribir con el turno del nuevo.
// Una lectura colgada no se puede cancelar desde adentro, así que el servicio entero termina apenas una tienda se
// cuelga: quien lo llama sale del proceso (eso sí la corta) y systemd lo arranca de nuevo. Antes de terminar suelta los
// turnos, para que el arranque siguiente retome todas las tiendas enseguida. `parar`: promesa que, al cumplirse, pide
// lo mismo de forma ordenada (systemd deteniendo o reiniciando el servicio).
export async function servicio({tiendas = EN_SERVIDOR.filter(id => FUENTES[id]?.activa), catalogo = catalogoRemoto(), maquina = 'servidor', arranque = Date.now().toString(36), log = console.log, parar = new Promise(() => {}), esperaAlSoltar = 20000, ...resto} = {}) {
  if (!tiendas.length) { log(JSON.stringify({librerias_servidor: 'sin_tiendas_mudadas'})); return 'sin_tiendas'; }
  log(JSON.stringify({librerias_servidor: 'arranca', tiendas}));
  const dueno = id => `${maquina}-${id}-${arranque}`;
  let colgada = null, vivo = true;
  const seguir = () => vivo && (resto.seguir?.() ?? true);
  const fin = await new Promise(listo => {
    let quedan = tiendas.length;
    tiendas.forEach((id, i) => atenderTienda({id, catalogo, dueno: dueno(id), corrimiento: i * SEPARACION_MIN * MIN, log, ...resto, seguir})
      .catch(() => 'colgada')
      .then(f => { if (f === 'colgada') { colgada ??= id; listo('colgada'); } else if (--quedan === 0) listo('fin'); }));
    parar.then(() => listo('parado'));
  });
  vivo = false; // las demás tiendas no arrancan otra vuelta
  if (fin !== 'fin') {
    log(JSON.stringify({librerias_servidor: fin, tienda: colgada}));
    const soltar = Promise.allSettled(tiendas.map(id => catalogo.soltarTurno?.(null, id, dueno(id), {corte: id === colgada ? 'colgada' : 'reinicio', leidas: 0, ilegibles: 0})));
    await Promise.race([soltar, new Promise(r => { const t = setTimeout(r, esperaAlSoltar); t.unref?.(); })]);
  }
  return fin;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // Sin tiendas mudadas se queda quieto (systemd no lo relanza en bucle). Una lectura colgada termina el proceso con
  // error y systemd lo arranca de nuevo; si systemd pide parar, suelta los turnos y sale bien.
  const parar = new Promise(r => { process.once('SIGTERM', r); process.once('SIGINT', r); });
  servicio({parar}).then(async fin => { if (fin === 'sin_tiendas') await pausa(24 * 60 * MIN); process.exit(fin === 'colgada' ? 1 : 0); })
    .catch(e => { console.error('fallo', e.code ?? 'desconocido'); process.exit(1); });
}
