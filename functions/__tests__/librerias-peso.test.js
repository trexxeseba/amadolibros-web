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
