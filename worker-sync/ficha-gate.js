// Control de la ficha de catálogo antes de asociarse (03/12/2026). Lo usan los dos motores de altas de Vintage:
// hermes-monitor/publicar.mjs (Hermes, NEIMOD, GLIC, Arnoia, Celesa) y worker-sync/publication-meli.js (SBS).
// Criterio pedido por Seba: lo más restrictivo posible. Ante la duda, el libro queda retenido.
// - Ficha que no se pudo leer, inactiva o que no es un libro: retenida.
// - Formato distinto de Físico (Digital, Audiolibro): retenida.
// - Ficha de texto escolar o de idiomas (los casos del 03/12/2026 eran "Escuela y educación"): retenida.
// - Cualquier palabra de riesgo en el nombre o en los atributos de texto de la ficha (versión, subtítulo, género,
//   tipo de narración, serie, colección): retenida. "Libro estudiante + libro digital + app" estaba en BOOK_VERSION.
// - Sin ISBN en la ficha ni en la búsqueda, o con un ISBN distinto al nuestro: retenida.
import {riesgoVintage,normalizeText} from './ip-risk.js';

const TEXT_ATTRS=['BOOK_TITLE','BOOK_SUBTITLE','BOOK_VERSION','BOOK_GENRE','BOOK_SUBGENRES','NARRATION_TYPE','BOOK_SERIE','BOOK_COLLECTION','BOOK_SAGA','BOOK_EDITION','BOOK_FORMAT','BOOK_TYPE','BOOK_COVER'];
const GENERO_ATTRS=['BOOK_GENRE','BOOK_SUBGENRES','NARRATION_TYPE'];
const ESCOLAR=/\b(escuela|escolar|educacion|educativ\w*|ensenanza|aprendizaje|texto|textos|idioma|idiomas|lengua|lenguas|curso|cursos|didactic\w*|pedagog\w*|baccalaureate|examen|examenes)\b/;

const DIGITAL_FORMATO=/digital|e ?book|kindle|e ?pub|\bpdf\b|electronic|audio/;
const TAPA_FISICA=/\b(dura|blanda|rustica|bolsillo|cartone|encuadernad[oa]|hardcover|hardback|paperback|softcover|hard|soft|paper)\b/;
const DURA=/\b(dura|hard\w*|cartone)\b/;
const BLANDA=/\b(blanda|rustica|paper\w*|soft\w*|bolsillo)\b/;
const attr=(p,id)=>(p?.attributes??[]).filter(a=>a.id===id).flatMap(a=>[a.value_name,...(a.values??[]).map(v=>v?.name)]).filter(Boolean).map(String);
const digits=v=>String(v??'').replace(/[^\dX]/gi,'').toUpperCase();
// Texto de los atributos de un ítem o ficha, para el doble control después de publicar.
export function textoAtributos(obj){return TEXT_ATTRS.flatMap(id=>attr(obj,id)).join(' ');}
// Igual, sin los atributos de género. 18/12/2026 (Seba): "misterio" como género no frena; el control posterior usa la misma regla que la ficha.
export function textoAtributosSinGenero(obj){return TEXT_ATTRS.filter(id=>!GENERO_ATTRS.includes(id)).flatMap(id=>attr(obj,id)).join(' ');}
export function editoriales(obj){return [...attr(obj,'BOOK_PUBLISHER'),...attr(obj,'PUBLISHER')];}
// Para el control posterior a la publicación: ¿el ítem ya creado declara un formato que no es físico?
export function formatoNoFisico(obj){
 return attr(obj,'BOOK_FORMAT').some(f=>normalizeText(f)!=='fisico')||attr(obj,'BOOK_COVER').some(t=>DIGITAL_FORMATO.test(normalizeText(t)));
}
export function fichaIsbns(...sources){
 const out=new Set();
 for(const s of sources)for(const id of ['GTIN','ISBN'])for(const v of attr(s,id)){const d=digits(v);if(d.length>=10)out.add(d);}
 return [...out];
}

