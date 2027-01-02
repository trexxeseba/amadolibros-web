// Supervisor externo en Cloudflare (worker-supervisor/): sólo lee D1 y avisa. D1 simulada con sqlite y reloj controlado.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openDatabase} from '../../scripts/vintage-local/db.mjs';
import {ejecutar,detectar,TABLA,AJENAS,FRENO,AVISO_LECTURA,VIGIA_OK,LECTURA_FRENA_MS,SERVIDOR_CALLADO_MS,SIN_BASE_CADA_MS} from '../../worker-supervisor/supervisor.js';
import entrada from '../../worker-supervisor/index.js';
import * as latido from '../../scripts/vintage-cloud/vigilancia.mjs';
import * as reglas from '../../scripts/vintage-cloud/vigilancia-reglas.mjs';
import {guardar as guardarMedida,TABLA as MEDIDAS} from '../../scripts/vintage-cloud/servidor-medidas.mjs';
import {anotar as anotarEstado,TABLA as ESTADO} from '../../scripts/vintage-cloud/servidor-estado.mjs';
import {esquema as esquemaCorridas,CORRIDAS,CANDADO} from '../../scripts/vintage-cloud/corridas.mjs';
import {markReadOk,FLAG,FLAG_AVISO_LECTURA,OK_FLAG,MS_PARA_FRENAR} from '../../scripts/vintage-cloud/vigia-pi.mjs';
import {D1_DATABASE_ID} from '../../scripts/vintage-cloud/d1.mjs';

const MIN=60000,H=60*MIN,T=Date.parse('2026-12-28T15:07:00Z');
const MEDIDA={mem_total_mb:4000,mem_disponible_mb:2000,swap_total_mb:0,swap_usado_mb:0,carga1:0.1,carga15:0.1,nucleos:2,muertos_memoria:0,presion_memoria:0,disco_libre_mb:9000};

// Un servidor sano en el instante `ahora`: medida fresca, SBS y vigía encendidos, subida terminada hace poco y vigía leyendo.
async function armar(t,ahora=T){
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const q=async(sql,params=[])=>(await db.prepare(sql).bind(...params).all()).results;
 // Nada puede salir por el fetch global: por ahí se escaparía un mail o un pedido a GitHub o a Mercado Libre.
 const original=globalThis.fetch;globalThis.fetch=async url=>{throw new Error('salida_no_prevista '+url);};t.after(()=>{globalThis.fetch=original;});
 const sano=async cuando=>{
  await guardarMedida(q,MEDIDA,cuando-2*MIN);
  await esquemaCorridas(q);
  await q(`INSERT OR REPLACE INTO ${CORRIDAS}(id,inicio,fin,estado) VALUES('servidor-1',?,?,'time_slice_done')`,[cuando-40*MIN,cuando-20*MIN]);
  process.env.VIGIA_EJECUTOR='servidor';try{await markReadOk(q,cuando-5*MIN);}finally{delete process.env.VIGIA_EJECUTOR;}
 };
 await anotarEstado(q,'sbs','encendido','abc1234',ahora-3*24*H);
 await anotarEstado(q,'vigia','encendido','abc1234',ahora-3*24*H);
 await sano(ahora);
 await q('CREATE TABLE IF NOT EXISTS ml_vintage_cloud_alerts (key TEXT PRIMARY KEY,at INTEGER NOT NULL)');
 const mails=[];
 const ir=(cuando=ahora,env={})=>ejecutar({db,env,ahora:cuando,enviar:async m=>{mails.push(m);return 'enviado';}});
 // Todo lo que hay en la base fuera de la tabla propia del supervisor.
 const foto=async()=>{const out={};for(const {name,sql} of await q("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name"))if(name!==TABLA&&!name.startsWith('sqlite_'))out[name]=[sql,await q(`SELECT * FROM ${name}`)];return JSON.stringify(out);};
 const propias=async()=>Object.fromEntries((await q(`SELECT clave,at FROM ${TABLA}`)).map(f=>[f.clave,f.at]));
 return {db,q,mails,ir,sano,foto,propias};
}
const AVISAR={SUPERVISOR_MODO:'avisar'};

