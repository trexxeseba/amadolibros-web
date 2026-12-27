# Servidor de los publicadores de Amado Vintage

Un servidor (Hetzner, x64, Ubuntu 24.04) que corre los publicadores con systemd, en lugar de GitHub Actions.
Sólo Amado Vintage. `instalar.sh` deja todo instalado; los publicadores nacen **apagados** (`deseado.conf`).

## Qué hay

| Archivo | Qué hace |
| --- | --- |
| `instalar.sh` | Paquetes, Node con suma fija, firewall (sólo SSH con llave), usuario `vintage`, servicios. Se puede repetir. |
| `correr-sbs.sh` | Una corrida de SBS, igual a la de `vintage-nube.yml`, siempre con el código de `main`. |
| `recibidor.mjs` | Puerta de administración: recibe las claves y lanza la prueba. Sólo le abre al workflow de claves. |
| `al-dia.sh`, `aplicar-deseado.sh`, `deseado.conf` | El servidor se acomoda solo a lo que dice `main`. |
| `systemd/` | Servicio y horario de la subida (minuto 37) y de las fechas de madrugada. |
| `publicadores.secret.example` | Nombres de las variables. Las claves se cargan sólo en el servidor. |

## Cómo se administra, sin entrar a la máquina

El servidor no tiene SSH con llave cargada. Se maneja por dos caminos, y los dos dejan rastro en GitHub:

- **Qué está encendido:** `servidor/deseado.conf`. El servidor trae `main` cada 10 minutos (`al-dia.sh`); si cambió
  algo de `servidor/`, se reinstala y se acomoda a ese archivo. Encender o apagar es un PR.
- **Claves y prueba:** el workflow `Servidor de Vintage - claves y prueba` (`servidor-claves.yml`), a mano. Lleva las
  claves del cofre de GitHub al archivo del servidor por un canal cifrado y pide la corrida de prueba, que no publica.
  El workflow sólo manda si el servidor muestra el certificado de la huella que se le pasa (`HUELLA_RECIBIDOR`, última
  línea del instalador); el servidor sólo acepta a ese workflow corriendo en `main` (`recibidor.mjs`). Con
  `RECIBIDOR=cerrado` en `deseado.conf` esa puerta deja de existir.

## Corte de SBS

SBS va primero: no escribe la rama `hermes-datos`. Hermes sí, y la comparte con su chequeo; se corta después de que el
registro salga de D1.

1. Cargar las claves y correr la prueba: workflow de claves con `accion: claves`. El resumen dice cómo terminó y
   cuánta memoria usó.
2. En un mismo PR: sacar los horarios de `vintage-nube.yml`, el relanzamiento por GitHub de
   `scripts/vintage-cloud/vigilancia.mjs`, y poner `SBS=encendido` en `deseado.conf`.
3. El servidor lo toma en 10 minutos como mucho. Si se superpone con la última corrida de GitHub, el candado de D1
   deja publicar a uno solo.

**Volver atrás:** revertir el PR del paso 2.

## Mirar qué pasó

- Última corrida: `journalctl -u vintage-sbs -n 100`
- Próximos horarios: `systemctl list-timers 'vintage-*'`
