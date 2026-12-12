// Endurecimiento del 09/12/2026 (Seba: "aplicalo completo"): material de estudio, calidad de copia,
// marcas de la Alianza Anticopias, autopublicados y libros sin editorial.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ipRiskToPublish} from '../ip-risk.js';

test('el material de estudio queda afuera completo, manuales incluidos', () => {
  for (const t of ['Manual de cocina uruguaya', 'Manual de Derecho Civil', 'Guía de estudio: El Quijote', 'Guía de viaje de Italia', 'Análisis de Cien años de soledad', 'Preparación para el examen de ingreso', 'Oposiciones a maestro', 'Libro de texto de biología', 'Cuaderno de actividades 3', 'Ejercicios de matemática', 'TOEFL practice', 'Clinical Handbook'])
    assert.equal(ipRiskToPublish(t, 'Planeta'), 'material_estudio', t);
});

test('palabras que prometen calidad de copia u oficialidad', () => {
  for (const t of ['Harry Primera línea', 'Libro 1ra calidad', 'Guía oficial del juego', 'Official Cookbook', 'Producto original importado'])
    assert.ok(ipRiskToPublish(t, 'Planeta'), t);
  assert.equal(ipRiskToPublish('Libro primera calidad', 'Planeta'), 'calidad_de_copia');
});

test('marcas de la Alianza Anticopias y series de Netflix', () => {
  for (const t of ['Álbum Copa del Mundo', 'Historia de la Copa Mundial', 'World Cup Stars', 'Stranger Things: el libro', 'Merlina', 'Fisher Price mi primer libro', 'Lego Ninjago'])
    assert.ok(ipRiskToPublish(t, 'Planeta'), t);
});

test('autopublicados', () => {
  for (const ed of ['Independently Published', 'CreateSpace Independent Publishing', 'Lulu.com', 'Bubok', 'Edición de autor'])
    assert.equal(ipRiskToPublish('Mi vida en el campo', ed), 'autopublicado', ed);
});

test('lo común sigue pasando', () => {
  for (const [t, ed] of [['Historia de la Segunda Guerra Mundial', 'Crítica'], ['Cien años de soledad', 'Sudamericana'], ['Cocina uruguaya fácil', 'Planeta'], ['El arte de la guerra', 'Edaf'], ['Ensayo sobre la ceguera', 'Alfaguara'], ['Rayuela', 'Alfaguara'], ['Los años de la guerra mundial', 'Taurus']])
    assert.equal(ipRiskToPublish(t, ed), null, t);
});

test('un año seguido de una editorial "Libros del..." no es un paquete (12/12/2026)', () => {
  assert.equal(ipRiskToPublish('Caledonian Road, De O hagan, Andrew. Vol. 1. Editorial Libros del Asteroide, 2025', 'Libros del Asteroide'), null);
  assert.equal(ipRiskToPublish('Punto de araña (2026)', 'Libros del Zorro Rojo'), null);
  for (const t of ['Lote x 4 libros infantiles', 'Set 4 libros dónde está mi bebé', '4 libros en 1 metafísica', 'Pack 3 libros'])
    assert.equal(ipRiskToPublish(t, 'Planeta'), 'paquete', t);
});