test('supervisor: los nombres y umbrales que copia de otros módulos siguen siendo los de esos módulos',async t=>{
 const s=await armar(t);
 assert.deepEqual([AJENAS.medidas,AJENAS.estado,AJENAS.corridas,AJENAS.candado],[MEDIDAS,ESTADO,CORRIDAS,CANDADO]);
 assert.deepEqual([FRENO,AVISO_LECTURA,VIGIA_OK,LECTURA_FRENA_MS],[FLAG,FLAG_AVISO_LECTURA,OK_FLAG,MS_PARA_FRENAR]);
 // La tabla de marcas del vigía no se exporta: se comprueba que markReadOk escribió justo en la que lee el supervisor.
 assert.deepEqual((await s.q(`SELECT key FROM ${AJENAS.flags} ORDER BY key`)).map(f=>f.key),[OK_FLAG,OK_FLAG+'_servidor']);
 assert.match(fs.readFileSync('scripts/vintage-cloud/vigilancia.mjs','utf8'),new RegExp(`FROM ${AJENAS.avisosLatido} WHERE key=\\?.*'vigilancia-'\\+p\\.id`,'s'));
 assert.match(fs.readFileSync('worker-supervisor/wrangler.toml','utf8'),new RegExp(`database_id = "${D1_DATABASE_ID}"`));
});

test('el latido de GitHub conserva sus reglas: vigilancia.mjs exporta lo mismo que antes, ahora desde vigilancia-reglas.mjs',()=>{
 for(const k of ['evaluar','CADA_MS','ATRASO_MS','SIN_TERMINAR_MS','SIN_ALTAS_MS','SIN_ALTAS_LISTA_MS','RELANZAR_CADA_MS','VIGIA_CALLADO_MS','AVISAR_CADA_MS'])assert.equal(latido[k],reglas[k],k);
 assert.deepEqual([reglas.CADA_MS,reglas.ATRASO_MS,reglas.SIN_TERMINAR_MS,reglas.SIN_ALTAS_MS,reglas.SIN_ALTAS_LISTA_MS,reglas.RELANZAR_CADA_MS,reglas.VIGIA_CALLADO_MS,reglas.AVISAR_CADA_MS],[H,H/2,2*H,4*H,14*H,2*H,45*MIN,12*H]);
 assert.equal(typeof latido.vigilar,'function');
});

test('supervisor: con todo sano no avisa nada, deja su señal de vida y no toca ninguna tabla ajena',async t=>{
 const s=await armar(t),antes=await s.foto();
 const r=await s.ir(T,AVISAR);
 assert.deepEqual(r,{modo:'avisar',estado:'bien',problemas:[],notas:[],hecho:[]});
 assert.equal(s.mails.length,0);assert.deepEqual(await s.propias(),{latido:T});
 assert.equal(await s.foto(),antes);
});

test('supervisor: el servidor deja de dar señales (ni medidas ni estados nuevos) y avisa una sola vez por ventana',async t=>{
 const s=await armar(t),antes=await s.foto();
 // Sin nada nuevo desde T: a los 25 minutos todavía no, a los 35 sí (la última medida es de T-2).
 assert.deepEqual((await s.ir(T+25*MIN,AVISAR)).problemas,[]);
 const r=await s.ir(T+35*MIN,AVISAR);
 assert.deepEqual(r.problemas,['servidor_callado']);assert.deepEqual(r.hecho,['servidor_callado:enviado']);
 assert.equal(s.mails.length,1);assert.match(s.mails[0].asunto,/^AVISO: el servidor de Hetzner no da señales$/);assert.match(s.mails[0].texto,/desde hace 37 minutos/);
 // Las vueltas siguientes ven el mismo problema y no repiten el mail.
 for(const m of [50,65,80])assert.deepEqual((await s.ir(T+m*MIN,AVISAR)).hecho.filter(h=>/^servidor_callado/.test(h)),['servidor_callado:ya_avisado']);
 assert.equal(s.mails.filter(m=>/servidor/.test(m.asunto)).length,1);
 // Pasada la ventana de 12 horas, si sigue caído, vuelve a avisar.
 const tarde=await s.ir(T+35*MIN+12*H+MIN,AVISAR);
 assert.ok(tarde.hecho.includes('servidor_callado:enviado'));assert.equal(s.mails.filter(m=>/servidor/.test(m.asunto)).length,2);
 assert.equal(await s.foto(),antes,'sólo lee las tablas de la operación');
 // Un estado nuevo también cuenta como señal, aunque no haya medidas.
 await anotarEstado(s.q,'sbs_prueba','bien','abc1234',T+13*H);
 assert.ok(!(await s.ir(T+13*H+10*MIN,AVISAR)).problemas.includes('servidor_callado'));
 assert.equal(SERVIDOR_CALLADO_MS,30*MIN);
});

