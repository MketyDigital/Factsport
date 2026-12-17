'use client';

import {Check,Copy,Share2} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';

export default function ShareButton({title,url,label='Share'}:{title:string;url:string;label?:string}){
 const [status,setStatus]=useState<'idle'|'copied'|'manual'>('idle');
 const [busy,setBusy]=useState(false);
 const pending=useRef(false),mounted=useRef(true);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(timer.current!==null)clearTimeout(timer.current);};},[]);
 const report=(next:'idle'|'copied'|'manual')=>{
  if(!mounted.current)return;
  if(timer.current!==null)clearTimeout(timer.current);
  setStatus(next);
  if(next==='copied')timer.current=setTimeout(()=>{if(mounted.current)setStatus('idle');},2200);
 };
 const handleShare=async()=>{
  if(pending.current)return;
  pending.current=true;setBusy(true);
  try{
   const payload={title,url};
   // Invoke immediately in the tap handler: iOS requires transient activation.
   // Never open a popup, navigate the current page, or reload.
   if(typeof navigator.share==='function'&&(!navigator.canShare||navigator.canShare(payload))){
    try{await navigator.share(payload);return;}
    catch(error){if((error as {name?:string})?.name==='AbortError')return;report('manual');return;}
   }
   try{
    if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
    await navigator.clipboard.writeText(url);report('copied');
   }catch{report('manual');}
  }catch{report('manual');}
  finally{pending.current=false;if(mounted.current)setBusy(false);}
 };
 return <div className="shrink-0 max-w-full">
  <button type="button" onClick={handleShare} disabled={busy} aria-label={status==='copied'?'Link copied':label} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-blue-200 bg-white px-4 py-2 text-xs font-bold text-blue-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60">
   {status==='copied'?<Check size={14} aria-hidden="true"/>:<Share2 size={14} aria-hidden="true"/>}
   <span aria-live="polite">{status==='copied'?'Link copied':label}</span>
  </button>
  {status==='manual'&&<div role="status" className="mt-2 max-w-[180px] text-xs text-slate-700"><Copy size={12} aria-hidden="true"/> Copy this link:<input aria-label="Share link" readOnly value={url} onFocus={event=>event.currentTarget.select()} className="mt-1 w-full min-w-0 rounded border border-slate-300 p-2 text-xs"/></div>}
 </div>;
}
