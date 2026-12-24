// Cambia el SKU de lo ya publicado en Amado Vintage por el código neutro (Seba, 24/12/2026: "Cambiar las viejas").
//
//   node scripts/vintage-cloud/sku-viejas.mjs <publicadas-vintage.json> [--real] [--max=700]
//   node scripts/vintage-cloud/sku-viejas.mjs --sbs [--real] [--max=700]      (los de SBS salen de los recibos de D1)
//
//   ARNOIA-/HERMES- de Arnoia, Celesa, novedades y Jerez -> NOYHA-<ISBN>; de las librerías -> XNZTRYC-<ISBN>;
//   HERMES- de Hermes, NEIMOD y GLIC -> VJRO-<ficha>; AMADO-AR- de SBS -> VZV-<ISBN> (Seba, 24/12/2026: "Cambiar las de SBS").
//
// Solo cambia el SKU, y solo si todavía es de los viejos. Después relee: si a una publicación le cambió el precio, el stock, el
// título o el estado, se anota, y con tres en una corrida se frena. También se frena si Mercado Libre niega el permiso o pide esperar.
// Las cerradas y las que están en revisión no se tocan. Lo hecho queda en D1 (vintage_sku_viejas), con el código anterior.
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {bulkItemsPath,bulkEntryItem} from '../../worker-sync/meli-bulk.js';
import {exigirVintage,exigirItemDeVintage} from '../../hermes-monitor/guardia.mjs';
import {SKU} from '../../hermes-monitor/lib.mjs';
import {SKU_SBS,SKU_SBS_VIEJO} from '../vintage-local/sku.mjs';
import {d1Client} from './d1.mjs';

export const TABLA='vintage_sku_viejas',MAX_RAROS=3,MAX_FALLOS=5;
const CAMPOS='id,seller_id,status,title,price,available_quantity,seller_custom_field,attributes';
const VIEJO=/^(?:ARNOIA|HERMES|AMADO-AR)-(.+)$/;

export function skuNuevo(viejo,p){
 const id=VIEJO.exec(String(viejo??''))?.[1];if(!id)return null;
 if(p.fuente==='sbs')return viejo===SKU_SBS_VIEJO+p.ean?SKU_SBS+p.ean:null;
 if(viejo.startsWith(SKU_SBS_VIEJO))return null;
 if(['arnoia','celesa','novedades','jerez','librerias'].includes(p.fuente))return /^\d{13}$/.test(p.ean??'')?`${p.fuente==='librerias'?SKU.librerias:SKU.arnoia}-${p.ean}`:null;
 return /^MLU\d+$/.test(id)?`${SKU.hermes}-${id}`:null;
}
const foto=i=>JSON.stringify([i.status,i.title,i.price,i.available_quantity]);
const leer=async(ml,ids)=>new Map((await ml.get(bulkItemsPath(ids,CAMPOS))).map(bulkEntryItem).filter(i=>i?.id).map(i=>[i.id,i]));

// Lo que SBS publicó en Vintage, con la misma forma que publicadas-vintage.json.
export async function publicadasSbs(query){
 const todas=[];
 for(let ultimo='';;){
  const f=await query("SELECT item_id,isbn FROM ml_vintage_pub_receipts WHERE seller_id=? AND state='published' AND item_id>? ORDER BY item_id LIMIT 5000",['2341378249',ultimo]);
  todas.push(...f.map(x=>({item_id:x.item_id,ean:x.isbn,fuente:'sbs'})));if(f.length<5000)return todas;ultimo=f.at(-1).item_id;
 }
}

