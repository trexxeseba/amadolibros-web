// Lista "en riesgo" de Amado Vintage (13/12/2026, pedido de Seba): un libro digital, o que no se puede confirmar como papel,
// no se publica; queda anotado en D1 (tabla ml_vintage_en_riesgo) y Seba recibe un mail por cada uno.
//
// - Sólo entran los motivos de FORMATO (digital, ebook, archivos, acceso en línea, ficha sin formato físico confirmado).
//   Los demás motivos del filtro (marcas, editoriales, etc.) retienen el libro igual, pero no van a esta lista.
// - Un libro entra una sola vez (clave: ISBN o, si no hay, publicación o título). Si vuelve a ser retenido, sólo suma una vez más al contador.
// - Un mail por libro nuevo, hasta MAX_MAILS_CORRIDA por corrida; el resto queda anotado y sale en un solo mail resumen al final.
// - La lista no bloquea nada por sí misma: el filtro vuelve a retener el libro cada vez. Para habilitar uno hay que cambiar las listas
//   del repositorio privado.
// Nunca manda claves ni tokens. Un fallo del aviso o de D1 nunca frena ni libera una publicación.
import {sendMail} from './aviso.mjs';
import {ipRisk} from '../../worker-sync/ip-risk.js';

export const TABLA='ml_vintage_en_riesgo';
export const MAX_MAILS_CORRIDA=30;
const FORMATO=new Set(['misterio','digital','ebook','formato_archivo','descarga','acceso','interactivo','audio','digital_multilingue','formato_no_fisico','item_ilegible','ficha_formato_no_fisico','ficha_formato_ausente','ficha_formato_contradictorio','ficha_ilegible','ficha_no_libro']);
const grupo=motivo=>String(motivo??'').replace(/^(ip_risk_|ficha_pi_)/,'');
export const esEnRiesgo=motivo=>FORMATO.has(String(motivo??''))||FORMATO.has(grupo(motivo));

const PORQUE={
 misterio:'el título lleva la palabra misterio (Mercado Libre dio de baja libros así por artículos prohibidos; Seba pidió el aviso el 16/12/2026)',
 digital:'el título o la ficha habla de formato digital',ebook:'el título o la ficha habla de libro electrónico',formato_archivo:'el título o la ficha habla de un archivo, disco o PDF',
 descarga:'el título o la ficha habla de descarga o contenido en línea',acceso:'el título o la ficha habla de código, licencia o plataforma de acceso',interactivo:'el título o la ficha habla de material interactivo o aplicación',
 audio:'el título o la ficha habla de audiolibro',digital_multilingue:'el título o la ficha habla de formato digital',formato_no_fisico:'la publicación declara un formato que no es papel',
 ficha_formato_no_fisico:'la ficha de catálogo declara un formato que no es papel',ficha_formato_ausente:'la ficha de catálogo no confirma que sea papel (sin formato ni tapa)',
 ficha_formato_contradictorio:'el título del proveedor y la tapa de la ficha se contradicen (dura contra blanda)',ficha_ilegible:'no se pudo leer la ficha de catálogo',ficha_no_libro:'la ficha de catálogo no es de un libro',item_ilegible:'no se pudo leer la publicación creada'
};
export const porque=motivo=>PORQUE[grupo(motivo)]??PORQUE[motivo]??'no se pudo confirmar que sea papel';

