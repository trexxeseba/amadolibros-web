// Sondeo de LECTURA: ¿Planeta o Penguin Random House tienen tienda oficial o venden en Mercado Libre Uruguay?
import {CUENTAS} from '../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../precio-ganador/src/token.mjs';
import {crearCliente} from '../precio-ganador/src/ml.mjs';
const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
const get=async p=>{try{return await ml.get(p);}catch(e){console.log('ERR',p,e.code);return null;}};
for(const q of ['planeta','penguin random house','alfaguara','editorial planeta','debolsillo','seix barral']){
 for(const extra of ['&official_store=all','']){
  const r=await get(`/sites/MLU/search?category=MLU1196&q=${encodeURIComponent(q)}&limit=50${extra}`);
  if(!r)continue;
  const tiendas={},vend={};
  for(const it of r.results||[]){if(it.official_store_id)tiendas[it.official_store_id+' '+(it.official_store_name||'')]=(tiendas[it.official_store_id+' '+(it.official_store_name||'')]||0)+1;const s=it.seller?.nickname||it.seller?.id;vend[s]=(vend[s]||0)+1;}
  console.log('Q',q,extra||'(todas)','total',r.paging?.total,'TIENDAS',JSON.stringify(tiendas),'VENDEDORES',JSON.stringify(Object.entries(vend).sort((a,b)=>b[1]-a[1]).slice(0,12)));
  const f=(r.available_filters||[]).concat(r.filters||[]).find(x=>x.id==='official_store');if(f)console.log('FILTRO_TIENDAS',JSON.stringify(f.values?.slice(0,30)));
 }
}
for(const n of ['PLANETADELIBROS','EDITORIALPLANETA','PENGUINRANDOMHOUSE','PLANETA LIBROS','PRHGE']){const r=await get(`/sites/MLU/search?nickname=${encodeURIComponent(n)}&limit=1`);console.log('NICK',n,r?.paging?.total??'-',r?.seller?.id??'');}
