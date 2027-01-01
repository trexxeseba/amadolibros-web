import {pathToFileURL} from 'node:url';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {BASE,TABLE,SELLER,F,START,HORA_MS,fail,safeError,syncSales,id,validateOrder,unpackNotes,noteTarget} from './core.mjs';

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function clients({env=process.env,fetcher=fetch,tokenSource}={}) {
 if(!env.AIRTABLE_TOKEN)throw fail('falta_airtable_token');
 const source=tokenSource||fuenteTokenD1(CUENTAS.vintage,{esperaMaxMs:0});
 async function json(url,options,service){
  let res;
  try{res=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(25000)});}
  catch{throw fail(service+'_transporte');}
  if(!res.ok){
   // Airtable error type and which known field names appear in the message; never the message itself.
   let extra='';
   if(service==='airtable'&&res.status===422){
    try{
     const b=await res.json();const t=String(b?.error?.type||''),m=String(b?.error?.message||'');
     const known={...F,archive:'Respaldo notas manuales ML'};
     const hit=Object.entries(known).filter(([,n])=>m.includes(n)).map(([k])=>k.toLowerCase());
     if(/^[A-Z_]{3,60}$/.test(t))extra='_'+t.toLowerCase()+(hit.length?'_'+hit.join('_'):'');
    }catch{}
   }
   throw fail(service+'_http_'+res.status+extra);
  }
  try{return await res.json();}catch{throw fail(service+'_json_invalido');}
 }
 async function mlRequest(method,path,body){
  if(!path.startsWith('/'))throw fail('ruta_invalida');
  return json('https://api.mercadolibre.com'+path,{
   method,headers:{Authorization:'Bearer '+await source.getToken(),'Content-Type':'application/json','X-Public':'true'},
   ...(body?{body:JSON.stringify(body)}:{})
  },'ml');
 }
 let lastAt=0;
 async function ar(method,path='',body){
  await sleep(Math.max(0,260-(Date.now()-lastAt)));lastAt=Date.now();
  return json('https://api.airtable.com/v0/'+BASE+'/'+TABLE+path,{
   method,headers:{Authorization:'Bearer '+env.AIRTABLE_TOKEN,'Content-Type':'application/json'},
   ...(body?{body:JSON.stringify(body)}:{})
  },'airtable');
 }
 const at={
  async list(){
   const rows=[];let offset;
   for(let page=0;page<100;page++){
    const q=new URLSearchParams({pageSize:'100',filterByFormula:"{ML Venta ID}!=''"});
    for(const field of Object.values(F))q.append('fields[]',field);
    if(offset)q.set('offset',offset);
    const d=await ar('GET','?'+q);
    if(!Array.isArray(d.records))throw fail('airtable_respuesta_invalida');
    rows.push(...d.records);
    if(!d.offset)return rows;
    offset=d.offset;
   }
   throw fail('airtable_paginacion_incompleta');
  },
  async get(recordId){
   if(!/^rec[a-zA-Z0-9]+$/.test(recordId))throw fail('registro_invalido');
   return ar('GET','/'+recordId);
  },
  async patch(recordId,fields){
   if(!/^rec[a-zA-Z0-9]+$/.test(recordId))throw fail('registro_invalido');
   return ar('PATCH','/'+recordId,{fields});
  },
  // Alta en una sola escritura, con control previo por número de venta.
  async create(fields){
   const key=id(fields[F.id]);
   const q=new URLSearchParams({pageSize:'2',filterByFormula:"{ML Venta ID}='"+key+"'"});
   const found=await ar('GET','?'+q);
   if(!Array.isArray(found.records))throw fail('airtable_respuesta_invalida');
   if(found.records.length)throw fail('airtable_venta_ya_cargada');
   const d=await ar('POST','',{records:[{fields}]});
   const row=d.records?.[0];if(!row?.id)throw fail('airtable_alta_invalida');
   return row;
  }
 };
 const ml={
  get:path=>mlRequest('GET',path),
  // Mercado Libre is read-only; seller notes belong to the team.
  reportError:code=>console.error('Sincronización: '+code),
  async search(start){
   if(!Number.isFinite(Date.parse(start))||Date.parse(start)<Date.parse(START))throw fail('fecha_inicio_invalida');
   const found=[];const to=new Date().toISOString();
   for(let offset=0;offset<10000;offset+=50){
    const q=new URLSearchParams({seller:SELLER,'order.date_created.from':start,'order.date_created.to':to,sort:'date_desc',limit:'50',offset:String(offset)});
    const d=await ml.get('/orders/search?'+q);
    if(!Array.isArray(d.results)||!Number.isInteger(d.paging?.total))throw fail('ventas_respuesta_invalida');
    for(const o of d.results){
     if(String(o.seller?.id)!==SELLER)throw fail('venta_cuenta_incorrecta');
     // Lo que la búsqueda ya contesta de cada venta. Lo que no venga queda sin definir y se pide aparte.
     found.push({id:id(o.id),status:o.status,date:o.date_created,pack:o.pack_id,shipping:o.shipping?.id});
    }
    if(offset+d.results.length>=d.paging.total)return found;
    if(!d.results.length)throw fail('ventas_paginacion_incompleta');
   }
   throw fail('ventas_superan_limite_paginacion');
  }
 };
 return {ml,at};
}
export async function probeML(){
 const {ml}=clients({env:{...process.env,AIRTABLE_TOKEN:'unused-in-read-only-probe'}});
 const me=await ml.get('/users/me');
 if(String(me.id)!==SELLER||me.site_id!=='MLU')throw fail('token_no_es_vintage');
 const ids=await ml.search(START);let notesReadable=0;
 for(const orderId of ids.slice(0,3)){
  const o=validateOrder(await ml.get('/orders/'+orderId.id),orderId.id);
  unpackNotes(await ml.get(noteTarget(o)));notesReadable++;
 }
 console.log(JSON.stringify({probe:'ml',identity:'vintage_ok',orders:ids.length,conPaquete:ids.filter(x=>x.pack!==undefined).length,conEnvio:ids.filter(x=>x.shipping).length,notesReadable}));
}
// Posponer una corrida no es una falla. Sí lo es llevar horas sin poder leer ninguna venta.
export const atrasada=(s,ahora=Date.now())=>(s.pausa||s.postergadas>0)&&!(ahora-Date.parse(s.ultima||'')<6*HORA_MS);
export async function main(){
 if(process.argv.includes('--probe-ml'))return probeML();
 const real=process.argv.includes('--real');
 if(real && process.env.GITHUB_REF!=='refs/heads/main')throw fail('escritura_solo_main');
 const {ml,at}=clients();
 const stats=await syncSales({ml,at,real});
 console.log(JSON.stringify({mode:real?'real':'prueba',...stats}));
 if(stats.pausa||stats.postergadas)console.log('Mercado Libre pidió bajar el ritmo o no alcanzó el tiempo: lo que falta sigue en la próxima corrida.');
 if(stats.errors||atrasada(stats))process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(e=>{console.error('Sincronización detenida: '+safeError(e));process.exitCode=1;});
}
