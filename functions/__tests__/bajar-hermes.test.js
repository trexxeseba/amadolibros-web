// La lista de Hermes se baja con credencial: con el repositorio privado, una lectura anónima falla.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';

const RAIZ=new URL('../../',import.meta.url).pathname,SCRIPT=path.join(RAIZ,'scripts/vintage-cloud/bajar-hermes.sh');
async function bajar(t,{status=200,cuerpo='{}',token='t0k'}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hermes-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const pedidos=[],srv=http.createServer((q,r)=>{pedidos.push([q.url,q.headers.authorization]);r.statusCode=status;r.end(cuerpo);});
 await new Promise(r=>srv.listen(0,'127.0.0.1',r));t.after(()=>srv.close());
 const destino=path.join(dir,'p.json');fs.writeFileSync(destino,'viejo');
 const env={PATH:process.env.PATH,ESPERA:'0',NO_PROXY:'127.0.0.1',no_proxy:'127.0.0.1',GITHUB_REPOSITORY:'a/b',GITHUB_API_URL:`http://127.0.0.1:${srv.address().port}`,...(token?{GH_TOKEN:token}:{})};
 const p=spawn('bash',[SCRIPT,destino],{env});let salida='';p.stdout.on('data',x=>salida+=x);p.stderr.on('data',x=>salida+=x);
 const rc=await new Promise(r=>p.on('close',r));
 return {rc,pedidos,salida,destino};
}
test('baja la lista con la credencial',async t=>{
 const r=await bajar(t,{cuerpo:'{"x":{"item_id":"MLU1"}}'});assert.equal(r.rc,0,r.salida);
 assert.deepEqual(r.pedidos,[['/repos/a/b/contents/publicadas-vintage.json?ref=hermes-datos','Bearer t0k']]);
 assert.deepEqual(JSON.parse(fs.readFileSync(r.destino,'utf8')),{x:{item_id:'MLU1'}});assert.ok(!r.salida.includes('t0k'));
});
test('si no la puede leer o no es una lista, falla y no deja un archivo viejo',async t=>{
 for(const caso of [{status:404},{cuerpo:''},{cuerpo:'<html>'},{cuerpo:'[]'}]){const r=await bajar(t,caso);assert.notEqual(r.rc,0,JSON.stringify(caso));assert.equal(fs.existsSync(r.destino),false);}
 assert.notEqual((await bajar(t,{token:''})).rc,0);
});
test('ningún workflow lee este repositorio sin credencial',()=>{
 const dir=path.join(RAIZ,'.github/workflows');
 for(const f of fs.readdirSync(dir).filter(x=>x.endsWith('.yml'))){
  const s=fs.readFileSync(path.join(dir,f),'utf8');
  if(s.includes('persist-credentials: false'))assert.doesNotMatch(s,/git fetch[^\n]*origin hermes-datos/,f);
  if(s.includes('bajar-hermes.sh'))assert.match(s,/GH_TOKEN: \$\{\{ github\.token \}\}/,f);
 }
});
