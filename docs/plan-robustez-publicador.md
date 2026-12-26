# Plan de robustez del publicador de Vintage (22/12/2026)

Pedido de Seba (21/12/2026): que el publicador no falle cada dos días. Esto es lo que falló entre el 15 y el 21/12, por qué, y qué quedó hecho.

## Lo que falló
| Fecha | Qué pasó | Causa de fondo | Horas sin publicar |
|---|---|---|---|
| 15 a 17/12 | El conteo de editoriales bloqueadas se colgó 3 h | Mercado Libre dio de baja la lectura múltiple `/items?ids=`; los reintentos solo la volvieron lenta | conteo y vigía ciegos |
| 19 a 21/12 | SBS parado casi 2 días | Siete pruebas daban por hecho que los mails estaban prendidos; en la nube los apagamos por variable el 18/12. CI del PR pasaba, el paso "Tests" de la nube fallaba | unas 48 |
| 21/12 | Freno de 7 h | El control posterior quiso cerrar un libro por "misterio" en el género, que el filtro previo ya no frena, y el cierre chocó con la pausa del reloj de pedidos | 7 |
| 21/12 | Nadie se enteró a tiempo | Los mails de alarma salían en el lote de las 20:00 | 6 h de demora en el aviso |

## Hecho
1. Alarmas y fallos del publicador salen inmediatos (`ALARMA`, `AVISO`, "el publicador falló", "la corrida no publicó nada").
2. El control posterior usa la misma regla de "misterio" que la ficha (no frena por el género).
3. Si el cierre choca con la pausa del reloj de pedidos, espera 45 s y reintenta hasta 4 veces más antes de frenar todo.
4. `scripts/validate-ci.sh` repite las pruebas del publicador con las variables de producción (`EN_RIESGO_MAILS=off`, `VINTAGE_CIERRE_MAIL=off`): el PR que repita el error de 18/12 ya no pasa.
5. Las pruebas del aviso y de los mails no dependen del entorno.
6. SBS en 2 clasificadores en paralelo (con 4 hubo pausa de Mercado Libre).
7. Lectura múltiple migrada a `/items/bulk` con una prueba que impide volver al endpoint dado de baja.

## Pendiente, a decidir
- **Latido de altas:** mail inmediato si en horario de publicación pasan 3 horas sin altas y sin freno ni tope alcanzado.
- **Sonda diaria de la API:** una corrida a primera hora que lea con cada endpoint que usamos y avise si Mercado Libre devuelve `ResourceDeprecated` o 403.
- **Parte de las 07:00:** sumar "horas sin publicar de ayer" y las corridas fallidas.
- **Ritmo:** subir de 2 a 3 clasificadores solo si pasan 3 días seguidos sin pausas del reloj de pedidos.

## Eficiencia (22/12/2026)
Se midió el 21/12 con los registros de las corridas de SBS:
- Con 1 clasificador y tanda 25, cada corrida hacía las 25 altas en unos 15 minutos y quedaba parada los 45 restantes de la hora (25 % de uso). El ritmo de publicación era de 1,7 a 4 altas por minuto.
- Con 4 clasificadores y tanda 60 el ritmo cayó a 0,4 a 1 alta por minuto: los clasificadores usan el mismo reloj de pedidos que el publicador y le sacan turnos.
- Cambio: 1 clasificador (el ritmo ya probado, sin pausas de Mercado Libre) y tanda 100, para que la corrida use sus 50 minutos.

## Pedidos a Mercado Libre: medición (22/12/2026)
El límite es por aplicación (Client ID), no por proceso. Lo que corrió en las 24 h previas al 22/12 (minutos de ejecución en GitHub):
| Proceso | Corridas | Minutos |
|---|---|---|
| Vintage publicador (nube, SBS) | 32 | 929 |
| Vintage vigía de propiedad intelectual | 139 | 526 |
| Hermes y Arnoia publicar | 55 | 189 |
| Precio Ganador (Vintage y general) | 9 | 99 |
| Vintage latido de la campaña | 94 | 29 |
| Ventas Vintage en PEDIDOS | 24 | 29 |

SBS publica unas 15,5 h del día, y durante ese tiempo el vigía (cada 10 min), Hermes (cada 10 a 30 min) y los pedidos (cada hora) también usan el mismo cupo.
- **Medición nueva:** cada corrida de SBS agrega `pedidos_ml` a su reporte: pedidos enviados, respuestas 429 y respuestas servidas de caché, con los minutos de la corrida. Con eso se ve el ritmo real por minuto de SBS.
- **Falta medir:** Hermes, vigía y Precio Ganador (clientes propios). Con el ritmo de SBS y el tiempo de ejecución de cada uno alcanza para una primera estimación del total.
