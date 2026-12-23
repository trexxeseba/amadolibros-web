// Vigilancia independiente de la subida de Vintage (.github/workflows/vintage-latido.yml, cada 15 minutos; Seba, 23/12/2026).
// Reemplaza al latido, que miraba un estado que en la nube queda siempre "pausado" y por eso nunca avisó.
//
// Mira lo que dejó la subida en D1 (corridas y recibos) y contesta tres preguntas: ¿arrancó?, ¿terminó?, ¿publicó?
//  - Si no arrancó o no terminó, la vuelve a lanzar sola (como mucho una vez cada 2 horas).
//  - Manda un mail sólo si relanzarla no alcanzó o si lleva 4 horas sin altas con cupo libre. Uno cada 12 horas por motivo.
// No consulta a Mercado Libre, no publica y no libera frenos: del freno por infracciones ya avisa el vigía.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {sendMail,uyDate,uyDayStart} from './aviso.mjs';
import {brakeOn} from './vigia-pi.mjs';
import {cloudSettings} from './run.mjs';
import {CORRIDAS,esquema,altasDesde} from './corridas.mjs';

const H=3600000;
export const SIN_ARRANCAR_MS=3.5*H,SIN_TERMINAR_MS=2*H,SIN_ALTAS_MS=4*H,SIN_ALTAS_LISTA_MS=14*H,RELANZAR_CADA_MS=2*H,AVISAR_CADA_MS=12*H;
const horas=ms=>`${Math.floor(ms/H)} horas`;

// Pura. corridas: de la más nueva a la más vieja, {inicio,fin,estado,motivo}.
export function evaluar({corridas=[],ultimaAlta=0,altasHoy=0,tope=0,freno=null,publica=true,ahora=Date.now()}){
 if(!publica)return {estado:'apagada',problemas:[]};
 if(freno)return {estado:'frenada',problemas:[]};
 const problemas=[],u=corridas[0];
 if(u&&ahora-u.inicio>SIN_ARRANCAR_MS)problemas.push({id:'no_arranco',relanzar:true,texto:`La subida no arranca desde hace ${horas(ahora-u.inicio)}.`});
 else if(u&&!u.fin&&ahora-u.inicio>SIN_TERMINAR_MS)problemas.push({id:'no_termino',relanzar:true,texto:`La última subida empezó hace ${horas(ahora-u.inicio)} y no terminó.`});
 if(altasHoy<tope){
  // A la medianoche el cupo arranca de nuevo: lo de ayer no cuenta como espera.
  const desde=Math.max(Number(ultimaAlta)||0,uyDayStart(uyDate(ahora))),lista=u?.estado==='lista_vieja';
  if(ahora-desde>(lista?SIN_ALTAS_LISTA_MS:SIN_ALTAS_MS))problemas.push({id:'sin_altas',relanzar:false,texto:`Hace ${horas(ahora-desde)} que no sube ningún libro y queda cupo (${altasHoy} de ${tope} hoy).${u?.estado?` Última corrida: ${u.estado}${u.motivo?` (${u.motivo})`:''}.`:''}${lista?' SBS no publica una lista nueva.':''}`});
 }
 return {estado:problemas.length?'con_problemas':'bien',problemas};
}

export async function vigilar({query,campaign,relanzar,enviar=sendMail,runUrl=null,ahora=Date.now()}){
 const s=cloudSettings(campaign);
 await esquema(query);
 await query('CREATE TABLE IF NOT EXISTS ml_vintage_cloud_alerts (key TEXT PRIMARY KEY,at INTEGER NOT NULL)');
 const corridas=await query(`SELECT id,inicio,fin,estado,motivo FROM ${CORRIDAS} ORDER BY inicio DESC LIMIT 5`);
 const [alta]=await query("SELECT MAX(updated_at) at FROM ml_vintage_pub_receipts WHERE seller_id='2341378249' AND state='published'");
 const r=evaluar({corridas,ultimaAlta:alta?.at,altasHoy:await altasDesde(query,uyDayStart(uyDate(ahora))),tope:s.tope_diario,freno:await brakeOn(query,{now:ahora}),publica:s.real&&s.robusto,ahora});
 const cuando=async key=>Number((await query('SELECT at FROM ml_vintage_cloud_alerts WHERE key=?',[key]))[0]?.at??0);
 const anotar=key=>query('INSERT INTO ml_vintage_cloud_alerts(key,at) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET at=excluded.at',[key,ahora]);
 const hecho=[];
 for(const p of r.problemas){
  if(p.relanzar){
   const ultimo=await cuando('vigilancia-relanzar');
   if(ahora-ultimo<RELANZAR_CADA_MS)continue;
   const antes=ahora-ultimo<12*H;
   try{const x=await relanzar();if(x==='ya_hay_una')continue;await anotar('vigilancia-relanzar');hecho.push('relanzada');if(!antes)continue;}
   catch{hecho.push('no_se_pudo_relanzar');}
  }
  if(ahora-await cuando('vigilancia-'+p.id)<AVISAR_CADA_MS)continue;
  const mail=await enviar({asunto:`AVISO: ${p.id==='sin_altas'?'la subida de SBS no está publicando':'la subida de SBS no arranca sola'}`,texto:p.texto+(p.relanzar?' Ya intenté relanzarla sola y no alcanzó.':'')+'\nHay que mirarlo: pasale este mail a Claude.'+(runUrl?`\n\nDetalle: ${runUrl}`:''),prefijo:'Vintage nube',inmediato:true});
  if(mail==='enviado')await anotar('vigilancia-'+p.id);
  hecho.push(`${p.id}:${mail}`);
 }
 return {estado:r.estado,problemas:r.problemas.map(p=>p.id),hecho};
}

// Lanza la subida igual que la hora programada. Si ya hay una en curso o en espera, no lanza otra.
export async function relanzarEnGithub({repo=process.env.GITHUB_REPOSITORY,token=process.env.GITHUB_TOKEN,fetcher=fetch}={}){
 const base=`https://api.github.com/repos/${repo}/actions/workflows/vintage-nube.yml`,headers={Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json'};
 for(const status of ['in_progress','queued']){
  const r=await fetcher(`${base}/runs?status=${status}&per_page=1`,{headers,signal:AbortSignal.timeout(20000)});
  if(!r.ok)throw new Error(`github_http_${r.status}`);
  if((await r.json()).total_count>0)return 'ya_hay_una';
 }
 const r=await fetcher(`${base}/dispatches`,{method:'POST',headers,body:JSON.stringify({ref:'main',inputs:{accion:'auto'}}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw new Error(`github_http_${r.status}`);
 return 'lanzada';
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const campaign=JSON.parse(await fs.readFile(new URL('../vintage-local/campaign.json',import.meta.url),'utf8'));
 console.log(JSON.stringify(await vigilar({query:d1Client(),campaign,relanzar:relanzarEnGithub,runUrl:process.env.RUN_URL??null})));
}
