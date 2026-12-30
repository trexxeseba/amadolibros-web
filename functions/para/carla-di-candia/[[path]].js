// La página pasó a /adultos-mayores/ (30/12/2026). El link anterior sigue andando.
export function onRequest({ request }) {
  const url = new URL(request.url);
  const rest = url.pathname.replace(/^\/para\/carla-di-candia\/?/, '');
  url.pathname = `/adultos-mayores/${rest}`;
  return Response.redirect(url.toString(), 301);
}
