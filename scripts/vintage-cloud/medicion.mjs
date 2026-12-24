import {isbnDeSku} from '../vintage-local/sku.mjs';
// Medición de la subida a Vintage (Seba, 23/12/2026): qué tarea hace cada consulta a Mercado Libre, cuáles se repiten y
// quién ordenó cada espera. Sólo cuenta: no cambia ningún pedido ni ninguna espera, y si algo falla acá, la corrida sigue.
// El reporte es público: van sólo conteos, tiempos y rutas sin números. Nunca ISBN, publicaciones, precios ni claves.
const REAL='mercado_libre',PROPIO='propio';
const nuevo=()=>({consultas:{},vistas:new Map(),pedidos:0,evitadas:{},rechazos:{},ultimos:[],pausas:{pedida_ms:0,puesta_ms:0},esperas:{},pausaHasta:0});
let m=nuevo(),fase='inicio';
const sinConfirmar=new Set();
const intentar=f=>{try{return f();}catch{return undefined;}};

export const reiniciar=()=>{m=nuevo();fase='inicio';sinConfirmar.clear();};
export const marcarFase=f=>{fase=f;};
export const marcarSinConfirmar=isbns=>intentar(()=>{sinConfirmar.clear();for(const i of isbns)sinConfirmar.add(String(i));});

// /items/MLU123?x=1 -> /items/#
export const ruta=url=>new URL(url).pathname.replace(/\/MLU-[A-Z0-9_]+/g,'/#').replace(/(MLU)?\d+/g,'#').slice(0,80);
export function tareaDe(url,metodo,enFase=fase){
 const u=new URL(url),r=ruta(url);
 if(enFase==='vigia_pi')return 'seguridad';
 if(enFase==='stock')return 'stock';
 if(enFase!=='motor')return 'otras';
 if(r==='/users/me')return 'conexion';
 const sku=u.searchParams.get('sku')??u.searchParams.get('seller_sku');
 if(sku)return sinConfirmar.has(isbnDeSku(sku))?'sin_confirmar':'publicar_buscar_duplicado';
 if(r==='/products/search')return 'publicar_buscar_ficha';
 if(r==='/products/#')return 'publicar_leer_ficha';
 if(r==='/products/#/items')return 'publicar_ofertas';
 // El motor manda sólo dos POST: la validación y el alta.
 if(metodo==='POST')return r.endsWith('/validate')?'publicar_validar':'publicar_crear';
 if(r==='/items/#')return metodo==='GET'?(u.searchParams.get('attributes')==='id,sale_terms'?'publicar_plazo_rival':'publicar_releer'):'publicar_corregir';
 if(r==='/items/bulk'||r.endsWith('/items/search'))return 'inventario';
 return 'publicar_preparar';
}
const fila=(url,metodo)=>{const k=`${tareaDe(url,metodo)} ${metodo} ${ruta(url)}`;return m.consultas[k]??={n:0,repetidas:0,rechazadas:0,negadas:0,fallas:0};};
// Una consulta que salió. Repetida = la misma lectura, con los mismos datos, ya hecha en esta corrida.
export const anotarConsulta=(url,options)=>intentar(()=>{
 const metodo=options?.method??'GET',f=fila(url,metodo);m.pedidos++;f.n++;
 if(metodo==='GET'){const v=m.vistas.get(String(url))??0;if(v)f.repetidas++;m.vistas.set(String(url),v+1);}
 return f;
});
// Una consulta que no salió porque la respuesta ya se tenía en esta corrida.
export const anotarEvitada=url=>intentar(()=>{const k=tareaDe(url,'GET');m.evitadas[k]=(m.evitadas[k]??0)+1;});
// Lo que contestó Mercado Libre. Del cuerpo de un rechazo se guarda sólo el código de error.
export const anotarRespuesta=async(f,res,url,pedida=0)=>{try{
 if(!f)return;
 if(res.status===403)f.negadas++;else if(res.status>=500)f.fallas++;
 if(res.status!==429)return;
 f.rechazadas++;m.pausas.pedida_ms+=pedida;
 let codigo=null;try{const c=await res.clone().json();codigo=[c?.error,c?.code,c?.message].find(x=>typeof x==='string'&&/^[a-z][a-z_. ]{2,60}$/i.test(x))??null;}catch{}
 rechazo(REAL,url,{pide_s:Math.round(pedida/1000),codigo,limites:[...res.headers.keys()].filter(k=>/ratelimit|rate-limit|retry-after/i.test(k)).slice(0,6)});
}catch{}};
// El pedido no tuvo respuesta (corte de red o tiempo agotado).
export const anotarFalla=f=>intentar(()=>{if(f)f.fallas++;});
const rechazo=(quien,url,mas={})=>{const r=ruta(url),k=`${quien} ${r}`;m.rechazos[k]=(m.rechazos[k]??0)+1;if(m.ultimos.length<80)m.ultimos.push({hora:new Date().toISOString().slice(11,19),quien,ruta:r,...mas});};
// Un 429 que fabricamos nosotros porque hay una pausa puesta: no llegó a Mercado Libre.
export const anotarRechazoPropio=(url,falta)=>intentar(()=>{rechazo(PROPIO,url,{falta_s:Math.ceil(falta/1000)});});
export const anotarPausa=(hasta,ahora=Date.now())=>intentar(()=>{const h=Number(hasta)||0;if(h>m.pausaHasta){m.pausas.puesta_ms+=Math.max(0,h-Math.max(ahora,m.pausaHasta));m.pausaHasta=h;}});
export const verPausa=hasta=>intentar(()=>{const h=Number(hasta)||0;if(h>m.pausaHasta)m.pausaHasta=h;});
const sumar=(k,ms)=>{const e=m.esperas[k]??={veces:0,ms:0};e.veces++;e.ms+=Math.round(ms);};
export const anotarEspera=(motivo,ms)=>intentar(()=>{if(ms>0)sumar(motivo,ms);});
// Espera del motor después de un rechazo: qué parte cubre la pausa común y qué parte agrega el motor por su cuenta.
export const anotarEsperaMotor=(ms,ahora=Date.now())=>intentar(()=>{
 if(!(ms>0))return;
 const comun=Math.min(ms,Math.max(0,m.pausaHasta-ahora));
 if(comun>0)sumar('pausa_comun',comun);if(ms-comun>0)sumar('agregada_por_el_motor',ms-comun);
});

export function resumen(){
 const seg=ms=>Math.round(ms/1000),tareas={},repetidas=Object.values(m.consultas).reduce((a,f)=>a+f.repetidas,0);
 for(const [k,f] of Object.entries(m.consultas)){const t=k.split(' ')[0],x=tareas[t]??={n:0,repetidas:0};x.n+=f.n;x.repetidas+=f.repetidas;}
 return {pedidos:m.pedidos,repetidas,evitadas:m.evitadas,tareas,detalle:m.consultas,rechazos:m.rechazos,ultimos_rechazos:m.ultimos,
  pausas:{pidio_mercado_libre_s:seg(m.pausas.pedida_ms),pusimos_nosotros_s:seg(m.pausas.puesta_ms)},
  esperas:Object.fromEntries(Object.entries(m.esperas).map(([k,e])=>[k,{veces:e.veces,segundos:seg(e.ms)}]))};
}
