'use client';

import {useEffect} from 'react';
import {RefreshCw} from 'lucide-react';

export default function GlobalError({error,reset}:{error:Error&{digest?:string};reset:()=>void}){
 useEffect(()=>{console.error('Factsport page temporarily unavailable',error.digest||'page_error');},[error.digest]);
 return <div data-factsport-page-error role="alert" className="min-h-[55vh] flex flex-col items-center justify-center gap-4 p-6 text-center bg-[#F0F2F5]">
  <h2 className="text-2xl font-black text-slate-900">This page is temporarily unavailable</h2>
  <p className="max-w-sm text-sm font-medium text-slate-700">We could not load this coverage. Please try again.</p>
  <button type="button" onClick={reset} className="flex items-center gap-2 rounded-xl bg-blue-700 px-5 py-3 text-white font-bold focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"><RefreshCw size={16} aria-hidden="true"/>Try again</button>
 </div>;
}
