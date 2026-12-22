// El filtro que aprende de las infracciones (22/12/2026, pedido de Seba).
//
// El vigía ya guarda en D1 cada infracción que Mercado Libre le marca a Amado Vintage (2341378249), con su publicación y su subgrupo
// (duplicada, fotos, ficha de catálogo, datos de contacto, etc.). Este proceso cruza esas infracciones con los recibos de la campaña
// y aprende a nivel de libro: el ISBN de una publicación que Mercado Libre moderó queda bloqueado, así ningún publicador lo vuelve a
// dar de alta y la sincronización de stock no lo reactiva. No llama a Mercado Libre: lee y escribe solo en D1.
// Las de propiedad intelectual no pasan por acá: las atiende el vigía en el momento (elimina, pausa parecidas y frena).
//
//   node scripts/vintage-cloud/aprender.mjs [--real]     (sin --real solo cuenta)
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {SELLER,BLOCKED,blockItems,blockedSchema} from './vigia-pi.mjs';

const SEEN='ml_vintage_cloud_infractions_seen';
// Subgrupos de los que se aprende. Todo lo que Mercado Libre moderó por calidad o política: repetir el mismo libro repite la infracción.
export const motivoAprendido=subgroup=>{const s=String(subgroup??'').toUpperCase().replace(/[^A-Z0-9_]/g,'').slice(0,30);return s?'aprendido_'+s.toLowerCase():null;};

// filas: infracciones vistas {item_id, subgroup, ip}; recibos: Map(item_id -> isbn); yaBloqueadas: Set(item_id).
export function aprender(filas,recibos,yaBloqueadas=new Set()){
 const nuevas=new Map(),resumen={infracciones:filas.length,de_la_campaña:0,ya_bloqueadas:0,sin_recibo:0,por_subgrupo:{}};
 for(const f of filas){
  const id=String(f.item_id??'');if(!/^MLU\d+$/.test(id))continue;
  if(Number(f.ip)===1)continue; // propiedad intelectual y prohibidos: los atiende el vigía
  const isbn=recibos.get(id);if(!isbn){resumen.sin_recibo++;continue;}
  resumen.de_la_campaña++;
  const motivo=motivoAprendido(f.subgroup);if(!motivo)continue;
  resumen.por_subgrupo[f.subgroup]=(resumen.por_subgrupo[f.subgroup]??0)+1;
  if(yaBloqueadas.has(id)){resumen.ya_bloqueadas++;continue;}
  if(!nuevas.has(id))nuevas.set(id,{item_id:id,isbn,motivo});
 }
 return {nuevas:[...nuevas.values()],resumen};
}

export async function run({query,real=false,log=console.log}){
 await blockedSchema(query);
 const filas=await query(`SELECT item_id,subgroup,ip FROM ${SEEN} WHERE item_id IS NOT NULL`);
 const recibos=new Map();
 for(const r of await query("SELECT item_id,isbn FROM ml_vintage_pub_receipts WHERE seller_id=? AND item_id IS NOT NULL AND isbn IS NOT NULL",[SELLER]))recibos.set(String(r.item_id),String(r.isbn));
 const ya=new Set((await query(`SELECT item_id FROM ${BLOCKED}`)).map(r=>String(r.item_id)));
 const {nuevas,resumen}=aprender(filas,recibos,ya);
 if(real&&nuevas.length)await blockItems(query,nuevas);
 const out={aprender:real?'aplicado':'conteo',...resumen,isbn_nuevos_bloqueados:nuevas.length};
 log(JSON.stringify(out));return out;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 run({query:d1Client(),real:process.argv.includes('--real')}).catch(e=>{console.log(JSON.stringify({aprender:'error',error:e.code??String(e)}));process.exit(1);});
}
