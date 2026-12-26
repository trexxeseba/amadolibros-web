// Lecturas de Mercado Libre con las escrituras cortadas en la salida a la red: sólo GET, sólo estas rutas y con tope.
//
// Pedidos por corrida: 4 (/users/me, infracciones, denuncias, avisos). El dueño del token, la reputación y el estado de la
// cuenta salen de la misma respuesta de /users/me. No se pide la muestra de competencia (20 pedidos, al azar: no se puede
// comparar), ni el título, ni el barrido de publicaciones parecidas. Sin reintentos ante un error.
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
import {crearRitmo,conRitmo,TABLA as RITMO} from '../scripts/vintage-cloud/ritmo.mjs';
import {SELLER,ESPERA_PERMISO_MS,mlReaders} from '../scripts/vintage-cloud/vigia-pi.mjs';
import {SOMBRA} from './consultas.js';

export const TOPE_PEDIDOS=6,MAX_PAGINAS=3;
const ML='https://api.mercadolibre.com',CLOUDFLARE='https://api.cloudflare.com/';
const PERMITIDAS=new Set(['/users/me',`/moderations/infractions/${SELLER}`,'/moderations/pppi/cases','/communications/notices']);
const problema=code=>Object.assign(new Error(code),{code});
const json=x=>new Response(JSON.stringify(x),{status:200,headers:{'Content-Type':'application/json'}});

// Lo último antes de la red: acá no pasa una escritura aunque la pida alguien más arriba.
export function soloLectura(fetcher,cuenta={pedidos:0}){
 return async(url,options={})=>{
  const u=new URL(String(url)),metodo=String(options.method??'GET').toUpperCase();
  if(u.origin!==ML||!PERMITIDAS.has(u.pathname))throw problema('ruta_no_permitida');
  if(metodo!=='GET'||options.body)throw problema('escritura_no_permitida');
  if(cuenta.pedidos>=TOPE_PEDIDOS)throw problema('tope_de_pedidos');
  cuenta.pedidos++;
  return fetcher(url,options);
 };
}

export async function hayPausa(consultas,ahora){
 const hay=await consultas.leer("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[RITMO]);
 if(!hay.length)return false;
 return Number((await consultas.leer(`SELECT pausa_hasta FROM ${RITMO} WHERE id=1`))[0]?.pausa_hasta??0)>ahora;
}

export function crearLecturas({consultas,fetcher,sleep}){
 const cuenta={pedidos:0};let yo=null;
 // 'precio' es el que más cede: siempre por turnos y, si hay una pausa puesta, no pide.
 const ritmo=crearRitmo({query:consultas.ritmo,tipo:'precio',quien:'vintage-vigia-sombra',...(sleep?{sleep}:{})});
 const aML=conRitmo(soloLectura(fetcher,cuenta),ritmo);
 const salida=async(url,options={})=>{
  const u=new URL(String(url));
  // fuenteTokenD1 lee la fila por la API de Cloudflare: acá se contesta con el binding (sólo SELECT, sólo esa tabla).
  if(String(url).startsWith(CLOUDFLARE)){
   const {sql,params}=JSON.parse(options.body);
   if(!/^SELECT access_token, access_expires_at FROM ml_oauth_sellers /.test(sql))throw problema('consulta_de_token_no_permitida');
   return json({success:true,result:[{results:await consultas.leer(sql,params)}]});
  }
  // Mismo dueño, mismos datos: /users/me ya trajo el estado y la reputación.
  if(u.pathname===`/users/${SELLER}`&&yo&&(options.method??'GET')==='GET')return json(yo);
  const res=await aML(url,options);
  if(u.pathname==='/users/me'&&res.ok){const me=await res.clone().json().catch(()=>null);if(me)yo={id:me.id,status:me.status,seller_reputation:me.seller_reputation};}
  return res;
 };
 const espera=sleep?{sleep}:{};
 const fuente=fuenteTokenD1(CUENTAS.vintage,{accountId:'binding',apiTokens:['binding'],fetcher:salida,esperaMaxMs:ESPERA_PERMISO_MS,...espera});
 const cliente=crearCliente(fuente,{fetcher:salida,concurrencia:1,intentos:1,...espera});
 // Sin query: mlReaders no arma la reacción real ni la muestra de competencia.
 const readers=mlReaders(null,{cliente:{get:cliente.get}});
 // Vienen las más nuevas primero: apenas una página trae algo conocido, no se pide la siguiente.
 let seguir=true;
 const getInfractions=async offset=>{
  if(!seguir)return [];
  const lista=await readers.getInfractions(offset),ids=lista.map(i=>String(i?.id??'')).filter(Boolean);
  if(ids.length&&(await consultas.leer(`SELECT id FROM ${SOMBRA.vistos} WHERE id IN (${ids.map(()=>'?').join(',')}) LIMIT 1`,ids)).length)seguir=false;
  return lista;
 };
 return {cuenta,getInfractions,getCases:readers.getCases,getNotices:readers.getNotices,getReputation:readers.getReputation,getAccountStatus:readers.getAccountStatus};
}
