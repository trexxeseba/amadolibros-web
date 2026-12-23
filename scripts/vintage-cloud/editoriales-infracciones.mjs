// Infracciones por editorial en Amado Vintage (2341378249). SOLO LECTURA: GET a Mercado Libre y SELECT a D1. No bloquea ni borra nada.
// 23/12/2026 (Seba: aprender por editorial). Cruza las infracciones de calidad que guarda el vigía (sin las de propiedad intelectual, que
// atiende el vigía, ni las duplicadas, que son culpa del publicador y no de la editorial) con la editorial de cada publicación, y las
// compara con cuántas publicaciones activas tiene cada editorial. La señal es la tasa: 5 sobre 20 es grave, 5 sobre 2.000 no.
//
//   node scripts/vintage-cloud/editoriales-infracciones.mjs --hermes <publicadas-vintage.json>
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {bulkItemsPath,bulkEntryItem} from '../../worker-sync/meli-bulk.js';
import {d1Client} from './d1.mjs';
import {SELLER} from './vigia-pi.mjs';
import {leerHermes} from './aprender.mjs';

export const MIN_INFRACCIONES=3,TASA_ALERTA=0.05;
export const claveEditorial=p=>String(p??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()||'(sin editorial)';
const editorialDe=it=>(it?.attributes??[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a?.id))?.value_name??'';

// infracciones: [{editorial, subgroup}]; activas: Map(clave -> cantidad). Devuelve el ranking, las que pasan el umbral primero.
export function ranking(infracciones,activas,{min=MIN_INFRACCIONES,tasa=TASA_ALERTA}={}){
 const m=new Map();
 for(const i of infracciones){const k=claveEditorial(i.editorial);const r=m.get(k)??{editorial:i.editorial||'(sin editorial)',infracciones:0,por_motivo:{}};r.infracciones++;r.por_motivo[i.subgroup]=(r.por_motivo[i.subgroup]??0)+1;m.set(k,r);}
 return [...m.entries()].map(([k,r])=>{const act=activas.get(k)??0,base=act+r.infracciones,t=r.infracciones/base;return {...r,activas:act,tasa:Math.round(t*1000)/1000,alerta:r.infracciones>=min&&t>tasa};}).sort((a,b)=>Number(b.alerta)-Number(a.alerta)||b.infracciones-a.infracciones);
}

async function leerItems(ml,ids,campos,alLeer,log){
 let noLeidas=0;
 for(let i=0;i<ids.length;i+=20){
  const g=ids.slice(i,i+20);let r=null;
  for(let n=0;n<3&&!r;n++){try{r=await ml.get(bulkItemsPath(g,campos));}catch{await new Promise(x=>setTimeout(x,2000*2**n));}}
  if(!r){noLeidas+=g.length;continue;}
  for(const e of Array.isArray(r)?r:[]){const it=bulkEntryItem(e);if(it)alLeer(it);}
  if((i/20)%200===199)log(JSON.stringify({avance:i+20,de:ids.length}));
  await new Promise(x=>setTimeout(x,120));
 }
 return noLeidas;
}

async function main(){
 const i=process.argv.indexOf('--hermes'),hermes=leerHermes(i>0?JSON.parse(fs.readFileSync(process.argv[i+1],'utf8')):null);
 const query=d1Client(),ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:2}),log=console.log;
 const recibos=new Set((await query("SELECT item_id FROM ml_vintage_pub_receipts WHERE seller_id=? AND item_id IS NOT NULL",[SELLER])).map(r=>String(r.item_id)));
 const filas=(await query("SELECT item_id,subgroup FROM ml_vintage_cloud_infractions_seen WHERE item_id IS NOT NULL AND ip=0")).filter(f=>!/^DUPLIS$/i.test(String(f.subgroup??''))&&(recibos.has(String(f.item_id))||hermes.has(String(f.item_id))));
 const editorial=new Map();
 const noLeidasInf=await leerItems(ml,[...new Set(filas.map(f=>String(f.item_id)))],'id,attributes',it=>editorial.set(it.id,editorialDe(it)),log);
 // Activas por editorial (toda la cuenta).
 const ids=[];let scroll=null;
 for(let p=0;p<800;p++){const q=new URLSearchParams({search_type:'scan',limit:'100',status:'active'});if(scroll)q.set('scroll_id',scroll);let r;try{r=await ml.get(`/users/${SELLER}/items/search?${q}`);}catch{break;}if(!Array.isArray(r?.results)||!r.results.length)break;ids.push(...r.results);scroll=r.scroll_id??null;if(!scroll)break;}
 const activas=new Map();
 const noLeidasAct=await leerItems(ml,ids,'id,status,attributes',it=>{if(it.status==='active'){const k=claveEditorial(editorialDe(it));activas.set(k,(activas.get(k)??0)+1);}},log);
 const lista=ranking(filas.filter(f=>editorial.has(String(f.item_id))).map(f=>({editorial:editorial.get(String(f.item_id)),subgroup:f.subgroup})),activas);
 log('=== EDITORIALES ===');
 log(JSON.stringify({infracciones:filas.length,con_editorial_leida:filas.filter(f=>editorial.has(String(f.item_id))).length,activas_leidas:ids.length-noLeidasAct,no_leidas:noLeidasInf+noLeidasAct,editoriales:lista.length,en_alerta:lista.filter(x=>x.alerta).length}));
 for(const x of lista.slice(0,60))log(['ED',x.alerta?'ALERTA':'-',x.editorial,x.infracciones,x.activas,x.tasa,JSON.stringify(x.por_motivo)].join('\t'));
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)main().catch(e=>{console.log(JSON.stringify({editoriales:'error',error:e.code??String(e)}));process.exit(1);});
