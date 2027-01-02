// Supervisor externo de la operación de Amado Vintage (2341378249), en Cloudflare Workers con cron cada 15 minutos.
// Existe porque la alarma no puede vivir sólo donde vive lo que vigila: el latido corre en GitHub Actions y la operación
// en el servidor de Hetzner. Si cualquiera de los dos se cae, este Worker sigue mirando desde Cloudflare.
//
// PRIMERA VERSIÓN: SÓLO MIRA Y AVISA. No pausa Precio Ganador, no relanza nada, no llama a Mercado Libre ni a GitHub.
// De D1 lee las tablas de la operación y escribe únicamente en la suya (supervisor_externo): la usa para no repetir avisos
// y para dejar su propia señal de vida.
//
// Por defecto queda en "registrar": anota lo que hubiera avisado y no manda ningún mail. Los manda recién con la
// variable SUPERVISOR_MODO = "avisar" (la pone deploy-worker-supervisor.yml al publicarlo con ese modo). El destinatario sale del secreto SUPERVISOR_EMAIL_TO: no está escrito en el código.
import {evaluar,duracion,VIGIA_CALLADO_MS,AVISAR_CADA_MS} from '../scripts/vintage-cloud/vigilancia-reglas.mjs';
import {sendMail} from '../scripts/vintage-cloud/aviso.mjs';

const MIN=60000,H=60*MIN;
export const TABLA='supervisor_externo';
// El servidor anota una medida cada 5 minutos (vintage-medidas.timer): media hora callado son seis medidas perdidas.
export const SERVIDOR_CALLADO_MS=30*MIN;
// Sin D1 no hay dónde anotar lo ya avisado: se avisa en la primera vuelta de cada bloque de 3 horas, sin guardar nada.
export const SIN_BASE_CADA_MS=3*H,CADA_VUELTA_MS=15*MIN;
// Nombres y umbrales de tablas ajenas. Van escritos acá para no arrastrar al Worker los módulos que las definen
// (traen clientes de Mercado Libre y lectura de archivos); functions/__tests__/supervisor-externo.test.js comprueba que coinciden.
export const AJENAS={medidas:'servidor_medidas',estado:'servidor_estado',corridas:'vintage_corridas',candado:'vintage_candado',flags:'ml_vintage_cloud_flags',avisosLatido:'ml_vintage_cloud_alerts'};
export const FRENO='freno_pi',AVISO_LECTURA='aviso_lectura',VIGIA_OK='vigia_ok',LECTURA_FRENA_MS=2*H;
// Estos tres también los avisa el latido de GitHub, con la clave "vigilancia-<id>" en su tabla.
const COMPARTIDOS=new Set(['no_arranco','no_termino','vigia_callado']);

const ASUNTOS={
 servidor_callado:'AVISO: el servidor de Hetzner no da señales',
 no_arranco:'AVISO: la subida de SBS está atrasada',
 no_termino:'AVISO: la subida de SBS está atrasada',
 vigia_callado:'AVISO: el vigía de denuncias no da señales',
 sin_base:'AVISO: el supervisor no puede leer la base de datos',
};

