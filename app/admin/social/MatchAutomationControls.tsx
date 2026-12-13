'use client';
import { useState,useTransition } from 'react';
import {saveMatchEventRoute,saveMatchAutomationPolicy} from './match-automation-actions';
const events=['goals','lineups','kickoff','fulltime','halftime','var_overturn','penalty_awarded'];
const lineupChannels=new Set(['buf_x1','fb1','make1']);
type Channel={id:string;channel_key:string;display_name:string;provider:string;is_enabled:boolean};
type Route={event_key:string;channel_id:string;is_enabled:boolean};
type Template={event_key:string;channel_id:string;template_text:string};
type Policy={is_enabled:boolean;images_enabled:boolean;fallback_first_match_when_no_vip_today:boolean;timezone:string};
export default function MatchAutomationControls({channels,routes,templates,policy}:{channels:Channel[];routes:Route[];templates:Template[];policy:Policy}){
 const [pending,start]=useTransition();
 const [message,setMessage]=useState('');
 const [event,setEvent]=useState('goals');
 const [channelId,setChannelId]=useState(channels[0]?.id||'');
 const [savedRoutes,setRoutes]=useState(routes);
 const [savedTemplates,setTemplates]=useState(templates);
 const [draft,setDraft]=useState<Record<string,{enabled:boolean;template:string}>>({});
 const [config,setConfig]=useState({enabled:policy.is_enabled,images:policy.images_enabled,fallback:policy.fallback_first_match_when_no_vip_today,timezone:policy.timezone});
 const key=event+':'+channelId;
 const value=draft[key]||{enabled:savedRoutes.some(r=>r.channel_id===channelId&&r.event_key===event&&r.is_enabled),template:savedTemplates.find(t=>t.channel_id===channelId&&t.event_key===event)?.template_text||''};
 const channel=channels.find(c=>c.id===channelId);
 const restricted=event==='lineups'&&!lineupChannels.has(channel?.channel_key||'');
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
  <div className="overflow-x-auto"><table className="w-full min-w-[600px] border-collapse text-xs"><thead><tr><th className="p-2 text-left">Event</th>{channels.map(c=><th key={c.id} className="p-2 text-left">{c.display_name}<span className="block text-slate-500">{c.is_enabled?'Enabled':'Disabled'}</span></th>)}</tr></thead><tbody>{events.map(e=><tr key={e} className="border-t border-slate-100"><th className="p-2 text-left font-medium">{e.replaceAll('_',' ')}</th>{channels.map(c=><td key={c.id} className="p-2"><button className="rounded border border-slate-200 px-2 py-1" onClick={()=>{setEvent(e);setChannelId(c.id);setMessage('');}}>{e==='lineups'&&!lineupChannels.has(c.channel_key)?'Restricted':savedRoutes.some(r=>r.event_key===e&&r.channel_id===c.id&&r.is_enabled)?'On':'Off'}</button></td>)}</tr>)}</tbody></table></div>
  <div className="grid gap-3 sm:grid-cols-2"><label className="flex flex-col gap-1 text-sm">Event<select className={field} value={event} onChange={e=>setEvent(e.target.value)}>{events.map(e=><option key={e}>{e}</option>)}</select></label><label className="flex flex-col gap-1 text-sm">Destination<select className={field} value={channelId} onChange={e=>setChannelId(e.target.value)}>{channels.map(c=><option key={c.id} value={c.id}>{c.display_name}</option>)}</select></label></div>
  <label className="block text-sm"><input type="checkbox" disabled={restricted} checked={!restricted&&value.enabled} onChange={e=>update({enabled:e.target.checked})}/> Send this event to this destination</label>
  {restricted&&<p className="text-sm text-amber-800">Starting XI delivery remains restricted to the reviewed legacy destinations.</p>}
  <label className="flex flex-col gap-1 text-sm">Destination-specific template (blank uses default)<textarea className={field} rows={5} maxLength={10000} value={value.template} onChange={e=>update({template:e.target.value})}/></label>
  <p className="text-xs text-slate-600">Placeholders: [HOME] [AWAY] [H_SCORE] [A_SCORE] [LINK] [TIME] [SCORER] [STATUS] [HASHTAGS] [STAKES] [ROUND] [GROUP] [CTA] [PRE_CTA]. Plain public Media copy only.</p>
  <button disabled={pending||!channelId} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40" onClick={()=>start(async()=>{const r=await saveMatchEventRoute({channelId,eventKey:event,enabled:!restricted&&value.enabled,template:value.template});if(r.success){setRoutes(prev=>[...prev.filter(x=>x.channel_id!==channelId||x.event_key!==event),{channel_id:channelId,event_key:event,is_enabled:!restricted&&value.enabled}]);setTemplates(prev=>[...prev.filter(x=>x.channel_id!==channelId||x.event_key!==event),{channel_id:channelId,event_key:event,template_text:value.template}]);}setMessage(r.success?'Route and template saved.':r.error||'Not saved.');})}>Save route and template</button>
  {message&&<p role="status" className="text-sm text-slate-700">{message}</p>}
 </section>;
}
