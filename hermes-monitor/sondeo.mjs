// Sondeo temporal de solo lectura: infracciones PI vistas por el vigía desde el 02/12 y estado del freno.
import {d1Client} from '../scripts/vintage-cloud/d1.mjs';
const q=d1Client();const desde=Date.parse('2026-12-02T03:00:00Z');
console.log('vistas_desde_0212',JSON.stringify(await q('SELECT id,item_id,subgroup,ip,created,seen_at FROM ml_vintage_cloud_infractions_seen WHERE seen_at>=? ORDER BY seen_at',[desde])));
console.log('flags',JSON.stringify(await q('SELECT key,value,at FROM ml_vintage_cloud_flags')));