export async function correr({publicadas,ml,query,real=false,max=700,pausa=ms=>new Promise(r=>setTimeout(r,ms)),ahora=Date.now,log=console.log}){
 await query(`CREATE TABLE IF NOT EXISTS ${TABLA} (item_id TEXT PRIMARY KEY,antes TEXT,ahora TEXT,resultado TEXT NOT NULL,at INTEGER NOT NULL)`);
 const hechas=new Set();
 for(let ultimo='';;){const f=await query(`SELECT item_id FROM ${TABLA} WHERE item_id>? ORDER BY item_id LIMIT 5000`,[ultimo]);f.forEach(x=>hechas.add(x.item_id));if(f.length<5000)break;ultimo=f.at(-1).item_id;}
 const pendientes=Object.values(publicadas).filter(p=>/^MLU\d+$/.test(p?.item_id??'')&&!hechas.has(p.item_id));
 const res={modo:real?'real':'simulacro',pendientes:pendientes.length,resultado:{},corte:null};
 const contar=k=>{res.resultado[k]=(res.resultado[k]??0)+1;};
 const anotar=async filas=>{if(real)for(let i=0;i<filas.length;i+=18){const g=filas.slice(i,i+18);await query(`INSERT OR REPLACE INTO ${TABLA}(item_id,antes,ahora,resultado,at) VALUES ${g.map(()=>'(?,?,?,?,?)').join(',')}`,g.flatMap(f=>[f.id,f.antes??null,f.ahora??null,f.r,ahora()]));}};
 const cortar=e=>{if([401,403,429].includes(e?.status)||/_(401|403|429)$/.test(String(e?.code)))res.corte=String(e.code??e.status);return Boolean(res.corte);};
 await exigirVintage(ml);
 let cambios=0,raros=0,fallos=0;
 for(let i=0;i<pendientes.length&&cambios<max&&!res.corte;i+=20){
  const grupo=pendientes.slice(i,i+20);let antes;
  try{antes=await leer(ml,grupo.map(p=>p.item_id));}catch(e){contar('no_se_pudo_leer');if(cortar(e)||++fallos>=MAX_FALLOS){res.corte??='muchas_fallas';}continue;}
  const filas=[],cambiadas=[];
  for(const p of grupo){
   if(cambios>=max)break;
   const it=antes.get(p.item_id);if(!it){contar('sin_datos');continue;}
   exigirItemDeVintage(it);
   const viejo=it.seller_custom_field,nuevo=skuNuevo(viejo,p);
   if(!nuevo){contar('ya_estaba_bien');filas.push({id:it.id,antes:viejo,ahora:viejo,r:'sin_cambio'});continue;}
   if(it.status==='closed'){contar('cerrada');filas.push({id:it.id,antes:viejo,ahora:viejo,r:'cerrada'});continue;}
   if(!['active','paused'].includes(it.status)){contar('en_revision');continue;}
   cambios++;
   if(!real){contar('se_cambiaria');if(cambios<=10)log(`${it.id}\t${viejo} -> ${nuevo}`);continue;}
   const atributo=(it.attributes??[]).some(a=>a.id==='SELLER_SKU'&&VIEJO.test(a.value_name??''));
   try{await ml.put(`/items/${it.id}`,{seller_custom_field:nuevo,...(atributo?{attributes:[{id:'SELLER_SKU',value_name:nuevo}]}:{})});cambiadas.push({it,viejo,nuevo});fallos=0;}
   catch(e){contar(`fallo_${e.code??'red'}`);if(cortar(e))break;if(++fallos>=MAX_FALLOS){res.corte='muchas_fallas';break;}}
  }
  if(cambiadas.length){
   const ids=cambiadas.map(c=>c.it.id);let ahoraEstan=await leer(ml,ids).catch(()=>new Map());
   if(cambiadas.some(c=>ahoraEstan.get(c.it.id)?.seller_custom_field!==c.nuevo)){await pausa(5000);ahoraEstan=await leer(ml,ids).catch(()=>new Map());}
   for(const {it,viejo,nuevo} of cambiadas){
    const d=ahoraEstan.get(it.id);
    if(d?.seller_custom_field!==nuevo){contar('sin_confirmar');continue;} // se vuelve a mirar en la próxima corrida
    const igual=foto(d)===foto(it);contar(igual?'cambiada':'cambiada_con_diferencia');
    if(cambios<=10)log(`${it.id}\t${viejo} -> ${nuevo}\t${igual?'todo lo demás igual':'DISTINTO'}`);
    if(!igual){log(`${it.id}\tdiferencia\t${foto(it)} -> ${foto(d)}`);if(++raros>=MAX_RAROS)res.corte='publicaciones_con_diferencias';}
    filas.push({id:it.id,antes:viejo,ahora:nuevo,r:igual?'cambiada':'con_diferencia'});
   }
  }
  await anotar(filas);
 }
 log(JSON.stringify({sku_viejas:res}));return res;
}

if(import.meta.url===pathToFileURL(process.argv[1]??'').href){
 const args=process.argv.slice(2),flags=args.filter(a=>a.startsWith('--')),archivo=args.find(a=>!a.startsWith('--')),max=Number(flags.find(f=>f.startsWith('--max='))?.slice(6))||700;
 (async()=>{
  const query=d1Client(),publicadas=flags.includes('--sbs')?await publicadasSbs(query):JSON.parse(await fs.readFile(archivo,'utf8'));
  const res=await correr({publicadas,query,ml:crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1}),real:flags.includes('--real'),max:Math.min(max,1000)});
  if(res.corte&&!/429/.test(res.corte))process.exitCode=1;
 })().catch(e=>{console.error('fallo',e.code??e.message);process.exit(1);});
}