test('supervisor: sin ninguna señal previa del servidor no hay referencia y no se avisa',async t=>{
 const db=openDatabase(':memory:');t.after(()=>db.close());
 const mails=[];
 const r=await ejecutar({db,env:AVISAR,ahora:T,enviar:async m=>{mails.push(m);return 'enviado';}});
 assert.deepEqual([r.estado,r.problemas,r.notas],['bien',[],['servidor_sin_referencia']]);assert.equal(mails.length,0);
 // Ni siquiera creó las tablas de la operación: sólo la suya.
 assert.deepEqual((await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()).results.map(f=>f.name),[TABLA]);
});

test('supervisor: la subida de SBS no arranca; apagada a propósito o con freno no avisa',async t=>{
 const s=await armar(t);
 // Dos horas después el servidor sigue midiendo y el vigía leyendo, pero no hubo otra subida.
 const ahora=T+2*H;
 await guardarMedida(s.q,MEDIDA,ahora-MIN);process.env.VIGIA_EJECUTOR='servidor';try{await markReadOk(s.q,ahora-MIN);}finally{delete process.env.VIGIA_EJECUTOR;}
 const r=await s.ir(ahora,AVISAR);
 assert.deepEqual(r.problemas,['no_arranco']);assert.deepEqual(r.hecho,['no_arranco:enviado']);
 assert.match(s.mails[0].asunto,/^AVISO: la subida de SBS está atrasada$/);assert.match(s.mails[0].texto,/más de 30 minutos de atraso.*servidor de Hetzner.*No frenó ni relanzó nada/s);
 // Una subida en curso con el candado vivo no es atraso; colgada hace más de dos horas, sí.
 await s.q(`INSERT INTO ${CORRIDAS}(id,inicio) VALUES('servidor-2',?)`,[ahora-10*MIN]);
 await s.q(`INSERT INTO ${CANDADO}(id,dueno,hasta) VALUES(1,'servidor-2',?)`,[ahora+5*MIN]);
 assert.deepEqual(detectarEn(await leido(s,ahora),ahora),[]);
 assert.deepEqual(detectarEn(await leido(s,ahora),ahora,{corridas:[{id:'servidor-2',inicio:ahora-3*H,fin:null}]}),['no_termino']);
 await s.q(`DELETE FROM ${CORRIDAS} WHERE id='servidor-2'`);await s.q(`DELETE FROM ${CANDADO}`);
 // Apagada por variable, apagada en el servidor o frenada por una denuncia: el supervisor se calla, como el latido.
 const otro=ahora+13*H;
 await guardarMedida(s.q,MEDIDA,otro-MIN);process.env.VIGIA_EJECUTOR='servidor';try{await markReadOk(s.q,otro-MIN);}finally{delete process.env.VIGIA_EJECUTOR;}
 assert.deepEqual((await s.ir(otro,{...AVISAR,SUPERVISOR_SUBIDA:'no'})).problemas,[]);
 await s.q(`INSERT INTO ${AJENAS.flags}(key,value,at) VALUES(?,?,?)`,[FLAG,'{"motivo":"x"}',otro-H]);
 assert.deepEqual((await s.ir(otro,AVISAR)).problemas,[]);
 await s.q(`DELETE FROM ${AJENAS.flags} WHERE key=?`,[FLAG]);
 await anotarEstado(s.q,'sbs','apagado','abc1234',otro-MIN);
 assert.deepEqual((await s.ir(otro,AVISAR)).problemas,[]);
 assert.equal(s.mails.length,1);
});
// Lo que lee el supervisor, armado a mano para probar la regla pura con variantes.
async function leido(s,ahora){
 return {medida:(await s.q(`SELECT MAX(cuando) c FROM ${MEDIDAS}`))[0].c,estados:await s.q(`SELECT clave,valor,cuando FROM ${ESTADO}`),corridas:await s.q(`SELECT id,inicio,fin,estado,motivo FROM ${CORRIDAS} ORDER BY inicio DESC LIMIT 5`),candadoHasta:(await s.q(`SELECT hasta FROM ${CANDADO} WHERE id=1`))[0]?.hasta??0,flags:Object.fromEntries((await s.q(`SELECT key,at FROM ${AJENAS.flags}`)).map(f=>[f.key,{at:f.at}])),ahora};
}
const detectarEn=(base,ahora,cambios={})=>detectar({...base,...cambios,ahora}).problemas.map(p=>p.id);

