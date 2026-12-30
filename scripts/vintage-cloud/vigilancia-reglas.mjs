// Reglas puras de la vigilancia de la subida de Vintage: no usan red ni D1. Lo único que importan son las fechas de Montevideo de aviso.mjs.
// Están aparte para que las usen igual el latido de GitHub (vigilancia.mjs) y el supervisor externo de
// Cloudflare (worker-supervisor/): un cambio de umbral acá vale para los dos.
import {uyDate,uyDayStart} from './aviso.mjs';

const H=3600000;
// La subida sale cada hora. Medido del 12 al 23/12: entre un arranque y el siguiente nunca pasaron más de 82 minutos estando sana.
export const CADA_MS=H,ATRASO_MS=H/2,SIN_TERMINAR_MS=2*H,SIN_ALTAS_MS=4*H,SIN_ALTAS_LISTA_MS=14*H,RELANZAR_CADA_MS=2*H,VIGIA_CALLADO_MS=45*60000,AVISAR_CADA_MS=12*H;
const horas=ms=>`${Math.floor(ms/H)} horas`;
export const duracion=ms=>ms<2*H?`${Math.round(ms/60000)} minutos`:horas(ms);

// Pura. corridas: de la más nueva a la más vieja, {inicio,fin,estado,motivo}. viva: la última todavía renueva su candado.
export function evaluar({corridas=[],ultimaAlta=0,altasHoy=0,tope=0,freno=null,publica=true,viva=true,ahora=Date.now()}){
 if(!publica)return {estado:'apagada',problemas:[]};
 if(freno)return {estado:'frenada',problemas:[]};
 const problemas=[],u=corridas[0],enCurso=u&&!u.fin&&viva;
 // La próxima sale una hora después de la anterior, o cuando ésta termine si duró más.
 if(u&&!enCurso&&ahora-Math.max(u.inicio+CADA_MS,Number(u.fin)||0)>ATRASO_MS)problemas.push({id:'no_arranco',relanzar:true,texto:`La subida lleva más de 30 minutos de atraso: la última arrancó hace ${duracion(ahora-u.inicio)}.`});
 else if(enCurso&&ahora-u.inicio>SIN_TERMINAR_MS)problemas.push({id:'no_termino',relanzar:true,texto:`La última subida empezó hace ${horas(ahora-u.inicio)} y no terminó.`});
 // 24/12/2026: el motor cuenta para el tope todos los intentos del día y acá se cuentan los confirmados, así que con 797 de 800 el
 // motor ya terminó. Avisaba igual, todos los días, y dejaba en pausa a Precio Ganador. Si la última corrida terminada es de hoy y cerró por
 // el tope, el día está completo. Con menos del 90 % confirmado sí se avisa: ahí hay muchos intentos que no llegaron a publicarse.
 const cerrada=corridas.find(c=>c.fin),diaCompleto=cerrada?.estado==='tope_diario_alcanzado'&&cerrada.inicio>=uyDayStart(uyDate(ahora))&&altasHoy>=tope*0.9;
 if(altasHoy<tope&&!diaCompleto){
  // A la medianoche el cupo arranca de nuevo: lo de ayer no cuenta como espera.
  const desde=Math.max(Number(ultimaAlta)||0,uyDayStart(uyDate(ahora))),lista=u?.estado==='lista_vieja';
  if(ahora-desde>(lista?SIN_ALTAS_LISTA_MS:SIN_ALTAS_MS))problemas.push({id:'sin_altas',relanzar:false,texto:`Hace ${horas(ahora-desde)} que no sube ningún libro y queda cupo (${altasHoy} de ${tope} hoy).${u?.estado?` Última corrida: ${u.estado}${u.motivo?` (${u.motivo})`:''}.`:''}${lista?' SBS no publica una lista nueva.':''}`});
 }
 return {estado:problemas.length?'con_problemas':'bien',problemas};
}
