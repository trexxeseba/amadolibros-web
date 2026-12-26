// Libros de Amado Vintage (2341378249) en amadolibros.com (Seba, 23/12/2026: "subirlas con un 20 % de aumento las de Vintage").
//
// Arma y mantiene la tabla vintage_web de D1, que la web lee y muestra "por encargo" con precio (functions/_shared/vintage-web.js).
//  1. Relee en Mercado Libre los que ya están: actualiza el precio. El que dejó de estar a la venta queda como
//     "consultar" (precio_web 0, fuera del buscador y del sitemap); el que frena el filtro o ya tiene ficha propia se borra.
//  2. Completa hasta CUPO con publicaciones activas que tengan todo lo que hace falta para una ficha buena.
// En Mercado Libre solo hace GET: no cambia ninguna publicación ni precio. No toca la cuenta Amado Libros.
//
//   node scripts/vintage-cloud/web.mjs [--real] [--renovar]      (sin --real muestra lo que haría)
//   --fijos=<publicadas-vintage.json>: suma, además de CUPO, lo publicado de Agrícola Jerez (Seba, 23/12/2026) con su sinopsis.
//   --renovar: cambia los que no tienen sinopsis por otros que sí (se usa a mano, al ajustar la tanda).
import '../lib/ip-risk-auto.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {bulkItemsPath,bulkEntryItem} from '../../worker-sync/meli-bulk.js';
import {slimItem,ML_ITEM_FIELDS,catalogProductDescription} from '../../worker-sync/meli-catalog.js';
import {bookIsbn} from '../../worker-sync/isbn.js';
import {ipRiskListsLoaded} from '../../worker-sync/ip-risk-lists.js';
import {isGenericAuthor} from '../../functions/_shared/generic-author.js';
import {TABLA_WEB} from '../../functions/_shared/vintage-web.js';
import {frenadaPorFiltro} from '../vintage-local/stock-sync.mjs';
import {classify} from '../categorize/classify.js';
import {d1Client} from './d1.mjs';
import {SELLER,blockedIds,blockedIsbns} from './vigia-pi.mjs';

// Seba, 24/12/2026: "acá quiero subir a capacidad máxima, evaluando cómo conseguir las sinopsis". Hasta BASE entra cualquier libro bueno;
// de ahí a CUPO solo los que tienen sinopsis y editorial, que son los que Google puede mostrar.
export const CUPO=6000,BASE=1500;
// Cada corrida mira un tramo distinto de la cuenta, así en unos días se recorrió toda sin cargar de consultas a Mercado Libre.
export const TRAMO=2500,OLVIDO_MS=30*86400000;
const SONDEO='vintage_web_sondeo'; // productos ya consultados sin sinopsis: no se vuelven a consultar por 30 días
export const AUMENTO=1.20;        // 20 % sobre el precio de venta de Vintage
export const MAX_FALTANTES=0.2;   // si Mercado Libre no devuelve más de este tramo, la lectura no sirve para sacar libros
const SINOPSIS_MIN=200,POR_EDITORIAL=40;
const CAMPOS=ML_ITEM_FIELDS+',seller_id,sale_terms,sold_quantity';
const CATALOGO_WEB='https://www.amadolibros.com/api/catalogo-publico';
export const ESQUEMA=`CREATE TABLE IF NOT EXISTS ${TABLA_WEB} (item_id TEXT PRIMARY KEY,isbn TEXT NOT NULL,titulo TEXT NOT NULL,autor TEXT,tapa TEXT,precio_vintage REAL NOT NULL,precio_web INTEGER NOT NULL,plazo_dias INTEGER,datos TEXT NOT NULL,indexable INTEGER NOT NULL DEFAULT 0,creado_at INTEGER NOT NULL,visto_at INTEGER NOT NULL)`;

const BORRAR=new Set(['bloqueada','filtro','ya_en_la_web','otra_cuenta']);
export const precioWeb=p=>Math.round(Number(p)*AUMENTO);
export const plazoDias=it=>{const t=(it?.sale_terms??[]).find(x=>x?.id==='MANUFACTURING_TIME');const n=Number(t?.value_struct?.number??parseInt(t?.value_name,10));return n>0?n:null;};
const editorial=it=>(it?.attributes??[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a?.id))?.value_name??null;