test('supervisor: el vigía de denuncias callado; encendido en el servidor cuenta sólo su señal',async t=>{
 const s=await armar(t);
 // 50 minutos después: el servidor mide y sube, GitHub sigue leyendo denuncias, pero el vigía del servidor no lee desde T-5.
 const ahora=T+50*MIN;
 await guardarMedida(s.q,MEDIDA,ahora-MIN);
 await s.q(`INSERT OR REPLACE INTO ${CORRIDAS}(id,inicio,fin,estado) VALUES('servidor-2',?,?,'time_slice_done')`,[ahora-30*MIN,ahora-10*MIN]);
 await markReadOk(s.q,ahora-MIN);
 const r=await s.ir(ahora,AVISAR);
 assert.deepEqual(r.problemas,['vigia_callado']);assert.match(s.mails[0].asunto,/^AVISO: el vigía de denuncias no da señales$/);assert.match(s.mails[0].texto,/hecha por el servidor de Hetzner fue hace 55 minutos/);
 // Con el vigía apagado en el servidor vale la señal general, que está fresca.
 const base=await leido(s,ahora);
 assert.deepEqual(detectarEn(base,ahora,{estados:base.estados.map(e=>e.clave==='vigia'?{...e,valor:'apagado'}:e)}),[]);
 // Y sin ninguna lectura nunca no hay referencia.
 assert.deepEqual(detectarEn(base,ahora,{estados:[],flags:{}}),[]);
});

test('supervisor en "registrar" (por defecto): anota lo que hubiera avisado y no manda ningún mail',async t=>{
 const s=await armar(t);let pedidos=0;
 const r=await ejecutar({db:s.db,env:{RESEND_API_KEY:'re_prueba',SUPERVISOR_EMAIL_TO:'alguien@example.com'},ahora:T+3*H,fetcher:async()=>{pedidos++;return new Response('{}');}});
 assert.equal(r.modo,'registrar');assert.deepEqual(r.problemas,['servidor_callado','no_arranco','vigia_callado']);
 assert.deepEqual(r.hecho,['servidor_callado:solo_registro','no_arranco:solo_registro','vigia_callado:solo_registro']);
 assert.equal(pedidos,0,'ni un pedido a Resend');
 const p=await s.propias();
 assert.deepEqual(Object.keys(p).sort(),['latido','registro-no_arranco','registro-servidor_callado','registro-vigia_callado']);
 // Cualquier valor que no sea exactamente "avisar" es registrar.
 for(const modo of ['','AVISAR','si','true'])assert.equal((await ejecutar({db:s.db,env:{SUPERVISOR_MODO:modo},ahora:T+3*H,fetcher:async()=>{pedidos++;return new Response('{}');}})).modo,'registrar');
 assert.equal(pedidos,0);
 // Haber registrado no cuenta como avisado: al prenderlo, el primer mail sale.
 const prendido=await s.ir(T+3*H+15*MIN,AVISAR);
 assert.equal(s.mails.length,1);assert.match(s.mails[0].asunto,/servidor de Hetzner no da señales \(y 2 más\)$/);
 assert.deepEqual(prendido.hecho,['servidor_callado:enviado','no_arranco:enviado','vigia_callado:enviado']);
});

