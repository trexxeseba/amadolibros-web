# Search Console: cuentas, propiedades y cómo pedir indexación

Última revisión: 30/11/2026. Se armó leyendo los avisos que Google mandó a la
empresa y los flujos del repo. Lo que no se pudo comprobar está marcado como
pendiente.

## Qué propiedad usar

- **Propiedad de dominio `amadolibros.com`** (en el código: `sc-domain:amadolibros.com`).
  Cubre el sitio con y sin www, http y https. Es la única que sirve para
  inspeccionar y pedir indexación de páginas como
  `https://www.amadolibros.com/especialidades/...`.
- Existe además una propiedad de prefijo de URL `https://amadolibros.com/` (sin
  www), con otro propietario. No cubre las páginas con www: no usarla para
  indexar.
- `amadovintage.com` es otra propiedad, de otro sitio.

## Quién accede

- Los avisos de la propiedad de dominio (rendimiento mensual, datos
  estructurados, exportación masiva) llegan al correo de la empresa del dominio.
  Esa es la cuenta con la que hay que entrar a
  `search.google.com/search-console`. Una cuenta de Google sin permisos ve la
  pantalla vacía "Añadir sitio web": eso significa cuenta equivocada, no que el
  sitio no exista.
- Los flujos automáticos leen la propiedad con la cuenta de servicio
  `ga4-reporter@amado-libros-analytics.iam.gserviceaccount.com` (proyecto de
  Google Cloud `amado-libros-analytics`): `gsc-export.yml`,
  `gsc-inspection-rotation.yml`, `weekly-analytics-report.yml` y
  `panel-google.yml`. Esa cuenta solo lee.
- La exportación masiva a BigQuery va al proyecto `amado-libros-analytics`,
  conjunto de datos `searchconsole` (aviso de Google del 19/08/2026).

## Pedir la indexación de una página nueva

1. Entrar con la cuenta de la empresa y elegir la propiedad de dominio
   `amadolibros.com` en el selector de arriba a la izquierda.
2. Pegar la dirección completa de la página en la barra superior (Inspección de
   URL).
3. Esperar el resultado y tocar "Solicitar indexación". Hay un cupo diario
   limitado: priorizar las páginas nuevas.
4. Confirmar que la página figure en `/sitemap-pages.xml` (las especialidades
   salen solas de `SEO_SPECIALTIES`).

La API de Inspección de URL (la que usan los flujos) solo informa el estado: no
solicita indexación. Google no ofrece una API para pedirla en páginas comunes
(la Indexing API es solo para ofertas de empleo y transmisiones en vivo), así
que este paso es manual o por navegador.

## Pendientes de decisión de Seba

- Sumar un segundo propietario verificado en la propiedad de dominio, para no
  depender de una sola cuenta.
- Decidir si se deja o se quita la propiedad de prefijo sin www.
- Registrar en este archivo la fecha de cada cambio de propietarios.

No guardar acá contraseñas, códigos ni direcciones de correo personales.
