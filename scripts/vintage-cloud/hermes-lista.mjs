// La lista de lo publicado por Hermes (publicadas-vintage.json) en D1: una fila por entrada. APAGADA por defecto.
//
// HERMES_LISTA_D1 dice en qué etapa está:
//   off    (o sin poner) todo igual que siempre: la lista vive sólo en la rama hermes-datos de GitHub.
//   doble  Hermes escribe en los dos lados. Manda GitHub: si D1 falla, se avisa y la publicación sigue igual.
//   d1     manda D1: se publica con la lista leída de D1. Si no contesta, o viene vacía, incompleta, vieja o ilegible, NO se publica.
// Cualquier otro valor corta: un error de tipeo no puede elegir una etapa.
//
//   node scripts/vintage-cloud/hermes-lista.mjs comparar <lista.json> [historial.json]   sólo lee D1; dice si coinciden (y lo suma al historial)
//   node scripts/vintage-cloud/hermes-lista.mjs racha <historial.json>                   ¿hubo tres días seguidos iguales?
//   node scripts/vintage-cloud/hermes-lista.mjs subir <lista.json>                       pone D1 al día con la lista (la primera vez, la carga entera) y le devuelve a la lista lo que perdió
//   node scripts/vintage-cloud/hermes-lista.mjs traer <destino.json>                     lee la lista de D1; si no es confiable sale con error y no deja archivo
// En la salida van sólo conteos: ni libros ni publicaciones.
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {PUBLICADOS} from './publicados.mjs';

export const LISTA='hermes_lista',META='hermes_lista_meta';
const SELLER='2341378249',HORA=3600000,DIA=24*HORA;
// Sin que nadie la confirme en este tiempo se la da por vieja. Cada corrida de Hermes la confirma (son más de 50 por día).
export const MAX_HORAS=72;
// Altas que el registro compartido conoce y la lista no: hasta acá se agregan solas; más que esto es una lista vieja.
export const MAX_FALTANTES=20;
const problema=(code,detalle)=>Object.assign(new Error(code),{code,...(detalle?{detalle}:{})});

export function modoLista(env=process.env){
 const v=String(env.HERMES_LISTA_D1??'').trim().toLowerCase();
 if(v===''||v==='off')return 'off';
 if(v==='doble'||v==='d1')return v;
 throw problema('hermes_lista_modo_desconocido');
}
export async function esquema(query){
 await query(`CREATE TABLE IF NOT EXISTS ${LISTA} (clave TEXT PRIMARY KEY,datos TEXT NOT NULL,item_id TEXT,actualizado INTEGER NOT NULL)`);
 await query(`CREATE TABLE IF NOT EXISTS ${META} (id INTEGER PRIMARY KEY CHECK(id=1),filas INTEGER NOT NULL,publicadas INTEGER NOT NULL,visto INTEGER NOT NULL)`);
}
const esLista=d=>Boolean(d)&&typeof d==='object'&&!Array.isArray(d);
// Mismo contenido aunque los campos vengan en otro orden.
const canonico=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:1)):x);
export const isbnDeEntrada=(clave,v)=>{const s=String(v?.ean??String(clave).split(':').pop());return /^\d{13}$/.test(s)?s:null;};
const limpia=lista=>Object.entries(lista).filter(([k,v])=>k&&v&&typeof v==='object'&&!Array.isArray(v));

