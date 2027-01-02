// Vigilancia independiente de la subida de Vintage (.github/workflows/vintage-latido.yml, cada 15 minutos; Seba, 23/12/2026).
// Reemplaza al latido, que miraba un estado que en la nube queda siempre "pausado" y por eso nunca avisó.
//
// Mira lo que dejó la subida en D1 (corridas y recibos) y contesta tres preguntas: ¿arrancó?, ¿terminó?, ¿publicó?
//  - Si se atrasa 30 minutos o no terminó: frena Precio Ganador y avisa. La subida corre en el servidor y acá no se relanza nada: si
//    GitHub la lanzara, competiría con la del servidor.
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
import {evaluar,RELANZAR_CADA_MS,VIGIA_CALLADO_MS,AVISAR_CADA_MS,duracion} from './vigilancia-reglas.mjs';
// Las reglas puras (evaluar y los umbrales) viven en vigilancia-reglas.mjs; se siguen exportando desde acá.
export * from './vigilancia-reglas.mjs';

const H=3600000;

export async function vigilar({query,campaign,relanzar=null,enviar=sendMail,runUrl=null,ahora=Date.now()}){
 const s=cloudSettings(campaign);
 await esquema(query);
 await query('CREATE TABLE IF NOT EXISTS ml_vintage_cloud_alerts (key TEXT PRIMARY KEY,at INTEGER NOT NULL)');
 const corridas=await query(`SELECT id,inicio,fin,estado,motivo FROM ${CORRIDAS} ORDER BY inicio DESC LIMIT 5`);
 const [alta]=await query("SELECT MAX(updated_at) at FROM ml_vintage_pub_receipts WHERE seller_id='2341378249' AND state='published'");
 const [candado]=await query(`SELECT hasta FROM ${CANDADO} WHERE id=1`);
 const r=evaluar({corridas,viva:Number(candado?.hasta)>ahora,ultimaAlta:alta?.at,altasHoy:await altasDesde(query,uyDayStart(uyDate(ahora))),tope:s.tope_diario,freno:await brakeOn(query,{now:ahora}),publica:s.real&&s.robusto,ahora});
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
 const enServidor=(await estadoServidor(query).catch(()=>[])).find(e=>e.clave==='vigia'&&e.valor==='encendido');
 const leyo=enServidor?(await ultimaLectura(query,'servidor'))??Date.parse(enServidor.cuando):await ultimaLectura(query);
 if(leyo&&ahora-leyo>VIGIA_CALLADO_MS)await aviso('vigia_callado','AVISO: el vigía de denuncias no da señales',
  `La última lectura buena de denuncias de Amado Vintage${enServidor?' hecha por el servidor de Hetzner':''} fue hace ${duracion(ahora-leyo)}; tendría que ser cada 10 minutos. Mientras tanto una denuncia nueva puede pasar sin que se pause nada.`);
 // Denuncias que el vigía leyó y no terminó de atender: se le acabaron los intentos o dejó de correr.
 const colgadas=await sinAtender(query,ahora);
 if(colgadas.length)await aviso('denuncia_sin_atender',`ALARMA: ${colgadas.length} denuncia${colgadas.length>1?'s':''} de Vintage sin terminar de atender`,
  `El vigía leyó ${colgadas.length===1?'una denuncia':`${colgadas.length} denuncias`} y no pudo terminar de eliminar o pausar las publicaciones:\n${colgadas.slice(0,20).map(c=>`- ${c.item??c.id} (${c.intentos} intentos)`).join('\n')}\nEl publicador ya quedó frenado. Revisá esas publicaciones a mano en Mercado Libre.`);
 return {estado:problemas.length?'con_problemas':r.estado,problemas,hecho};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const campaign=JSON.parse(await fs.readFile(new URL('../vintage-local/campaign.json',import.meta.url),'utf8'));
 console.log(JSON.stringify(await vigilar({query:d1Client(),campaign,runUrl:process.env.RUN_URL??null})));
}
