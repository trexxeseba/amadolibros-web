import { nextInternalEmailAt } from '../../functions/_shared/internal-email-schedule.js';
// Avisos por mail del publicador de Vintage en la nube (los manda el workflow después de cada corrida).
//  - Cierre del día: la primera corrida después de la medianoche de Montevideo manda cuántas altas
//    hubo el día anterior y el total publicado. Una sola vez por día.
//  - Falla de verdad: un error que no se pasa solo. Uno por día como mucho. Lo pasajero queda "reprogramado" y no manda
//    mail; si la subida no arranca, no termina o no publica, avisa la vigilancia (vigilancia.mjs).
// Lo ya avisado queda en D1 (ml_vintage_cloud_alerts). Nunca manda claves ni tokens.
//
//   node scripts/vintage-cloud/aviso.mjs --reporte <reporte.json> --run-url <url> [--fallo]
import fs from 'node:fs/promises';
import {d1Client} from './d1.mjs';
import {formatoML} from '../lib/mail-ml.mjs';

// Regla de Seba: todo mail automático dice arriba de qué APP y PROYECTO salió y cuál es su COMETIDO,
// y abajo cómo desactivarlo o modificarlo. Una ficha por prefijo; el workflow puede pisarla con
// MAIL_APP, MAIL_PROYECTO, MAIL_COMETIDO y MAIL_DESACTIVAR (separadas por "|").
const APP='GitHub Actions de amadolibros-web';
const apagar=(nombre,archivo)=>[`Apagarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, "${nombre}", menú de los tres puntos, Disable workflow.`,`Cambiar horario o contenido: archivo .github/workflows/${archivo}.`];
export const FICHAS={
 'Vintage nube':{proyecto:'Publicador de Amado Vintage en la nube',cometido:'Avisar el cierre del día y cuando el publicador se tranca',desactivar:apagar('Vintage publicador (nube)','vintage-nube.yml')},
 'Vintage parte':{proyecto:'Parte diario de Amado Vintage (mail único)',cometido:'Resumir a las 07:00 las altas de Vintage por fuente, el estado de la publicación, los riesgos y los libros retenidos',desactivar:apagar('Vintage parte corto','vintage-parte.yml')},
 'Guardián':{proyecto:'Guardián de las publicaciones de Vintage',cometido:'Vigilar las publicaciones de Vintage y avisar si hay algo para mirar',desactivar:apagar('Guardián de las publicaciones de Vintage','guardian.yml')},
 'Competencia ML':{proyecto:'Competencia de catálogo en Mercado Libre',cometido:'Avisar cuando la foto de la competencia falla o trae novedades',desactivar:apagar('Competencia catálogo (foto semanal)','competencia-catalogo.yml')},
 'Stock de Jerez':{proyecto:'Control diario de stock de Agrícola Jerez',cometido:'Avisar qué libros se pausaron en Vintage porque Jerez ya no los tiene, cuáles volvieron y cuáles cambiaron de precio',desactivar:apagar('Vintage control de stock de Jerez','vintage-jerez-stock.yml')},
 'Librerías de España':{proyecto:'Stock de las librerías de España',cometido:'Avisar qué publicaciones no se pudieron pausar, qué libros encarecieron y si la web de una librería dejó de leerse bien',desactivar:apagar('Vintage stock de librerías','vintage-librerias-stock.yml')},
 'Amado Vintage':{proyecto:'Avisos puntuales',cometido:'Mandar un aviso pedido a mano',desactivar:apagar('Mandar un aviso por mail','avisar.yml')},
};
export function fichaMail(prefijo,env=process.env){
 const base=FICHAS[prefijo]??{proyecto:prefijo,cometido:`Aviso automático de ${prefijo}`,desactivar:['Apagarlo: en GitHub, repositorio amadolibros-web, pestaña Actions, abrir la automatización que manda este aviso, menú de los tres puntos, Disable workflow.']};
 return {app:env.MAIL_APP||APP,proyecto:env.MAIL_PROYECTO||base.proyecto,cometido:env.MAIL_COMETIDO||base.cometido,desactivar:env.MAIL_DESACTIVAR?String(env.MAIL_DESACTIVAR).split('|'):base.desactivar};
}
// Un texto que ya trae su propio encabezado (Limpieza de canales) no se envuelve dos veces.
export const yaTieneEncabezado=texto=>/^\**\s*APP:/i.test(String(texto??'').trimStart());

export const SELLER='2341378249';
export const THROTTLE_MS=24*3600000;
const UY_OFFSET_MS=3*3600000;
export const uyDate=ms=>new Date(ms-UY_OFFSET_MS).toISOString().slice(0,10);
export const uyDayStart=date=>Date.parse(date+'T03:00:00Z');

