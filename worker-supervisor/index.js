// Entrada del Worker amado-supervisor. Acá va sólo el manejador: Cloudflare rechaza al arrancar un módulo de entrada que
// exporte otra cosa que no sean manejadores (constantes, tablas). La lógica está en supervisor.js.
import {ejecutar} from './supervisor.js';

export default {
 async scheduled(evento,env){console.log(JSON.stringify(await ejecutar({db:env.DB,env,ahora:evento?.scheduledTime??Date.now()})));},
};
