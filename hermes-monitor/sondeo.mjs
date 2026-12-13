// Sondeo de LECTURA: todas las infracciones de PI que vio el vigía de Vintage, con título y editorial de cada publicación.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
const query=d1Client();
const filas=await query("SELECT item_id,subgroup,ip,created FROM ml_vintage_cloud_infractions_seen ORDER BY created");
console.log('INFRACCIONES',filas.length,'IP',filas.filter(f=>f.ip==1).length);
const pausa=ms=>new Promise(r=>setTimeout(r,ms));
const vistos=new Set();
for(const f of filas){if(!f.item_id||vistos.has(f.item_id))continue;vistos.add(f.item_id);await pausa(250);
 const it=await ml.get('/items/'+f.item_id).catch(e=>({err:e.code}));
 const ed=(it.attributes||[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a.id))?.value_name||'';
 console.log(['INF',f.item_id,f.ip,f.subgroup,f.created,it.err||it.status||'',(it.title||'').replace(/\t/g,' '),ed].join('\t'));}
