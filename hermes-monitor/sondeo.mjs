// Sondeo de SOLO LECTURA: cuenta los libros retenidos por ficha_formato_ausente.
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();
const tablas=(await q("SELECT name FROM sqlite_master WHERE type='table' AND (name LIKE '%pub%' OR name LIKE '%riesgo%')",[])).map(r=>r.name);
console.log('TABLAS',tablas.join(','));
for(const t of tablas){
 const cols=(await q(`PRAGMA table_info(${t})`,[])).map(c=>c.name);
 const c=cols.find(x=>/error_code|motivo/.test(x)); if(!c)continue;
 const filas=await q(`SELECT ${c} k,${cols.includes('state')?'state':"''"} s,COUNT(*) n FROM ${t} WHERE ${c} LIKE '%formato_ausente%' GROUP BY 1,2`,[]).catch(e=>[{k:'ERR '+e.message}]);
 console.log('T',t,cols.join('|'),JSON.stringify(filas));
}
