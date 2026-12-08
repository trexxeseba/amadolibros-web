// Sondeo de LECTURA (08/12/2026): configuración de seguridad de Cloudflare de amadolibros.com y cambios de hoy. Sólo GET.
const acc = process.env.CLOUDFLARE_ACCOUNT_ID;
const tokens = {admin: process.env.CLOUDFLARE_ADMIN_API_TOKEN, api: process.env.CLOUDFLARE_API_TOKEN};
const cf = async (tok, path) => { const r = await fetch('https://api.cloudflare.com/client/v4' + path, {headers: {Authorization: 'Bearer ' + tok}}); const b = await r.json().catch(() => null); return {status: r.status, ok: b?.success, errors: b?.errors?.map(e => e.code + ':' + e.message), result: b?.result}; };
for (const [name, tok] of Object.entries(tokens)) {
  if (!tok) { console.log('CF', name, 'sin token'); continue; }
  const z = await cf(tok, '/zones?name=amadolibros.com');
  const zid = z.result?.[0]?.id; console.log('CF', name, 'zona', z.status, zid ? 'ok' : JSON.stringify(z.errors));
  if (!zid) continue;
  for (const s of ['security_level', 'browser_check', 'challenge_ttl']) { const r = await cf(tok, `/zones/${zid}/settings/${s}`); console.log('CF', name, s, r.status, JSON.stringify(r.result?.value ?? r.errors)); }
  const bm = await cf(tok, `/zones/${zid}/bot_management`); console.log('CF', name, 'bot_management', bm.status, JSON.stringify(bm.result ?? bm.errors).slice(0, 500));
  for (const phase of ['http_request_firewall_custom', 'http_ratelimit', 'http_request_firewall_managed']) { const r = await cf(tok, `/zones/${zid}/rulesets/phases/${phase}/entrypoint`); console.log('CF', name, phase, r.status, JSON.stringify((r.result?.rules ?? []).map(x => ({d: x.description, a: x.action, e: x.expression?.slice(0, 200), on: x.enabled, upd: x.last_updated})) ?? r.errors).slice(0, 1500)); }
  const al = await cf(tok, `/accounts/${acc}/audit_logs?since=2026-12-07T00:00:00Z&per_page=50`); console.log('CF', name, 'audit', al.status, JSON.stringify(al.errors ?? null));
  for (const e of (al.result ?? [])) console.log('AUDIT', e.when, e.action?.type, e.resource?.type, JSON.stringify(e.metadata ?? {}).slice(0, 150), e.actor?.type);
}
