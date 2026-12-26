// 13/12/2026: carga de las listas en Cloudflare (panel de lote/piloto y Worker) desde un secreto o desde el repo privado.
import {test,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {ensureIpRiskLists} from '../ip-risk-env.js';
import {ipRiskListsLoaded,ipRiskToPublish} from '../ip-risk.js';
import {clearIpRiskLists} from '../ip-risk-lists.js';
import {LISTAS_FICTICIAS} from './fixtures/listas-ficticias.js';

beforeEach(()=>clearIpRiskLists());

test('sin secretos no carga nada y el filtro no deja publicar',async()=>{
 assert.equal(await ensureIpRiskLists({}),false);
 assert.equal(ipRiskToPublish('Cien años de soledad','X'),'lista_no_cargada');
});

test('con el secreto IP_RISK_LISTS_JSON carga las listas',async()=>{
 assert.equal(await ensureIpRiskLists({IP_RISK_LISTS_JSON:JSON.stringify(LISTAS_FICTICIAS)}),true);
 assert.ok(ipRiskListsLoaded());assert.equal(ipRiskToPublish('Libro digital','X'),'digital');
});

test('con token las baja del repo privado, una sola vez aunque lleguen varias llamadas juntas',async()=>{
 let n=0,visto;
 const fetcher=async(url,o)=>{n++;visto={url:String(url),o};return new Response(JSON.stringify(LISTAS_FICTICIAS),{status:200});};
 const env={IP_RISK_LISTS_TOKEN:'tok'};
 const r=await Promise.all([ensureIpRiskLists(env,{fetcher}),ensureIpRiskLists(env,{fetcher}),ensureIpRiskLists(env,{fetcher})]);
 assert.deepEqual(r,[true,true,true]);assert.equal(n,1);
 assert.match(visto.url,/amadolibros-privado\/contents\/filtro\/listas-pi\.json$/);assert.ok(!visto.url.includes('tok'));
 assert.equal(await ensureIpRiskLists(env,{fetcher}),true);assert.equal(n,1,'ya cargadas: no vuelve a bajar');
});

test('si falla la bajada, el JSON está mal o el repo no responde: devuelve false, nunca lanza, y el filtro sigue cerrado',async()=>{
 const env={IP_RISK_LISTS_TOKEN:'tok'};
 assert.equal(await ensureIpRiskLists(env,{fetcher:async()=>new Response('no',{status:404})}),false);
 assert.equal(await ensureIpRiskLists(env,{fetcher:async()=>{throw new Error('red');}}),false);
 assert.equal(await ensureIpRiskLists(env,{fetcher:async()=>new Response('{x',{status:200})}),false);
 assert.equal(await ensureIpRiskLists({IP_RISK_LISTS_JSON:'{roto'}),false);
 assert.equal(ipRiskToPublish('Cien años de soledad','X'),'lista_no_cargada');
});

test('el motor de publicación y la ficha cargan las listas antes de revisar',async()=>{
 const fs=await import('node:fs');
 const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
 assert.match(read('publication-engine.js'),/async function tick\(env,runId\)\{\s*await ensureIpRiskLists\(env\)/);
 assert.match(read('publication-engine.js'),/async function classify\(env,runId,isbn\)\{\s*await ensureIpRiskLists\(env\)/);
 assert.match(read('publication-meli.js'),/async function prepare\(env,row,policy,price,trace=null\)\{\s*await ensureIpRiskLists\(env\)/);
});
