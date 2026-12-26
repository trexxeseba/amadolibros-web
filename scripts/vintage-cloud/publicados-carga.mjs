// Carga inicial del registro compartido de publicados de Vintage (vintage_publicados) desde los dos registros viejos:
// los recibos de SBS en D1 y publicadas-vintage.json de Hermes. No pisa lo que ya esté; se puede correr más de una vez.
// No consulta a Mercado Libre.
//
//   node scripts/vintage-cloud/publicados-carga.mjs <publicadas-vintage.json>
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {esquema,importarLote,PUBLICADOS} from './publicados.mjs';

const SELLER='2341378249';
// Del registro de Hermes: sólo lo que tiene publicación y un ISBN (campo ean, o la clave cuando la clave es el ISBN).
export function filasDeHermes(publicadas){
 const filas=[];let sinIsbn=0;
 for(const [clave,v] of Object.entries(publicadas??{})){
  if(!v||typeof v!=='object'||!v.item_id)continue;
  const isbn=[v.ean,clave].map(x=>String(x??'')).find(x=>/^\d{13}$/.test(x));
  if(isbn)filas.push({isbn,origen:'hermes',itemId:v.item_id});else sinIsbn++;
 }
 return {filas,sinIsbn};
}
export async function cargar({query,publicadas,ahora=Date.now()}){
 await esquema(query);
 // SBS primero: si un libro figura en los dos registros, queda a nombre de SBS.
 const sbs=(await query("SELECT isbn,item_id FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND item_id IS NOT NULL",[SELLER])).map(r=>({isbn:r.isbn,origen:'sbs',itemId:r.item_id}));
 const h=filasDeHermes(publicadas);
 const a=await importarLote(query,sbs,{ahora}),b=await importarLote(query,h.filas,{ahora});
 const [t]=await query(`SELECT COUNT(*) n FROM ${PUBLICADOS} WHERE seller_id=?`,[SELLER]);
 return {sbs:a,hermes:{...b,sin_isbn:h.sinIsbn},total_en_registro:Number(t?.n??0)};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 const publicadas=JSON.parse(await fs.readFile(process.argv[2],'utf8'));
 // Sólo conteos: nada de publicaciones en el registro de la corrida.
 console.log(JSON.stringify(await cargar({query:d1Client(),publicadas})));
}
