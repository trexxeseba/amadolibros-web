# Sistema de librerías de España

Pedido de Seba (23/12/2026): poder darle una librería y que el sistema sepa qué hacer con ella.

## Qué hace hoy

1. **Lee el catálogo** de cada librería de `scripts/librerias/fuentes.mjs`, a partir del mapa del sitio que la propia librería
   publica, y guarda una fila por libro en la tabla `librerias_libros` de la base (D1): ISBN, título, autor, editorial, año,
   páginas, materia, precio de tapa, si tiene stock, cuántos quedan (si lo dice) y peso (si lo publica).
2. **Vuelve a pasar** todos los días por lo ya leído, empezando por lo que tenía stock, para saber qué se agotó y qué volvió.

Corre solo cada 6 horas (`librerias-lectura.yml`), una librería por carril. Solo lee: no publica ni toca Mercado Libre.

## Cortesía con las librerías

- Un pedido cada 10 segundos como mínimo, o la pausa que pida su `robots.txt` si es mayor.
- No entra a lo que el `robots.txt` veda.
- Si la web contesta 403 o 429, o falla cinco veces seguidas, corta y espera a la próxima corrida. No se insiste ni se disfraza.
- Se presenta con nombre propio (`AmadoCatalogo/1.0`).
- No se guardan sinopsis ni textos de la librería. El uso de tapas y textos se arregla con cada librería (lo lleva Seba).

## Sumar una librería

Si su web usa uno de los programas de tienda ya conocidos, es una línea en `fuentes.mjs` y agregarla a la lista del workflow:

| Lector | Lo usan | Trae peso |
|---|---|---|
| `pons` | Marcial Pons, Naos | Marcial Pons sí |
| `trevenque` | Esteban Sanz, Gestalt, Libro Motor, Fragua | No |

Si usa otro programa, hay que escribir su lector en `lectores.mjs` (una función que recibe la página y devuelve los datos).

## Peso

Sin peso verificado un libro no se publica. Hoy lo trae Marcial Pons. Para las demás, el peso sale de otra fuente que tenga el
mismo ISBN (por ejemplo la propia Marcial Pons).

## Lo que falta

- Publicar desde el catálogo en Amado Vintage y la web, con el filtro de siempre.
- Subir y bajar el stock de lo publicado según lo que diga cada librería.
- Cargar un archivo (Excel o CSV) de una librería que no tenga web legible.
