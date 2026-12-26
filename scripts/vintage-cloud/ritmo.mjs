// Control de ritmo compartido de la cuenta Amado Vintage (Seba, 23/12/2026).
//
// Todos los procesos de Vintage que consultan a Mercado Libre miran la misma fila de D1 (vintage_ritmo):
//  - pausa_hasta: cuando Mercado Libre contesta "demasiados pedidos" (429) a uno, esperan todos. Se respeta el tiempo que pide.
//  - next_at: turnos. La subida reserva de a bloques; mientras ella trabaja, el resto usa lo que sobra.
//  - prioridad_hasta: marca de que la subida está activa. Sin subida, el resto va a su velocidad de siempre.
// El vigía de propiedad intelectual ("seguridad") no hace cola: sólo respeta la pausa, y no más de un minuto.
// Si D1 no contesta, cada proceso sigue con su propio ritmo: el control nunca tira abajo una corrida.
import {anotarConsulta,anotarRespuesta,anotarFalla,anotarRechazoPropio,anotarPausa,verPausa,anotarEspera} from './medicion.mjs';
export const TABLA='vintage_ritmo';
export const ESQUEMA=`CREATE TABLE IF NOT EXISTS ${TABLA} (id INTEGER PRIMARY KEY CHECK(id=1),next_at INTEGER NOT NULL DEFAULT 0,pausa_hasta INTEGER NOT NULL DEFAULT 0,golpes INTEGER NOT NULL DEFAULT 0,prioridad_hasta INTEGER NOT NULL DEFAULT 0,quien TEXT,actualizado INTEGER NOT NULL DEFAULT 0)`;
export const GAP_MS=500,BLOQUE_SUBIDA=10,BLOQUE_RESTO=2,PRIORIDAD_MS=60000;
export const PAUSA_BASE_MS=15000,PAUSA_MAX_MS=300000,OLVIDO_MS=600000,MIRAR_CADA_MS=10000;
// Cuánto espera cada uno una pausa antes de devolver el 429 a quien pidió. La subida lo recibe enseguida: su motor sabe
// esperar sin dejar un alta a medias. El vigía, pasado el minuto, pide igual: cuidar la cuenta va primero.
// Precio Ganador (precio) no espera: ante una pausa corta la tanda. Y va siempre por turnos, aunque la subida no esté corriendo.
export const ESPERA_MAX={subida:3000,resto:300000,seguridad:60000,precio:0};
export const TIPOS=Object.keys(ESPERA_MAX);

// Retry-After en segundos o en fecha; 0 si no vino.
export function esperaPedida(cabecera,ahora=Date.now()){
 if(cabecera===null||cabecera===undefined||cabecera==='')return 0;
 const s=Number(cabecera);if(Number.isFinite(s))return Math.max(0,s*1000);
 return Math.max(0,Date.parse(cabecera)-ahora)||0;
}

