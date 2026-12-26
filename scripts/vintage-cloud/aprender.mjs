// El filtro que aprende de las infracciones (22/12/2026, pedido de Seba).
//
// El vigía ya guarda en D1 cada infracción que Mercado Libre le marca a Amado Vintage (2341378249), con su publicación y su subgrupo
// (duplicada, fotos, ficha de catálogo, datos de contacto, etc.). Este proceso cruza esas infracciones con los recibos de la campaña
// y aprende a nivel de libro: el ISBN de una publicación que Mercado Libre moderó queda bloqueado, así ningún publicador lo vuelve a
// dar de alta y la sincronización de stock no lo reactiva. No llama a Mercado Libre: lee y escribe solo en D1.
// Las de propiedad intelectual no pasan por acá: las atiende el vigía en el momento (elimina, pausa parecidas y frena).
//
//   node scripts/vintage-cloud/aprender.mjs [--real] [--hermes <publicadas-vintage.json>]     (sin --real solo cuenta)
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {SELLER,BLOCKED,blockItems,blockedSchema} from './vigia-pi.mjs';

const SEEN='ml_vintage_cloud_infractions_seen';
// Subgrupos de los que se aprende. Todo lo que Mercado Libre moderó por calidad o política: repetir el mismo libro repite la infracción.
export const motivoAprendido=subgroup=>{const s=String(subgroup??'').toUpperCase().replace(/[^A-Z0-9_]/g,'').slice(0,30);return s?'aprendido_'+s.toLowerCase():null;};

// filas: infracciones vistas {item_id, subgroup, ip}; recibos: Map(item_id -> isbn); yaBloqueadas: Set(item_id).
// hermes (23/12/2026): Map(item_id -> {isbn, catalog_id, fuente}) con lo publicado por Hermes, Celesa, Arnoia, novedades, GLIC y NEIMOD
// (archivo publicadas-vintage.json de la rama hermes-datos). Con eso el aprendizaje cubre todas las fuentes y no solo SBS.
// isbnsSbs: Set de ISBN con recibo de SBS, para medir cuántas duplicadas son el mismo libro publicado por dos fuentes.
export function leerHermes(publicadas){
 const m=new Map();
 for(const [clave,v] of Object.entries(publicadas??{})){
  const id=String(v?.item_id??'');if(!/^MLU\d+$/.test(id))continue;
  const isbn=/^\d{13}$/.test(String(v.ean??''))?String(v.ean):(/^[a-z]+:(\d{13})$/.exec(clave)?.[1]??null);
  m.set(id,{isbn,catalog_id:/^MLU\d+$/.test(clave)?clave:null,fuente:String(v.fuente??'hermes').replace(/[^a-z0-9_]/gi,'').slice(0,20)||'hermes'});
 }
 return m;
}
export function aprender(filas,recibos,yaBloqueadas=new Set(),hermes=new Map(),isbnsSbs=null){
 const nuevas=new Map(),resumen={infracciones:filas.length,de_la_campaña:0,ya_bloqueadas:0,sin_recibo:0,por_subgrupo:{},por_fuente:{},duplicadas:{por_fuente:{},mismo_libro_en_sbs_y_otra_fuente:0,por_dia:{}}};
 isbnsSbs??=new Set(recibos.values());const isbnsHermes=new Set([...hermes.values()].map(h=>h.isbn).filter(Boolean));
 for(const f of filas){
  const id=String(f.item_id??'');if(!/^MLU\d+$/.test(id))continue;
  if(Number(f.ip)===1)continue; // propiedad intelectual y prohibidos: los atiende el vigía
  const h=hermes.get(id),isbn=recibos.get(id)??h?.isbn??null,fuente=recibos.has(id)?'sbs':h?.fuente??null;
  if(!fuente){resumen.sin_recibo++;continue;}
  resumen.de_la_campaña++;resumen.por_fuente[fuente]=(resumen.por_fuente[fuente]??0)+1;
  if(/^DUPLIS$/i.test(String(f.subgroup??''))){resumen.duplicadas.por_fuente[fuente]=(resumen.duplicadas.por_fuente[fuente]??0)+1;{const d=String(f.created??'').slice(0,10);if(/^\d{4}-\d\d-\d\d$/.test(d))resumen.duplicadas.por_dia[d]=(resumen.duplicadas.por_dia[d]??0)+1;}if(isbn&&isbnsSbs.has(isbn)&&isbnsHermes.has(isbn))resumen.duplicadas.mismo_libro_en_sbs_y_otra_fuente++;}
  const motivo=motivoAprendido(f.subgroup);if(!motivo)continue;
  resumen.por_subgrupo[f.subgroup]=(resumen.por_subgrupo[f.subgroup]??0)+1;
  if(yaBloqueadas.has(id)){resumen.ya_bloqueadas++;continue;}
  if(!isbn&&!h?.catalog_id)continue; // sin ISBN ni ficha no hay qué bloquear
  if(!nuevas.has(id))nuevas.set(id,{item_id:id,isbn,motivo,...(h?.catalog_id&&!recibos.has(id)?{catalog_id:h.catalog_id}:{})});
 }
 return {nuevas:[...nuevas.values()],resumen};
}

export async function run({query,real=false,log=console.log,publicadasHermes=null}){
 await blockedSchema(query);
 const filas=await query(`SELECT item_id,subgroup,ip,created FROM ${SEEN} WHERE item_id IS NOT NULL`);
 const recibos=new Map();
 for(const r of await query("SELECT item_id,isbn FROM ml_vintage_pub_receipts WHERE seller_id=? AND item_id IS NOT NULL AND isbn IS NOT NULL",[SELLER]))recibos.set(String(r.item_id),String(r.isbn));
 const ya=new Set((await query(`SELECT item_id FROM ${BLOCKED}`)).map(r=>String(r.item_id)));
 const {nuevas,resumen}=aprender(filas,recibos,ya,leerHermes(publicadasHermes));
 if(real&&nuevas.length)await blockItems(query,nuevas);
 const out={aprender:real?'aplicado':'conteo',...resumen,isbn_nuevos_bloqueados:nuevas.length};
 log(JSON.stringify(out));return out;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const i=process.argv.indexOf('--hermes'),ruta=i>0?process.argv[i+1]:null;
 let publicadasHermes=null;if(ruta){try{publicadasHermes=JSON.parse(fs.readFileSync(ruta,'utf8'));}catch{console.log(JSON.stringify({aprender:'error',error:'publicadas_hermes_ilegible'}));process.exit(1);}}
 run({query:d1Client(),real:process.argv.includes('--real'),publicadasHermes}).catch(e=>{console.log(JSON.stringify({aprender:'error',error:e.code??String(e)}));process.exit(1);});
}
