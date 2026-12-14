// Read current legacy source and validate the already reviewed public mapping.
// No credentials are printed, persisted or passed to the database controller.
const fs=require('node:fs');
const {readLegacyRows,inventory}=require('./inspect-legacy-social-inventory.cjs');
const {resolveLegacyTelegram}=require('./resolve-legacy-telegram.cjs');
const {prepareLegacy}=require('./prepare-legacy-social-handoff.cjs');
async function reviewedPlan(rows){
 const {LEGACY_CHANNEL_KEYS,LEGACY_DAILY_PREFERENCES,planLegacyMatchRouteRestore}=await import('../lib/media/legacy-match-route-restore.mjs');
 const report=inventory(rows),rules=report.savedPublicEventRoutes;
 const live=['goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded'];
 const channels=LEGACY_CHANNEL_KEYS.map(key=>({id:key,channel_key:key}));
 const routes=live.flatMap(event_key=>channels.map(c=>({event_key,channel_id:c.id,is_enabled:rules[event_key]?.[c.channel_key]})));
 if(planLegacyMatchRouteRestore(channels,routes).length||live.some(k=>rules[k]?.tg_general===true))throw Error('legacy_live_preferences_changed');
 for(const k of ['daily_preview','daily_summary']){
  const actual=Object.entries(rules[k]||{}).filter(([,v])=>v===true).map(([key])=>key).sort();
  if(JSON.stringify(actual)!==JSON.stringify([...LEGACY_DAILY_PREFERENCES[k]].sort()))throw Error('legacy_daily_preferences_changed');
 }
 const prepared=prepareLegacy({},rows);
 return JSON.parse(prepared.FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN);
}
async function main(){
 if(process.env.GITHUB_REPOSITORY!=='MketyDigital/Factsport'||process.env.GITHUB_REF!=='refs/heads/refactor/factsport-v2'||process.env.MODE!=='prepare-legacy')throw Error('not_authorized');
 const path=process.argv[2];if(!path)throw Error('missing_output');
 const resolved=await resolveLegacyTelegram(await readLegacyRows(process.env));
 const plan=await reviewedPlan(resolved.rows);
 fs.writeFileSync(path,JSON.stringify(plan),{mode:0o600,flag:'wx'});
 console.log(JSON.stringify({legacySourceVerified:true,reviewedLiveFlags:56,reviewedDailyFlags:true,destinationCount:plan.targets.length,telegram:plan.targets.filter(t=>t.daily).map(t=>({key:t.key,...t.daily})),providerMessagesSent:0}));
}
if(require.main===module)main().catch(()=>{console.error('STOP: current legacy configuration differs from reviewed receipt or identity cannot be verified; no settings changed.');process.exitCode=1;});
module.exports={reviewedPlan};