// Motivo por el que un libro no va a la web, o null si va.
export function motivoNo(it,{bloqueados=new Set(),isbnsBloqueados=new Set(),filtro=frenadaPorFiltro}={}){
 if(String(it?.seller_id)!==SELLER)return 'otra_cuenta';
 if(it.status!=='active')return 'no_activa';
 if(!(Number(it.available_quantity)>0))return 'sin_stock';
 if(it.currency_id!=='UYU'||!(Number(it.price)>0))return 'precio';
 if(it.condition!=='new')return 'no_nuevo';
 if(!/BOOKS?$/.test(String(it.domain_id??'')))return 'no_libro';
 if(!plazoDias(it))return 'sin_plazo';
 const isbn=bookIsbn((it.attributes??[]).find(a=>['GTIN','ISBN','EAN'].includes(a?.id))?.value_name);
 if(!isbn)return 'sin_isbn';
 if(bloqueados.has(it.id)||isbnsBloqueados.has(isbn))return 'bloqueada';
 const autor=(it.attributes??[]).find(a=>a?.id==='AUTHOR')?.value_name;
 if(!autor||isGenericAuthor(autor))return 'sin_autor';
 if(!it.pictures?.length)return 'sin_foto';
 if(filtro(it))return 'filtro';
 try{slimItem(it);}catch{return 'datos_rotos';} // un título con caracteres rotos descarta ese libro, no la tanda
 return null;
}
// Género que carga Mercado Libre -> tema de la web. Solo equivalencias claras: lo dudoso (Académico, Biografías, Viaje...) no se fuerza.
const sinAcentos=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const SUBGENERO_TEMA=[[/psicolog/,'psicologia'],[/filosof|antropolog|sociolog|ensayo/,'filosofia-ciencias-sociales'],[/derecho/,'derecho'],[/tarot|adivinacion|esoter/,'esoterismo-tarot'],[/cristian|religion/,'religion-espiritualidad'],[/^ciencia$|ciencias natur|tecnolog/,'ciencia-tecnologia']];
const GENERO_TEMA=new Map(Object.entries({'literatura':'literatura-ficcion','literatura y ficcion':'literatura-ficcion','infantil':'infantil-juvenil','juvenil':'infantil-juvenil','historia':'historia','manga y comic':'comics-manga','autoayuda':'desarrollo-personal','arte y diseno':'arte-diseno-fotografia','religion':'religion-espiritualidad','salud':'medicina-salud','esoterismo':'esoterismo-tarot','escuela y educacion':'educacion','negocios':'negocios-economia','deportes':'deportes','gastronomia':'cocina-gastronomia','tecnologia':'ciencia-tecnologia'}));
export function temaPorGenero(attributes){
 const de=id=>sinAcentos((attributes??[]).find(a=>a?.id===id)?.value_name),sub=de('BOOK_SUBGENRES'),gen=de('BOOK_GENRE');
 // El subgénero afina solo los géneros amplios; un manga o un infantil no cambia de tema por su subgénero.
 if(sub&&(!gen||gen==='academico'||gen==='literatura'&&/psicolog|filosof|ensayo|derecho/.test(sub)))for(const [re,tema] of SUBGENERO_TEMA)if(re.test(sub))return tema;
 return GENERO_TEMA.get(gen)??null;
}
const SIN_TEMA=new Set(['otros-libros','otros-productos']);
// Tema del libro para los filtros de la web: el mismo clasificador que usan los libros de Amado Libros y, si no encuentra tema, el género
// que trae Mercado Libre. Nunca frena una alta.
export function categoriasDe({id,title,author,publisher,isbn,attributes}){
 try{const c=classify({mlu:id,title,author,publisher,isbn,status:'paused'});
  const rutas=[[c.primaryCategoryId,c.subcategoryId],...(c.secondaryCategoryPaths??[]).map(x=>[x.categoryId,x.subcategoryId])].filter(r=>r[0]).map(r=>r[1]?[r[0],r[1]]:[r[0]]);
  if(rutas.every(r=>SIN_TEMA.has(r[0]))){const t=temaPorGenero(attributes);if(t)return [[t]];}
  return rutas;
 }catch{return [];}
}
export function fila(it,sinopsis,{ahora,creado=ahora}){
 const s=slimItem(it),datos={author:s.author,thumbnail:s.thumbnail,pictures:s.pictures,publisher:editorial(it)??s.publisher,pages:s.pages,bibliographic:s.bibliographic,dimensions:s.dimensions,domain_id:s.domain_id,description:sinopsis||null};
 datos.categorias=categoriasDe({id:it.id,title:s.title,author:s.author,publisher:datos.publisher,isbn:s.isbn,attributes:it.attributes});
 // Google: solo se ofrece para indexar la ficha que tiene algo propio que decir (sinopsis, editorial). El resto queda visible en la web.
 const indexable=String(sinopsis??'').length>=SINOPSIS_MIN&&!!datos.publisher?1:0;
 return {item_id:it.id,isbn:bookIsbn(s.isbn),titulo:s.title,autor:s.author,tapa:(s.pictures?.[0]??s.thumbnail)||null,precio_vintage:Number(it.price),precio_web:precioWeb(it.price),plazo_dias:plazoDias(it),datos:JSON.stringify(datos),indexable,creado_at:creado,visto_at:ahora};
}
// Orden de preferencia: con sinopsis (es lo que Google puede mostrar), lo que ya vendió, en español, con más datos.
// Tope por editorial para que la tanda sea variada.
const sirveSinopsis=(it,s)=>String(s??'').length>=SINOPSIS_MIN&&!!editorial(it);
export function elegir(items,cupo,{sinopsis=new Map(),porEditorial=POR_EDITORIAL}={}){
 const pts=it=>(sirveSinopsis(it,sinopsis.get(it.id))?1000:0)+Math.min(Number(it.sold_quantity)||0,20)*10+(/espa/i.test((it.attributes??[]).find(a=>a?.id==='LANGUAGE')?.value_name??'')?5:0)+(it.catalog_product_id?2:0)+Math.min(it.pictures.length,3);
 const h=x=>createHash('sha1').update(x.id).digest('hex'),porEd={},isbns=new Set(),r=[];
 for(const it of [...items].sort((a,b)=>pts(b)-pts(a)||h(a).localeCompare(h(b)))){
  if(r.length>=cupo)break;
  const e=String(editorial(it)??'').toLowerCase(),isbn=bookIsbn((it.attributes??[]).find(a=>['GTIN','ISBN','EAN'].includes(a?.id))?.value_name);
  if((porEd[e]??0)>=porEditorial||isbns.has(isbn))continue;
  porEd[e]=(porEd[e]??0)+1;isbns.add(isbn);r.push(it);
 }
 return r;
}

