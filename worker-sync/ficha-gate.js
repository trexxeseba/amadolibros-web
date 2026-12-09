// Control de la ficha de catálogo antes de asociarse (03/12/2026). Lo usan los dos motores de altas de Vintage:
// hermes-monitor/publicar.mjs (Hermes, NEIMOD, GLIC, Arnoia, Celesa) y worker-sync/publication-meli.js (SBS).
// Criterio pedido por Seba: lo más restrictivo posible. Ante la duda, el libro queda retenido.
// - Ficha que no se pudo leer, inactiva o que no es un libro: retenida.
// - Formato distinto de Físico (Digital, Audiolibro): retenida.
// - Ficha de texto escolar o de idiomas (Arriviamo, Dieci y Digital Society eran "Escuela y educación"): retenida.
// - Cualquier palabra de riesgo en el nombre o en los atributos de texto de la ficha (versión, subtítulo, género,
//   tipo de narración, serie, colección): retenida. "Libro estudiante + libro digital + app" estaba en BOOK_VERSION.
// - Sin ISBN en la ficha ni en la búsqueda, o con un ISBN distinto al nuestro: retenida.
import {ipRiskToPublish,normalizeText} from './ip-risk.js';

const TEXT_ATTRS=['BOOK_TITLE','BOOK_SUBTITLE','BOOK_VERSION','BOOK_GENRE','BOOK_SUBGENRES','NARRATION_TYPE','BOOK_SERIE','BOOK_COLLECTION','BOOK_SAGA','BOOK_EDITION','BOOK_FORMAT','BOOK_TYPE'];
const ESCOLAR=/\b(escuela|escolar|educacion|educativ\w*|ensenanza|aprendizaje|texto|textos|idioma|idiomas|lengua|lenguas|curso|cursos|didactic\w*|pedagog\w*|baccalaureate|examen|examenes)\b/;

const attr=(p,id)=>(p?.attributes??[]).filter(a=>a.id===id).flatMap(a=>[a.value_name,...(a.values??[]).map(v=>v?.name)]).filter(Boolean).map(String);
const digits=v=>String(v??'').replace(/[^\dX]/gi,'').toUpperCase();
// Texto de los atributos de un ítem o ficha, para el doble control después de publicar.
export function textoAtributos(obj){return TEXT_ATTRS.flatMap(id=>attr(obj,id)).join(' ');}
export function fichaIsbns(...sources){
 const out=new Set();
 for(const s of sources)for(const id of ['GTIN','ISBN'])for(const v of attr(s,id)){const d=digits(v);if(d.length>=10)out.add(d);}
 return [...out];
}

// Devuelve el motivo para retener el libro, o null si la ficha pasa. isbn es el nuestro (puede faltar en Hermes,
// donde la ficha es el origen: entonces la ficha tiene que traer su propio ISBN).
export function fichaRisk(product,{isbn=null,searchResult=null,publisher=null}={}){
 if(!product||typeof product!=='object')return 'ficha_ilegible';
 if(product.status!==undefined&&product.status!=='active')return 'ficha_inactiva';
 if(product.domain_id!=='MLU-BOOKS')return 'ficha_no_libro';
 const formatos=attr(product,'BOOK_FORMAT').map(normalizeText);
 if(formatos.some(f=>f!=='fisico'))return 'ficha_formato_no_fisico';
 const generos=[...attr(product,'BOOK_GENRE'),...attr(product,'BOOK_SUBGENRES'),...attr(product,'NARRATION_TYPE')].map(normalizeText).join(' ');
 if(ESCOLAR.test(generos))return 'ficha_escolar';
 const texto=[product.name,product.family_name,searchResult?.name,...TEXT_ATTRS.flatMap(id=>attr(product,id))].filter(Boolean).join(' ');
 const editorial=publisher||attr(product,'BOOK_PUBLISHER')[0]||attr(product,'PUBLISHER')[0]||'';
 const riesgo=ipRiskToPublish(texto,editorial);
 if(riesgo)return 'ficha_pi_'+riesgo;
 // 09/12/2026: sin editorial (ni en la ficha ni en el proveedor) no se publica: un ISBN sin editorial es la señal de copia
 // que buscan los denunciantes. Toda alta real pasa por esta ficha.
 if(!normalizeText(editorial))return 'ficha_pi_sin_editorial';
 const isbns=fichaIsbns(product,searchResult);
 if(!isbns.length)return 'ficha_sin_isbn';
 if(isbn&&!isbns.includes(digits(isbn)))return 'ficha_isbn_distinto';
 if(isbns.length>1)return 'ficha_isbn_multiple';
 return null;
}
