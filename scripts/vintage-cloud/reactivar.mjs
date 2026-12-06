// Reactivación gradual de libros oficiales con licencia (Disney, Marvel, DC, Peppa Pig...) que quedaron pausados.
// Decisión de Seba (06/12/2026), con el criterio del consultor de propiedad intelectual: un libro original con licencia
// no es lo mismo que un objeto de personaje, pero Mercado Libre lee nombres, no licencias. Por eso:
//   - como mucho 10 por corrida (una por semana);
//   - nada si el vigía tiene el freno puesto;
//   - sólo libro puro: categoría Libros, en catálogo, con ISBN, con stock, sin set/kit/juguete/stickers/acuarelas;
//   - el resto del filtro sigue igual: sólo se toleran los grupos de franquicia y marca (que son el motivo de la pausa).
// Sin --real sólo lee e informa.
//   node scripts/vintage-cloud/reactivar.mjs --lista <archivo> [--max 10] [--real]
import {CUENTAS} from '../../precio-ganador/src/config.mjs';
import {fuenteTokenD1} from '../../precio-ganador/src/token.mjs';
import {crearCliente} from '../../precio-ganador/src/ml.mjs';
import {ipRisk,normalizeText,IP_RISK_PATTERNS} from '../../worker-sync/ip-risk.js';
import {textoAtributos} from '../../worker-sync/ficha-gate.js';
import {readList,SELLER} from './pausar.mjs';
import {d1Client} from './d1.mjs';
import {brakeOn} from './vigia-pi.mjs';

export const MAX_POR_CORRIDA=10;
export const GRUPOS_LICENCIA=new Set(['franquicia','marca','marca_consumo','marca_tecnologia']);
export const SET_O_JUGUETE=/\b(set|sets|kit|kits|caja|estuche|pack|juguete|juguetes|peluche|stickers?|pegatinas|sellos|acuarelas?|marcadores|crayones|rompecabezas|puzzles?|para armar|para colorear|colorea|pinta|pintar|raspar|scratch|agua magica|activity|regalo|incluye|figuras?|munec\w*)\b/;
const RIESGOS_SIN_LICENCIA=IP_RISK_PATTERNS.filter(([g])=>!GRUPOS_LICENCIA.has(g)).map(([g,re])=>[g,new RegExp(re)]);
const norm=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const isbn=it=>(it?.attributes??[]).filter(a=>['GTIN','ISBN'].includes(a.id)).map(a=>String(a.value_name??'').replace(/\D/g,'')).find(v=>v.length>=10)??null;

// Devuelve null si se puede reactivar, o el motivo para dejarla pausada.
export function motivoParaNoReactivar(it){
 if(!it)return 'no_se_pudo_leer';
 if(String(it.seller_id)!==SELLER)return 'otra_cuenta_no_se_toca';
 if(it.status!=='paused')return 'no_esta_pausada_'+it.status;
 if((it.sub_status??[]).some(s=>/forbidden|suspended|deleted|freezed|under_review/.test(s)))return 'moderada_por_ml';
 if(it.category_id!=='MLU1196')return 'no_es_libro';
 if(it.catalog_listing!==true)return 'fuera_de_catalogo';
 if(!isbn(it))return 'sin_isbn';
 if(!(Number(it.available_quantity)>0))return 'sin_stock';
 const texto=[it.title,textoAtributos(it)].join(' ');
 if(SET_O_JUGUETE.test(norm(texto)))return 'set_o_juguete';
 const pub=(it.attributes??[]).find(a=>['BOOK_PUBLISHER','PUBLISHER'].includes(a.id))?.value_name??'';
 // Todos los grupos del filtro menos franquicia y marca: que "Batman" esté tolerado no puede tapar otra palabra de riesgo.
 if(/@/.test(texto+' '+pub))return 'filtro_arroba';
 const plano=normalizeText(texto+' '+pub);
 for(const [grupo,re] of RIESGOS_SIN_LICENCIA)if(re.test(plano))return 'filtro_'+grupo;
 const editorial=ipRisk('libro',pub);
 if(editorial&&!GRUPOS_LICENCIA.has(editorial))return 'filtro_'+editorial;
 return null;
}

export async function reactivar({ids,ml,real,max=MAX_POR_CORRIDA,frenoPuesto=async()=>null}){
 const freno=await frenoPuesto();
 if(freno)return {estado:'freno_puesto_no_se_reactiva',freno,filas:[]};
 const filas=[];let hechas=0;
 for(const id of ids){
  if(hechas>=max)break;
  const it=await ml.get(`/items/${id}`).catch(()=>null);
  const motivo=motivoParaNoReactivar(it);
  if(motivo){filas.push({id,resultado:motivo,titulo:it?.title??''});continue;}
  if(!real){filas.push({id,resultado:'se_reactivaria',titulo:it.title});hechas++;continue;}
  try{await ml.put(`/items/${id}`,{status:'active'});}catch(e){filas.push({id,resultado:'error_'+(e.code??e.status??'put'),titulo:it.title});continue;}
  const fin=await ml.get(`/items/${id}`).catch(()=>null);
  filas.push({id,resultado:fin?.status==='active'?'reactivada':'quedo_'+(fin?.status??'desconocido'),titulo:it.title});
  if(fin?.status==='active')hechas++;
 }
 return {estado:'ok',hechas,filas};
}

async function main(){
 const args=process.argv.slice(2),get=n=>args.includes(n)?args[args.indexOf(n)+1]:undefined;
 const ids=await readList(get('--lista')??'scripts/vintage-cloud/reactivar-licencias.txt');
 const max=Math.min(MAX_POR_CORRIDA,Number(get('--max')??MAX_POR_CORRIDA)||MAX_POR_CORRIDA);
 const query=d1Client();
 const ml=crearCliente(fuenteTokenD1(CUENTAS.vintage),{concurrencia:1});
 const r=await reactivar({ids,ml,real:args.includes('--real'),max,frenoPuesto:()=>brakeOn(query)});
 for(const f of r.filas)console.log('REACTIVA\t'+[f.id,f.resultado,String(f.titulo).replace(/\t/g,' ')].join('\t'));
 const cuenta={};for(const f of r.filas)cuenta[f.resultado]=(cuenta[f.resultado]??0)+1;
 console.log('=== REACTIVAR ===');console.log(JSON.stringify({estado:r.estado,lista:ids.length,max,hechas:r.hechas??0,resultados:cuenta}));
 if(r.filas.some(f=>/^error_|^quedo_/.test(f.resultado)))process.exitCode=1;
}
if(process.argv[1]?.endsWith('reactivar.mjs'))await main();
