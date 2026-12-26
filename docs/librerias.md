# Sistema de librerías de España

Pedido de Seba (23/12/2026): poder darle una librería y que el sistema sepa qué hacer con ella.

## Qué hace hoy

1. **Lee el catálogo** de cada librería de `scripts/librerias/fuentes.mjs`, a partir del mapa del sitio que la propia librería
   publica, y guarda una fila por libro en la tabla `librerias_libros` de la base (D1): ISBN, título, autor, editorial, año,
   páginas, materia, precio de tapa, si tiene stock, cuántos quedan (si lo dice) y peso (si lo publica).
2. **Vuelve a pasar** todos los días por lo ya leído, empezando por lo que tenía stock, para saber qué se agotó y qué volvió.

3. **Arma la lista de altas** (`exportar.mjs`): entra el libro con stock, leído en los últimos tres días, con ISBN, precio y peso
   creíble, que no sea derecho español de uso práctico (códigos, oposiciones, formularios).
4. **Publica en Amado Vintage** (`hermes-publicar.yml`, fuente `librerias`), solo en catálogo y con el filtro de propiedad
   intelectual de siempre. Tope: 100 por día (`TOPE_LIBRERIAS`). Va última en la tanda automática, hasta 5 por corrida.
5. **Sube y baja el stock** (`stock.mjs`, `vintage-librerias-stock.yml`, cada 6 horas): pausa lo que la librería ya no tiene y
   reactiva lo que volvió, siempre con dos lecturas. Solo reactiva lo que pausó él mismo y nunca con el freno del vigía puesto.
   No cambia precios: si un libro encarece, avisa por mail.

La lectura corre sola cada 6 horas (`librerias-lectura.yml`), una librería por carril, y mira primero lo que está publicado.

## Precio

`(libro + envío de la librería a Madrid + flete a Uruguay + envío local + $ 1.300) / (1 - 18,3 %)`, redondeado a $ 10. Está en
`precio.mjs`, con el cambio del BROU del 23/12/2026.

## Cortesía con las librerías

- Un pedido cada 10 segundos como mínimo, o la pausa que pida su `robots.txt` si es mayor.
- No entra a lo que el `robots.txt` veda.
- Si la web contesta 403 o 429, o falla cinco veces seguidas, corta y espera a la próxima corrida. No se insiste ni se disfraza.
- Se presenta con nombre propio (`AmadoCatalogo/1.0`).
- La sinopsis de la ficha se guarda (columna `sinopsis`) desde el 24/12/2026: Seba aprobó usar los textos de las librerías. El uso de tapas y textos se arregla con cada librería (lo lleva Seba).

## Sumar una librería

Si su web usa uno de los programas de tienda ya conocidos, es una línea en `fuentes.mjs` y agregarla a la lista del workflow:

| Lector | Lo usan | Trae peso |
|---|---|---|
| `pons` | Marcial Pons, Naos | Marcial Pons sí |
| `trevenque` | Esteban Sanz, Gestalt, Libro Motor, Fragua | No |
| `fichatecnica` | El Argonauta, Náutica Robinson | No |

El Argonauta dice cuántos ejemplares le quedan; Robinson, si hay o no. Robinson no publica mapa del sitio: sus fichas se descubren
recorriendo su listado general (`listado` en `fuentes.mjs`). Las dos entraron el 24/12/2026 en solo lectura (`publica: false`) hasta saber
qué cobran por el envío dentro de España.

Si usa otro programa, hay que escribir su lector en `lectores.mjs` (una función que recibe la página y devuelve los datos).

## Peso

Hoy lo trae Marcial Pons. Para las demás se usa el peso de otra librería con el mismo ISBN y, si no hay, uno estimado siempre para arriba
(Seba, 24/12/2026): 150 g + 1,6 g por página + 200 g si es tapa dura, redondeado a 50 g, mínimo 300 g. Libro Motor usa 2,5 g por página.
Sin peso y sin páginas un libro no se publica. La regla de cada librería está en `fuentes.mjs` (`peso`); `medir-peso.mjs` la compara con
los pesos reales (workflow `librerias-peso.yml`, a mano).

## Lo que falta

- La mayoría de estos libros no tiene ficha de catálogo en Mercado Libre Uruguay (76 de 81 en la primera prueba, 24/12/2026) y por la
  regla de publicar solo en catálogo queda afuera. Excepción de Seba (24/12/2026): los que nadie tiene, de Marcial Pons, salen como
  publicación normal con su tapa, hasta 20 por día (`librerias_tapa`).
- Que lo publicado aparezca en la web.
- Cargar un archivo (Excel o CSV) de una librería que no tenga web legible.

## Usados: Desván del Libro (desde el 24/12/2026, solo lectura)

- Librería de usados de Madrid, unos 68.000 ejemplares. Su web no tiene mapa del sitio: las fichas están numeradas y se leen las
  últimas 20.000 referencias, de la más nueva a la más vieja, con 10 segundos entre pedidos.
- Cada ficha es un solo ejemplar. Cuando se vende, la ficha queda y dice "No disponible": eso es lo que mira el control de stock.
- El peso que muestran ("1 KG") es el tramo de envío, no el peso del libro: no se usa. Para publicar hace falta el peso por otro lado.
- No publica (`publica: false`). Antes hay que decidir cómo salen los usados en Mercado Libre (condición, fotos, plazo) y medir
  cuánto dura un ejemplar a la venta.

## Librerías de Argentina (desde el 24/12/2026, solo lectura)

- Paidós Librería, Librería PSI, Guadalquivir, Mandrágora, Galerna, Libros del Pasaje y Kier usan Tiendanube: un solo lector (`tiendanube`).
  Se leen con `librerias-lectura-ar.yml`, de a tres por vez, tres veces por día.
- Guardan precio en pesos argentinos, stock, ISBN, editorial y páginas. El peso que declaran no se guarda (suele ser un valor de relleno) y
  el autor todavía no se lee.
- No publican (`publica: false`): falta decidir por dónde vienen los libros y la cuenta del precio (hoy la regla es en euros).
- Pendientes: CP67 (no muestra ISBN), Hernández (su mapa no lista las fichas) y Kel (otro programa de tienda).
