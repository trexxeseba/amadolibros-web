# Control de fotos de Amado Libros (solo lectura)

El 25/12/2026 Mercado Libre pausó una publicación porque su foto era un cartel propio con el punto de retiro. Este control mira las fotos
de las publicaciones activas y lista las que tienen carteles o logos propios, o datos de contacto. No cambia fotos ni publicaciones.

- `listar.mjs` lee las publicaciones activas (sólo GET). `revisar.py` compara cada foto nueva con las imágenes propias conocidas y pasa el
  resto, por tandas, por el mismo lector de texto que usa el publicador (`hermes-monitor/limpiar_tapa.py`).
- **Urgente:** dirección, teléfono, web, redes, correo o invitación a contactarse. **Sin urgencia:** cartel de embalaje o logo (la ayuda de
  Mercado Libre pide no poner logos ni instructivos de entrega en las fotos).
- El informe y las fotos ya vistas quedan en el repositorio privado, rama `estado/control-fotos`.
- Se corre a mano: Actions > "Control de fotos de Amado Libros" > Run workflow. No tiene horario ni manda mails.

## Sacar el cartel con la dirección (escribe en Mercado Libre)

Pedido de Seba del 26/12/2026. `sacar.mjs` toma la lista del control y, de cada publicación activa, saca sólo el cartel con el punto de
retiro. Antes de tocarla la vuelve a leer: si ya no está activa, si el cartel ya no está o si no quedaría una foto del libro, la saltea y lo
anota. Después la lee otra vez y comprueba. Se frena si una publicación deja de estar activa o con tres fallas. No toca logos, precio ni stock.
Las fotos de antes y de después quedan en el repositorio privado, rama `estado/sacar-carteles`.
Actions > "Sacar el cartel con la dirección (Amado Libros)": sin tildar "aplicar" sólo muestra qué haría.

## Poner la tapa en una publicación pausada por sus fotos

Actions > "Poner la tapa en una publicación (Amado Libros)": pide la publicación, el ISBN, la dirección de la tapa y la foto a sacar. La tapa pasa por el lector
de texto del publicador; el ISBN tiene que coincidir. Pone la tapa adelante, saca el cartel con el punto de retiro y, si sigue pausada y hay
stock, la reactiva. No toca logos, precio ni stock.
