import { renderGuideRoute } from './_shared/guide-page.js';

export function onRequest(ctx) {
  return renderGuideRoute(ctx, 'primeras-ediciones-raros');
}