// Pura: con lo leído de D1 dice qué está mal. No decide si se avisa.
export function detectar({medida=null,estados=[],corridas=[],candadoHasta=0,flags={},subida='si',ahora}){
 const problemas=[],notas=[],clave=k=>estados.find(e=>e.clave===k);
 // 1. El servidor dejó de dar señales: ni medidas, ni estados, ni lecturas de su vigía.
 const ultima=Math.max(Number(medida)||0,...estados.map(e=>Number(e.cuando)||0),Number(flags[`${VIGIA_OK}_servidor`]?.at)||0);
 if(!ultima)notas.push('servidor_sin_referencia');
 else if(ahora-ultima>SERVIDOR_CALLADO_MS)problemas.push({id:'servidor_callado',texto:`El servidor de Hetzner no anota nada en la base desde hace ${duracion(ahora-ultima)}; tendría que dejar una medida cada 5 minutos. Puede estar caído, sin red o sin poder escribir en Cloudflare. Mientras tanto la subida de SBS y el vigía de denuncias pueden no estar corriendo.`});
 // 2. La subida de SBS no arranca o no termina: las mismas reglas del latido. Con tope 0 no opina sobre las altas.
 const freno=flags[FRENO]||(flags[AVISO_LECTURA]&&ahora-Number(flags[AVISO_LECTURA].at)>=LECTURA_FRENA_MS)?{tipo:'freno'}:null;
 const publica=subida!=='no'&&clave('sbs')?.valor!=='apagado';
 const r=evaluar({corridas,viva:Number(candadoHasta)>ahora,freno,publica,tope:0,ahora});
 if(r.estado!=='bien')notas.push('subida_'+r.estado);
 for(const p of r.problemas)if(COMPARTIDOS.has(p.id))problemas.push({id:p.id,texto:p.texto+' Corre en el servidor de Hetzner: hay que mirarlo ahí.'});
 // 3. El vigía de denuncias callado: igual que el latido. Encendido en el servidor cuenta sólo su propia señal.
 const enServidor=clave('vigia')?.valor==='encendido'?clave('vigia'):null;
 const leyo=enServidor?Number(flags[`${VIGIA_OK}_servidor`]?.at)||Number(enServidor.cuando):Number(flags[VIGIA_OK]?.at)||0;
 if(leyo&&ahora-leyo>VIGIA_CALLADO_MS)problemas.push({id:'vigia_callado',texto:`La última lectura buena de denuncias de Amado Vintage${enServidor?' hecha por el servidor de Hetzner':''} fue hace ${duracion(ahora-leyo)}; tendría que ser cada 10 minutos. Mientras tanto una denuncia nueva puede pasar sin que se pause nada.`});
 return {problemas,notas};
}

// Sólo SELECT sobre las tablas de la operación. Una tabla que todavía no existe se lee como vacía.
async function leer(q,ahora){
 const opcional=async(sql,params=[])=>{try{return await q(sql,params);}catch(e){if(/no such table/i.test(String(e?.message)))return [];throw e;}};
 const [m]=await opcional(`SELECT MAX(cuando) cuando FROM ${AJENAS.medidas}`);
 const estados=await opcional(`SELECT clave,valor,cuando FROM ${AJENAS.estado}`);
 const corridas=await opcional(`SELECT id,inicio,fin,estado,motivo FROM ${AJENAS.corridas} ORDER BY inicio DESC LIMIT 5`);
 const [candado]=await opcional(`SELECT hasta FROM ${AJENAS.candado} WHERE id=1`);
 const flags=Object.fromEntries((await opcional(`SELECT key,at FROM ${AJENAS.flags} WHERE key IN (?,?,?,?)`,[FRENO,AVISO_LECTURA,VIGIA_OK,`${VIGIA_OK}_servidor`])).map(f=>[f.key,{at:f.at}]));
 const latido=Object.fromEntries((await opcional(`SELECT key,at FROM ${AJENAS.avisosLatido} WHERE key LIKE 'vigilancia-%' AND at>?`,[ahora-AVISAR_CADA_MS])).map(f=>[f.key,Number(f.at)]));
 return {medida:m?.cuando??null,estados,corridas,candadoHasta:candado?.hasta??0,flags,latido};
}

function carta(env,fetcher){
 return ({asunto,texto})=>sendMail({asunto,texto,prefijo:'Supervisor externo',inmediato:true,fetcher,env:{
  RESEND_API_KEY:env.RESEND_API_KEY,VINTAGE_EMAIL_TO:env.SUPERVISOR_EMAIL_TO,REPORT_EMAIL_FROM:env.REPORT_EMAIL_FROM,
  MAIL_APP:'Cloudflare Workers (amado-supervisor)',MAIL_PROYECTO:'Supervisor externo de Amado Vintage',
  MAIL_COMETIDO:'Avisar desde afuera de GitHub y de Hetzner si el servidor, la subida de SBS o el vigía de denuncias dejan de dar señales',
  MAIL_DESACTIVAR:'Apagar los mails: en GitHub, repositorio amadolibros-web, pestaña Actions, "Publicar supervisor externo", Run workflow con modo registrar. Si GitHub no anda: en Cloudflare, Workers, amado-supervisor, Settings, variable SUPERVISOR_MODO = registrar.|Código y umbrales: carpeta worker-supervisor/ del repositorio amadolibros-web.',
 }});
}
const armar=(pendientes)=>({
 asunto:ASUNTOS[pendientes[0].id]+(pendientes.length>1?` (y ${pendientes.length-1} más)`:''),
 texto:pendientes.map(p=>p.texto).join('\n\n')+'\n\nEste aviso sale de Cloudflare, no de GitHub ni del servidor. No frenó ni relanzó nada.\nPasale este mail a Claude.',
});

