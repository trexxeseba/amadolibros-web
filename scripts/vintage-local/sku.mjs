// SKU de los libros de SBS en Amado Vintage (Seba, 24/12/2026): VZV-<ISBN>, que no nombra al proveedor ni a la cuenta.
// Los publicados antes tienen AMADO-AR-<ISBN>: todo lo que lee el SKU reconoce los dos, sobre todo la búsqueda de duplicados.
// worker-sync/publication-meli.js es compartido con Amado Libros y sigue armando AMADO-AR-: acá se cambia justo antes de crear.
export const SKU_SBS='VZV-',SKU_SBS_VIEJO='AMADO-AR-';
const PREFIJO=/^(?:VZV|AMADO-AR)-/;
export const isbnDeSku=sku=>String(sku??'').replace(PREFIJO,'');
// ISBN de cualquier SKU de Vintage que lo lleve al final (SBS, NOYHA-, XNZTRYC-, ARNOIA-…), sólo para reconocer libros bloqueados.
// null si no termina en un ISBN válido: VJRO-MLU… y HERMES-MLU… nombran una ficha, no un libro. No decide de quién es la publicación.
export function isbnFinal(sku){
 const m=String(sku??'').match(/(?:^|-)(97[89]\d{10})$/)?.[1];
 return m&&[...m].reduce((t,c,i)=>t+Number(c)*(i%2?3:1),0)%10===0?m:null;
}
export const esSkuSbs=(sku,isbn)=>PREFIJO.test(String(sku??''))&&isbnDeSku(sku)===String(isbn);
export function conSkuNeutro(payload){
 const nuevo=v=>String(v??'').startsWith(SKU_SBS_VIEJO)?SKU_SBS+isbnDeSku(v):v;
 return {...payload,seller_custom_field:nuevo(payload.seller_custom_field),...(payload.attributes?{attributes:payload.attributes.map(a=>a?.id==='SELLER_SKU'?{...a,value_name:nuevo(a.value_name)}:a)}:{})};
}
// Búsquedas que hacen falta además de la de siempre (sku=AMADO-AR-): el código viejo como atributo y el nuevo en los dos lugares.
export const busquedasSku=isbn=>[{seller_sku:SKU_SBS_VIEJO+isbn},{seller_sku:SKU_SBS+isbn},{sku:SKU_SBS+isbn}].map(q=>new URLSearchParams({...q,limit:'100'}));
