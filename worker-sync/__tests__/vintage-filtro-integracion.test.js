// Se simula la API completa hasta /items/validate. Nunca se crea una publicación.
import test from 'node:test';
import {riesgoVintage} from '../ip-risk.js';
import {clasificarBusqueda} from '../../hermes-monitor/lib.mjs';
import assert from 'node:assert/strict';
import {createPublicationMeli} from '../publication-meli.js';
import {normalizeSupplierRow} from '../publication-policy.js';
import {fichaRisk} from '../ficha-gate.js';
import {itemPostRisk,postCreateControl} from '../post-control.js';
import {cargarListasFicticias} from './fixtures/listas-ficticias.js';
cargarListasFicticias();

const isbn='9788497592208',title='Las dos ciudades',publisher='Impedimenta';
const row=normalizeSupplierRow({isbn,title,publisher,weightKg:.42,listArs:12000,stock:'2'});
const a=(id,value_name)=>({id,value_name});
const base=[a('GTIN',isbn),a('BOOK_PUBLISHER',publisher)];
const ficha={id:'MLU555',name:title,status:'active',domain_id:'MLU-BOOKS',attributes:base};
const sellerId='2341378249';

function preparar({fila=row,extra=[],busqueda=[],blockedCatalogIds,padre}={}){
 const api=createPublicationMeli({sellerId,blockedCatalogIds,catalogOnly:true,tokenProvider:async()=>'prueba',
  fetcher:async url=>{
   const p=new URL(url).pathname;
   switch(p){
    case '/users/me': return Response.json({id:sellerId,site_id:'MLU'});
    case '/products/search': return Response.json({paging:{total:1},results:[{id:ficha.id,name:title,attributes:[a('GTIN',isbn),...busqueda]}]});
    case '/products/MLU555':
     if(padre)return Response.json({...ficha,settings:{listing_strategy:'catalog_required'},children_ids:['MLU556'],attributes:[...base,padre]});
     return Response.json({...ficha,settings:{listing_strategy:'catalog_required'},category_id:'MLU1196',
     pictures:[{id:'portada-123'}],attributes:[...base,...extra]});
    case '/products/MLU556': return Response.json({...ficha,id:'MLU556',category_id:'MLU1196',pictures:[{id:'portada-456'}]});
    case '/categories/MLU1196': return Response.json({settings:{listing_allowed:true}});
    case '/categories/MLU1196/attributes': return Response.json([{id:'GTIN'}]);
    case '/sites/MLU/listing_prices': return Response.json({currency_id:'UYU',listing_type_id:'gold_special',sale_fee_amount:100,listing_fee_amount:0});
    case '/users/'+sellerId+'/shipping_preferences': return Response.json({modes:['me2'],logistics:[{mode:'me2'}]});
    case '/items/validate': return Response.json({});
    default: throw new Error('Solicitud inesperada '+p);
   }
  }
 });
 return api.prepare({},fila,{listingTypeId:'gold_special',mlFee:.17,catalogListing:'required_only'},1990);
}

test('SBS usa el peso de la fila normalizada, sin inventar peso ni exigir una tapa ausente',async()=>{
 assert.equal(row.weight,undefined);
 const payload=await preparar();
 assert.equal(payload.catalog_product_id,ficha.id);
 assert.equal(payload.attributes.find(x=>x.id==='GTIN').value_name,isbn);
 for(const weightKg of [undefined,null,0,-1,Infinity,NaN,'0.4',31]){
  await assert.rejects(preparar({fila:{...row,weight:1,weightKg}}),{code:'ip_risk_ficha_formato_ausente'});
 }
});

test('SBS con peso no saltea contradicciones ni fichas bloqueadas',async()=>{
 await assert.rejects(preparar({blockedCatalogIds:new Set([ficha.id])}),{code:'ip_risk_ficha_bloqueada_por_denuncia'});
 await assert.rejects(preparar({extra:[a('BOOK_FORMAT','Digital')]}),{code:'ip_risk_ficha_formato_no_fisico'});
 await assert.rejects(preparar({extra:[a('BOOK_COVER','Blanda')],fila:{...row,title:title+' - HB'}}),{code:'ip_risk_ficha_formato_contradictorio'});
 await assert.rejects(preparar({fila:{...row,isbn:'9788861826885'}}),{code:'product_identity_mismatch'});
});

test('un detalle limpio no tapa señales de riesgo exclusivas de la búsqueda o del proveedor',async()=>{
 const opts={isbn,title,supplierPaper:true};
 const papel={...ficha,attributes:[...base,a('BOOK_FORMAT','Físico')]};
 for(const attr of [a('BOOK_FORMAT','Digital'),a('BOOK_COVER','E-book'),a('BOOK_VERSION','Incluye PDF'),
  a('BOOK_GENRE','Escuela y educación'),a('BOOK_PUBLISHER','Abc'),{id:'BOOK_SUBTITLE',values:[{name:'Digitalización'}]}]){
  assert.ok(fichaRisk(papel,{...opts,searchResult:{attributes:[attr]}}),attr.id);
 }
 assert.ok(fichaRisk(papel,{...opts,title:'Digitalización de las ciudades'}));
 assert.ok(fichaRisk(papel,{...opts,publisher:'Abc'}));
 assert.ok(fichaRisk(papel,{...opts,searchResult:{family_name:'Libro + Ebook'}}));
 assert.equal(fichaRisk(papel,{...opts,searchResult:{attributes:[a('BOOK_FORMAT','Físico')]}}),null);
 await assert.rejects(preparar({busqueda:[a('BOOK_FORMAT','Digital')]}),{code:'ip_risk_ficha_formato_no_fisico'});
});

