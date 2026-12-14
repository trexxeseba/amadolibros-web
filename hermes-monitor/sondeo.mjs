// Sondeo de SOLO LECTURA: plazos de entrega de la competencia (lo que guardó el motor de SBS) y ventas nuestras.
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();
const filas=await q("SELECT competitor_json c,competitor_at a FROM ml_vintage_cloud_stock_sync WHERE competitor_json IS NOT NULL",[]);
console.log('CON_COMPETIDOR',filas.length);
const dias={},ej=[];let reciente=0;
for(const f of filas){let c;try{c=JSON.parse(f.c);}catch{continue;}
 if(ej.length<3)ej.push(f.c.slice(0,300));
 const d=c?.days??c?.dias??null;const k=d==null?'sin_dato':d===0?'0 (inmediata)':d<=3?'1-3':d<=7?'4-7':d<=12?'8-12':d<=16?'13-16':d<=18?'17-18':d<=25?'19-25':'26+';
 dias[k]=(dias[k]||0)+1; if(Number(f.a)>Date.now()-7*86400e3)reciente++;}
console.log('DIAS',JSON.stringify(dias),'recientes7d',reciente);
console.log('EJ',ej.join('\n'));
const t=(await q("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%order%' OR name LIKE '%venta%' OR name LIKE '%sale%')",[])).map(r=>r.name);
console.log('TABLAS_VENTAS',t.join(','));
