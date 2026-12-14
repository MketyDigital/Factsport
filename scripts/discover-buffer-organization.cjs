// Discover the organization owning both reviewed X channels using the existing
// Buffer key. Read-only GraphQL; never print IDs, API keys or provider bodies.
const safeId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(v);
async function discoverBufferOrganization(secrets,fetcher=fetch){
 const key=secrets.FACTSPORT_BUFFER_API_KEY;
 if(typeof key!=='string'||key.length<32)return null;
 const plan=JSON.parse(secrets.FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN||'null');
 const targets=['buf_x1','buf_x2'].map(slot=>plan?.targets?.find(t=>t.key===slot&&t.provider==='buffer')?.settings?.profile_id);
 if(targets.some(t=>!safeId(t))||new Set(targets).size!==2)return null;
 async function query(query){
  const response=await fetcher('https://api.buffer.com',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({query}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('buffer_query_failed');
  const raw=await response.text();
  if(raw.length>131072)throw Error('buffer_query_oversized');
  const data=JSON.parse(raw);
  if(data.errors?.length||!data.data)throw Error('buffer_query_unconfirmed');
  return data.data;
 }
 try{
  const data=await query('query FactsportOrganizations { account { organizations { id } } }');
  const orgs=data.account?.organizations;
  if(!Array.isArray(orgs)||orgs.length>12||!orgs.length||orgs.some(o=>!safeId(o?.id))||new Set(orgs.map(o=>o.id)).size!==orgs.length)return null;
  const configured=secrets.FACTSPORT_BUFFER_ORGANIZATION_ID;
  const candidates=configured?orgs.filter(o=>o.id===configured):orgs;
  const matches=[];
  for(const org of candidates){
   const channels=(await query('query FactsportChannels { channels(input: { organizationId: '+JSON.stringify(org.id)+' }) { id } }')).channels;
   if(!Array.isArray(channels)||channels.length>500||channels.some(c=>!safeId(c?.id)))return null;
   if(targets.every(t=>channels.filter(c=>c.id===t).length===1))matches.push(org.id);
  }
  return matches.length===1?matches[0]:null;
 }catch{return null;}
}
module.exports={discoverBufferOrganization};
