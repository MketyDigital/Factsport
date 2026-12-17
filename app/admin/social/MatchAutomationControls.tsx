'use client';
import { useState,useTransition } from 'react';
import {saveMatchEventRoute,saveMatchAutomationPolicy,saveMatchVip,restoreVerifiedLegacyMatchRoutes,saveDailySocialPolicy} from './match-automation-actions';
import { LEGACY_RECEIPT,planLegacyMatchRouteRestore } from '@/lib/media/legacy-match-route-restore.mjs';
const matchEvents=['goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded'];
const lineupChannels=new Set(['buf_x1','buf_x2','fb1','make1']);
type Channel={id:string;channel_key:string;display_name:string;provider:string;is_enabled:boolean};
type Route={event_key:string;channel_id:string;is_enabled:boolean};
type Template={event_key:string;channel_id:string;template_text:string};
type Vip={display_name:string;is_enabled:boolean};
type DailyPolicy={daily_fixtures_enabled:boolean;daily_results_enabled:boolean;daily_fixtures_minute_utc:number;daily_results_minute_utc:number};
const timeLabel=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const minuteOf=(v:string)=>{const [h,m]=v.split(':').map(Number);return h*60+m;};
const watLabel=(n:number)=>timeLabel((n+60)%1440);
const utcMinute=(v:string)=>(minuteOf(v)+1380)%1440;
const isDaily=(event:string)=>['daily_fixtures','daily_results'].includes(event);
const routeRestricted=(event:string,key:string)=>event==='lineups'&&!lineupChannels.has(key)||isDaily(event)&&key==='tg_general';
type Policy={is_enabled:boolean;images_enabled:boolean;fallback_first_match_when_no_vip_today:boolean;timezone:string};
export default function MatchAutomationControls({channels,routes,templates,policy,vipTeams,vipLeagues,daily}:{channels:Channel[];routes:Route[];templates:Template[];policy:Policy;vipTeams:Vip[];vipLeagues:Vip[];daily?:DailyPolicy|null}){
 const [pending,start]=useTransition();
 const events=daily?[...matchEvents,'daily_fixtures','daily_results']:matchEvents;
 const [dailyConfig,setDailyConfig]=useState({fixturesEnabled:daily?.daily_fixtures_enabled===true,resultsEnabled:daily?.daily_results_enabled===true,fixturesMinute:daily?.daily_fixtures_minute_utc??420,resultsMinute:daily&&daily.daily_results_minute_utc>=1375&&daily.daily_results_minute_utc<=1379?daily.daily_results_minute_utc:1375});
 const [message,setMessage]=useState('');
 const [vip,setVip]=useState({team:vipTeams,league:vipLeagues});
 const [vipKind,setVipKind]=useState<'team'|'league'>('team');
 const [vipName,setVipName]=useState('');
 function changeVip(kind:'team'|'league',name:string,enabled:boolean){start(async()=>{const r=await saveMatchVip({kind,name,enabled});if(r.success){setVip(prev=>({...prev,[kind]:[...prev[kind].filter(x=>x.display_name.toLowerCase()!==name.trim().toLowerCase()),{display_name:name.trim(),is_enabled:enabled}]}));setVipName('');}setMessage(r.success?'VIP rule saved.':r.error||'Not saved.');});}
 const [event,setEvent]=useState('goals');
 const [channelId,setChannelId]=useState(channels[0]?.id||'');
 const [savedRoutes,setRoutes]=useState(routes);
 const [savedTemplates,setTemplates]=useState(templates);
 const [restoreConfirmed,setRestoreConfirmed]=useState(false);
 const restorePlan=(()=>{try{return planLegacyMatchRouteRestore(channels,savedRoutes);}catch{return null;}})();
 const restoreSafe=!policy.is_enabled&&!channels.some(c=>c.is_enabled);
 const [draft,setDraft]=useState<Record<string,{enabled:boolean;template:string}>>({});
 const [config,setConfig]=useState({enabled:policy.is_enabled,images:policy.images_enabled,fallback:policy.fallback_first_match_when_no_vip_today,timezone:policy.timezone});
 const key=event+':'+channelId;
 const value=draft[key]||{enabled:savedRoutes.some(r=>r.channel_id===channelId&&r.event_key===event&&r.is_enabled),template:savedTemplates.find(t=>t.channel_id===channelId&&t.event_key===event)?.template_text||''};
 const channel=channels.find(c=>c.id===channelId);
 const restricted=routeRestricted(event,channel?.channel_key||'');
 const update=(patch:Partial<typeof value>)=>setDraft(d=>({...d,[key]:{...value,...patch}}));
 const field='rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900';
 return <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
  <header><h2 className="text-xl font-black">Match automation routing</h2><p className="mt-1 text-sm text-slate-600">Configure each event and destination independently. Runtime readiness, capture and dispatch safety gates are separate; saving rules does not start the scheduler.</p></header>
  <div className="grid gap-3 sm:grid-cols-2">
   <label><input type="checkbox" checked={config.enabled} onChange={e=>setConfig({...config,enabled:e.target.checked})}/> Enable match automation policy</label>
   <label><input type="checkbox" checked={config.images} onChange={e=>setConfig({...config,images:e.target.checked})}/> Generate artwork on verified media channels</label>
   <label><input type="checkbox" checked={config.fallback} onChange={e=>setConfig({...config,fallback:e.target.checked})}/> First fixture fallback if no VIP fixtures</label>
   <label className="flex flex-col gap-1 text-sm">Routing timezone<input className={field} value={config.timezone} onChange={e=>setConfig({...config,timezone:e.target.value})}/></label>
  </div>
  <button disabled={pending} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-40" onClick={()=>start(async()=>{const r=await saveMatchAutomationPolicy(config);setMessage(r.success?'Policy saved.':r.error||'Not saved.');})}>Save policy</button>
  {daily&&<div className="space-y-3 rounded-lg border border-slate-200 p-4">
    <h3 className="font-bold">Standalone daily social posts</h3>
    <p className="text-sm text-slate-600">Separate factual fixture and score cards. No AI generation or article required. Both share the master social automation, capture, dispatch and destination safety gates.</p>
    <div className="grid gap-3 sm:grid-cols-2">
     <label className="flex flex-col gap-2 text-sm"><span><input type="checkbox" checked={dailyConfig.fixturesEnabled} onChange={e=>setDailyConfig({...dailyConfig,fixturesEnabled:e.target.checked})}/> Today’s fixtures</span><span>WAT posting time</span><input type="time" className={field} value={watLabel(dailyConfig.fixturesMinute)} onChange={e=>{if(e.target.value)setDailyConfig({...dailyConfig,fixturesMinute:utcMinute(e.target.value)});}}/></label>
     <label className="flex flex-col gap-2 text-sm"><span><input type="checkbox" checked={dailyConfig.resultsEnabled} onChange={e=>setDailyConfig({...dailyConfig,resultsEnabled:e.target.checked})}/> Today’s results</span><span>UTC posting time</span><input type="time" className={field} min="23:55" max="23:59" value={watLabel(dailyConfig.resultsMinute)} onChange={e=>{if(e.target.value&&utcMinute(e.target.value)>=1375&&utcMinute(e.target.value)<=1379)setDailyConfig({...dailyConfig,resultsMinute:utcMinute(e.target.value)});}}/></label>
    </div>
    <p className="text-xs text-slate-600">Fixtures have a two-hour posting window, ending at local midnight. Results post when the last recorded match finishes, or by the configured same-day deadline (default 23:55 WAT). Live scores are marked Live; scheduled games retain their kickoff. No extra verification delay. The matrix below controls destinations and templates independently.</p>
    <button disabled={pending} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-bold text-white disabled:opacity-40" onClick={()=>start(async()=>{const r=await saveDailySocialPolicy(dailyConfig);setMessage(r.success?'Daily social policy saved.':r.error||'Not saved.');})}>Save daily posting policy</button>
   </div>}
  <div className="space-y-3 border-t border-slate-200 pt-4"><h3 className="font-bold">VIP routing rules</h3>
  <div className="grid gap-3 sm:grid-cols-2">{(['team','league'] as const).map(kind=><div key={kind}><h4 className="text-sm font-semibold">{kind==='team'?'Teams':'Leagues'}</h4><div className="mt-2 flex max-h-48 flex-wrap gap-2 overflow-y-auto">{vip[kind].map(v=><button key={v.display_name} disabled={pending} aria-pressed={v.is_enabled} className={v.is_enabled?'rounded border border-blue-300 bg-blue-50 px-2 py-1 text-xs':'rounded border border-slate-200 px-2 py-1 text-xs text-slate-500'} onClick={()=>changeVip(kind,v.display_name,!v.is_enabled)}>{v.display_name} · {v.is_enabled?'On':'Off'}</button>)}</div></div>)}</div>
  <div className="flex flex-wrap gap-2"><select aria-label="VIP rule type" className={field} value={vipKind} onChange={e=>setVipKind(e.target.value as 'team'|'league')}><option value="team">Team</option><option value="league">League</option></select><input aria-label="VIP team or league name" className={field} value={vipName} onChange={e=>setVipName(e.target.value)} maxLength={120}/><button disabled={pending||!vipName.trim()} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-40" onClick={()=>changeVip(vipKind,vipName,true)}>Add or enable VIP rule</button></div></div>
  <details className="rounded-lg border border-slate-200 p-3">
   <summary className="cursor-pointer text-sm font-bold">Restore verified legacy match routing</summary>
   <p className="my-2 text-sm text-slate-600">Receipt {LEGACY_RECEIPT}. Only saved match-event flags for the eight legacy Buffer, Facebook and Make destinations are restored. No credentials, Telegram settings, templates or activation changes.</p>
   {!restorePlan?<p className="text-sm">Restore preview unavailable; verify the seeded route inventory.</p>:restorePlan.length===0?<p className="text-sm">All reviewed match routing flags already match the receipt.</p>:<>
    <div className="max-h-56 overflow-auto text-sm">{restorePlan.map(change=><div key={change.eventKey+':'+change.channelKey} className="border-b border-slate-100 py-1">{change.eventKey} · {change.channelKey}: {change.before?'On':'Off'} → {change.after?'On':'Off'}</div>)}</div>
    <label className="my-2 block text-sm"><input type="checkbox" checked={restoreConfirmed} onChange={e=>setRestoreConfirmed(e.target.checked)}/> I reviewed these {restorePlan.length} changes.</label>
    <button disabled={pending||!restoreSafe||!restoreConfirmed} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-40" onClick={()=>start(async()=>{
     const r=await restoreVerifiedLegacyMatchRoutes(restorePlan);
     if(r.success){setRoutes(prev=>prev.map(row=>{const match=restorePlan.find(change=>change.eventKey===row.event_key&&change.channelId===row.channel_id);return match?{...row,is_enabled:match.after}:row;}));setDraft({});setRestoreConfirmed(false);}
     setMessage(r.success?'Restored '+r.changed+' verified route flags. Publishing stays disabled.':r.error||'Restore not applied.');
    })}>Restore reviewed flags (staging only)</button>
    {!restoreSafe&&<p className="mt-2 text-xs">Disable all public channels and match automation before restoring.</p>}
   </>}
  </details>
  <div className="overflow-x-auto"><table className="w-full min-w-[600px] border-collapse text-xs"><thead><tr><th className="p-2 text-left">Event</th>{channels.map(c=><th key={c.id} className="p-2 text-left">{c.display_name}<span className="block text-slate-500">{c.is_enabled?'Enabled':'Disabled'}</span></th>)}</tr></thead><tbody>{events.map(e=><tr key={e} className="border-t border-slate-100"><th className="p-2 text-left font-medium">{e.replaceAll('_',' ')}</th>{channels.map(c=><td key={c.id} className="p-2"><button className="rounded border border-slate-200 px-2 py-1" onClick={()=>{setEvent(e);setChannelId(c.id);setMessage('');}}>{routeRestricted(e,c.channel_key)?'Restricted':savedRoutes.some(r=>r.event_key===e&&r.channel_id===c.id&&r.is_enabled)?'On':'Off'}</button></td>)}</tr>)}</tbody></table></div>
  <div className="grid gap-3 sm:grid-cols-2"><label className="flex flex-col gap-1 text-sm">Event<select className={field} value={event} onChange={e=>setEvent(e.target.value)}>{events.map(e=><option key={e}>{e}</option>)}</select></label><label className="flex flex-col gap-1 text-sm">Destination<select className={field} value={channelId} onChange={e=>setChannelId(e.target.value)}>{channels.map(c=><option key={c.id} value={c.id}>{c.display_name}</option>)}</select></label></div>
  <label className="block text-sm"><input type="checkbox" disabled={restricted} checked={!restricted&&value.enabled} onChange={e=>update({enabled:e.target.checked})}/> Send this event to this destination</label>
  {restricted&&<p className="text-sm text-amber-800">{isDaily(event)?'Daily Telegram posts require an independent chat slot so preview and results preferences remain separate.':'Starting XI delivery remains restricted to the reviewed legacy destinations.'}</p>}
  <label className="flex flex-col gap-1 text-sm">Destination-specific template (blank uses default)<textarea className={field} rows={5} maxLength={10000} value={value.template} onChange={e=>update({template:e.target.value})}/></label>
  <p className="text-xs text-slate-600">{isDaily(event)?'Placeholders: [MATCH_LIST] (or legacy [AI_TEXT]), [LINK], [DATE], [COUNT]. The match list is factual, not AI-generated.':'Placeholders: [HOME] [AWAY] [H_SCORE] [A_SCORE] [LINK] [TIME] [SCORER] [STATUS] [HASHTAGS] [STAKES] [ROUND] [GROUP] [CTA] [PRE_CTA].'} Plain public Media copy only.</p>
  <button disabled={pending||!channelId} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40" onClick={()=>start(async()=>{const r=await saveMatchEventRoute({channelId,eventKey:event,enabled:!restricted&&value.enabled,template:value.template});if(r.success){setRoutes(prev=>[...prev.filter(x=>x.channel_id!==channelId||x.event_key!==event),{channel_id:channelId,event_key:event,is_enabled:!restricted&&value.enabled}]);setTemplates(prev=>[...prev.filter(x=>x.channel_id!==channelId||x.event_key!==event),{channel_id:channelId,event_key:event,template_text:value.template}]);}setMessage(r.success?'Route and template saved.':r.error||'Not saved.');})}>Save route and template</button>
  {message&&<p role="status" className="text-sm text-slate-700">{message}</p>}
 </section>;
}
