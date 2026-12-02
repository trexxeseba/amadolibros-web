/**
 * functions/panel/_middleware.js
 *
 * Renueva sola la sesión larga del panel (la de Windows Hello) mientras el
 * panel se use. Corre después de cada ruta de /panel y no decide quién entra:
 * cada ruta sigue validando la sesión por su cuenta, y si este archivo falla
 * la respuesta sale igual que antes.
 *
 * Reglas, todas en renewedSessionCookieHeader (panel-auth.js):
 *   - solo una sesión que ya es válida;
 *   - solo la sesión larga, nunca la de contraseña (8 horas);
 *   - como mucho una vez por día.
 */

import {
  deriveSessionSecret,
  renewedSessionCookieHeader,
  resolvePanelConfig,
} from '../_shared/panel-auth.js';

export async function onRequest(context) {
  const response = await context.next();

  try {
    // Solo al navegar o leer. Las acciones (POST) no tocan la sesión.
    if (context.request.method !== 'GET') return response;

    // Entrar y salir ya deciden la cookie. Renovar encima de "Salir" volvería a
    // abrir la sesión que la persona acaba de cerrar.
    if (response.headers.has('Set-Cookie')) return response;

    const config = resolvePanelConfig(context.env);
    if (!config.ok) return response;

    const cookie = await renewedSessionCookieHeader(
      context.request,
      await deriveSessionSecret(config.password),
    );
    if (!cookie) return response;

    // Las respuestas de redirección traen los encabezados inmutables: se copia.
    const renewed = new Response(response.body, response);
    renewed.headers.append('Set-Cookie', cookie);
    return renewed;
  } catch {
    return response;
  }
}