// Todas las filas, de a tandas para no pasar el tamaño de respuesta de la base.
export async function leerFilas(query,{tanda=4000}={}){
 const out=new Map();
 for(let desde='';;){
  const t=await query(`SELECT clave,datos FROM ${LISTA} WHERE clave>? ORDER BY clave LIMIT ?`,[desde,tanda]);
  for(const r of t){let d;try{d=JSON.parse(r.datos);}catch{throw problema('lista_d1_ilegible');}if(!esLista(d))throw problema('lista_d1_ilegible');out.set(String(r.clave),d);}
  if(t.length<tanda)return out;
  desde=String(t.at(-1).clave);
 }
}
// Guarda entradas. Nunca borra, y una entrada con publicación no la pisa otra que no la tenga: así no se pierde un alta.
export async function guardarFilas(query,pares,{ahora=Date.now(),paralelo=6}={}){
 const filas=pares.map(([clave,v])=>[String(clave),JSON.stringify(v),v.item_id?String(v.item_id):null,ahora]);
 const grupos=[];for(let i=0;i<filas.length;i+=25)grupos.push(filas.slice(i,i+25));// 25 filas x 4 columnas = 100 parámetros, el máximo de D1
 let n=0;
 await Promise.all(Array.from({length:Math.min(paralelo,grupos.length)},async()=>{for(;;){const g=grupos[n++];if(!g)return;
  await query(`INSERT INTO ${LISTA}(clave,datos,item_id,actualizado) VALUES ${g.map(()=>'(?,?,?,?)').join(',')} ON CONFLICT(clave) DO UPDATE SET datos=excluded.datos,item_id=excluded.item_id,actualizado=excluded.actualizado WHERE ${LISTA}.datos<>excluded.datos AND (${LISTA}.item_id IS NULL OR excluded.item_id IS NOT NULL)`,g.flat());
 }}));
 return filas.length;
}
// Cuántas filas tiene que haber la próxima vez. Nunca baja: la lista sólo crece, así que menos filas es una lista incompleta.
async function confirmar(query,ahora){
 await query(`INSERT INTO ${META}(id,filas,publicadas,visto) SELECT 1,COUNT(*),COUNT(item_id),? FROM ${LISTA} WHERE 1=1 ON CONFLICT(id) DO UPDATE SET filas=MAX(filas,excluded.filas),publicadas=MAX(publicadas,excluded.publicadas),visto=excluded.visto`,[ahora]);
}
export function diferencias(lista,d1){
 const gh=new Map(limpia(lista)),r={en_github:gh.size,en_d1:d1.size,publicadas_github:0,publicadas_d1:0,iguales:0,faltan_en_d1:0,sobran_en_d1:0,distintas:0,otra_publicacion:0};
 const subir=[];
 for(const [k,v] of gh){
  if(v.item_id)r.publicadas_github++;
  const o=d1.get(k);
  if(!o){r.faltan_en_d1++;subir.push([k,v]);continue;}
  if(canonico(o)===canonico(v))r.iguales++;
  else{r.distintas++;subir.push([k,v]);if((o.item_id??null)!==(v.item_id??null))r.otra_publicacion++;}
 }
 for(const [k,o] of d1){if(o.item_id)r.publicadas_d1++;if(!gh.has(k))r.sobran_en_d1++;}
 r.coinciden=gh.size>0&&r.faltan_en_d1+r.sobran_en_d1+r.distintas===0;
 return {resumen:r,subir};
}
// El comparador: sólo lectura. Cualquier otra cosa que no sea un SELECT la rechaza antes de salir.
export const soloLectura=query=>(sql,p)=>{if(!/^\s*SELECT\b/i.test(sql)||sql.includes(';'))throw problema('solo_lectura');return query(sql,p);};
export const comparar=async({query,lista})=>diferencias(lista,await leerFilas(soloLectura(query))).resumen;

