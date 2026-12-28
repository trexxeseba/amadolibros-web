// SBS directo a amadolibros.com, sin pasar por Mercado Libre (Seba, 26/12/2026: "subir de a 1500"). medir() cuenta; cargar() arma la tabla
// que lee functions/_shared/libros-directos.js: al día lo que ya está y hasta CUPO_DIARIO libros nuevos. Sin --real no guarda nada.
// Precio: el que tendría en Vintage (quoteMercadoLibre con la política vigente, sin rival) más 20 %, igual que web.mjs.
// Lee D1 y la ficha pública de la tienda de SBS. No usa Mercado Libre y no imprime costos.
import '../lib/ip-risk-auto.mjs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {presentAuthorName} from '../../shared/book-title-presentation.js';
import {hasSupplierStock,quoteMercadoLibre,normalizeSupplierRow} from '../../worker-sync/publication-policy.js';
import {vintageCompetitivePolicy} from '../../worker-sync/vintage-pricing.js';
import {supplierBookMetadata} from '../../worker-sync/publication-book-metadata.js';
import {bookIsbn} from '../../worker-sync/isbn.js';
import {riesgoVintage} from '../../worker-sync/ip-risk.js';
import {ipRiskListsLoaded} from '../../worker-sync/ip-risk-lists.js';
import {isGenericAuthor} from '../../functions/_shared/generic-author.js';
import {TABLA_WEB} from '../../functions/_shared/vintage-web.js';
import {ESQUEMA_DIRECTOS,TABLA_DIRECTOS,claveAutor,textoBusca} from '../../functions/_shared/libros-directos.js';
import {d1Client} from './d1.mjs';
import {SELLER,blockedIsbns} from './vigia-pi.mjs';
import {categoriasDe,isbnsDeLaWeb,precioWeb} from './web.mjs';

export const MAX_DIAS_LISTA=3,SINOPSIS_MIN=200;
const problema=code=>Object.assign(new Error(code),{code});
const sumar=(o,k)=>{o[k]=(o[k]??0)+1;};

// Motivo por el que un renglón de SBS no va directo a la web, o null si va.
export function motivoNo(fila,{enWeb,bloqueados,frenados}){
 const isbn=bookIsbn(fila.isbn);
 if(!isbn)return 'sin_isbn_de_libro';
 if(enWeb.has(isbn))return 'ya_en_la_web';
 if(bloqueados.has(isbn))return 'bloqueado';
 if(frenados.has(isbn))return 'frenado_por_el_filtro';
 if(!hasSupplierStock(fila.stock))return 'sin_stock';
 if(!fila.author||isGenericAuthor(fila.author))return 'sin_autor';
 if(riesgoVintage(fila.title,fila.publisher))return 'filtro';
 return null;
}
export function precioDirecto(fila,politica){
 try{const p=quoteMercadoLibre(fila,politica).price;return Number.isFinite(p)&&p>0?precioWeb(p):null;}catch{return null;}
}
export async function listaSbs(query,ahora){
 for(const f of await query('SELECT id,source_date,expected_rows FROM sbs_supplier_feeds ORDER BY source_date DESC LIMIT 5')){
  const [c]=await query('SELECT COUNT(*) n FROM sbs_supplier_stock WHERE feed_id=?',[f.id]);
  if(Number(c?.n)<Math.max(1000,Number(f.expected_rows||0)*0.9))continue;
  const dias=(ahora-Date.parse(f.source_date))/86400000;
  if(!(dias<=MAX_DIAS_LISTA))break;
  const filas=[];
  for(let desde='';;){const t=await query('SELECT isbn,data_json FROM sbs_supplier_stock WHERE feed_id=? AND isbn>? ORDER BY isbn LIMIT 5000',[f.id,desde]);for(const r of t)filas.push(JSON.parse(r.data_json));if(t.length<5000)break;desde=t.at(-1).isbn;}
  return {filas,fecha:f.source_date,id:f.id};
 }
 throw problema('sin_lista_sbs_vigente'); // una lista vieja o incompleta no sirve para poner precio
}
async function columna(query,sql,p=[]){return new Set((await query(sql,p)).map(r=>String(r.isbn)));}

