// Sanitized, owner-dispatched legacy inventory receipt 49094809647.
// Only explicit saved public routing booleans. No account identifiers or secrets.
export const LEGACY_RECEIPT='49094809647';
export const LEGACY_CHANNEL_KEYS=['buf_x1','buf_x2','buf_fb1','buf_fb2','fb1','fb2','make1','make2'];
const saved={
 goals:['buf_x1','buf_x2','fb1','make1'],
 lineups:['buf_x1','fb1','make1'],
 kickoff:['buf_x1','buf_x2','fb1','make1'],
 fulltime:['buf_x1','buf_x2','fb1','make1'],
 halftime:['buf_x1','fb1','make1'],
 var_overturn:['buf_x1','fb1','make1'],
 penalty_awarded:['fb1','make1']
};
export const LEGACY_DAILY_PREFERENCES={
 daily_preview:['buf_fb1','fb2','make1','tg_general'],
 daily_summary:['buf_fb1','fb2','make1','tg_general'],
 telegram:{publicChannelCount:2,previewPreferenceCount:1,summaryPreferenceCount:1}
};
// Daily preferences are reference only until public editorial routing exists.
// Missing Telegram event booleans are intentionally not synthesized.
export function planLegacyMatchRouteRestore(channels,routes){
 const changes=[];
 for(const [eventKey,enabledKeys] of Object.entries(saved)){
  for(const channelKey of LEGACY_CHANNEL_KEYS){
   const matches=channels.filter(c=>c.channel_key===channelKey);
   if(matches.length!==1||typeof matches[0].id!=='string')throw Error('legacy_channel_missing_or_ambiguous');
   const channel=matches[0];
   const existing=routes.filter(r=>r.event_key===eventKey&&r.channel_id===channel.id);
   if(existing.length!==1||typeof existing[0].is_enabled!=='boolean')throw Error('legacy_route_missing_or_ambiguous');
   const before=existing[0].is_enabled,after=enabledKeys.includes(channelKey);
   if(before!==after)changes.push({eventKey,channelKey,channelId:channel.id,before,after});
  }
 }
 return changes;
}
export function sameLegacyRoutePlan(expected,actual){
 if(!Array.isArray(expected)||expected.length!==actual.length||expected.length>56)return false;
 return actual.every((a,i)=>{
  const e=expected[i];
  return e&&e.eventKey===a.eventKey&&e.channelKey===a.channelKey&&e.channelId===a.channelId&&e.before===a.before&&e.after===a.after;
 });
}