// Pone D1 al día con la lista de GitHub. La primera vez es la carga entera. Se puede repetir y cortar: sube sólo lo que falta.
// Da por buena la carga recién después de releer D1 y ver que no falta nada.
// `rescatadas`: lo que Hermes anotó en D1 en los últimos tres días y la lista de GitHub perdió (una corrida que no llegó a guardar).
// Quien llama lo agrega a la lista de GitHub. Si el mismo libro está en las dos, vale siempre lo de GitHub.
export async function subir({query,lista,ahora=Date.now()}){
 if(!esLista(lista)||!limpia(lista).length)throw problema('lista_github_vacia');
 await esquema(query);
 const d1=await leerFilas(query),antes=diferencias(lista,d1);
 if(antes.subir.length){
  await guardarFilas(query,antes.subir,{ahora});
  const quedo=diferencias(lista,await leerFilas(query)).resumen;
  if(quedo.faltan_en_d1)throw problema('carga_incompleta',quedo);
 }
 await confirmar(query,ahora);
 const recientes=antes.resumen.sobran_en_d1?await query(`SELECT clave FROM ${LISTA} WHERE actualizado>=?`,[ahora-3*DIA]):[];
 const rescatadas=Object.fromEntries(recientes.map(r=>String(r.clave)).filter(k=>!Object.hasOwn(lista,k)&&d1.has(k)).map(k=>[k,d1.get(k)]));
 return {...antes.resumen,subidas:antes.subir.length,rescatadas};
}
// La lista de D1, sólo si es confiable. `contra`: otra copia de la lista (la de GitHub o la que quedó en la máquina); lo publicado
// que esté ahí y no en D1 se agrega. También lo que Hermes dio de alta según el registro compartido (vintage_publicados).
// Agregar siempre es seguro: un libro de más en la lista no se publica; uno de menos se puede repetir.
export async function traer({query,contra=null,ahora=Date.now(),maxHoras=MAX_HORAS,agregar=true}){
 const leer=async f=>{try{return await f();}catch(e){throw e.code?.startsWith?.('lista_d1_')?e:problema('lista_d1_sin_respuesta',e.code);}};
 const [meta]=await leer(()=>query(`SELECT filas,publicadas,visto FROM ${META} WHERE id=1`));
 if(!meta)throw problema('lista_d1_sin_carga');
 const d1=await leer(()=>leerFilas(query));
 if(!d1.size)throw problema('lista_d1_vacia');
 const publicadas=[...d1.values()].filter(v=>v.item_id).length;
 if(d1.size<Number(meta.filas)||publicadas<Number(meta.publicadas))throw problema('lista_d1_incompleta',{filas:d1.size,esperadas:Number(meta.filas),publicadas,publicadas_esperadas:Number(meta.publicadas)});
 const horas=(ahora-Number(meta.visto))/HORA;
 if(!(horas<=maxHoras))throw problema('lista_d1_vieja',{horas:Math.round(horas)});
 const nuevas=new Map();
 for(const [k,v] of esLista(contra)?limpia(contra):[])if(v.item_id&&!d1.get(k)?.item_id)nuevas.set(k,v);
 const conocidos=new Set();for(const [k,v] of [...d1,...nuevas]){const i=isbnDeEntrada(k,v);if(i)conocidos.add(i);}
 const altas=await leer(()=>query(`SELECT isbn,item_id,creado FROM ${PUBLICADOS} WHERE seller_id=? AND origen='hermes' AND estado='publicado' AND creado>=?`,[SELLER,ahora-7*DIA]));
 for(const a of altas)if(a.item_id&&!conocidos.has(String(a.isbn)))nuevas.set('arnoia:'+a.isbn,{item_id:String(a.item_id),ean:String(a.isbn),fecha:new Date(Number(a.creado)).toISOString().slice(0,10),ts:Number(a.creado),cuenta:'vintage',recuperada:true});
 if(nuevas.size>MAX_FALTANTES)throw problema('lista_d1_vieja',{altas_que_no_tiene:nuevas.size});
 for(const [k,v] of nuevas)d1.set(k,v);
 if(agregar){await leer(async()=>{if(nuevas.size)await guardarFilas(query,[...nuevas],{ahora});await confirmar(query,ahora);});}
 return {lista:Object.fromEntries(d1),agregadas:nuevas.size};
}
// Altas de Hermes de hoy que el registro compartido tiene y la lista no: las que quedaron en duda. Cuentan para el tope del día.
export async function altasSinAnotar({query,lista,inicio}){
 const vistas=new Set();for(const [k,v] of Object.entries(lista))if((v?.item_id&&Number(v.ts)>=inicio)||v?.cerrada||v?.sin_cerrar){const i=isbnDeEntrada(k,v);if(i)vistas.add(i);}
 return (await query(`SELECT isbn FROM ${PUBLICADOS} WHERE seller_id=? AND origen='hermes' AND dueno<>'carga-inicial' AND creado>=?`,[SELLER,inicio])).filter(r=>!vistas.has(String(r.isbn))).length;
}
// Un corte en el medio deja el archivo anterior o el nuevo, nunca uno por la mitad.
export async function escribirEntero(archivo,texto){
 const tmp=`${archivo}.${process.pid}.nuevo`;
 try{const f=await fs.open(tmp,'w');try{await f.writeFile(texto);await f.sync();}finally{await f.close();}await fs.rename(tmp,archivo);}
 catch(e){await fs.rm(tmp,{force:true});throw e;}
}