// Lo que ya está en la web, de a partes: con 1.500 fichas y sus sinopsis una sola respuesta de la base es demasiado grande.
async function actualesDe(query,tramo=300){
 const todas=[];for(let desde='';;){const t=await query(`SELECT item_id,isbn,precio_web,indexable,creado_at,visto_at,datos FROM ${TABLA_WEB} WHERE item_id>? ORDER BY item_id LIMIT ${tramo}`,[desde]);todas.push(...t);if(t.length<tramo)return todas;desde=t.at(-1).item_id;}
}
async function leer(ml,ids){
 const m=new Map(),grupos=[];for(let i=0;i<ids.length;i+=20)grupos.push(ids.slice(i,i+20));
 let n=0;await Promise.all(Array.from({length:3},async()=>{for(;;){const g=grupos[n++];if(!g)return;let r;try{r=await ml.get(bulkItemsPath(g,CAMPOS));}catch{continue;}for(const e of Array.isArray(r)?r:[]){const it=bulkEntryItem(e);if(it?.id)m.set(it.id,it);}}}));
 return m;
}
async function idsActivos(ml){
 const ids=[];let scroll=null;
 for(let p=0;p<800;p++){const q=new URLSearchParams({search_type:'scan',limit:'100',status:'active'});if(scroll)q.set('scroll_id',scroll);const r=await ml.get(`/users/${SELLER}/items/search?${q}`);if(!r?.results?.length)break;ids.push(...r.results);scroll=r.scroll_id;if(!scroll)break;}
 return ids;
}
export async function isbnsDeLaWeb(){
 const r=await fetch(CATALOGO_WEB,{signal:AbortSignal.timeout(60000)}),d=r.ok?await r.json():null;
 if(d?.complete!==true||!Array.isArray(d.items))throw Object.assign(new Error('catalogo_web'),{code:'catalogo_web_no_disponible'});
 return new Set(d.items.map(i=>bookIsbn(i.isbn)).filter(Boolean));
}