export async function ejecutar({db,env={},enviar=null,fetcher=(...a)=>fetch(...a),ahora=Date.now()}){
 const avisar=env.SUPERVISOR_MODO==='avisar',mandar=enviar??carta(env,fetcher);
 const q=async(sql,params=[])=>(await db.prepare(sql).bind(...params).all()).results;
 let lectura,propios;
 try{
  await q(`CREATE TABLE IF NOT EXISTS ${TABLA} (clave TEXT PRIMARY KEY,at INTEGER NOT NULL,detalle TEXT)`);
  lectura=await leer(q,ahora);
  propios=Object.fromEntries((await q(`SELECT clave,at FROM ${TABLA} WHERE at>?`,[ahora-AVISAR_CADA_MS])).map(f=>[f.clave,Number(f.at)]));
 }catch(error){
  // D1 no contesta: no se puede mirar nada ni anotar lo avisado.
  const toca=Math.floor(ahora/SIN_BASE_CADA_MS)!==Math.floor((ahora-CADA_VUELTA_MS)/SIN_BASE_CADA_MS);
  let hecho='sin_base:espera';
  if(toca)hecho='sin_base:'+(avisar?await mandar(armar([{id:'sin_base',texto:'El supervisor externo no pudo leer la base de datos de Cloudflare (D1). Sin esa base no se sabe si el servidor, la subida de SBS y el vigía están andando, y el latido de GitHub tampoco puede saberlo.'}])).catch(()=>'error'):'solo_registro');
  return {modo:avisar?'avisar':'registrar',estado:'sin_base',problemas:['sin_base'],notas:[],hecho:[hecho]};
 }
 const {problemas,notas}=detectar({...lectura,subida:env.SUPERVISOR_SUBIDA,ahora});
 const anotar=(clave,detalle=null)=>q(`INSERT INTO ${TABLA}(clave,at,detalle) VALUES(?,?,?) ON CONFLICT(clave) DO UPDATE SET at=excluded.at,detalle=excluded.detalle`,[clave,ahora,detalle]);
 const hecho=[],pendientes=[];
 for(const p of problemas){
  // Una vez por ventana de 12 horas y por motivo. Si el latido de GitHub ya lo avisó en esa ventana, tampoco se repite.
  if(propios['aviso-'+p.id])hecho.push(`${p.id}:ya_avisado`);
  else if(COMPARTIDOS.has(p.id)&&lectura.latido['vigilancia-'+p.id])hecho.push(`${p.id}:ya_aviso_github`);
  else if(!avisar){hecho.push(`${p.id}:solo_registro`);if(!propios['registro-'+p.id])await anotar('registro-'+p.id,p.texto);}
  else pendientes.push(p);
 }
 if(pendientes.length){
  const mail=await mandar(armar(pendientes)).catch(()=>'error');
  for(const p of pendientes){hecho.push(`${p.id}:${mail}`);if(mail==='enviado')await anotar('aviso-'+p.id,p.texto);}
 }
 const out={modo:avisar?'avisar':'registrar',estado:problemas.length?'con_problemas':'bien',problemas:problemas.map(p=>p.id),notas,hecho};
 // Señal de vida del propio supervisor: desde el servidor o desde GitHub se puede ver si dejó de correr.
 await anotar('latido',JSON.stringify(out));
 return out;
}
