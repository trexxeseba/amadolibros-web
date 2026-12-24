// Regla de peso estimado de las librerías: medición contra pesos reales (Seba, 24/12/2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { medir, estimar, alcance } from '../../scripts/librerias/medir-peso.mjs';

const R = { base: 100, gPag: 2, dura: 200, minimo: 300 };
test('estima para arriba según páginas y tapa, y sin páginas no inventa', () => {
    assert.deepEqual([estimar({ paginas: 300, enc: 'Rústica' }, R), estimar({ paginas: 301, enc: 'Tapa dura' }, R), estimar({ paginas: 40 }, R), estimar({ paginas: null }, R)], [700, 950, 300, null]);
});
test('mide cuántas veces alcanza y cuánta plata falta en los peores', () => {
    const r = medir([{ paginas: 300, peso_g: 500, enc: 'Rústica' }, { paginas: 300, peso_g: 900, enc: 'Rústica' }, { paginas: 300, peso_g: 40 }, { paginas: null, peso_g: 500 }], [R]);
    assert.equal(r.con_peso_y_paginas, 2);
    assert.deepEqual([r.prueba[0].alcanza_pct, r.prueba[0].peor_1_pct_uyu, r.prueba[0].comen_toda_la_ganancia], [50, -136, 0]);
});
test('alcance: solo libros en stock, y el peso puede venir de otra librería', () => {
    const f = { disponible: 1, pvp: 20, fuente: 'sanz' };
    assert.deepEqual(alcance([{ ...f, isbn: '1', paginas: 200 }, { ...f, isbn: '2' }, { ...f, isbn: '3', paginas: 300 }, { ...f, isbn: '3', fuente: 'marcialpons', paginas: 300, peso_g: 450, disponible: 0 }, { ...f, isbn: '4', disponible: 0 }]),
        { sanz: { en_stock: 3, con_peso: 1, sin_peso_con_paginas: 1, sin_peso_ni_paginas: 1 } });
});

test('la lista usa el peso real si está, el de otra librería si no, y al final la regla de cada librería', async () => {
    const { armarLista } = await import('../../scripts/librerias/exportar.mjs'), { precioLibreria } = await import('../../scripts/librerias/precio.mjs');
    const f = { disponible: 1, leido_at: 1e12, titulo: 'T', autor: 'A', editorial: 'E', materia: 'Deportes', pvp: 20, paginas: 300, enc: 'Rústica', peso_g: null };
    const { libros, afuera } = armarLista([{ ...f, fuente: 'gestalt', isbn: 'g1' }, { ...f, fuente: 'gestalt', isbn: 'g2', enc: 'Tapa dura' }, { ...f, fuente: 'gestalt', isbn: 'g3' }, { ...f, fuente: 'libromotor', isbn: 'l1' },
        { ...f, fuente: 'libromotor', isbn: 'l2', paginas: null }, { ...f, fuente: 'marcialpons', isbn: 'm1', peso_g: 410 }, { ...f, fuente: 'marcialpons', isbn: 'm2' }, { ...f, fuente: 'marcialpons', isbn: 'g3', peso_g: 500, disponible: 0 }], { ahora: 1e12 });
    assert.deepEqual(libros.map(l => [l.ean, l.peso_g]), [['g1', 650], ['l1', 900], ['m1', 410], ['g2', 850], ['g3', 500]], 'intercaladas, una de cada librería por vuelta');
    assert.equal(afuera.sin_peso_verificado, 2, 'sin páginas, o de una librería sin regla');
    assert.equal(libros[0].precio, precioLibreria({ pvp: 20, pesoG: 650, envioEur: 3.5 }));
});
