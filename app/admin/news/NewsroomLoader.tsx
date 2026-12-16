'use client';

import { useEffect, useState } from 'react';
import NewsroomClient from './NewsroomClient';

type Props = Parameters<typeof NewsroomClient>[0];
type State = {status:'loading'} | {status:'ready';data:Props} | {status:'error';code:string;httpStatus?:number};

export default function NewsroomLoader() {
  const [attempt,setAttempt] = useState(0);
  const [state,setState] = useState<State>({status:'loading'});
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    const timer=setTimeout(()=>controller.abort(),30000);
    async function load() {
      try {
        const response=await fetch('/api/admin/news',{method:'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,redirect:'error'});
        const data=await response.json().catch(()=>null);
        if(!active)return;
        if(!response.ok||data?.ok!==true||!Array.isArray(data.articles)||typeof data.canRelease!=='boolean'||typeof data.canArchive!=='boolean'){
          const code=typeof data?.code==='string'&&/^(?:[A-Z0-9]{5}|[a-z_]{1,64})$/.test(data.code)?data.code:'newsroom_request_failed';
          setState({status:'error',code,httpStatus:response.status});
          return;
        }
        setState({status:'ready',data:{initialArticles:data.articles,canRelease:data.canRelease,canArchive:data.canArchive}});
      }catch(error){
        if(active)setState({status:'error',code:controller.signal.aborted?'newsroom_request_timeout':'newsroom_transport_failed'});
      }finally{clearTimeout(timer);}
    }
    void load();
    return ()=>{active=false;clearTimeout(timer);controller.abort();};
  },[attempt]);
  if(state.status==='ready')return <NewsroomClient {...state.data}/>;
  if(state.status==='loading')return <main aria-busy="true" className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6"><h1 className="text-xl font-black">Newsroom</h1><p role="status" className="mt-2 text-sm text-slate-600">Loading articles…</p></main>;
  return <main className="mx-auto max-w-3xl rounded-2xl border border-amber-200 bg-amber-50 p-6">
    <h1 className="text-xl font-black text-amber-950">Editorial workspace could not load</h1>
    <p className="mt-2 text-sm text-amber-900">The private Newsroom request did not complete. No drafts were changed.</p>
    <p className="mt-3 text-xs text-amber-900">Diagnostic: {state.code}{state.httpStatus?' (HTTP '+state.httpStatus+')':''}</p>
    <button type="button" onClick={()=>{setState({status:'loading'});setAttempt(n=>n+1);}} className="mt-4 rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white">Reload Newsroom</button>
  </main>;
}
