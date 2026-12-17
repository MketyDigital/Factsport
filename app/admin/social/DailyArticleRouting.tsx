'use client';
import { useState, useTransition } from 'react';
import { saveDailyArticleRoute } from './actions';

type Route = {kind:'morning_preview'|'evening_roundup';channel_id:string;is_enabled:boolean;include_cover:boolean};
type Channel = {id:string;display_name:string;channel_key:string;is_enabled:boolean;supports_media:boolean};
export default function DailyArticleRouting({routes,channels,canConfigure}:{routes:Route[];channels:Channel[];canConfigure:boolean}){
  const [rows,setRows]=useState(routes);
  const [message,setMessage]=useState('');
  const [pending,startTransition]=useTransition();
  function update(row:Route,patch:Partial<Route>){
    setRows(current=>current.map(r=>r.kind===row.kind&&r.channel_id===row.channel_id?{...r,...patch}:r));
  }
  return <section className="rounded-2xl border border-slate-200 p-4 space-y-3">
    <h2 className="text-lg font-bold">Automatic news and analysis distribution</h2>
    <p className="text-sm text-slate-500">Independent of standalone matchday fixtures and results. First published morning previews and evening summaries share automatically using their respective routes. New manual news and analysis use the union of enabled routes once per destination. Legacy archive and corrections do not repost. Saving a preference does not activate a channel or dispatcher. Each share has a short summary and link; daily covers are included when eligible.</p>
    <p className="text-sm text-slate-500">Choose verified destinations explicitly; do not duplicate the same Facebook account via Buffer and Meta. Mixed legacy Telegram and Make are excluded from this automatic route.</p>
    {(['morning_preview','evening_roundup'] as const).map(kind=><div key={kind} className="space-y-2">
      <h3 className="font-semibold">{kind==='morning_preview'?'Morning preview':'Evening roundup'}</h3>
      {rows.filter(r=>r.kind===kind).map(row=>{
        const c=channels.find(c=>c.id===row.channel_id);
        if(!c)return null;
        return <div key={row.channel_id} className="flex flex-wrap items-center gap-3 border-t py-2 text-sm">
          <span className="min-w-40 font-medium">{c.display_name} <span className="text-xs text-slate-500">({c.is_enabled?'channel enabled':'channel disabled'})</span></span>
          <label><input type="checkbox" disabled={pending||!canConfigure} checked={row.is_enabled} onChange={e=>update(row,{is_enabled:e.target.checked})}/> Auto-share</label>
          <label><input type="checkbox" disabled={pending||!canConfigure} checked={row.include_cover} onChange={e=>update(row,{include_cover:e.target.checked})}/> Include eligible cover</label>
          <button type="button" className="rounded border px-3 py-1" disabled={pending||!canConfigure} onClick={()=>startTransition(async()=>{
            const result=await saveDailyArticleRoute({kind:row.kind,channelId:row.channel_id,enabled:row.is_enabled,includeCover:row.include_cover});
            setMessage(result.success?'Saved '+c.display_name+' preference.':result.error);
          })}>Save</button>
        </div>;
      })}
    </div>)}
    {message&&<p role="status" className="text-sm">{message}</p>}
  </section>;
}
