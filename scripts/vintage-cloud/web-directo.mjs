// SBS directo a amadolibros.com, sin pasar por Mercado Libre (Seba, 26/12/2026). PASO 1: solo medir.
// Precio: el que tendría en Vintage (quoteMercadoLibre con la política vigente, sin rival) más 20 %, igual que web.mjs.
// Lee D1 y la ficha pública de la tienda de SBS para una muestra. No escribe nada, no usa Mercado Libre y no imprime costos ni títulos.
import '../lib/ip-risk-auto.mjs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {quoteMercadoLibre,normalizeSupplierRow} from '../../worker-sync/publication-policy.js';
import {vintageCompetitivePolicy} from '../../worker-sync/vintage-pricing.js';
import {supplierBookMetadata} from '../../worker-sync/publication-book-metadata.js';
import {bookIsbn} from '../../worker-sync/isbn.js';
import {riesgoVintage} from '../../worker-sync/ip-risk.js';
import {ipRiskListsLoaded} from '../../worker-sync/ip-risk-lists.js';
import {isGenericAuthor} from '../../functions/_shared/generic-author.js';
import {TABLA_WEB} from '../../functions/_shared/vintage-web.js';
import {d1Client} from './d1.mjs';
import {SELLER,blockedIsbns} from './vigia-pi.mjs';
import {isbnsDeLaWeb,precioWeb} from './web.mjs';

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
  return {filas,fecha:f.source_date};
 }
 throw problema('sin_lista_sbs_vigente'); // una lista vieja o incompleta no sirve para poner precio
}
async function columna(query,sql,p=[]){return new Set((await query(sql,p)).map(r=>String(r.isbn)));}

export async function medir({query=d1Client(),ahora=Date.now(),muestra=300,enLaWeb=isbnsDeLaWeb,ficha=supplierBookMetadata,filtroListo=ipRiskListsLoaded,pausa=500,log=console.log}={}){
 if(!filtroListo())throw problema('listas_pi_no_cargadas');
 const [run]=await query('SELECT policy_json FROM ml_vintage_pub_runs WHERE seller_id=? ORDER BY updated_at DESC LIMIT 1',[String(SELLER)]);
 if(!run)throw problema('sin_politica');
 const politica=vintageCompetitivePolicy(JSON.parse(run.policy_json)),{filas,fecha}=await listaSbs(query,ahora);
 const enWeb=new Set([...await enLaWeb(),...await columna(query,`SELECT isbn FROM ${TABLA_WEB}`)]);
 const ctx={enWeb,bloqueados:await blockedIsbns(query),frenados:await columna(query,"SELECT isbn FROM vintage_cola WHERE estado='apartado' AND motivo LIKE 'ip\\_risk\\_%' ESCAPE '\\'")};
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
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)medir({muestra:Math.min(1000,Number(process.argv.find(a=>a.startsWith('--muestra='))?.slice(10))||300)}).catch(e=>{console.error(JSON.stringify({web_directo:'error',codigo:e?.code??'error'}));process.exitCode=1;});
