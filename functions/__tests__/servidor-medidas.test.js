// Medidas del servidor: se leen de un /proc de mentira y se resumen sobre una base en memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {medir,guardar,resumen,TABLA,GUARDAR_MS} from '../../scripts/vintage-cloud/servidor-medidas.mjs';

function d1(t){const db=openDatabase(':memory:');t.after(()=>db.close());return async(sql,params=[])=>{const st=db.prepare(sql).bind(...params);return /^\s*SELECT/i.test(sql)?(await st.all()).results:(await st.run(),[]);};}
function proc(t,{disp=1500000,swapLibre=2097148,oom=0,psi=true}={}){
 const d=fs.mkdtempSync(path.join(os.tmpdir(),'proc-'));t.after(()=>fs.rmSync(d,{recursive:true,force:true}));
 fs.writeFileSync(path.join(d,'meminfo'),`MemTotal:        3915000 kB\nMemFree:          200000 kB\nMemAvailable:    ${disp} kB\nSwapTotal:       2097148 kB\nSwapFree:        ${swapLibre} kB\n`);
 fs.writeFileSync(path.join(d,'loadavg'),'1.25 0.80 0.40 2/180 999\n');
 fs.writeFileSync(path.join(d,'vmstat'),`nr_free_pages 1\noom_kill ${oom}\n`);
 fs.writeFileSync(path.join(d,'cpuinfo'),'processor\t: 0\nmodel name : x\n\nprocessor\t: 1\n');
 if(psi){fs.mkdirSync(path.join(d,'pressure'));fs.writeFileSync(path.join(d,'pressure/memory'),'some avg10=0.00 avg60=0.10 avg300=1.50 total=1\nfull avg10=0.00 avg60=0.00 avg300=0.00 total=0\n');}
 return d;
}
const M={mem_total_mb:3823,swap_total_mb:2048,carga15:0.4,nucleos:2,presion_memoria:0,disco_libre_mb:30000};

test('lee memoria, intercambio, carga, núcleos y procesos muertos; sin presión de memoria sigue; sin un dato obligatorio falla',async t=>{
 const m=await medir({proc:proc(t,{disp:1024*700,swapLibre:2097148-1024*300,oom:2}),disco:25000.4});
 assert.deepEqual(m,{mem_total_mb:3823,mem_disponible_mb:700,swap_total_mb:2048,swap_usado_mb:300,carga1:1.25,carga15:0.4,nucleos:2,muertos_memoria:2,presion_memoria:1.5,disco_libre_mb:25000});
 assert.equal((await medir({proc:proc(t,{psi:false})})).presion_memoria,null);
 const roto=proc(t);fs.writeFileSync(path.join(roto,'vmstat'),'nr_free_pages 1\n');await assert.rejects(medir({proc:roto}),/medida_invalida/);
});
test('el resumen de 24 horas da lo peor: memoria mínima, intercambio máximo, muertos nuevos, reinicios y el mayor hueco sin medir',async t=>{
 const q=d1(t),ahora=Date.parse('2026-12-29T12:00:00Z'),min=60000;
 assert.deepEqual(await resumen(q,{ahora}),{medidas:0,horas:24},'sin medidas lo dice, no inventa');
 const serie=[[-300,1500,0,0.5,0],[-295,420,180,3.1,0],[-290,900,60,1.0,2],[-200,1400,0,0.2,0],[-5,1300,10,0.4,1]];// [min,disp,swap,carga,muertos]
 for(const [m,d,s,c,o] of serie)await guardar(q,{...M,mem_disponible_mb:d,swap_usado_mb:s,carga1:c,muertos_memoria:o},ahora+m*min);
 await guardar(q,{...M,mem_disponible_mb:50,swap_usado_mb:999,carga1:9,muertos_memoria:0},ahora-30*3600000);// fuera de las 24 h
 const r=await resumen(q,{ahora});
 assert.equal(r.medidas,5);assert.equal(r.mem_disponible_min_mb,420);assert.equal(r.swap_usado_max_mb,180);assert.equal(r.carga1_max,3.1);
 assert.equal(r.muertos_por_memoria,3,'2 antes del reinicio y 1 después');assert.equal(r.reinicios,1);assert.equal(r.mayor_hueco_min,195);
 assert.ok(r.cobertura<0.05,'pocas medidas: se ve que el dato es parcial');
});
test('guarda una semana y borra lo anterior',async t=>{
 const q=d1(t),ahora=Date.parse('2026-12-29T12:00:00Z');
 await guardar(q,{...M,mem_disponible_mb:1,swap_usado_mb:0,carga1:0,muertos_memoria:0},ahora-GUARDAR_MS-1000);
 await guardar(q,{...M,mem_disponible_mb:2,swap_usado_mb:0,carga1:0,muertos_memoria:0},ahora);
 assert.deepEqual((await q(`SELECT mem_disponible_mb FROM ${TABLA}`)).map(f=>f.mem_disponible_mb),[2]);
});
test('el servicio sólo mide: corre cada 5 minutos, sin privilegios, y se instala siempre encendido',()=>{
 const f=x=>fs.readFileSync(new URL('../../servidor/'+x,import.meta.url),'utf8'),s=f('systemd/vintage-medidas.service');
 assert.match(s,/^User=vintage$/m);assert.match(s,/^NoNewPrivileges=true$/m);assert.match(s,/servidor-medidas\.mjs medir$/m);assert.doesNotMatch(s,/correr-sbs|vigia|run\.mjs/);
 assert.match(f('systemd/vintage-medidas.timer'),/^OnCalendar=\*:2\/5$/m);assert.match(f('instalar.sh'),/systemctl enable --now vintage-medidas\.timer/);
});
