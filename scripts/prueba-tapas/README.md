# Prueba de lectura de tapas: qué modelo conviene

La búsqueda por foto (`functions/_shared/buscar-foto.js`) le manda la foto de una tapa a un modelo y recibe título,
autor, editorial, ISBN y confianza. Esta prueba corre 30 fotos reales del negocio contra varios modelos y compara
**precisión y costo**, para elegir con números cuál usar.

No cambia nada de la función ni de producción. Usa la misma `leerTapa` (mismas instrucciones, mismo formato de salida,
misma validación del ISBN) y lo único que cambia en cada pedido es el modelo.

## Cómo se corre

```bash
cd scripts/prueba-tapas && npm ci && cd ../..

# Sin gastar: no llama a ningún modelo, comprueba todo el circuito (baja las fotos, las achica, arma informe y CSV).
node scripts/prueba-tapas/correr.mjs --simular

# Corrida real: necesita la clave de Anthropic del proyecto en la variable ANTHROPIC_API_KEY
# (o en el archivo .dev.vars de la raíz, que git ignora). La clave no se imprime ni se guarda.
node scripts/prueba-tapas/correr.mjs
```

En PowerShell la clave se pone con `$env:ANTHROPIC_API_KEY = '...'` antes del comando.

Opciones: `--tope=2` (USD), `--modelos=claude-haiku-5-5,claude-opus-5-6`, `--casos=01,09`, `--rehacer`, `--ayuda`.

## Tope de gasto

Por defecto **USD 2 en total** (`--tope=` o la variable `PRUEBA_TAPAS_TOPE_USD`). Es un tope duro:

- Antes de cada llamada se calcula lo máximo que puede costar (toda la salida permitida y el doble de la imagen). Si con
  eso se pasaría el tope, la llamada no se hace.
- Los modelos corren del más barato al más caro: si el tope corta, corta al más caro, y el informe dice cuántas fotos
  leyó cada uno.
- Cada llamada pagada queda en `salida/real/gastos.jsonl`. El tope cuenta ese total, también el de corridas anteriores.
- Las respuestas se guardan: volver a correr no vuelve a pagar lo que ya está (salvo con `--rehacer`).

Una corrida completa (30 fotos, cuatro modelos) está estimada entre USD 1 y USD 1,50. Es una estimación: el número
real sale de la corrida.

## Qué deja

Todo en `scripts/prueba-tapas/salida/`, que git ignora (el repositorio es público y las fotos no se suben):

- `imagenes/originales/` y `imagenes/enviadas/`: la foto bajada y la que se le manda al modelo.
- `real/crudos/<modelo>/<caso>.json`: la respuesta cruda, con tokens, demora y modelo que respondió.
- `real/informe.md` y `real/resultados.csv` (separado por punto y coma, abre en Excel).
- `simulacion/informe-SIMULADO.md` y `simulacion/resultados-SIMULADO.csv`: lo mismo para `--simular`. Las lecturas de
  la simulación las fabrica el script y no dicen nada de ningún modelo.

## Los 30 casos

Están en `casos.json`: la URL de la foto (siempre del sitio propio, `amadolibros.com/book-cover/...`), la
transformación aplicada si la hay, la verdad anotada y qué datos están impresos en esa foto.

| Tipo | Fotos | Qué hay |
| --- | --- | --- |
| Ediciones parecidas | 10 | 5 pares del mismo título en dos ediciones (Planeta y Booket, Paidós y Booket, facsímil y Alianza, tapa y contratapa) |
| Antiguos o sin ISBN | 7 | De 1902 a 1969: tapas y portadas interiores, tipografías de época, pie de imprenta en letra chica |
| Usados gastados o con etiqueta | 7 | Manchas, etiqueta de biblioteca, etiqueta pegada junto al ISBN, tela gastada, tres contratapas con ISBN |
| Fotos difíciles | 6 | Un lomo, un libro en ángulo con el texto en el lomo, una encuadernación sin texto, un libro dentro de una bolsa con reflejos y dos derivadas |

28 fotos están tal como se publicaron y 2 son **derivadas** (casos 29 y 30): se parte de una foto real y se la recorta,
gira, oscurece, desenfoca o achica para simular una mala foto. Están marcadas en `casos.json` y el informe las separa.

La verdad sale de la ficha de cada publicación, corregida con lo que se ve en la foto. Los ISBN anotados pasan el
dígito de control. En los libros viejos la ficha suele traer un ISBN de relleno: ahí se anotó «sin ISBN» o «desconocido».

## Cómo se compara

Para cada dato (título, autor, editorial, ISBN) el caso dice si está impreso en la foto.

- Está impreso: **acierto**, **no lo leyó** (lo dejó vacío) o **lo leyó distinto**.
- No está: **bien vacío** (lo correcto), **de memoria** (lo completó y coincide con la ficha), **otro texto de la foto**
  (puso una colección o una ciudad) o **inventado** (lo completó y no coincide, o no hay con qué verificarlo).

Título y autor se comparan con las funciones de la búsqueda (`mismoTitulo`, `mismoAutor`): toleran tildes, mayúsculas,
subtítulo y orden del nombre. El ISBN se compara exacto. También se anota el ISBN que el modelo escribió y que el
dígito de control frenó, y los casos donde dijo confianza alta con un error.

El informe trae: acierto por dato y por tipo de foto, datos inventados uno por uno, pares de ediciones resueltos o
cruzados, costo por foto y por 1.000 fotos, y demora.

## Modelos

En `modelos.mjs`: Claude Haiku 5.5, Sonnet 5.6, Opus 5.6 (el que usa hoy la función) y Fable 5.2. Identificadores y
precios salen de la documentación oficial de Anthropic, consultada el 28/12/2026; antes de una corrida nueva conviene
volver a mirarlos.

Para sumar otro proveedor: una función en `PROVEEDORES` que reciba la foto y devuelva la lectura en el mismo formato,
la variable de entorno de su clave y sus modelos con precio. Hoy está Anthropic, que es el proveedor del que el
proyecto tiene clave.

## Límites

- 30 fotos es una muestra chica: cada foto pesa unos 3 puntos. Una o dos fotos de diferencia no definen nada.
- Son fotos de las publicaciones, no fotos sacadas por clientes con el celular. Los pares de ediciones son imágenes de
  catálogo, limpias.
- La verdad se anotó mirando ficha y foto; conviene que alguien del negocio le dé una leída a `casos.json`.
- El ISBN casi nunca está en la tapa. Se mide en cuatro contratapas; en el resto lo correcto es dejarlo vacío.
- La foto se achica al mismo tamaño y calidad que la página (1024 px, JPEG 82), con otro codificador que el navegador.
- Mide la lectura, no si después el libro aparece en el catálogo.
- Si un modelo rechaza una foto, la API puede atenderla con otro; el informe cuenta esas respuestas aparte.
- Si una publicación cambia su foto o se da de baja, el script avisa y ese caso hay que volver a anotarlo.

## Pruebas

```bash
node --test scripts/prueba-tapas/prueba-tapas.test.mjs
```

Verifican la comparación, el tope, la lista de casos y que el modelo se cambie sin tocar la función. No usan la red.
