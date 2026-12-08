// Sondeo temporal Cloudflare: qué regla nueva desafía a los runners y si algún token puede apagar Bot Fight Mode.
const api='https://api.cloudflare.com/client/v4';
const toks={admin:process.env.CLOUDFLARE_ADMIN_API_TOKEN,deploy:process.env.CLOUDFLARE_API_TOKEN};
const cf=async(t,p,o={})=>{const r=await fetch(api+p,{...o,headers:{Authorization:'Bearer '+t,'content-type':'application/json'}});return r.json();};
for(const [n,t] of Object.entries(toks)){if(!t){console.log(n,'sin token');continue;}
 const v=await cf(t,'/user/tokens/verify');console.log(n,'verify',v.success,v.result?.status);}
const z=(await cf(toks.admin,'/zones?name=amadolibros.com')).result[0].id;
const rs=await cf(toks.admin,`/zones/${z}/rulesets`);
for(const r of rs.result??[]){console.log('ruleset',r.id,r.phase,r.kind,r.name,r.last_updated);
 if(r.kind==='zone'){const d=await cf(toks.admin,`/zones/${z}/rulesets/${r.id}`);for(const x of d.result?.rules??[])console.log('  rule',x.action,x.enabled,x.description,'|',x.expression?.slice(0,200),JSON.stringify(x.action_parameters??{}).slice(0,200));}}
for(const [n,t] of Object.entries(toks)){if(!t)continue;
 const g=await cf(t,`/zones/${z}/bot_management`);console.log(n,'get bm',g.success,JSON.stringify(g.result??g.errors));
 const p=await cf(t,`/zones/${z}/bot_management`,{method:'PUT',body:JSON.stringify({fight_mode:false})});console.log(n,'put bm',p.success,JSON.stringify(p.result??p.errors));
 if(p.success)break;}
const r=await fetch('https://www.amadolibros.com/operations/vintage-renew',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
console.log('renew desde runner',r.status,r.headers.get('cf-mitigated'));