test('supervisor: mientras conviva con el latido de GitHub no duplica lo que el latido ya avisó',async t=>{
 const s=await armar(t),ahora=T+3*H;
 await guardarMedida(s.q,MEDIDA,ahora-MIN);
 await s.q('INSERT INTO ml_vintage_cloud_alerts(key,at) VALUES(?,?),(?,?)',['vigilancia-no_arranco',ahora-H,'vigilancia-vigia_callado',ahora-13*H]);
 const r=await s.ir(ahora,AVISAR);
 // La subida ya la avisó GitHub hace una hora; el vigía lo avisó hace 13 (fuera de la ventana), así que ese sí sale.
 assert.deepEqual(r.hecho,['no_arranco:ya_aviso_github','vigia_callado:enviado']);
 assert.equal(s.mails.length,1);assert.match(s.mails[0].asunto,/vigía/);
 // Si GitHub deja de correr, su aviso envejece y a las 12 horas el supervisor toma la posta.
 await guardarMedida(s.q,MEDIDA,ahora+11*H+5*MIN);
 assert.ok((await s.ir(ahora+11*H+6*MIN,AVISAR)).hecho.includes('no_arranco:enviado'));
});

test('supervisor: el mail sale por Resend con el destinatario del secreto; sin secretos no sale y no queda como avisado',async t=>{
 const s=await armar(t),pedidos=[];
 const fetcher=async(url,o)=>{pedidos.push({url,cuerpo:JSON.parse(o.body),auth:o.headers.Authorization});return new Response('{}',{status:200});};
 const sin=await ejecutar({db:s.db,env:AVISAR,ahora:T+35*MIN,fetcher});
 assert.deepEqual(sin.hecho,['servidor_callado:sin_credenciales']);assert.equal(pedidos.length,0);assert.equal((await s.propias())['aviso-servidor_callado'],undefined);
 const con=await ejecutar({db:s.db,env:{...AVISAR,RESEND_API_KEY:'re_prueba',SUPERVISOR_EMAIL_TO:'uno@example.com, dos@example.com'},ahora:T+50*MIN,fetcher});
 assert.ok(con.hecho.includes('servidor_callado:enviado'));assert.equal(pedidos.length,1);
 const [p]=pedidos;
 assert.equal(p.url,'https://api.resend.com/emails');assert.equal(p.auth,'Bearer re_prueba');assert.deepEqual(p.cuerpo.to,['uno@example.com','dos@example.com']);
 assert.match(p.cuerpo.subject,/^Supervisor externo: AVISO: el servidor de Hetzner no da señales/);assert.equal(p.cuerpo.scheduled_at,undefined,'sale en el momento');
 assert.match(p.cuerpo.text,/^APP: CLOUDFLARE WORKERS \(AMADO-SUPERVISOR\)/);assert.match(p.cuerpo.text,/SUPERVISOR_MODO = registrar/);
 // Si Resend falla, no queda anotado y se reintenta en la vuelta siguiente.
 const s2=await armar(t);
 const falla=await ejecutar({db:s2.db,env:{...AVISAR,RESEND_API_KEY:'re_prueba',SUPERVISOR_EMAIL_TO:'uno@example.com'},ahora:T+35*MIN,fetcher:async()=>new Response('{}',{status:500})});
 assert.deepEqual(falla.hecho,['servidor_callado:error']);assert.equal((await s2.propias())['aviso-servidor_callado'],undefined);
});

