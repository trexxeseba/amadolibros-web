#!/usr/bin/env bash
# ssh de mentira para el paso 6: contesta como servidor/ejecutor.sh y guarda lo que le llegó por la entrada, para compararlo.
orden="${*: -1}"
echo "Warning: aviso de ssh" >&2
case "$orden" in
  *"ejecutor.sh listo") cat >/dev/null; echo listo ;;
  *"ejecutor.sh recibir") mkdir -p "$ENSAYO"; cat > "$ENSAYO/codigo-recibido"; echo encendido ;;
  *"ejecutor.sh apagar") cat >/dev/null; echo apagado > "$ENSAYO/ejecutor-apagado"; echo apagado ;;
  *) echo "orden inesperada" >&2; exit 1 ;;
esac