// ---- Tres días seguidos ----
const MIN_POR_DIA=12,GUARDAR=600;
const diaUy=t=>new Date(t-3*HORA).toISOString().slice(0,10);
export const sumarAlHistorial=(h,x)=>[...(Array.isArray(h)?h:[]),x].slice(-GUARDAR);
// Un día vale si tuvo al menos 12 comparaciones y TODAS dieron igual. El de hoy no cuenta hasta que termina. Una en la que D1 no
// contestó no suma ni resta: no dice nada de la lista.
export function racha(historial,ahora=Date.now()){
 const dias=[];
 for(let n=3;n>=1;n--){
  const dia=diaUy(ahora-n*DIA),c=(Array.isArray(historial)?historial:[]).filter(x=>diaUy(Number(x.cuando))===dia),leidas=c.filter(x=>typeof x.coinciden==='boolean');
  dias.push({dia,comparaciones:leidas.length,iguales:leidas.filter(x=>x.coinciden).length,sin_leer:c.length-leidas.length,vale:leidas.length>=MIN_POR_DIA&&leidas.every(x=>x.coinciden)});
 }
 return {dias,tres_dias_iguales:dias.every(d=>d.vale)};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const [,,orden,archivo,otro]=process.argv,leer=async f=>JSON.parse(await fs.readFile(f,'utf8'));
 const decir=x=>console.log(JSON.stringify({hermes_lista:{orden,...x}}));
 try{
  if(!archivo)throw problema('falta_archivo');
  if(orden==='comparar'){
   const cuando=Date.now(),lista=await leer(archivo);
   const r=await comparar({query:d1Client(),lista}).catch(e=>({error:e.code??'error'}));
   if(otro)await escribirEntero(otro,JSON.stringify(sumarAlHistorial(await leer(otro).catch(()=>[]),{cuando,...r})));
   decir(r);if(r.coinciden!==true)process.exitCode=1;
  }
  else if(orden==='racha'){const r=racha(await leer(archivo));decir(r);if(!r.tres_dias_iguales)process.exitCode=1;}
  else if(orden==='subir'){
   const lista=await leer(archivo),{rescatadas,...r}=await subir({query:d1Client(),lista}),n=Object.keys(rescatadas).length;
   if(n)await escribirEntero(archivo,JSON.stringify({...lista,...rescatadas},null,1));
   decir({...r,rescatadas:n});
  }
  else if(orden==='traer'){
   await fs.rm(archivo,{force:true});
   const r=await traer({query:d1Client(),agregar:false});
   await escribirEntero(archivo,JSON.stringify(r.lista,null,1));decir({entradas:Object.keys(r.lista).length,agregadas:r.agregadas});
  }
  else throw problema('orden_desconocida');
 }catch(e){decir({error:e.code??'error',...(e.detalle?{detalle:e.detalle}:{})});process.exitCode=1;}
}