const PIE=[
 'Cómo desactivarlo o modificarlo:',
 '- Apagar solo estos mails (la lista se sigue armando): variable EN_RIESGO_MAILS en "off" en los workflows vintage-nube y hermes-publicar.',
 '- Ver la lista completa: workflow "Vintage nube", acción listar_en_riesgo, o la tabla ml_vintage_en_riesgo en D1.',
 '- Habilitar un libro: cambiar las listas del filtro en el repositorio privado (filtro/listas-pi.json). La lista en sí no bloquea nada: el filtro lo retiene cada vez.'
].join('\n');
const CAB=['APP: AMADO VINTAGE (PUBLICADOR AUTOMÁTICO)','PROYECTO: FILTRO DE PROPIEDAD INTELECTUAL','COMETIDO: AVISAR CADA LIBRO DIGITAL O NO CONFIRMADO COMO PAPEL QUE NO SE PUBLICÓ'];
const esc=t=>String(t??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export function armarCorreo(cuerpo){
 const texto=[...CAB,'',cuerpo,'',PIE].join('\n');
 const html=`<div style="font-family:Arial,sans-serif;font-size:14px">${CAB.map(l=>`<p style="margin:0"><b>${esc(l)}</b></p>`).join('')}<br><pre style="font-family:Arial,sans-serif;white-space:pre-wrap">${esc(cuerpo)}</pre><hr><pre style="font-family:Arial,sans-serif;white-space:pre-wrap;color:#555">${esc(PIE)}</pre></div>`;
 return {texto,html};
}

async function schema(query){
 await query(`CREATE TABLE IF NOT EXISTS ${TABLA} (clave TEXT PRIMARY KEY,isbn TEXT,titulo TEXT,editorial TEXT,motivo TEXT NOT NULL,origen TEXT,item_id TEXT,catalog_id TEXT,veces INTEGER NOT NULL DEFAULT 1,creado_at INTEGER NOT NULL,ultima_at INTEGER NOT NULL,avisado_at INTEGER)`);
}
const claveDe=({isbn,itemId,title})=>String(isbn||itemId||String(title??'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().slice(0,80)||'sin_clave');
// Editorial bloqueada por sí sola (Oxford, Macmillan, Pearson, National Geographic Learning, etc.): se evalúa el filtro sólo con la editorial.
// Si lo que la frena es una señal de FORMATO (digital, ebook, acceso...) no cuenta: ese libro sí avisa.
export function editorialBloqueada(publisher){
 try{if(!publisher)return false;const r=ipRisk('',String(publisher));return !!r&&!esEnRiesgo(r);}catch{return false;}
}
const state={enviados:0};
export const reiniciarCorrida=()=>{state.enviados=0;};

// Anota el libro y, si es nuevo, manda su mail. Devuelve {registrado,nuevo,mail}. Nunca lanza.
export async function registrarEnRiesgo(query,{isbn=null,title=null,publisher=null,motivo,origen='',itemId=null,catalogId=null,estado=null},{send=sendMail,now=Date.now(),env=process.env,maxMails=MAX_MAILS_CORRIDA}={}){
 if(!esEnRiesgo(motivo))return {registrado:false};
 // 16/12/2026 (pedido de Seba): si la editorial está bloqueada el libro se retiene igual, pero no genera lista ni mail por título.
 if(editorialBloqueada(publisher))return {registrado:false,omitido:'editorial_bloqueada'};
 try{
  await schema(query);
  const clave=claveDe({isbn,itemId,title});
  const prev=(await query(`SELECT clave FROM ${TABLA} WHERE clave=?`,[clave]))[0];
  if(prev){await query(`UPDATE ${TABLA} SET veces=veces+1,ultima_at=? WHERE clave=?`,[now,clave]);return {registrado:true,nuevo:false,mail:'ya_avisado'};}
  await query(`INSERT OR IGNORE INTO ${TABLA}(clave,isbn,titulo,editorial,motivo,origen,item_id,catalog_id,creado_at,ultima_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,[clave,isbn,String(title??'').slice(0,200),String(publisher??'').slice(0,100),String(motivo),String(origen).slice(0,60),itemId,catalogId,now,now]);
  if(String(env.EN_RIESGO_MAILS??'').toLowerCase()==='off'||state.enviados>=maxMails)return {registrado:true,nuevo:true,mail:'pendiente_resumen'};
  state.enviados++;
  const cuerpo=[`No se publicó este libro: ${porque(motivo)}.`,'',`Título: ${title??'(sin título)'}`,`ISBN: ${isbn??'(sin ISBN)'}`,`Editorial: ${publisher??'(sin dato)'}`,`Motivo: ${motivo}`,`Detectado por: ${origen||'filtro de altas'}`,
   itemId?`Publicación: ${itemId} (${estado==='cerrada'?'se cerró apenas se creó':'quedó sin cerrar: revisala'})`:'Publicación: ninguna (se retuvo antes de crearla)'].join('\n');
  const {texto,html}=armarCorreo(cuerpo);
  const r=await send({asunto:`EN RIESGO: ${String(title??isbn??'libro').slice(0,70)}`,texto,html,prefijo:'Vintage filtro'});
  if(r==='enviado')await query(`UPDATE ${TABLA} SET avisado_at=? WHERE clave=?`,[now,clave]);
  return {registrado:true,nuevo:true,mail:r};
 }catch{return {registrado:false,error:'en_riesgo_fallo'};}
}

// Al final de la corrida: un solo mail con los libros nuevos que quedaron sin mail propio (tope por corrida o mail que falló).
export async function resumenEnRiesgo(query,{send=sendMail,now=Date.now(),env=process.env}={}){
 try{
  await schema(query);
  if(String(env.EN_RIESGO_MAILS??'').toLowerCase()==='off')return {enviado:false,motivo:'apagado'};
  const filas=await query(`SELECT clave,isbn,titulo,editorial,motivo FROM ${TABLA} WHERE avisado_at IS NULL ORDER BY creado_at LIMIT 200`);
  if(!filas.length)return {enviado:false,pendientes:0};
  const cuerpo=[`${filas.length} libro${filas.length>1?'s':''} más quedó${filas.length>1?'aron':''} en riesgo y no se publicó${filas.length>1?'ron':''} (no tuvieron mail propio por el tope de ${MAX_MAILS_CORRIDA} por corrida):`,'',
   ...filas.map(f=>`- ${f.titulo||'(sin título)'} | ISBN ${f.isbn??'sin dato'} | ${f.editorial||'sin editorial'} | ${f.motivo}`)].join('\n');
  const {texto,html}=armarCorreo(cuerpo);
  const r=await send({asunto:`EN RIESGO: ${filas.length} libros más`,texto,html,prefijo:'Vintage filtro'});
  if(r==='enviado')for(const f of filas)await query(`UPDATE ${TABLA} SET avisado_at=? WHERE clave=?`,[now,f.clave]);
  return {enviado:r==='enviado',pendientes:filas.length};
 }catch{return {enviado:false,error:'en_riesgo_resumen_fallo'};}
}

export async function listarEnRiesgo(query){await schema(query);return query(`SELECT isbn,titulo,editorial,motivo,origen,item_id,veces,creado_at FROM ${TABLA} ORDER BY creado_at DESC LIMIT 500`);}