const FRENADOS="SELECT isbn FROM vintage_cola WHERE estado='apartado' AND motivo LIKE 'ip\\_risk\\_%' ESCAPE '\\'";
async function preparar(query,ahora){
 const [run]=await query('SELECT policy_json FROM ml_vintage_pub_runs WHERE seller_id=? ORDER BY updated_at DESC LIMIT 1',[String(SELLER)]);
 if(!run)throw problema('sin_politica');
 return {politica:vintageCompetitivePolicy(JSON.parse(run.policy_json)),lista:await listaSbs(query,ahora),bloqueados:await blockedIsbns(query),frenados:await columna(query,FRENADOS)};
}

export async function medir({query=d1Client(),ahora=Date.now(),muestra=300,enLaWeb=isbnsDeLaWeb,ficha=supplierBookMetadata,filtroListo=ipRiskListsLoaded,pausa=500,log=console.log}={}){
 if(!filtroListo())throw problema('listas_pi_no_cargadas');
 const {politica,lista:{filas,fecha},bloqueados,frenados}=await preparar(query,ahora);
 const enWeb=new Set([...await enLaWeb(),...await columna(query,`SELECT isbn FROM ${TABLA_WEB}`)]);
 const ctx={enWeb,bloqueados,frenados};
 const conSinopsis=await columna(query,'SELECT DISTINCT isbn FROM librerias_libros WHERE isbn IS NOT NULL AND length(sinopsis)>=?',[SINOPSIS_MIN]);
 const conTapa=await columna(query,"SELECT DISTINCT isbn FROM librerias_libros WHERE isbn IS NOT NULL AND tapa LIKE 'https://%'");
 const res={web_directo:'medicion',lista_sbs:fecha,en_la_lista:filas.length,descartes:{},entran:0,sinopsis_de_librerias:0,tapa_de_librerias:0,precio_web:{}},buenos=[],precios=[];
 for(const cruda of filas){
  let f;try{f=normalizeSupplierRow(cruda);}catch{sumar(res.descartes,'datos_rotos');continue;}
  const no=motivoNo(f,ctx);if(no){sumar(res.descartes,no);continue;}
  const precio=precioDirecto(f,politica);if(!precio){sumar(res.descartes,'sin_precio');continue;}
  buenos.push(f);precios.push(precio);
  if(conSinopsis.has(f.isbn))res.sinopsis_de_librerias++;
  if(conTapa.has(f.isbn))res.tapa_de_librerias++;
 }
 res.entran=buenos.length;precios.sort((a,b)=>a-b);
 const q=x=>precios[Math.min(precios.length-1,Math.floor(precios.length*x))]??null;
 res.precio_web={minimo:q(0),bajo:q(.1),medio:q(.5),alto:q(.9),maximo:q(1)};
 for(const p of precios)sumar(res.precio_web,p<2500?'hasta_2500':p<4000?'de_2500_a_4000':p<8000?'de_4000_a_8000':'mas_de_8000');
 // Tapa en la tienda pública de SBS: muestra al azar pero repetible, un pedido por vez.
 const h=x=>createHash('sha1').update(x.isbn).digest('hex'),m={mirados:0,con_tapa:0,sin_tapa:0,con_paginas:0,fallas:{}};
 for(const f of [...buenos].sort((a,b)=>h(a).localeCompare(h(b))).slice(0,muestra)){
  m.mirados++;
  try{const d=await ficha(f);if(d.pictures.length)m.con_tapa++;else m.sin_tapa++;if(d.attributes.some(a=>a.id==='PAGES_NUMBER'))m.con_paginas++;}
  catch(e){sumar(m.fallas,e?.code??'error');}
  if(pausa)await new Promise(r=>setTimeout(r,pausa));
 }
 res.muestra_tapas=m;log(JSON.stringify(res));return res;
}

