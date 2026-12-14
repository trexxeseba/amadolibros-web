// Control de la ficha de catálogo antes de asociarse (03/12/2026). Lo usan los dos motores de altas de Vintage:
// hermes-monitor/publicar.mjs (Hermes, NEIMOD, GLIC, Arnoia, Celesa) y worker-sync/publication-meli.js (SBS).
// Criterio pedido por Seba: lo más restrictivo posible. Ante la duda, el libro queda retenido.
// - Ficha que no se pudo leer, inactiva o que no es un libro: retenida.
// - Formato distinto de Físico (Digital, Audiolibro): retenida.
// - Ficha de texto escolar o de idiomas (los casos del 03/12/2026 eran "Escuela y educación"): retenida.
// - Cualquier palabra de riesgo en el nombre o en los atributos de texto de la ficha (versión, subtítulo, género,
//   tipo de narración, serie, colección): retenida. "Libro estudiante + libro digital + app" estaba en BOOK_VERSION.
// - Sin ISBN en la ficha ni en la búsqueda, o con un ISBN distinto al nuestro: retenida.
import {ipRiskToPublish,normalizeText} from './ip-risk.js';

const TEXT_ATTRS=['BOOK_TITLE','BOOK_SUBTITLE','BOOK_VERSION','BOOK_GENRE','BOOK_SUBGENRES','NARRATION_TYPE','BOOK_SERIE','BOOK_COLLECTION','BOOK_SAGA','BOOK_EDITION','BOOK_FORMAT','BOOK_TYPE','BOOK_COVER'];
const ESCOLAR=/\b(escuela|escolar|educacion|educativ\w*|ensenanza|aprendizaje|texto|textos|idioma|idiomas|lengua|lenguas|curso|cursos|didactic\w*|pedagog\w*|baccalaureate|examen|examenes)\b/;

const DIGITAL_FORMATO=/digital|e-?book|kindle|epub|\bpdf\b|electronic|audio/;
const TAPA_FISICA=/\b(dura|blanda|rustica|rustica|bolsillo|cartone|tapa|encuadernad\w*|hardcover|paperback|hard|soft|paper)\b/;
const DURA=/\b(dura|hard\w*|cartone)\b/;
const BLANDA=/\b(blanda|rustica|paper\w*|soft\w*|bolsillo)\b/;
const attr=(p,id)=>(p?.attributes??[]).filter(a=>a.id===id).flatMap(a=>[a.value_name,...(a.values??[]).map(v=>v?.name)]).filter(Boolean).map(String);
const digits=v=>String(v??'').replace(/[^\dX]/gi,'').toUpperCase();
// Texto de los atributos de un ítem o ficha, para el doble control después de publicar.
export function textoAtributos(obj){return TEXT_ATTRS.flatMap(id=>attr(obj,id)).join(' ');}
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
export function fichaRisk(product,{isbn=null,searchResult=null,publisher=null,title=null,blockedCatalogIds=null,supplierPaper=false}={}){
 if(!product||typeof product!=='object')return 'ficha_ilegible';
 // 12/12/2026: estar en el catálogo no es garantía de nada. Una ficha de catálogo que ya tuvo una denuncia o un cierre queda bloqueada ella
 // misma (no sólo el ISBN): nadie la vuelve a publicar por otra vía.
 if(blockedCatalogIds?.size&&[product.id,searchResult?.id,searchResult?.catalog_product_id].some(id=>id&&blockedCatalogIds.has(String(id))))return 'ficha_bloqueada_por_denuncia';
 if(product.status!==undefined&&product.status!=='active')return 'ficha_inactiva';
 if(product.domain_id!=='MLU-BOOKS')return 'ficha_no_libro';
 const formatos=attr(product,'BOOK_FORMAT').map(normalizeText);
 if(formatos.some(f=>f!=='fisico'))return 'ficha_formato_no_fisico';
 // 12/12/2026: el formato físico tiene que estar confirmado. Alcanza con BOOK_FORMAT=Físico, o sin BOOK_FORMAT con una tapa
 // reconocida (dura o blanda). Ficha sin ninguna de las dos: retenida (antes pasaba). Una tapa digital o desconocida no confirma.
 const tapas=attr(product,'BOOK_COVER').map(normalizeText);
 if(tapas.some(t=>DIGITAL_FORMATO.test(t)))return 'ficha_formato_no_fisico';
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
 // Los motivos específicos van primero; estos dos van al final para no tapar a los otros.
 // 14/12/2026 (Seba): si la ficha no dice formato ni tapa pero el proveedor lo vende en papel (SBS lo publica como físico y con
 // peso; Arnoia, Celesa y Azeta son distribuidoras de libros en papel), el libro pasa. Las señales de digital ya se miraron arriba.
 if(!formatos.length&&!tapas.some(t=>TAPA_FISICA.test(t))&&!supplierPaper)return 'ficha_formato_ausente';
 // Contradicción entre el título del proveedor (-HB / -PB) y la tapa de la ficha.
 const encuadernacion=/(?:-|–)\s*(HB|PB)\s*$/i.exec(String(title??''))?.[1]?.toUpperCase();
 if(tapas.length&&((encuadernacion==='HB'&&tapas.some(t=>BLANDA.test(t)))||(encuadernacion==='PB'&&tapas.some(t=>DURA.test(t)))))return 'ficha_formato_contradictorio';
 return null;
}
