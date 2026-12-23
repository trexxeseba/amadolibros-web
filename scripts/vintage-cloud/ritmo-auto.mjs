// Pone el control de ritmo compartido (ritmo.mjs) a cualquier proceso de Vintage sin tocar su código, que en parte
// comparte con Amado Libros. Los workflows de Vintage lo cargan en el paso que consulta a Mercado Libre:
//   NODE_OPTIONS: --import=${{ github.workspace }}/scripts/vintage-cloud/ritmo-auto.mjs
//   VINTAGE_RITMO: subida | resto | seguridad
// Sin esa variable, sin los secretos de Cloudflare o con "robusto": false en campaign.json, no hace nada.
import fs from 'node:fs';
import {d1Client} from './d1.mjs';
import {crearRitmo,conRitmo,TIPOS} from './ritmo.mjs';

const tipo=process.env.VINTAGE_RITMO;
let robusto=false;
try{robusto=JSON.parse(fs.readFileSync(new URL('../vintage-local/campaign.json',import.meta.url),'utf8')).nube?.robusto===true;}catch{}
if(robusto&&TIPOS.includes(tipo)&&process.env.CLOUDFLARE_ACCOUNT_ID&&(process.env.CLOUDFLARE_ADMIN_API_TOKEN||process.env.CLOUDFLARE_API_TOKEN)){
 const original=globalThis.fetch.bind(globalThis);
 const ritmo=crearRitmo({query:d1Client({fetcher:original}),tipo,quien:process.env.GITHUB_WORKFLOW||tipo,log:x=>console.error(JSON.stringify(x))});
 globalThis.fetch=conRitmo(original,ritmo);
 process.on('exit',()=>{if(ritmo.stats.pedidos)console.error(JSON.stringify({ritmo_resumen:{tipo,...ritmo.stats}}));});
}
