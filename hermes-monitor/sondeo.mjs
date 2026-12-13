// Sondeo de LECTURA: título, editorial y estado de lo que publicó Hermes hoy.
import fs from 'node:fs/promises';
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
const ids=(await fs.readFile('hermes-monitor/ids-hoy.txt','utf8')).split('\n').filter(Boolean);
for(let i=0;i<ids.length;i+=20){const r=await ml.get('/items?ids='+ids.slice(i,i+20).join(',')).catch(e=>(console.log('ERR',e.code),[]));
 for(const e of r||[]){const it=e.body||{};const ed=(it.attributes||[]).find(a=>a.id==='BOOK_PUBLISHER')?.value_name||'';
  const idi=(it.attributes||[]).find(a=>a.id==='LANGUAGE')?.value_name||'';
  console.log(['H',it.id,it.status,it.price,it.sold_quantity,it.catalog_listing?'cat':'nocat',idi,(it.title||'').replace(/\t/g,' '),ed].join('\t'));}}
