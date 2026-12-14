// Sondeo de SOLO LECTURA: dónde quedaron los retenidos por ficha_formato_ausente.
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();
const isbns=(await q("SELECT isbn FROM ml_vintage_en_riesgo WHERE motivo='ficha_formato_ausente' AND origen='sbs_ficha'",[])).map(r=>r.isbn);
console.log('N',isbns.length);
for(const t of ['ml_vintage_pub_receipts','ml_vintage_pub_jobs','ml_vintage_pub_index','ml_vintage_pub_verifications']){
 const cols=(await q(`PRAGMA table_info(${t})`,[])).map(c=>c.name);
 if(!cols.includes('isbn')){console.log('T',t,'sin isbn',cols.join('|'));continue;}
 const sel=['state','error_code','status','reason'].filter(c=>cols.includes(c));
 const filas=await q(`SELECT ${sel.join(',')||"'x'"},COUNT(*) n FROM ${t} WHERE isbn IN (${isbns.map(()=>'?').join(',')}) GROUP BY ${sel.map((_,i)=>i+1).join(',')||1}`,isbns).catch(e=>[{err:e.message}]);
 console.log('T',t,cols.join('|'),JSON.stringify(filas));
}
