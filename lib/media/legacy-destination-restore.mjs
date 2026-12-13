// Validates the private, deployment-prepared destination mapping. Never handles
// provider credentials. Only the six reviewed public accounts are eligible.
const expected={buf_x1:'buffer',buf_x2:'buffer',buf_fb1:'buffer',fb1:'meta',tg_public_1:'telegram',tg_public_2:'telegram'};
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const exact=(v,keys)=>plain(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const canonical=v=>Array.isArray(v)?v.map(canonical):plain(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function parseLegacyDestinationPlan(raw){
 if(typeof raw!=='string'||raw.length>8192)return null;
 let p;try{p=JSON.parse(raw);}catch{return null;}
 if(!exact(p,['version','source','targets'])||p.version!==1||p.source!=='49094809647'||!Array.isArray(p.targets)||p.targets.length!==6)return null;
 const seen=new Set(),bufferIds=new Set(),chatIds=new Set();
 for(const t of p.targets){
  if(!plain(t)||!Object.hasOwn(expected,t.key)||seen.has(t.key)||t.provider!==expected[t.key])return null;
  seen.add(t.key);
  if(t.provider==='buffer'){
   if(!exact(t,['key','provider','settings'])||!exact(t.settings,['profile_id'])||typeof t.settings.profile_id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(t.settings.profile_id)||bufferIds.has(t.settings.profile_id))return null;
   bufferIds.add(t.settings.profile_id);
  }else if(t.provider==='meta'){
   if(!exact(t,['key','provider','settings'])||!exact(t.settings,['page_id'])||typeof t.settings.page_id!=='string'||!/^\d{5,30}$/.test(t.settings.page_id))return null;
  }else{
   if(!exact(t,['key','provider','settings','daily'])||!exact(t.settings,['chat_ids'])||!Array.isArray(t.settings.chat_ids)||t.settings.chat_ids.length!==1||typeof t.settings.chat_ids[0]!=='string'||!/^-[1-9]\d{1,19}$/.test(t.settings.chat_ids[0])||chatIds.has(t.settings.chat_ids[0])||!exact(t.daily,['fixtures','results'])||typeof t.daily.fixtures!=='boolean'||typeof t.daily.results!=='boolean')return null;
   chatIds.add(t.settings.chat_ids[0]);
  }
 }
 if(p.targets.filter(t=>t.daily?.fixtures).length!==1||p.targets.filter(t=>t.daily?.results).length!==1)return null;
 return p;
}
// Existing accounts are never replaced. Daily flags are imported only on
// initial empty-slot configuration; replay preserves subsequent admin edits.
export function planLegacyDestinationChanges(plan,channels,routes){
 if(!plan||!Array.isArray(channels)||!channels.length||channels.some(c=>c.is_enabled!==false)||!Array.isArray(routes))throw Error('destination_restore_not_safe');
 const changes=[];
 for(const t of plan.targets){
  const found=channels.filter(c=>c.channel_key===t.key&&c.surface_scope==='public_media'&&c.provider===t.provider);
  if(found.length!==1||!plain(found[0].settings))throw Error('destination_restore_invalid_inventory');
  const c=found[0];
  if(equal(c.settings,t.settings))continue;
  if(Object.keys(c.settings).length!==0||c.supports_media!==false)throw Error('destination_restore_existing_configuration');
  if(t.provider==='telegram'){
   if(channels.some(other=>other.provider==='telegram'&&other.channel_key!==t.key&&Array.isArray(other.settings?.chat_ids)&&other.settings.chat_ids.some(id=>String(id).toLowerCase()===t.settings.chat_ids[0])))throw Error('destination_restore_duplicate_telegram');
  }
  const daily=[];
  if(t.daily)for(const [event,enabled] of [['daily_fixtures',t.daily.fixtures],['daily_results',t.daily.results]]){
   const foundRoute=routes.filter(r=>r.channel_id===c.id&&r.event_key===event);
   if(foundRoute.length!==1||foundRoute[0].is_enabled!==false)throw Error('destination_restore_daily_route_changed');
   if(enabled)daily.push(event);
  }
  changes.push({channelId:c.id,key:t.key,provider:t.provider,settings:t.settings,daily});
 }
 return changes;
}
export async function destinationReviewKey(changes){
 const bytes=new TextEncoder().encode(JSON.stringify(canonical(changes)));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
}
