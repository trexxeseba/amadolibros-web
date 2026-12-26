// Lecturas que no hace falta repetir (Seba, 23/12/2026). La primera corrida medida hizo 1.637 consultas: buscaba y leía dos veces
// la ficha de cada libro (una para el precio, otra para armar el alta), a segundos de distancia, y pedía 117 veces ofertas de otros
// vendedores que Mercado Libre niega siempre. Los rechazos por exceso venían todos de esa búsqueda de fichas.
// Vive en memoria y dura lo que la corrida. Nunca guarda la búsqueda de duplicados, la identidad de la cuenta, publicaciones ni errores.
import {anotarEvitada} from '../vintage-cloud/medicion.mjs';
const MIN=60000,GUARDAR=[[/^\/products\/search$/,10*MIN],[/^\/products\/MLU\d+$/,10*MIN],[/^\/sites\/MLU\/listing_prices$/,60*MIN]];
const OFERTAS=/^\/products\/MLU\d+\/items$/,JSON_H={headers:{'Content-Type':'application/json'}};
export const NEGADAS_SEGUIDAS=3,MAX_GUARDADAS=2000;
export function conLecturasGuardadas(pedir,{now=Date.now}={}){
 const guardadas=new Map();let negadas=0,visibles=false;
 return async(url,options)=>{
  const u=new URL(url);
  if((options?.method??'GET')!=='GET'||u.origin!=='https://api.mercadolibre.com')return pedir(url,options);
  if(OFERTAS.test(u.pathname)){
   // Tres negativas seguidas y ninguna respuesta buena: en esta corrida no se pregunta más. La próxima vuelve a probar.
   if(!visibles&&negadas>=NEGADAS_SEGUIDAS){anotarEvitada(url);return new Response('{"error":"ofertas_no_visibles"}',{status:403,...JSON_H});}
   const r=await pedir(url,options);
   if(r.ok)visibles=true;else if(r.status===403)negadas++;else negadas=0;
   return r;
  }
  const ttl=GUARDAR.find(([ruta])=>ruta.test(u.pathname))?.[1];
  if(!ttl)return pedir(url,options);
  const g=guardadas.get(url);
  if(g&&g.hasta>now()){anotarEvitada(url);return new Response(g.texto,JSON_H);}
  const r=await pedir(url,options);
  if(r.status===200){try{
   const texto=await r.clone().text();JSON.parse(texto);
   guardadas.delete(url);guardadas.set(url,{texto,hasta:now()+ttl});
   if(guardadas.size>MAX_GUARDADAS)guardadas.delete(guardadas.keys().next().value);
  }catch{}}
  return r;
 };
}