export function crearRitmo({query,tipo='resto',quien=tipo,now=Date.now,sleep=ms=>new Promise(r=>setTimeout(r,ms)),limiteD1Ms=5000,log=()=>{}}){
 if(!TIPOS.includes(tipo))throw new Error('tipo_de_ritmo_invalido');
 let listo=null,cupos=[],miradoAt=0,visto={pausa_hasta:0,prioridad_hasta:0},sinD1Hasta=0,cola=Promise.resolve();
 const stats={pedidos:0,n429:0,esperado_ms:0,sin_d1:0};
 const q=async(sql,params=[])=>{
  if(now()<sinD1Hasta)return null;
  let reloj;
  try{
   listo??=(async()=>{await query(ESQUEMA);await query(`INSERT OR IGNORE INTO ${TABLA}(id) VALUES(1)`);})();
   const tope=new Promise((_,no)=>{reloj=setTimeout(()=>no(new Error('ritmo_d1_lento')),limiteD1Ms);});
   return await Promise.race([(async()=>{await listo;return query(sql,params);})(),tope]);
  }catch{listo=null;stats.sin_d1++;sinD1Hasta=now()+60000;return null;}
  finally{clearTimeout(reloj);}
 };
 const mirar=async()=>{
  if(now()-miradoAt<MIRAR_CADA_MS)return;
  miradoAt=now();const r=(await q(`SELECT pausa_hasta,prioridad_hasta FROM ${TABLA} WHERE id=1`))?.[0];
  if(r)visto={pausa_hasta:Number(r.pausa_hasta)||0,prioridad_hasta:Number(r.prioridad_hasta)||0};verPausa(visto.pausa_hasta);
 };
 const dormir=async ms=>{if(ms>0){stats.esperado_ms+=ms;anotarEspera('turno',ms);await sleep(ms);}};
 // Reserva un bloque de turnos en el reloj común. false = hay una pausa puesta por otro.
 const reservar=async()=>{
  const n=tipo==='subida'?BLOQUE_SUBIDA:BLOQUE_RESTO,t=now();
  const r=await q(`UPDATE ${TABLA} SET next_at=MAX(next_at,?)+?,prioridad_hasta=MAX(prioridad_hasta,?),quien=?,actualizado=? WHERE id=1 AND pausa_hasta<=? RETURNING next_at,prioridad_hasta`,[t,n*GAP_MS,tipo==='subida'?t+PRIORIDAD_MS:0,quien,t,t]);
  if(r===null){cupos.push(...Array.from({length:n},(_,i)=>t+i*GAP_MS));return true;} // sin D1: ritmo propio
  if(!r[0]){miradoAt=0;await mirar();return false;}
  const fin=Number(r[0].next_at);visto.prioridad_hasta=Number(r[0].prioridad_hasta)||0;
  cupos.push(...Array.from({length:n},(_,i)=>fin-(n-i)*GAP_MS));return true;
 };
 // Espera el turno. Devuelve 0 si puede pedir, o los ms que faltan de una pausa más larga que lo que este proceso espera.
 const turno=()=>{
  const paso=cola.then(async()=>{
   let esperado=0;const max=ESPERA_MAX[tipo];
   for(;;){
    await mirar();
    const falta=visto.pausa_hasta-now();
    if(falta>0){
     cupos=[];
     if(esperado+falta>max)return tipo==='seguridad'?0:falta;
     log({ritmo:'pausa',quien,segundos:Math.ceil(falta/1000)});esperado+=falta;await dormir(falta+50);miradoAt=0;continue;
    }
    if(tipo==='seguridad'||tipo==='resto'&&visto.prioridad_hasta<=now())return 0;
    if(!cupos.length&&!await reservar())continue;
    if(!cupos.length)continue;
    await dormir(cupos.shift()-now());return 0;
   }
  });
  cola=paso.catch(()=>{});return paso;
 };
 const pausar=async pedida=>{
  const t=now();stats.n429++;
  const r=await q(`UPDATE ${TABLA} SET golpes=CASE WHEN ?-pausa_hasta>? THEN 1 ELSE MIN(golpes+1,6) END,pausa_hasta=MAX(pausa_hasta,?+MAX(?,MIN(?,?*(1<<(CASE WHEN ?-pausa_hasta>? THEN 0 ELSE MIN(golpes,5) END))))),quien=?,actualizado=? WHERE id=1 RETURNING pausa_hasta`,[t,OLVIDO_MS,t,Math.round(pedida),PAUSA_MAX_MS,PAUSA_BASE_MS,t,OLVIDO_MS,quien,t]);
  visto.pausa_hasta=Math.max(visto.pausa_hasta,Number(r?.[0]?.pausa_hasta)||t+Math.max(pedida,PAUSA_BASE_MS));miradoAt=now();cupos=[];anotarPausa(visto.pausa_hasta,t);
 };
 return {tipo,turno,pausar,stats};
}

const ML='https://api.mercadolibre.com/';
export const esMercadoLibre=u=>String(typeof u==='string'?u:u?.url??u).startsWith(ML);
// Envuelve fetch: sólo cambia los pedidos a la API de Mercado Libre; el resto pasa igual.
export function conRitmo(fetcher,ritmo){
 return async(url,options)=>{
  if(!esMercadoLibre(url))return fetcher(url,options);
  const t0=Date.now(),falta=await ritmo.turno();
  if(falta>0)anotarRechazoPropio(url,falta);
  if(falta>0)return new Response(JSON.stringify({error:'pausa_compartida',message:'pausa de pedidos de la cuenta'}),{status:429,headers:{'Content-Type':'application/json','retry-after':String(Math.ceil(falta/1000))}});
  ritmo.stats.pedidos++;
  // El límite de tiempo del pedido empezó a correr antes de esperar el turno: si hubo espera, se renueva. La subida no lo
  // necesita (no espera acá) y su propio límite tiene que seguir mandando sobre las altas.
  const opciones=options?.signal&&ritmo.tipo!=='subida'&&Date.now()-t0>1000?{...options,signal:AbortSignal.timeout(options.method==='POST'?60000:25000)}:options;
  const consulta=anotarConsulta(url,options);
  let res;try{res=await fetcher(url,opciones);}catch(error){anotarFalla(consulta);throw error;}
  const pedida=res.status===429?esperaPedida(res.headers.get('retry-after')):0;
  await anotarRespuesta(consulta,res,url,pedida);
  if(res.status===429)await ritmo.pausar(pedida);
  return res;
 };
}
