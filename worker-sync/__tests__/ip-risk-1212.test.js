// Reglas del 12/12/2026 (Seba: "limpiá todo"), según lo que recomiendan asesores de Mercado Libre.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ipRisk} from '../ip-risk.js';

test('ejemplares no destinados a la venta',()=>{
  assert.equal(ipRisk('Novela - Ejemplar de cortesía','Anagrama'), 'muestra');
  assert.equal(ipRisk('The Book, Advance Readers Edition','Vintage'), 'muestra');
  assert.equal(ipRisk('Historia - Edición del profesor','Akal'), 'muestra');
});
test('material de curso y palabras de asesores',()=>{
  assert.equal(ipRisk('Inglés básico con audio incluido','Larousse'), 'no_destinado_venta');
  assert.equal(ipRisk('Biografía autorizada','Debate'), 'no_destinado_venta');
});
test('editoriales con denuncias o convenio',()=>{
  assert.equal(ipRisk('Tratado de contratos','Thomson Reuters'), 'editorial_reclamada');
  assert.equal(ipRisk('Tratado de contratos','Abeledo Perrot'), 'editorial_reclamada');
  assert.equal(ipRisk('Cuentos','Adriana Hidalgo editora'), null);
  assert.equal(ipRisk('Cuentos completos','Editorial Losada'), null);
  assert.equal(ipRisk('Derecho civil','La Ley'), 'editorial_con_convenio');
  assert.equal(ipRisk('Papelucho','Zig-Zag'), null);
  assert.equal(ipRisk('El Globo (el Pequeño Nicolás 14) - Libros del Zorzal','Libros del Zorzal'), null);
  assert.equal(ipRisk('Cómic','Panini Comics'), 'editorial_con_convenio');
});
test('esos nombres en el título no frenan el libro',()=>{
  assert.equal(ipRisk('La ley del corazón','Anagrama'), null);
  assert.equal(ipRisk('Viaje a la Antártica','Sexto Piso'), null);
});
// 13/12/2026: Planeta y Penguin Random House NO se bloquean. En Uruguay venden a través de distribuidoras a librerías
// y en el historial de Vintage no hay ninguna denuncia de propiedad intelectual de esos grupos (Seba lo pidió verificar).
test('Planeta y Penguin Random House siguen pasando',()=>{
  for (const ed of ['Planeta','Seix Barral','Tusquets Editores','Booket','Penguin Random House','Alfaguara','Debolsillo','Grijalbo','Plaza & Janés','Sudamericana','Reservoir Books'])
    assert.equal(ipRisk('Una novela cualquiera', ed), null, ed);
});
