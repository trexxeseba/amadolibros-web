// ¿El registro compartido (vintage_publicados, en D1) ya sabe todo lo que dice la lista de Hermes (publicadas-vintage.json)?
// Sólo lee: no escribe en la base ni consulta a Mercado Libre. Mientras falte un solo libro, SBS tiene que seguir leyendo la lista.
//
//   node scripts/vintage-cloud/publicados-comparar.mjs <publicadas-vintage.json>
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {d1Client} from './d1.mjs';
import {PUBLICADOS} from './publicados.mjs';

const SELLER='2341378249';
export async function comparar({query,publicadas}){
 const soloLectura=(sql,p)=>{if(!/^\s*SELECT\b/i.test(sql)||sql.includes(';'))throw Object.assign(new Error('solo_lectura'),{code:'solo_lectura'});return query(sql,p);};
 // La misma regla con que SBS lee hoy la lista (hermesIsbns, en run.mjs): campo ean, o lo que sigue al último ':' de la clave.
 // No la de la carga inicial, que es más estricta: lo que se compara es lo que SBS dejaría de mirar.
 const lista=new Map();let sinIsbn=0;
 for(const [k,v] of Object.entries(publicadas??{})){
  if(!v||typeof v!=='object'||!v.item_id)continue;
  const isbn=String(v.ean??k.split(':').pop());
  if(/^\d{13}$/.test(isbn))lista.set(isbn,String(v.item_id));else sinIsbn++;
 }
 const registro=new Map();
 for(let desde='';;){// de a tandas, para no pasar el tamaño de respuesta de la base
  const t=await soloLectura(`SELECT isbn,estado,origen,item_id FROM ${PUBLICADOS} WHERE seller_id=? AND isbn>? ORDER BY isbn LIMIT 5000`,[SELLER,desde]);
  for(const r of t)registro.set(String(r.isbn),r);
  if(t.length<5000)break;
  desde=String(t.at(-1).isbn);
 }
 let faltan=0,reservados=0,otraPublicacion=0,deSbs=0;
 for(const [isbn,item] of lista){
  const r=registro.get(isbn);
  if(!r)faltan++;                                   // SBS lo podría repetir si deja de leer la lista
  else if(r.estado!=='publicado')reservados++;      // reservado: nadie más lo crea, pero falta confirmarlo
  else{if(String(r.item_id)!==item)otraPublicacion++;if(r.origen==='sbs')deSbs++;}
 }
 // completo: ningún ISBN de la lista puede ser creado de nuevo por SBS con sólo mirar el registro.
 return {en_lista:lista.size,sin_isbn_en_lista:sinIsbn,en_registro:registro.size,faltan_en_registro:faltan,reservados_sin_confirmar:reservados,
  con_otra_publicacion:otraPublicacion,a_nombre_de_sbs:deSbs,completo:faltan===0};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
 // Sólo conteos: nada de publicaciones ni ISBN en el registro de la corrida.
 console.log(JSON.stringify({registro_vs_lista_hermes:await comparar({query:d1Client(),publicadas:JSON.parse(await fs.readFile(process.argv[2],'utf8'))})}));
}
