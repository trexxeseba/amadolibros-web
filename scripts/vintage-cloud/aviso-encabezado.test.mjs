import test from 'node:test';
import assert from 'node:assert/strict';
import {sendMail,fichaMail,FICHAS} from './aviso.mjs';
import {conEncabezado} from '../ops/send-report-email.mjs';

const capturar=()=>{const c={};c.fetcher=async(_u,o)=>{c.body=JSON.parse(o.body);return new Response('{}',{status:200});};return c;};
const env={RESEND_API_KEY:'k',VINTAGE_EMAIL_TO:'a@example.com'};

test('todo mail sale con APP, PROYECTO y COMETIDO arriba y cómo desactivarlo abajo',async()=>{
 for(const prefijo of [...Object.keys(FICHAS),'Algo nuevo']){
  const c=capturar();
  assert.equal(await sendMail({asunto:'x',texto:'cuerpo',prefijo,fetcher:c.fetcher,env}),'enviado');
  const lineas=c.body.text.split('\n');
  assert.match(lineas[0],/^APP: /);assert.match(lineas[1],/^PROYECTO: /);assert.match(lineas[2],/^COMETIDO: /);
  assert.equal(lineas.slice(0,3).join(''),lineas.slice(0,3).join('').toUpperCase());
  assert.match(c.body.text,/cuerpo[\s\S]*Cómo desactivarlo o modificarlo:\n- /);
  assert.match(c.body.html,/<b>APP: /);
 }
});
test('el workflow puede poner su propia ficha',()=>{
 const f=fichaMail('Vintage nube',{MAIL_PROYECTO:'Otro',MAIL_COMETIDO:'Otra cosa',MAIL_DESACTIVAR:'uno|dos'});
 assert.deepEqual([f.proyecto,f.cometido,f.desactivar],['Otro','Otra cosa',['uno','dos']]);
});
test('un texto que ya trae encabezado no se envuelve dos veces',async()=>{
 const c=capturar();
 await sendMail({asunto:'x',texto:'**APP: AMADO LIBROS - PROYECTO: P - COMETIDO: C**\nhola',prefijo:'Amado Libros',fetcher:c.fetcher,env});
 assert.equal(c.body.text.match(/APP:/g).length,1);
});
test('los informes en markdown llevan encabezado en negrita y pie',()=>{
 const md=conEncabezado('# Informe',{subject:'Informe diario',env:{}});
 assert.match(md,/^\*\*APP: GITHUB ACTIONS DE AMADOLIBROS-WEB\*\*\n\n\*\*PROYECTO: .+\*\*\n\n\*\*COMETIDO: INFORME DIARIO\*\*/);
 assert.match(md,/# Informe[\s\S]*Cómo desactivarlo o modificarlo:\n\n- /);
 assert.equal(conEncabezado(md,{env:{}}),md);
});
