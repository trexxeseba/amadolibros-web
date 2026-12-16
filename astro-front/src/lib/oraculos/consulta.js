import { WHATSAPP_NUMBER } from "../../../../shared/whatsapp-messages.js";

export function consulta(list) {
  const msg =
    list.length === 1
      ? "Hola, Amado Libros. ¿Me confirman precio y disponibilidad de «" +
        list[0].t +
        "» (ISBN " +
        list[0].isbn +
        ")?"
      : "Hola, Amado Libros. ¿Me confirman precio y disponibilidad de estos títulos?\n" +
        list.map((d) => "• " + d.t + " (" + d.isbn + ")").join("\n");
  return (
    "https://wa.me/" + WHATSAPP_NUMBER + "?text=" + encodeURIComponent(msg)
  );
}