// Qué avisar con lo que pasó en esta corrida. Pura: sin red ni D1.
export function decide({report,failed,now=Date.now()}){
 const out=[];
 if(failed&&report?.error)out.push({id:'fallo',asunto:'el publicador falló',texto:`La corrida terminó con un error que no se pasa solo (${report.error}${report.fase?`, fase ${report.fase}`:''}). Hay que mirarlo: pasale este mail a Claude.`});
 // Cierre del día: entre las 00:00 y las 06:00 de Montevideo, el día anterior.
 const hourUy=new Date(now-UY_OFFSET_MS).getUTCHours();
 if(hourUy<6)out.push({id:'cierre-'+uyDate(now-86400000),daily:true,day:uyDate(now-86400000)});
 return out;
}

export async function sendMail({asunto,texto,html=null,prefijo='Vintage nube',fetcher=fetch,env=process.env,inmediato=false}){
 const apiKey=env.RESEND_API_KEY,to=String(env.VINTAGE_EMAIL_TO||env.PRECIO_GANADOR_EMAIL_TO||'').split(',').map(s=>s.trim()).filter(Boolean);
 if(!apiKey||!to.length)return 'sin_credenciales';
 // 22/12/2026 (Seba): una alarma o un fallo del publicador no puede esperar al lote de las 20:00; el 21/12 un freno de 7 horas se supo a la noche.
 inmediato=inmediato||/^(ALARMA|AVISO|URGENTE)\b/i.test(String(asunto??''))||/^(el publicador falló|la corrida no publicó nada)/i.test(String(asunto??''));
 const armado=yaTieneEncabezado(texto)?null:formatoML({...fichaMail(prefijo,env),texto,html});
 const cuerpo=armado?{text:armado.texto,html:armado.html}:{text:texto,...(html?{html}:{})};
 const res=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json'},signal:AbortSignal.timeout(30000),
  body:JSON.stringify({ ...(inmediato?{}:{scheduled_at: nextInternalEmailAt()}),from:env.REPORT_EMAIL_FROM||'Amado Libros <web@notificaciones.amadolibros.com>',to,subject:`${prefijo}: ${asunto}`,...cuerpo})}).catch(()=>null);
 return res?.ok?'enviado':'error';
}

export async function run({report,failed,runUrl,query,now=Date.now(),send=sendMail,env=process.env}){
 await query('CREATE TABLE IF NOT EXISTS ml_vintage_cloud_alerts (key TEXT PRIMARY KEY,at INTEGER NOT NULL)');
 const sent=[];
 for(const alert of decide({report,failed,now})){
  const last=(await query('SELECT at FROM ml_vintage_cloud_alerts WHERE key=?',[alert.id]))[0]?.at??0;
  if(alert.daily?last>0:now-last<THROTTLE_MS)continue;
  // 18/12/2026 (Seba): el cierre del día va dentro del parte de las 07:00 (con todas las fuentes), no en un mail aparte.
  if(alert.daily&&String(env.VINTAGE_CIERRE_MAIL??'').toLowerCase()==='off')continue;
  let asunto=alert.asunto,texto=alert.texto;
  if(alert.daily){
   const start=uyDayStart(alert.day),end=start+86400000;
   const day=(await query("SELECT COUNT(*) n FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND created_at>=? AND created_at<?",[SELLER,start,end]))[0]?.n??0;
   const total=(await query("SELECT COUNT(*) n FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published'",[SELLER]))[0]?.n??0;
   const [y,m,d]=alert.day.split('-');
   asunto=`${Number(day).toLocaleString('es-UY')} altas el ${d}/${m}`;
   texto=`Amado Vintage publicó ${Number(day).toLocaleString('es-UY')} libros nuevos el ${d}/${m}/${y}.\nTotal publicado por la campaña: ${Number(total+5).toLocaleString('es-UY')}.`;
  }
  const result=await send({asunto,texto:texto+(runUrl?`\n\nDetalle de la última corrida: ${runUrl}`:''),inmediato:!alert.daily});
  if(result==='enviado')await query('INSERT INTO ml_vintage_cloud_alerts(key,at) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at',[alert.id,now]);
  sent.push({id:alert.id,result});
 }
 return sent;
}

async function main(){
 const args=process.argv.slice(2),get=n=>args.includes(n)?args[args.indexOf(n)+1]:undefined;
 let report=null;try{report=JSON.parse(await fs.readFile(get('--reporte'),'utf8'));}catch{}
 const sent=await run({report,failed:args.includes('--fallo')||!report,runUrl:get('--run-url'),query:d1Client()});
 console.log(JSON.stringify({avisos:sent}));
}
if(process.argv[1]?.endsWith('aviso.mjs'))await main();
