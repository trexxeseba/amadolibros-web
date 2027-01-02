// Vigilancia independiente de la subida de Vintage (.github/workflows/vintage-latido.yml, cada 15 minutos; Seba, 23/12/2026).
// Reemplaza al latido, que miraba un estado que en la nube queda siempre "pausado" y por eso nunca avisó.
//
// Mira lo que dejó la subida en D1 (corridas y recibos) y contesta tres preguntas: ¿arrancó?, ¿terminó?, ¿publicó?
//  - Si se atrasa 30 minutos o no terminó: frena Precio Ganador y avisa. La subida corre en el servidor y acá no se relanza nada: si
//    GitHub la lanzara, competiría con la del servidor.
//  - Si la subida está esperando el candado del servidor (hasta 45 minutos) no es atraso: se muestra y no se frena nada. Si se
//    rindió o quedó colgada esperando, sí: candado_espera_agotada y candado_espera_colgada.
//  - También avisa si lleva 4 horas sin altas con cupo libre. Un mail cada 12 horas por motivo.
//  - La pausa de Precio Ganador dura una hora y se renueva mientras siga el problema: cuando la subida anda, vence sola.
// No consulta a Mercado Libre, no publica y no libera frenos: del freno por infracciones ya avisa el vigía.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {sendMail,uyDate,uyDayStart} from './aviso.mjs';
import {brakeOn,ultimaLectura,sinAtender} from './vigia-pi.mjs';
import {leer as estadoServidor} from './servidor-estado.mjs';
import {cloudSettings} from './run.mjs';
import {CORRIDAS,CANDADO,altasDesde} from './corridas.mjs';
import {esquema,pausar} from '../../precio-ganador/src/turno.mjs';

const H=3600000;
// La subida sale cada hora. Medido del 12 al 23/12: entre un arranque y el siguiente nunca pasaron más de 82 minutos estando sana.
export const CADA_MS=H,ATRASO_MS=H/2,SIN_TERMINAR_MS=2*H,SIN_ALTAS_MS=4*H,SIN_ALTAS_LISTA_MS=14*H,RELANZAR_CADA_MS=2*H,VIGIA_CALLADO_MS=45*60000,AVISAR_CADA_MS=12*H;
// Lo que espera la subida el candado de la máquina (servidor/correr-sbs.sh, VINTAGE_ESPERA_CANDADO) y lo que puede tardar en anotarlo.
export const ESPERA_CANDADO_MS=45*60000,MARGEN_CANDADO_MS=5*60000;
const horas=ms=>`${Math.floor(ms/H)} horas`,duracion=ms=>ms<2*H?`${Math.round(ms/60000)} minutos`:horas(ms);

