import test from 'node:test';
import assert from 'node:assert/strict';
import {isbnDeSku,esSkuSbs,conSkuNeutro,busquedasSku} from '../../scripts/vintage-local/sku.mjs';
const I='9789502323060';
test('SBS sale con VZV-<ISBN> en los dos lugares y no nombra a Amado, a Argentina ni al proveedor',()=>{
 const p={price:1,seller_custom_field:'AMADO-AR-'+I,attributes:[{id:'GTIN',value_name:I},{id:'SELLER_SKU',value_name:'AMADO-AR-'+I}],prepared_at:5},n=conSkuNeutro(p);
 assert.deepEqual(n,{price:1,seller_custom_field:'VZV-'+I,attributes:[{id:'GTIN',value_name:I},{id:'SELLER_SKU',value_name:'VZV-'+I}],prepared_at:5});
 assert.deepEqual(conSkuNeutro(n),n);assert.doesNotMatch(JSON.stringify(n),/AMADO/);
});
test('se reconocen el código nuevo y el viejo, y se busca con los dos para no duplicar',()=>{
 for(const s of ['VZV-'+I,'AMADO-AR-'+I]){assert.equal(isbnDeSku(s),I);assert.ok(esSkuSbs(s,I));assert.ok(!esSkuSbs(s,'9780000000000'));}
 for(const s of ['NOYHA-'+I,I,null])assert.ok(!esSkuSbs(s,I));
 assert.deepEqual(busquedasSku(I).map(q=>q.toString()),[`seller_sku=AMADO-AR-${I}&limit=100`,`seller_sku=VZV-${I}&limit=100`,`sku=VZV-${I}&limit=100`]);
});
