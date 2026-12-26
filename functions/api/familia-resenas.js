/**
 * Calificación de Google de Amado Libros para mostrar en Amado Vintage
 * ("de la familia Amado Libros"). Sale del mismo GOOGLE_RATING que usa esta
 * web, así Vintage nunca queda con un número viejo. Datos públicos, sin
 * reseñas individuales y sin marcado AggregateRating (ver google-reviews.js).
 */
import { GOOGLE_RATING, GOOGLE_REVIEWS_URL } from '../../shared/google-reviews.js';

const HEADERS = {
  'Content-Type': 'application/json;charset=UTF-8',
  'Cache-Control': 'public, max-age=3600',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

export function familyReviewsPayload() {
  return {
    brand: 'Amado Libros',
    rating: GOOGLE_RATING.rating,
    count: GOOGLE_RATING.count,
    asOf: GOOGLE_RATING.asOf,
    url: GOOGLE_REVIEWS_URL,
  };
}

export function onRequest({ request }) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS });
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ error: 'Método no permitido.' }), { status: 405, headers: { ...HEADERS, Allow: 'GET, OPTIONS' } });
  }
  return new Response(JSON.stringify(familyReviewsPayload()), { headers: HEADERS });
}