// Devuelve el motivo para retener el libro, o null si la ficha pasa. isbn es el nuestro (puede faltar en Hermes,
// donde la ficha es el origen: entonces la ficha tiene que traer su propio ISBN).
export function fichaRisk(product,{isbn=null,searchResult=null,publisher=null,title=null,blockedCatalogIds=null,supplierPaper=false,parent=null,copiaProveedorAprobada=false}={}){
 if(!product||typeof product!=='object')return 'ficha_ilegible';
 // 12/12/2026: estar en el catálogo no es garantía de nada. Una ficha de catálogo que ya tuvo una denuncia o un cierre queda bloqueada ella
 // misma (no sólo el ISBN): nadie la vuelve a publicar por otra vía.
 if(blockedCatalogIds?.size&&[product.id,parent?.id,searchResult?.id,searchResult?.catalog_product_id].some(id=>id&&blockedCatalogIds.has(String(id))))return 'ficha_bloqueada_por_denuncia';
 if(product.status!==undefined&&product.status!=='active')return 'ficha_inactiva';
 if(product.domain_id!=='MLU-BOOKS')return 'ficha_no_libro';
 // Una omisión en el detalle no invalida un dato explícito de la búsqueda.
 // El padre de una variante puede vetarla, pero no acredita su ISBN, tapa o formato físico.
 if(parent&&formatoNoFisico(parent))return 'ficha_formato_no_fisico';
 const fuentes=[product,searchResult].filter(Boolean);
 const alertas=parent?[...fuentes,parent]:fuentes;
 const valores=id=>fuentes.flatMap(f=>attr(f,id)).map(normalizeText);
 const formatos=valores('BOOK_FORMAT');
 if(formatos.some(f=>f!=='fisico'))return 'ficha_formato_no_fisico';
 const tapas=valores('BOOK_COVER');
 if(tapas.some(t=>DIGITAL_FORMATO.test(t)))return 'ficha_formato_no_fisico';
 const generos=alertas.flatMap(f=>['BOOK_GENRE','BOOK_SUBGENRES','NARRATION_TYPE'].flatMap(id=>attr(f,id))).map(normalizeText).join(' ');
 if(ESCOLAR.test(generos))return 'ficha_escolar';
 const texto=alertas.flatMap(f=>[f.name,f.family_name,textoAtributos(f)]).filter(Boolean).join(' ');
 const sellos=[publisher,...fuentes.flatMap(editoriales)];
 let riesgo=riesgoVintage(texto,...sellos,...editoriales(parent));
 // 18/12/2026 (Seba): "misterio" como género de la ficha (policial, suspenso) no frena. La baja de Mercado Libre del 16/12 fue
 // por la palabra en el título; en el género no aparece en la publicación. Se vuelve a mirar el texto sin los atributos de género.
 if(riesgo==='misterio'){
  const sinGenero=alertas.flatMap(f=>[f.name,f.family_name,TEXT_ATTRS.filter(id=>!GENERO_ATTRS.includes(id)).flatMap(id=>attr(f,id)).join(' ')]).filter(Boolean).join(' ');
  riesgo=riesgoVintage(sinGenero,...sellos,...editoriales(parent));
 }
 if(riesgo)return 'ficha_pi_'+riesgo;
 // La excepción manual solo es para el título del proveedor, nunca para la ficha.
 if(title){
  const delProveedor=riesgoVintage(title,publisher);
  if(delProveedor&&!(delProveedor==='copia'&&copiaProveedorAprobada===true))return 'ficha_pi_'+delProveedor;
 }
 // 09/12/2026: sin editorial (ni en la ficha ni en el proveedor) no se publica: un ISBN sin editorial es la señal de copia
 // que buscan los denunciantes. Toda alta real pasa por esta ficha.
 if(!sellos.some(normalizeText))return 'ficha_pi_sin_editorial';
 const isbns=fichaIsbns(product,searchResult);
 if(!isbns.length)return 'ficha_sin_isbn';
 if(isbn&&!isbns.includes(digits(isbn)))return 'ficha_isbn_distinto';
 if(isbns.length>1)return 'ficha_isbn_multiple';
 // Los motivos específicos van primero; estos dos van al final para no tapar a los otros.
 // 14/12/2026 (Seba): si la ficha no dice formato ni tapa pero el proveedor lo vende en papel (SBS lo publica como físico y con
 // peso; Arnoia, Celesa y Azeta son distribuidoras de libros en papel), el libro pasa. Las señales de digital ya se miraron arriba.
 if(!formatos.length&&!tapas.some(t=>TAPA_FISICA.test(t))&&supplierPaper!==true)return 'ficha_formato_ausente';
 if(tapas.some(t=>DURA.test(t))&&tapas.some(t=>BLANDA.test(t)))return 'ficha_formato_contradictorio';
 // Contradicción entre el título del proveedor (-HB / -PB) y la tapa de la ficha.
 const encuadernacion=/(?:-|–)\s*(HB|PB)\s*$/i.exec(String(title??''))?.[1]?.toUpperCase();
 if(tapas.length&&((encuadernacion==='HB'&&tapas.some(t=>BLANDA.test(t)))||(encuadernacion==='PB'&&tapas.some(t=>DURA.test(t)))))return 'ficha_formato_contradictorio';
 return null;
}