test('la excepción manual por copia no tapa ni la editorial del ítem ni un segundo riesgo',async()=>{
 const item={title:'La copia',attributes:base};
 assert.equal(itemPostRisk(item,{publisher}),'copia');
 const exempt=r=>r==='copia';
 const solo=await postCreateControl({item,exempt,publisher});
 assert.equal(solo.riesgo,null);
 for(const atributo of [a('BOOK_VERSION','Con PDF'),a('BOOK_FORMAT','Audiolibro'),{id:'PUBLISHER',values:[{name:'Abc'}]}]){
  let cierres=0;
  const res=await postCreateControl({item:{...item,attributes:[...base,atributo]},itemId:'MLU1',publisher,exempt,
   put:async()=>{cierres++;},get:async()=>({status:'closed'})});
  assert.equal(cierres,1,atributo.id);
  assert.equal(res.cerrada,true);
 }
});

test('Hermes solo habilita la vía tradicional tras una búsqueda con cero resultados confirmado',()=>{
 const uno={id:'MLU123'};
 for(const respuesta of [null,{}, {results:[]},{results:[],paging:{total:1}},{results:[{}]},
  {error:'unavailable',results:[],paging:{total:0}},{results:[uno],paging:{total:0}}]){
  assert.equal(clasificarBusqueda(respuesta),'ilegible');
 }
 assert.equal(clasificarBusqueda({results:[],paging:{total:0}}),'vacia');
 assert.equal(clasificarBusqueda({results:[uno],paging:{total:1}}),'unica');
 assert.equal(clasificarBusqueda({results:[uno],paging:{total:2}}),'ambigua');
 assert.equal(clasificarBusqueda({results:[uno,uno]}),'ambigua');
});

test('Hermes no exime otra regla por una aprobación de copia',()=>{
 assert.equal(riesgoVintage('La copia',publisher),'copia');
 assert.equal(riesgoVintage('La copia',publisher,'Abc'),'editorial_educativa');
 assert.equal(riesgoVintage('La copia','La Ficticia',publisher),'editorial_con_convenio');
 assert.equal(riesgoVintage('La copia de Quimerilandia',publisher),'marca');
 assert.equal(riesgoVintage('La copia',publisher,'Ediciones Ficticias'),'editorial_reclamada');
 assert.equal(riesgoVintage('Un título común','Impedimenta'),null);
});

test('el respaldo de papel no oculta tapas opuestas ni acepta valores no booleanos',()=>{
 const dura={...ficha,attributes:[...base,a('BOOK_COVER','Tapa dura')]};
 const searchResult={attributes:[a('BOOK_COVER','Tapa blanda')]};
 assert.equal(fichaRisk(dura,{isbn,searchResult,supplierPaper:true}),'ficha_formato_contradictorio');
 assert.equal(fichaRisk(ficha,{isbn,supplierPaper:'false'}),'ficha_formato_ausente');
 assert.equal(fichaRisk(ficha,{isbn,supplierPaper:true}),null);
});

test('una variante de SBS no pierde las advertencias del detalle original',async()=>{
 await assert.rejects(preparar({padre:a('BOOK_FORMAT','Digital')}),{code:'ip_risk_ficha_formato_no_fisico'});
 await assert.rejects(preparar({padre:a('BOOK_VERSION','Con PDF')}),{code:'ip_risk_ficha_pi_ebook'});
 const payload=await preparar({padre:a('BOOK_FORMAT','Físico')});
 assert.equal(payload.catalog_product_id,'MLU556');
 const parent={...ficha,attributes:[...base,a('BOOK_COVER','Dura')]};
 assert.equal(fichaRisk(ficha,{isbn,parent}),'ficha_formato_ausente');
});

test('una aprobación de copia del proveedor no exime a la ficha ni omite validar el ISBN',()=>{
 const opts={isbn,title:'La copia',supplierPaper:true};
 assert.equal(fichaRisk(ficha,opts),'ficha_pi_copia');
 const aprobado={...opts,copiaProveedorAprobada:true};
 assert.equal(fichaRisk(ficha,aprobado),null);
 assert.equal(fichaRisk({...ficha,name:'La copia'},aprobado),'ficha_pi_copia');
 assert.equal(fichaRisk(ficha,{...aprobado,isbn:'9788861826885'}),'ficha_isbn_distinto');
 assert.equal(fichaRisk(ficha,{...aprobado,publisher:'Abc'}),'ficha_pi_editorial_educativa');
 assert.equal(fichaRisk(ficha,{...aprobado,title:'La copia digital'}),'ficha_pi_digital');
});
