// Qué fallas se pasan solas (Seba, 23/12/2026): límite de pedidos, permiso vencido, tiempo agotado, servicio caído.
// Con una de estas la subida espera, repite y, si sigue, queda "reprogramada" para la próxima hora. El resto es una falla de verdad.
const CODIGOS=new Set(['vintage_rate_cooldown','vintage_rate_budget','renew_invalid_response','local_access_expired_or_revoked','local_broker_unavailable','local_campaign_not_exclusive','run_busy','auth_unavailable','ml_transport','ml_invalid_json','transporte','supplier_download_failed','supplier_download_redirect_loop','fetch failed']);
export function esPasajero(e){
 if(!e)return false;
 const http=Number(e.status??e.detail?.http_status)||0;
 if(http===429||http>=500)return true;
 // AbortSignal.timeout da una DOMException con code 23 (tiempo agotado) o 20 (cortado).
 if(e.name==='TimeoutError'||e.name==='AbortError'||e.code===23||e.code===20)return true;
 return [e.code,e.message,e.cause?.code].some(c=>typeof c==='string'&&(CODIGOS.has(c)||/^cloudflare_(transporte|sin_respuesta|http_(429|5\d\d))$/.test(c)||/^(http|ml_http)_(429|5\d\d)$/.test(c)||/^(ECONNRESET|ETIMEDOUT|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|EPIPE|UND_ERR_[A-Z_]+)$/.test(c)));
}
export const codigoDe=e=>e?.name==='TimeoutError'||e?.code===23?'tiempo_agotado':[e?.code,e?.message].find(x=>typeof x==='string'&&/^[a-z0-9_]{1,100}$/.test(x))??'fallo_nube';