// ---- Carga ----
export const CUPO_DIARIO=1500,PAUSA_MS=350,COMPLETAR=2000,DIAS_SONDEO=21,MAX_BAJAS=0.2,PRECIO_REVISAR=15000; // más caro que esto suele ser un peso o un costo mal cargado en la lista
const SONDEO='web_directo_sondeo'; // libros mirados en la tienda que no sirvieron: no se vuelven a consultar por DIAS_SONDEO
const FALLAS_SEGUIDAS=25; // la tienda no responde: se corta y se sigue mañana
// Rubro de la tienda -> tema de la web, para cuando el clasificador del sitio no reconoce el título. Va del rubro más fino al más amplio.
const RUBRO_TEMA=[[/lenguaje|linguistica/,'idiomas-aprendizaje'],[/\/psicologia\//,'psicologia'],[/\/educacion\//,'educacion'],[/cocina/,'cocina-gastronomia'],[/mente, cuerpo/,'religion-espiritualidad'],[/familia y salud/,'medicina-salud'],[/religion/,'religion-espiritualidad'],
 [/^\/artes\//,'arte-diseno-fotografia'],[/^\/biografias, literatura/,'literatura-ficcion'],[/^\/ficcion/,'literatura-ficcion'],[/^\/sociedad/,'filosofia-ciencias-sociales'],[/^\/economia/,'negocios-economia'],[/^\/derecho/,'derecho'],[/^\/medicina/,'medicina-salud'],[/^\/historia/,'historia'],[/^\/(matematicas|ciencias de la tierra|tecnologia|computacion)/,'ciencia-tecnologia'],[/^\/filosofia/,'filosofia-ciencias-sociales'],[/^\/deportes/,'deportes'],[/^\/salud/,'desarrollo-personal'],[/^\/novela grafica/,'comics-manga'],[/^\/infantil/,'infantil-juvenil']];
const llano=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function temaPorRubro(rubros=[]){
 const r=rubros.map(llano).filter(x=>!x.startsWith('/compromislibros')).sort((a,b)=>b.length-a.length);
 for(const x of r)for(const [re,t] of RUBRO_TEMA)if(re.test(x))return t;
 return null;
}
// Sinopsis de la ficha pública del proveedor (Seba, 27/12/2026: "conseguí las sinopsis que faltan"). Se le quita el título repetido, el ISBN
// y la edad cuando es para adultos. Si después de limpiar nombra a la tienda, trae un enlace o un precio, no se usa.
export function limpiarSinopsis(texto,{title='',isbn=''}={}){
 const plano=v=>llano(v).replace(/[^a-z0-9]+/g,' ').trim(),t=plano(tituloWeb(title)),t2=plano(title);
 const lineas=String(texto??'').replace(/<br\s*\/?>|<\/p>/gi,'\n').replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/\r/g,'').split('\n').map(l=>l.replace(/[ \t]+/g,' ').trim());
 while(lineas.length){
  const l=plano(lineas[0].replace(/[\d-]{10,17}/g,'')),numeros=lineas[0].replace(/\D/g,'');
  if(!l||l===t||l===t2||numeros===isbn&&l.length<120||lineas[0].length<120&&!/\p{Ll}/u.test(lineas[0]))lineas.shift();else break;
 }
 const v=lineas.filter(l=>!/^edad recomendada:\s*adultos?\.?$/i.test(l)).join('\n').replace(/\n{3,}/g,'\n\n').trim();
 if(/\bSBS\b|https?:|www\.|@\w+\.|\$\s?\d|\blorem ipsum\b/i.test(v))return null;
 return v.length>=SINOPSIS_MIN?v.slice(0,6000):null;
}
// Ficha pública de la tienda con su rubro. supplierBookMetadata no lo devuelve, así que se mira la misma respuesta, sin otro pedido.
export async function fichaConRubro(fila,{fetcher=globalThis.fetch,ficha=supplierBookMetadata}={}){
 let copia=null,respondio=false,datos=null,error=null;
 try{datos=await ficha(fila,{fetcher:async(...a)=>{const r=await fetcher(...a);respondio=r.ok;copia=r.ok?r.clone():null;return r;}});}catch(e){error=e?.code??'error';}
 let rubros=[],sinopsis=null;
 if(copia)try{const p=(await copia.json()).find(p=>(p.ISBN??[]).some(x=>bookIsbn(x)===fila.isbn));rubros=p?.categories??[];sinopsis=limpiarSinopsis(p?.Sinopsis?.[0],fila);}catch{}
 return {datos,error,respondio,rubros,sinopsis};
}
// La tienda guarda la foto original (a veces de varios megas): se pide a 700 px de ancho.
export const tapaMediana=u=>u.replace(/(\/arquivos\/ids\/\d+)(?:-\d+-(?:\d+|auto))?(?=\/|\?|$)/,'$1-700-auto');
const espanol=isbn=>/^978(84|950|987|607|612|628|631|950|956|958|959|968|970|980|99[0-9]{2})/.test(isbn);
const azar=isbn=>createHash('sha1').update(isbn).digest('hex');
export function filaDirecta(f,{precio,plazo,datos,rubros,sinopsis,ahora}){
 const v=id=>datos.attributes.find(a=>a.id===id)?.value_name??null,id='LIB'+f.isbn,titulo=tituloWeb(f.title),autor=autorWeb(f.author),publisher=v('BOOK_PUBLISHER');
 let rutas=categoriasDe({id,title:titulo,author:autor,publisher,isbn:f.isbn,attributes:[]});
 if(rutas.every(r=>['otros-libros','otros-productos'].includes(r[0]))){const t=temaPorRubro(rubros);rutas=[[t??'otros-libros']];}
 const d={pictures:datos.pictures.slice(0,1).map(p=>tapaMediana(p.source)),publisher,pages:Number(v('PAGES_NUMBER'))||null,description:sinopsis||null,sinopsis_buscada:1,bibliographic:{language:v('LANGUAGE'),format:v('BOOK_COVER')?`Tapa ${v('BOOK_COVER').toLowerCase()}`:null,publication_year:v('PUBLICATION_YEAR')}};
 return {id,isbn:f.isbn,titulo,autor,autor_clave:claveAutor(autor),busca:textoBusca(titulo,autor),tema:rutas[0][0],subtema:rutas[0][1]??null,precio_web:precio,plazo_dias:plazo,datos:JSON.stringify(d),indexable:String(sinopsis??'').length>=SINOPSIS_MIN&&publisher?1:0,creado_at:ahora,visto_at:ahora};
}
// La lista viene toda en mayúsculas y con el apellido adelante: en la web va como el resto del catálogo.
export function tituloWeb(t){
 let v=String(t??'').replace(/\s+/g,' ').trim();
 for(let antes='';antes!==v;){antes=v;v=v.replace(/\s*(?:\((?:PB|HB|TD|TB)\)|-\s*(?:TD|TB)|\d{1,2}\s*\/\s*ed\.?)$/i,'').trim();}
 const art=/^(.+), (el|la|los|las|un|una|the)$/i.exec(v);if(art)v=`${art[2]} ${art[1]}`; // "Barco ebrio, El"
 if(/\p{Ll}/u.test(v))return v;
 return v.replace(/[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu,w=>w.length>1&&/^X{0,3}(?:IX|IV|V?I{0,3})$/.test(w)?w:w.charAt(0)+w.slice(1).toLocaleLowerCase('es'));
}
export function autorWeb(a){
 const v=String(a??'').replace(/\s+/g,' ').trim(),m=/^([^,;/&]+),\s*([^,;/&]+)$/.exec(v);
 return presentAuthorName(m?`${m[2]} ${m[1]}`:v);
}
const COLS=['id','isbn','titulo','autor','autor_clave','busca','tema','subtema','precio_web','plazo_dias','datos','indexable','creado_at','visto_at'];
async function enTandas(lista,n,fn){for(let i=0;i<lista.length;i+=n)await fn(lista.slice(i,i+n));}

export async function cargar({real=false,cupo=CUPO_DIARIO,query=d1Client(),ahora=Date.now(),enLaWeb=isbnsDeLaWeb,fetcher=globalThis.fetch,ficha=supplierBookMetadata,filtroListo=ipRiskListsLoaded,pausa=PAUSA_MS,log=console.log}={}){
 if(!filtroListo())throw problema('listas_pi_no_cargadas');
 if(real){for(const s of ESQUEMA_DIRECTOS)await query(s);await query(`CREATE TABLE IF NOT EXISTS ${SONDEO} (isbn TEXT PRIMARY KEY,motivo TEXT NOT NULL,at INTEGER NOT NULL)`);}
 const tablas=new Set((await query("SELECT name FROM sqlite_master WHERE type='table'")).map(t=>t.name));
 const {politica,lista:{filas,fecha,id:lista},bloqueados,frenados}=await preparar(query,ahora),plazo=politica.availabilityDays;
 if(!(plazo>0))throw problema('sin_plazo');
 const ctx={enWeb:new Set([...await enLaWeb(),...await columna(query,`SELECT isbn FROM ${TABLA_WEB}`)]),bloqueados,frenados};
 const res={web_directo:real?'real':'simulacro',lista_sbs:fecha,en_la_lista:filas.length,descartes:{},pueden_entrar:0,ya_cargados:0,cambian_precio:0,sin_precio_hoy:0,salen:0,mirados:0,no_sirvieron:{},nuevos:0,con_sinopsis:0,por_tema:{},precio_web:{}};
 const buenos=new Map();
 for(const cruda of filas){
  let f;try{f=normalizeSupplierRow(cruda);}catch{sumar(res.descartes,'datos_rotos');continue;}
  const no=motivoNo(f,ctx);if(no){sumar(res.descartes,no);continue;}
  const precio=precioDirecto(f,politica);if(!precio){sumar(res.descartes,'sin_precio');continue;}
  if(precio>PRECIO_REVISAR){sumar(res.descartes,'muy_caro_a_revisar');continue;}
  buenos.set(f.isbn,{f,precio});
 }
 res.pueden_entrar=buenos.size;
 // 1) Lo que ya está cargado: precio del día; el que hoy no está en la lista queda "a consultar"; el bloqueado, frenado o ya presente en la web sale.
 const cargados=[];
 if(tablas.has(TABLA_DIRECTOS))for(let desde='';;){const t=await query(`SELECT id,isbn,titulo,precio_web,json_extract(datos,'$.publisher') editorial FROM ${TABLA_DIRECTOS} WHERE id>? ORDER BY id LIMIT 5000`,[desde]);cargados.push(...t);if(t.length<5000)break;desde=t.at(-1).id;}
 res.ya_cargados=cargados.length;
 const salen=cargados.filter(c=>ctx.enWeb.has(c.isbn)||bloqueados.has(c.isbn)||frenados.has(c.isbn)||riesgoVintage(c.titulo,c.editorial)),fuera=new Set(salen.map(c=>c.id));
 const quedan=cargados.filter(c=>!fuera.has(c.id)),nuevoPrecio=c=>buenos.get(c.isbn)?.precio??0,cambian=quedan.filter(c=>nuevoPrecio(c)!==Number(c.precio_web));
 res.salen=salen.length;res.cambian_precio=cambian.length;res.sin_precio_hoy=quedan.filter(c=>!nuevoPrecio(c)).length;
 if(cargados.length>=500&&res.sin_precio_hoy>cargados.length*MAX_BAJAS)throw problema('demasiados_sin_lista'); // una lista incompleta no puede vaciar la web
 if(real){
  await enTandas(salen,90,g=>query(`DELETE FROM ${TABLA_DIRECTOS} WHERE id IN (${g.map(()=>'?').join(',')})`,g.map(c=>c.id)));
  await enTandas(cambian,30,g=>query(`UPDATE ${TABLA_DIRECTOS} SET precio_web=CASE id ${g.map(()=>'WHEN ? THEN ?').join(' ')} END WHERE id IN (${g.map(()=>'?').join(',')})`,[...g.flatMap(c=>[c.id,nuevoPrecio(c)]),...g.map(c=>c.id)]));
  if(quedan.length)await query(`UPDATE ${TABLA_DIRECTOS} SET visto_at=? WHERE precio_web>0 AND isbn IN (SELECT isbn FROM sbs_supplier_stock WHERE feed_id=?)`,[ahora,lista]);
 }
 // Los que entraron sin sinopsis antes de guardar la de la ficha: se completan una sola vez, de a COMPLETAR por corrida.
 res.sinopsis_completadas=0;res.sinopsis_no_hay=0;
 if(tablas.has(TABLA_DIRECTOS)){
  const faltan=(await query(`SELECT id,isbn,titulo title FROM ${TABLA_DIRECTOS} WHERE json_extract(datos,'$.description') IS NULL AND json_extract(datos,'$.sinopsis_buscada') IS NULL ORDER BY id LIMIT ?`,[COMPLETAR])).filter(c=>!fuera.has(c.id));
  res.sinopsis_por_buscar=faltan.length;let caidas=0;
  for(const c of faltan){
   if(caidas>=FALLAS_SEGUIDAS)break;
   const {respondio,sinopsis}=await fichaConRubro(c,{fetcher,ficha});
   if(pausa)await new Promise(r=>setTimeout(r,pausa));
   if(!respondio){caidas++;continue;}
   caidas=0;sumar(res,sinopsis?'sinopsis_completadas':'sinopsis_no_hay');
   if(real)await query(`UPDATE ${TABLA_DIRECTOS} SET datos=json_set(datos,'$.description',?,'$.sinopsis_buscada',1),indexable=CASE WHEN ? IS NOT NULL AND json_extract(datos,'$.publisher') IS NOT NULL THEN 1 ELSE 0 END WHERE id=?`,[sinopsis,sinopsis,c.id]);
  }
 }
 // 2) Los nuevos: primero los que tienen sinopsis, después en español, y dentro de cada grupo al azar para que la tanda sea variada.
 const conSinopsis=await columna(query,'SELECT DISTINCT isbn FROM librerias_libros WHERE isbn IS NOT NULL AND length(sinopsis)>=?',[SINOPSIS_MIN]);
 const mirados=tablas.has(SONDEO)?await columna(query,`SELECT isbn FROM ${SONDEO} WHERE at>?`,[ahora-DIAS_SONDEO*86400000]):new Set(),esta=new Set(cargados.map(c=>c.isbn));
 const puntos=i=>(conSinopsis.has(i)?0:2)+(espanol(i)?0:1);
 const fila=[...buenos.values()].filter(x=>!esta.has(x.f.isbn)&&!mirados.has(x.f.isbn)).map(x=>({...x,k:puntos(x.f.isbn)+azar(x.f.isbn)})).sort((a,b)=>a.k<b.k?-1:1);
 // El cupo es por día de Uruguay: si la corrida se repite, solo completa lo que falta.
 const hoy=Math.floor((ahora-3*3600000)/86400000)*86400000+3*3600000;
 if(tablas.has(TABLA_DIRECTOS))res.ya_subidos_hoy=Number((await query(`SELECT COUNT(*) n FROM ${TABLA_DIRECTOS} WHERE creado_at>=?`,[hoy]))[0]?.n)||0;
 cupo=Math.max(0,cupo-(res.ya_subidos_hoy??0));
 const nuevos=[],descartados=[],precios=[],pendientes=[];let seguidas=0;
 const guardar=async g=>{if(real&&g.length)await query(`INSERT INTO ${TABLA_DIRECTOS}(${COLS.join(',')}) VALUES ${g.map(()=>`(${COLS.map(()=>'?').join(',')})`).join(',')} ON CONFLICT(id) DO NOTHING`,g.flatMap(r=>COLS.map(c=>r[c]??null)));};
 for(const {f,precio} of fila){
  if(nuevos.length>=cupo||seguidas>=FALLAS_SEGUIDAS)break;
  res.mirados++;
  const {datos,error,respondio,rubros,sinopsis:deLaFicha}=await fichaConRubro(f,{fetcher,ficha});
  if(pausa)await new Promise(r=>setTimeout(r,pausa));
  if(!respondio){seguidas++;sumar(res.no_sirvieron,'la_tienda_no_respondio');continue;}
  seguidas=0;
  const motivo=error??(datos.pictures.length?null:'sin_tapa')??(riesgoVintage(f.title,datos.attributes.find(a=>a.id==='BOOK_PUBLISHER')?.value_name)?'filtro':null);
  if(motivo){sumar(res.no_sirvieron,motivo);descartados.push([f.isbn,motivo,ahora]);continue;}
  const sinopsis=conSinopsis.has(f.isbn)?(await query('SELECT MAX(sinopsis) s FROM librerias_libros WHERE isbn=? AND length(sinopsis)>=?',[f.isbn,SINOPSIS_MIN]))[0]?.s:deLaFicha;
  const r=filaDirecta(f,{precio,plazo,datos,rubros,sinopsis,ahora});
  nuevos.push(r);pendientes.push(r);precios.push(precio);sumar(res.por_tema,r.tema);if(r.indexable)res.con_sinopsis++;
  if(pendientes.length>=7)await guardar(pendientes.splice(0,7)); // 7 x 14 = 98 parámetros (D1 admite 100)
 }
 await guardar(pendientes);
 if(real)await enTandas(descartados,30,g=>query(`INSERT INTO ${SONDEO}(isbn,motivo,at) VALUES ${g.map(()=>'(?,?,?)').join(',')} ON CONFLICT(isbn) DO UPDATE SET motivo=excluded.motivo,at=excluded.at`,g.flat()));
 res.nuevos=nuevos.length;res.quedan_por_mirar=fila.length-res.mirados;res.corte_por_tienda=seguidas>=FALLAS_SEGUIDAS;
 precios.sort((a,b)=>a-b);const q=x=>precios[Math.min(precios.length-1,Math.floor(precios.length*x))]??null;
 res.precio_web={minimo:q(0),medio:q(.5),alto:q(.9),maximo:q(1)};
 res.ejemplos=nuevos.filter((_,i)=>i%Math.max(1,Math.floor(nuevos.length/8))===0).slice(0,8).map(n=>({id:n.id,titulo:n.titulo,autor:n.autor,tema:n.tema,precio_web:n.precio_web}));
 log(JSON.stringify(res));return {res,nuevos};
}
const arg=n=>process.argv.find(a=>a.startsWith(`--${n}=`))?.slice(n.length+3);
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)(process.argv.includes('--medir')?medir({muestra:Math.min(1000,Number(arg('muestra'))||300)})
 :cargar({real:process.argv.includes('--real'),cupo:Math.min(CUPO_DIARIO,Number(arg('cupo'))||CUPO_DIARIO)})).catch(e=>{console.error(JSON.stringify({web_directo:'error',codigo:e?.code??'error'}));process.exitCode=1;});
