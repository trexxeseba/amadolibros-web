// Sondeo de SOLO LECTURA: tiempos reales de nuestras ventas (sin datos de compradores).
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();
for(const t of ['ml_sales_orders','ml_sales_items']){
 const cols=(await q(`PRAGMA table_info(${t})`,[])).map(c=>c.name);
 console.log('COLS',t,cols.join('|'));
 const seguras=cols.filter(c=>/date|_at$|status|seller|account|cuenta|ship|deliver|entreg|despach|manufact|handling|logistic|lead/i.test(c)&&!/buyer|name|nick|email|phone|address|doc/i.test(c));
 if(!seguras.length)continue;
 const filas=await q(`SELECT ${seguras.join(',')} FROM ${t} ORDER BY rowid DESC LIMIT 3`,[]).catch(e=>[{err:e.message}]);
 console.log('MUESTRA',t,JSON.stringify(filas).slice(0,1500));
 console.log('N',t,JSON.stringify(await q(`SELECT COUNT(*) n FROM ${t}`,[])));
}
