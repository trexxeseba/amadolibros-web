// 13/12/2026: las listas del filtro viven en el repositorio privado; el código público sólo las carga y falla cerrado.
import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {cargarListasPI,REPO_PRIVADO,RUTA_LISTAS} from '../../scripts/lib/ip-risk-auto.mjs';
import {LISTAS_FICTICIAS} from '../../worker-sync/__tests__/fixtures/listas-ficticias.js';
import {ipRisk,ipRiskToPublish,ipRiskListsLoaded} from '../../worker-sync/ip-risk.js';
import {clearIpRiskLists} from '../../worker-sync/ip-risk-lists.js';

afterEach(()=>clearIpRiskLists());
const tmp=()=>{const d=fs.mkdtempSync(path.join(os.tmpdir(),'listas-'));return d;};

test('sin ninguna fuente configurada no carga nada y el filtro falla cerrado',async()=>{
 assert.equal(await cargarListasPI({env:{}}),null);
 assert.equal(ipRiskListsLoaded(),false);
 assert.equal(ipRiskToPublish('Cien años de soledad','X'),'lista_no_cargada');
});

test('IP_RISK_LISTS_FILE: carga las listas desde un archivo',async()=>{
 const f=path.join(tmp(),'listas.json');fs.writeFileSync(f,JSON.stringify(LISTAS_FICTICIAS));
 const r=await cargarListasPI({env:{IP_RISK_LISTS_FILE:f}});
 assert.equal(r.grupos,LISTAS_FICTICIAS.patrones.length);assert.equal(ipRisk('Libro digital'),'digital');
});

test('con token: baja filtro/listas-pi.json del repositorio privado, con el token en el encabezado y no en la dirección',async()=>{
 let visto;
 const fetcher=async(url,opts)=>{visto={url:String(url),opts};return new Response(JSON.stringify(LISTAS_FICTICIAS),{status:200});};
 await cargarListasPI({env:{ESTADO_TOKEN:'tok-de-prueba'},fetcher});
 assert.match(visto.url,new RegExp(`/repos/${REPO_PRIVADO}/contents/${RUTA_LISTAS.replace('/','\\/')}`));
 assert.ok(!visto.url.includes('tok-de-prueba'));assert.equal(visto.opts.headers.Authorization,'Bearer tok-de-prueba');
 assert.ok(ipRiskListsLoaded());
});

test('una fuente configurada que falla DETIENE el proceso en vez de seguir sin filtro',async()=>{
 await assert.rejects(()=>cargarListasPI({env:{ESTADO_TOKEN:'x'},fetcher:async()=>new Response('no',{status:404})}),/listas_pi_http_404/);
 await assert.rejects(()=>cargarListasPI({env:{ESTADO_TOKEN:'x'},fetcher:async()=>{throw new Error('red');}}),/listas_pi_sin_red/);
 await assert.rejects(()=>cargarListasPI({env:{ESTADO_TOKEN:'x'},fetcher:async()=>new Response('{no es json',{status:200})}),/listas_pi_json_invalido/);
 await assert.rejects(()=>cargarListasPI({env:{IP_RISK_LISTS_FILE:'/no/existe.json'}}),/listas_pi_archivo_ilegible/);
 await assert.rejects(()=>cargarListasPI({env:{ESTADO_TOKEN:'x'},fetcher:async()=>new Response(JSON.stringify({patrones:[]}),{status:200})}),/listas_invalidas/);
 assert.equal(ipRiskListsLoaded(),false);
});

test('todo punto de entrada que usa el filtro carga las listas antes',()=>{
 const read=f=>fs.readFileSync(new URL('../../'+f,import.meta.url),'utf8');
 for(const f of ['hermes-monitor/publicar.mjs','scripts/vintage-cloud/run.mjs','scripts/vintage-cloud/vigia-pi.mjs','scripts/vintage-cloud/pausar.mjs','scripts/vintage-cloud/pausar-ebook.mjs','scripts/vintage-cloud/moderadas.mjs','scripts/vintage-local/engine.mjs','scripts/mercadolibre/auditoria-pi-libros.mjs'])
  assert.match(read(f),/import '\.\.\/(\.\.\/)?(scripts\/)?lib\/ip-risk-auto\.mjs'|ip-risk-auto\.mjs/,f);
});

test('los workflows que corren el filtro pasan el token del repositorio privado',()=>{
 for(const w of ['hermes-publicar','libros-auditoria-pi','vintage-moderadas','vintage-nube','vintage-pausar','vintage-vigia'])
  assert.match(fs.readFileSync(new URL(`../../.github/workflows/${w}.yml`,import.meta.url),'utf8'),/IP_RISK_LISTS_TOKEN:\s*\$\{\{\s*secrets\.ESTADO_TOKEN\s*\}\}/,w);
});
