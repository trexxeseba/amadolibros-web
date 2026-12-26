// Fecha de creación de la ficha de catálogo de cada libro de SBS (Seba, 14/12/2026: "competencia inteligente").
// La planilla de SBS viene por abecedario y no trae fecha de edición. La fecha en que Mercado Libre creó la ficha es la mejor
// señal de novedad: una ficha nueva es un libro que llegó hace poco a Mercado Libre y casi nadie tiene publicado.
// Solo lecturas: /products/search por ISBN y, si hace falta, /products/{id}. Se guarda en D1 y el motor ordena la cola con eso.
import {FICHA_FECHAS_LOCAL} from '../vintage-local/engine.mjs';

export const FECHAS_TABLE='ml_vintage_ficha_fechas';
export const FECHAS_SCHEMA=`CREATE TABLE IF NOT EXISTS ${FECHAS_TABLE} (isbn TEXT PRIMARY KEY,product_id TEXT,creada TEXT,checked_at INTEGER NOT NULL)`;
const DIA=86400000;
export const REINTENTO_SIN_FICHA_DIAS=14;

// Qué ISBN falta medir: los de la planilla que no están publicados y que no se midieron, o que no tenían ficha hace más de 14 días.
export function pendientesDeMedir(isbns,publicados,medidos,now=Date.now()){
 const out=[],vistos=new Set();
 for(const raw of isbns){
  const isbn=String(raw??'');
  if(!/^\d{13}$/.test(isbn)||vistos.has(isbn)||publicados.has(isbn))continue;
  vistos.add(isbn);
  const m=medidos.get(isbn);
  if(!m||(!m.creada&&now-Number(m.checked_at||0)>REINTENTO_SIN_FICHA_DIAS*DIA))out.push(isbn);
 }
 return out;
}

// Lee la fecha de la ficha de un ISBN. Devuelve {product_id,creada} (los dos null si no hay ficha) o null si no se pudo leer:
// una lectura fallida no se guarda, para no anotar "sin ficha" por un error de Mercado Libre.
export async function fechaDeFicha(ml,isbn){
 let busq;
 try{busq=await ml.get('/products/search?'+new URLSearchParams({site_id:'MLU',status:'active',product_identifier:isbn}));}catch{return null;}
 if(!Array.isArray(busq?.results))return null;
 if(!busq.results.length)return busq?.paging?.total===0||busq?.paging===undefined?{product_id:null,creada:null}:null;
 const r=busq.results[0];
 if(!/^MLU\d+$/.test(r?.id??''))return null;
 let creada=r.date_created??null;
 if(!creada){try{creada=(await ml.get(`/products/${r.id}`))?.date_created??null;}catch{return null;}}
 return {product_id:r.id,creada:typeof creada==='string'&&!Number.isNaN(Date.parse(creada))?new Date(creada).toISOString():null};
}

const FILAS_POR_INSERT=20; // 4 columnas x 20 = 80 parámetros (D1 admite 100)
export async function guardarFechas(query,filas){
 for(let i=0;i<filas.length;i+=FILAS_POR_INSERT){
  const g=filas.slice(i,i+FILAS_POR_INSERT);
  await query(`INSERT INTO ${FECHAS_TABLE}(isbn,product_id,creada,checked_at) VALUES ${g.map(()=>'(?,?,?,?)').join(',')} ON CONFLICT(isbn) DO UPDATE SET product_id=excluded.product_id,creada=excluded.creada,checked_at=excluded.checked_at`,g.flatMap(f=>[f.isbn,f.product_id,f.creada,f.checked_at]));
 }
 return filas.length;
}

// Mide hasta que se acaba la lista o el tiempo. Varios lectores con pausa: lecturas suaves, sin apurar a Mercado Libre.
export async function medirFechas({query,ml,isbns,maxMs=25*60000,lectores=3,pausaMs=250,now=Date.now,leer=fechaDeFicha,pausa=ms=>new Promise(r=>setTimeout(r,ms))}){
 await query(FECHAS_SCHEMA);
 const inicio=now(),cuenta={por_medir:isbns.length,medidos:0,con_ficha:0,sin_ficha:0,no_leidos:0};
 let next=0,pendientes=[],fallasSeguidas=0;
 const volcar=async()=>{const g=pendientes;pendientes=[];if(g.length)await guardarFechas(query,g);};
 await Promise.all(Array.from({length:Math.max(1,lectores)},async()=>{
  for(;;){
   if(now()-inicio>maxMs||fallasSeguidas>=30)return;
   const isbn=isbns[next++];if(!isbn)return;
   const r=await leer(ml,isbn);
   if(!r){cuenta.no_leidos++;fallasSeguidas++;await pausa(pausaMs*4);continue;}
   fallasSeguidas=0;cuenta.medidos++;r.creada?cuenta.con_ficha++:cuenta.sin_ficha++;
   pendientes.push({isbn,product_id:r.product_id,creada:r.creada,checked_at:now()});
   if(pendientes.length>=100)await volcar();
   await pausa(pausaMs);
  }
 }));
 await volcar();
 return {...cuenta,cortado_por_fallas:fallasSeguidas>=30,minutos:Math.round((now()-inicio)/6000)/10,faltan:Math.max(0,isbns.length-cuenta.medidos-cuenta.no_leidos)};
}

export async function medidosEnD1(query){
 await query(FECHAS_SCHEMA);
 return new Map((await query(`SELECT isbn,creada,checked_at FROM ${FECHAS_TABLE}`)).map(r=>[String(r.isbn),r]));
}

// Copia las fechas de D1 a la base del motor (publisher.sqlite) para que la cola se ordene con ellas. Solo trae lo nuevo.
export async function cargarFechasLocal({query,db}){
 await db.prepare(FICHA_FECHAS_LOCAL).run();
 await query(FECHAS_SCHEMA);
 const desde=Number((await db.prepare('SELECT MAX(checked_at) m FROM vintage_ficha_fechas').first())?.m??0);
 const filas=await query(`SELECT isbn,creada,checked_at FROM ${FECHAS_TABLE} WHERE checked_at>? AND creada IS NOT NULL`,[desde]);
 for(let i=0;i<filas.length;i+=500)await db.batch(filas.slice(i,i+500).map(f=>db.prepare('INSERT OR REPLACE INTO vintage_ficha_fechas(isbn,creada,checked_at) VALUES(?,?,?)').bind(String(f.isbn),f.creada,Number(f.checked_at))));
 const total=Number((await db.prepare('SELECT COUNT(*) n FROM vintage_ficha_fechas').first())?.n??0);
 return {nuevas:filas.length,total};
}