test('supervisor: si D1 no contesta avisa sin base, una vez por bloque de 3 horas; en registrar no manda nada',async()=>{
 const db={prepare(){throw new Error('D1_ERROR: no disponible');}},mails=[];
 const ir=(ahora,env=AVISAR)=>ejecutar({db,env,ahora,enviar:async m=>{mails.push(m);return 'enviado';}});
 const bloque=Math.ceil(T/SIN_BASE_CADA_MS)*SIN_BASE_CADA_MS;// 18:00 UTC
 const hechos=[];
 for(const min of [7,22,37,52,67,82,97,112,127,142,157,172,187])hechos.push((await ir(bloque+min*MIN)).hecho[0]);
 assert.deepEqual(hechos,['sin_base:enviado',...Array(11).fill('sin_base:espera'),'sin_base:enviado']);
 assert.equal(mails.length,2);assert.match(mails[0].asunto,/^AVISO: el supervisor no puede leer la base de datos$/);
 const r=await ir(bloque+3*H+7*MIN+3*H,{});
 assert.deepEqual([r.estado,r.hecho],['sin_base',['sin_base:solo_registro']]);assert.equal(mails.length,2);
});

test('supervisor: mergear no lo publica (sólo a mano y desde main) y el código nuevo no trae ningún mail escrito',async()=>{
 const dir='.github/workflows';
 const quienes=fs.readdirSync(dir).filter(f=>/worker-supervisor/.test(fs.readFileSync(`${dir}/${f}`,'utf8')));
 assert.deepEqual(quienes,['deploy-worker-supervisor.yml'],'ningún otro workflow publica ni mira esta carpeta');
 const wf=fs.readFileSync(`${dir}/deploy-worker-supervisor.yml`,'utf8');
 const disparadores=wf.slice(wf.indexOf('\non:\n'),wf.indexOf('\npermissions:'));
 assert.match(disparadores,/^\s+workflow_dispatch:/m);assert.doesNotMatch(disparadores,/^\s+(push|pull_request|pull_request_target|schedule|workflow_run|workflow_call):/m);
 assert.match(wf,/if: github\.ref == 'refs\/heads\/main'/);assert.match(wf,/^    environment:\n      name: production$/m);
 assert.match(wf,/default: registrar/);
 // El despliegue de worker-sync al mergear mira sólo sus rutas: ninguna alcanza a worker-supervisor/ ni a las reglas extraídas.
 const sync=fs.readFileSync(`${dir}/deploy-worker-sync.yml`,'utf8');
 assert.doesNotMatch(sync.slice(0,sync.indexOf('workflow_dispatch')),/supervisor|vintage-cloud|\*\*\/\*|'\*\*'/);
 const toml=fs.readFileSync('worker-supervisor/wrangler.toml','utf8');
 assert.match(toml,/^SUPERVISOR_MODO = "registrar"$/m);assert.match(toml,/^workers_dev = false$/m);
 for(const f of ['worker-supervisor/index.js','worker-supervisor/supervisor.js','worker-supervisor/wrangler.toml',`${dir}/deploy-worker-supervisor.yml`]){
  const texto=fs.readFileSync(f,'utf8');
  assert.doesNotMatch(texto,/@[a-z0-9-]+\.[a-z]{2,}/i,`${f}: sin direcciones de mail`);
  assert.doesNotMatch(texto,/440298103/,`${f}: nada de Amado Libros`);
 }
 // El Worker no importa nada que hable con Mercado Libre o GitHub, ni pausa Precio Ganador.
 const codigo=fs.readFileSync('worker-supervisor/supervisor.js','utf8');
 assert.deepEqual([...codigo.matchAll(/^import .* from '(.+)';$/gm)].map(m=>m[1]),['../scripts/vintage-cloud/vigilancia-reglas.mjs','../scripts/vintage-cloud/aviso.mjs']);
 assert.doesNotMatch(codigo,/mercadolibre|api\.github|pausar\(|relanzar\(/i);
 // Cloudflare rechaza al arrancar un módulo de entrada que exporte constantes: sólo el manejador.
 assert.deepEqual(Object.keys(await import('../../worker-supervisor/index.js')),['default']);assert.deepEqual(Object.keys(entrada),['scheduled']);
});