// Libros que van siempre a la web, además de CUPO: publicación -> sinopsis de la lista (o '' si no tiene).
export function fijosDe(publicadas,libros){
 const sin=new Map(libros.map(l=>[l.ean,l.sinopsis??'']));
 return new Map(Object.values(publicadas??{}).filter(p=>p?.item_id&&p.fuente==='jerez'&&sin.has(p.ean)).map(p=>[p.item_id,sin.get(p.ean)]));
}

// Sinopsis que guardó la lectura de librerías para lo que publicamos desde ellas (Seba, 24/12/2026: aprobado usar esos textos).
export async function sinopsisDeLibrerias(query){
 try{return new Map((await query("SELECT p.item_id,MAX(l.sinopsis) sinopsis FROM librerias_publicadas p JOIN librerias_libros l ON l.isbn=p.isbn WHERE p.pausada_at IS NULL AND length(l.sinopsis)>=? GROUP BY p.item_id LIMIT 5000",[SINOPSIS_MIN])).map(r=>[r.item_id,r.sinopsis]));}
 catch{return new Map();} // sin esas tablas (o sin la columna todavía) sigue como antes
}
export async function correr({deLibrerias=sinopsisDeLibrerias,fijos=new Map(),real=false,query=d1Client(),ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:3}),cupo=CUPO,base=BASE,tramo=TRAMO,ahora=Date.now(),enLaWeb=isbnsDeLaWeb,filtroListo=ipRiskListsLoaded,renovar=false,log=console.log}={}){
 if(!filtroListo())throw Object.assign(new Error('filtro'),{code:'listas_pi_no_cargadas'}); // sin filtro no se muestra nada nuevo
 const existe=(await query("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[TABLA_WEB])).length>0;
 if(!existe&&real)await query(ESQUEMA);
 if(real)await query(`CREATE TABLE IF NOT EXISTS ${SONDEO} (item_id TEXT PRIMARY KEY,at INTEGER NOT NULL)`);
 const [bloqueados,isbnsBloqueados,propios]=[await blockedIds(query),await blockedIsbns(query),await enLaWeb()];
 const ctx={bloqueados,isbnsBloqueados},actuales=existe?await actualesDe(query):[],propias=await deLibrerias(query);
 const res={en_la_web:actuales.length,actualizadas:0,precio_cambiado:0,sacadas:{},sin_leer:0,altas:0,indexables:0,descartes:{}},guardar=[],sacar=[],retirar=[],cambiables=[];
 const sumar=(o,k)=>{o[k]=(o[k]??0)+1;};
 const leidos=await leer(ml,actuales.map(a=>a.item_id));
 const lecturaBuena=actuales.length-leidos.size<=actuales.length*MAX_FALTANTES;
 for(const a of actuales){
  const it=leidos.get(a.item_id);
  if(!it){res.sin_leer++;if(lecturaBuena&&ahora-Number(a.visto_at)>7*86400000){sumar(res.sacadas,'sin_leer_7_dias');retirar.push(a.item_id);}continue;} // no se renueva visto_at: si sigue sin leerse, la web deja de mostrarlo sola
  const no=propios.has(a.isbn)?'ya_en_la_web':motivoNo(it,ctx);
  if(no){if(BORRAR.has(no)){sumar(res.sacadas,no);sacar.push(a.item_id);}else if(a.precio_web>0){sumar(res.sacadas,no);retirar.push(a.item_id);}continue;}
  const f=fila(it,JSON.parse(a.datos||'{}').description||propias.get(a.item_id),{ahora,creado:a.creado_at});
  if(renovar&&!f.indexable&&!fijos.has(f.item_id)){cambiables.push(f);continue;}
  if(f.precio_web!==a.precio_web)res.precio_cambiado++;
  res.actualizadas++;guardar.push(f);
 }
 const lugar=lecturaBuena?cupo-guardar.filter(g=>!fijos.has(g.item_id)).length-res.sin_leer:0;
 const enTabla=new Set(actuales.map(a=>a.item_id)),nuevosFijos=[...fijos.keys()].filter(id=>!enTabla.has(id));
 if(nuevosFijos.length){
  res.fijos={nuevos:0,descartes:{}};const isbns=new Set(guardar.map(g=>g.isbn));
  for(const it of (await leer(ml,nuevosFijos)).values()){
   const no=motivoNo(it,ctx),f=no?null:fila(it,fijos.get(it.id),{ahora});
   const motivo=no??(propios.has(f.isbn)||isbns.has(f.isbn)?'ya_en_la_web':null);
   if(motivo)sumar(res.fijos.descartes,motivo);else{isbns.add(f.isbn);guardar.push(f);res.fijos.nuevos++;res.altas++;}
  }
 }
 if(lugar>0){
  const ya=new Set([...enTabla,...fijos.keys()]),h=id=>createHash('sha1').update(id).digest('hex');
  const todos=(await idsActivos(ml)).sort((a,b)=>h(a).localeCompare(h(b))),tramos=Math.max(1,Math.ceil(todos.length/tramo));
  res.tramo=`${Math.floor(ahora/(4*3600000))%tramos+1} de ${tramos}`;
  const desde=(Math.floor(ahora/(4*3600000))%tramos)*tramo,enTramo=new Set(todos.slice(desde,desde+tramo)),ids=todos.filter(id=>(enTramo.has(id)||propias.has(id))&&!ya.has(id)); // los que traen sinopsis de su librería entran sin esperar su tramo
  const sinNada=new Set(renovar?[]:(await query(`SELECT item_id FROM ${SONDEO} WHERE at>?`,[ahora-OLVIDO_MS]).catch(()=>[])).map(r=>r.item_id));
  let libres=Math.max(0,base-guardar.length-cambiables.length);const soloConSinopsis=libres===0;
  const yaIsbn=new Set([...guardar,...cambiables].map(g=>g.isbn)),buenos=[];
  for(const it of (await leer(ml,ids)).values()){
   const isbn=bookIsbn((it.attributes??[]).find(a=>['GTIN','ISBN','EAN'].includes(a?.id))?.value_name);
   const no=isbn&&(propios.has(isbn)||yaIsbn.has(isbn))?'ya_en_la_web':motivoNo(it,ctx);
   if(no)sumar(res.descartes,no);else buenos.push(it);
  }
  res.candidatos=buenos.length;
  // Se busca la sinopsis de unos 10 candidatos por lugar, en orden de preferencia, y se eligen primero los que la tienen.
  const sondeo=elegir(buenos.filter(it=>propias.has(it.id)||(!sinNada.has(it.id)&&(it.catalog_product_id||!soloConSinopsis))),Math.max(200,lugar*10),{porEditorial:Infinity}),sinopsis=new Map();let n=0;
  await Promise.all(Array.from({length:3},async()=>{for(;;){const it=sondeo[n++];if(!it)return;
   if(propias.has(it.id)){sinopsis.set(it.id,propias.get(it.id));continue;}
   if(it.catalog_product_id){try{sinopsis.set(it.id,catalogProductDescription(await ml.get(`/products/${it.catalog_product_id}`)));}catch{}}
  }}));
  const vacios=sondeo.filter(it=>!propias.has(it.id)&&it.catalog_product_id&&sinopsis.has(it.id)&&!sirveSinopsis(it,sinopsis.get(it.id))).map(it=>it.id);
  res.sondeados=sondeo.length;res.con_sinopsis_de_libreria=sondeo.filter(it=>propias.has(it.id)).length;res.sin_sinopsis=vacios.length;
  if(real)for(let i=0;i<vacios.length;i+=40)await query(`INSERT INTO ${SONDEO}(item_id,at) VALUES ${vacios.slice(i,i+40).map(()=>'(?,?)').join(',')} ON CONFLICT(item_id) DO UPDATE SET at=excluded.at`,vacios.slice(i,i+40).flatMap(id=>[id,ahora]));
  const elegidos=elegir(sondeo,lugar,{sinopsis,porEditorial:soloConSinopsis?Infinity:POR_EDITORIAL}).map(it=>fila(it,sinopsis.get(it.id),{ahora})).filter(f=>f.indexable||libres-->0);
  if(renovar){ // primero los nuevos con sinopsis; después los que ya estaban; el que se queda sin lugar sale
   const nuevos=elegidos.filter(f=>f.indexable),quedan=cambiables.slice(0,Math.max(0,lugar-nuevos.length));
   for(const f of cambiables.slice(quedan.length)){sumar(res.sacadas,'cambiada_por_otra_con_sinopsis');sacar.push(f.item_id);}
   guardar.push(...nuevos,...quedan);res.altas+=nuevos.length;
  }else{guardar.push(...elegidos);res.altas+=elegidos.length;}
 }
 if(!(lugar>0))guardar.push(...cambiables);
 res.indexables=guardar.filter(g=>g.indexable).length;
 res.por_tema={};for(const g of guardar){const c=JSON.parse(g.datos).categorias?.[0]?.[0]??'sin_tema';res.por_tema[c]=(res.por_tema[c]??0)+1;}
 res.ejemplos=guardar.slice(-5).map(g=>({id:g.item_id,titulo:g.titulo,precio_web:g.precio_web,plazo:g.plazo_dias,indexable:g.indexable}));
 if(real){
  for(let i=0;i<retirar.length;i+=50)await query(`UPDATE ${TABLA_WEB} SET precio_web=0,indexable=0 WHERE item_id IN (${retirar.slice(i,i+50).map(()=>'?').join(',')})`,retirar.slice(i,i+50));
  for(let i=0;i<sacar.length;i+=50)await query(`DELETE FROM ${TABLA_WEB} WHERE item_id IN (${sacar.slice(i,i+50).map(()=>'?').join(',')})`,sacar.slice(i,i+50));
  const cols=['item_id','isbn','titulo','autor','tapa','precio_vintage','precio_web','plazo_dias','datos','indexable','creado_at','visto_at'],grupos=[];
  for(let i=0;i<guardar.length;i+=8)grupos.push(guardar.slice(i,i+8)); // 8 x 12 = 96 parámetros (D1 admite 100)
  let n=0;await Promise.all(Array.from({length:6},async()=>{for(;;){const g=grupos[n++];if(!g)return;await query(`INSERT INTO ${TABLA_WEB}(${cols.join(',')}) VALUES ${g.map(()=>`(${cols.map(()=>'?').join(',')})`).join(',')} ON CONFLICT(item_id) DO UPDATE SET ${cols.slice(1).filter(c=>c!=='creado_at').map(c=>`${c}=excluded.${c}`).join(',')}`,g.flatMap(r=>cols.map(c=>r[c]??null)));}}));
 }
 log(JSON.stringify({vintage_web:real?'real':'simulacro',...res}));
 return {res,guardar,sacar,retirar};
}
const leerJson=(ruta,siNo)=>{try{return JSON.parse(readFileSync(ruta,'utf8'));}catch{return siNo;}};
const rutaFijos=process.argv.find(a=>a.startsWith('--fijos='))?.slice(8);
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)correr({fijos:rutaFijos?fijosDe(leerJson(rutaFijos,{}),leerJson(new URL('../../hermes-monitor/data/jerez-2026-12-23.json',import.meta.url),{libros:[]}).libros):new Map(),real:process.argv.includes('--real'),renovar:process.argv.includes('--renovar')}).catch(e=>{console.log(JSON.stringify({vintage_web:'error',error:e.code??String(e).slice(0,200)}));process.exit(1);});
