import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resumenItem,resumenPrefs,resumenOpciones} from '../../scripts/vintage-cloud/envios-lectura.mjs';

test('la lectura de envíos no escribe en Mercado Libre ni imprime direcciones (23/12/2026)',()=>{
 const src=fs.readFileSync(new URL('../../scripts/vintage-cloud/envios-lectura.mjs',import.meta.url),'utf8');
 assert.ok(!/\.(put|post|delete)\(/.test(src));
 const r=JSON.stringify([resumenItem({id:'MLU1',seller_address:{address_line:'Calle 123',country:{id:'UY'}},sale_terms:[{id:'MANUFACTURING_TIME',value_name:'21 días'}]}),resumenPrefs({modes:['me2'],address:'Calle 123'}),resumenOpciones({destination:{address:'Calle 123'},options:[{name:'x',estimated_delivery_time:{type:'known',date:'2027-01-07'}}]})]);
 assert.ok(!r.includes('Calle'));assert.ok(r.includes('21 días')&&r.includes('2027-01-07'));
});