// Pura. corridas: de la más nueva a la más vieja, {inicio,fin,estado,motivo}. viva: la última todavía renueva su candado.
// candado: lo último que anotó el servidor sobre el candado de la máquina, {valor,cuando}. Vale mientras no haya arrancado una subida después.
export function evaluar({corridas=[],ultimaAlta=0,altasHoy=0,tope=0,freno=null,publica=true,viva=true,candado=null,ahora=Date.now()}){
 if(!publica)return {estado:'apagada',problemas:[]};
 if(freno)return {estado:'frenada',problemas:[]};
 const problemas=[],u=corridas[0],enCurso=u&&!u.fin&&viva;
 // 30/12/2026: la subida que espera su turno (otra corrida del servidor tiene el candado) no está caída: hasta que venza la espera
 // no se frena nada. Si se rindió, o quedó esperando más de lo que dura la espera, es un problema con nombre propio.
 const espera=!enCurso&&candado&&Number(candado.cuando)>(u?.inicio??0)?candado:null,hace=espera?ahora-Number(espera.cuando):0;
 // «arranco» se anota al tomar el candado local. Todavía faltan la lista de Hermes,
 // la clave y el inicio de la corrida en D1. El margen no se renueva en cada consulta.
 const iniciando=espera?.valor==='arranco'&&hace>=0&&hace<MARGEN_CANDADO_MS;
 let nota=null;
 if(espera?.valor==='espera_agotada')problemas.push({id:'candado_espera_agotada',relanzar:true,texto:`La subida esperó su turno ${duracion(ESPERA_CANDADO_MS)} porque otra corrida del servidor tenía el candado, y se fue sin publicar hace ${duracion(hace)}.`});
 else if(espera?.valor==='esperando'&&hace>ESPERA_CANDADO_MS+MARGEN_CANDADO_MS)problemas.push({id:'candado_espera_colgada',relanzar:true,texto:`La subida quedó esperando el candado del servidor hace ${duracion(hace)} y no arrancó ni avisó que dejaba de esperar.`});
 else if(espera?.valor==='esperando')nota=`La subida espera su turno hace ${duracion(hace)}: otra corrida del servidor tiene el candado.`;
 else if(iniciando)nota='SBS consiguió el candado y prepara la subida. Todavía no se registró el inicio en D1.';
 // La próxima sale una hora después de la anterior, o cuando ésta termine si duró más.
 else if(u&&!enCurso&&ahora-Math.max(u.inicio+CADA_MS,Number(u.fin)||0)>ATRASO_MS)problemas.push({id:'no_arranco',relanzar:true,texto:`La subida lleva más de 30 minutos de atraso: la última arrancó hace ${duracion(ahora-u.inicio)}.`});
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
 return {estado:problemas.length?'con_problemas':iniciando?'iniciando_subida':nota?'esperando_candado':'bien',problemas,...(nota?{nota}:{})};
}

export async function vigilar({query,campaign,relanzar=null,enviar=sendMail,runUrl=null,ahora}){
 const s=cloudSettings(campaign);
 await esquema(query);
 await query('CREATE TABLE IF NOT EXISTS ml_vintage_cloud_alerts (key TEXT PRIMARY KEY,at INTEGER NOT NULL)');
 const corridas=await query(`SELECT id,inicio,fin,estado,motivo FROM ${CORRIDAS} ORDER BY inicio DESC LIMIT 5`);
 const [alta]=await query("SELECT MAX(updated_at) at FROM ml_vintage_pub_receipts WHERE seller_id='2341378249' AND state='published'");
 const [candado]=await query(`SELECT hasta FROM ${CANDADO} WHERE id=1`);
 // Lo que anotó el servidor (servidor-estado.mjs). Si no se puede leer, se sigue sin eso: decide lo que digan las corridas.
 const servidor=await estadoServidor(query).catch(()=>[]),sc=servidor.find(e=>e.clave==='sbs_candado');
 // Una marca puede haber llegado durante las consultas. Tomar la hora después de leerla.
 ahora??=Date.now();
 const r=evaluar({corridas,candado:sc?{valor:sc.valor,cuando:Date.parse(sc.cuando)}:null,viva:Number(candado?.hasta)>ahora,ultimaAlta:alta?.at,altasHoy:await altasDesde(query,uyDayStart(uyDate(ahora))),tope:s.tope_diario,freno:await brakeOn(query,{now:ahora}),publica:s.real&&s.robusto,ahora});
 const cuando=async key=>Number((await query('SELECT at FROM ml_vintage_cloud_alerts WHERE key=?',[key]))[0]?.at??0);
 const anotar=key=>query('INSERT INTO ml_vintage_cloud_alerts(key,at) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at',[key,ahora]);
 const hecho=[];
 if(r.problemas.length){await pausar(query,ahora+H,r.problemas[0].id);hecho.push('precio_ganador_en_pausa');}
 for(const p of r.problemas){
  let relanzada='';
  if(p.relanzar&&!relanzar)relanzada=' Corre en el servidor de Hetzner: hay que mirarlo ahí.';
  else if(p.relanzar){
   const ultimo=await cuando('vigilancia-relanzar');
   relanzada=' Ya la relancé antes y no alcanzó.';
   if(ahora-ultimo>=RELANZAR_CADA_MS)try{
    if(await relanzar()==='ya_hay_una'){relanzada=' Hay una en la cola de GitHub que todavía no empezó.';hecho.push('ya_hay_una');}
    else{relanzada=ahora-ultimo<12*H?' La volví a relanzar.':' La relancé recién.';await anotar('vigilancia-relanzar');hecho.push('relanzada');}
   }catch{relanzada=' No pude relanzarla.';hecho.push('no_se_pudo_relanzar');}
  }
  if(ahora-await cuando('vigilancia-'+p.id)<AVISAR_CADA_MS)continue;
  const mail=await enviar({asunto:`AVISO: ${p.id==='sin_altas'?'la subida de SBS no está publicando':'la subida de SBS está atrasada'}`,texto:p.texto+relanzada+' Precio Ganador quedó en pausa hasta que se normalice.'+'\nSi llega otro mail igual, pasáselo a Claude.'+(runUrl?`\n\nDetalle: ${runUrl}`:''),prefijo:'Vintage nube',inmediato:true});
  if(mail==='enviado')await anotar('vigilancia-'+p.id);
  hecho.push(`${p.id}:${mail}`);
 }
 // Vigía de denuncias. Si no puede leer avisa él, pero si dejó de correr no avisa nadie: se mira desde acá. No frena ni toca nada.
 // Encendido en el servidor: cuenta sólo SU señal (la general también la actualizan GitHub y SBS y taparía la caída), y si nunca
 // llegó a leer se cuenta desde que se encendió. Sin encender en el servidor: la señal general.
 const problemas=r.problemas.map(p=>p.id);
 const aviso=async(id,asunto,texto)=>{
  problemas.push(id);
  if(ahora-await cuando('vigilancia-'+id)<AVISAR_CADA_MS)return;
  const mail=await enviar({asunto,texto:texto+'\nPasale este mail a Claude.'+(runUrl?`\n\nDetalle: ${runUrl}`:''),prefijo:'Vintage vigía',inmediato:true});
  if(mail==='enviado')await anotar('vigilancia-'+id);
  hecho.push(`${id}:${mail}`);
 };
 const enServidor=servidor.find(e=>e.clave==='vigia'&&e.valor==='encendido');
 const leyo=enServidor?(await ultimaLectura(query,'servidor'))??Date.parse(enServidor.cuando):await ultimaLectura(query);
 if(leyo&&ahora-leyo>VIGIA_CALLADO_MS)await aviso('vigia_callado','AVISO: el vigía de denuncias no da señales',
  `La última lectura buena de denuncias de Amado Vintage${enServidor?' hecha por el servidor de Hetzner':''} fue hace ${duracion(ahora-leyo)}; tendría que ser cada 10 minutos. Mientras tanto una denuncia nueva puede pasar sin que se pause nada.`);
 // Denuncias que el vigía leyó y no terminó de atender: se le acabaron los intentos o dejó de correr.
 const colgadas=await sinAtender(query,ahora);
 if(colgadas.length)await aviso('denuncia_sin_atender',`ALARMA: ${colgadas.length} denuncia${colgadas.length>1?'s':''} de Vintage sin terminar de atender`,
  `El vigía leyó ${colgadas.length===1?'una denuncia':`${colgadas.length} denuncias`} y no pudo terminar de eliminar o pausar las publicaciones:\n${colgadas.slice(0,20).map(c=>`- ${c.item??c.id} (${c.intentos} intentos)`).join('\n')}\nEl publicador ya quedó frenado. Revisá esas publicaciones a mano en Mercado Libre.`);
 return {estado:problemas.length?'con_problemas':r.estado,problemas,hecho,...(r.nota?{nota:r.nota}:{})};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const campaign=JSON.parse(await fs.readFile(new URL('../vintage-local/campaign.json',import.meta.url),'utf8'));
 console.log(JSON.stringify(await vigilar({query:d1Client(),campaign,runUrl:process.env.RUN_URL??null})));
}
