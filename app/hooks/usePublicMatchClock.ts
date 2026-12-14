'use client';
import {useEffect,useState} from 'react';
import {clockForDisplay,normalizeMatchClock} from '@/lib/live/public-match-clock.mjs';

export function usePublicMatchClock(value:unknown,status:string,observedAt?:string|null,stale=false){
 const [now,setNow]=useState(0);
 const clock=normalizeMatchClock(value);
 useEffect(()=>{
  const start=Date.parse(String(observedAt||''));
  if(stale||!clock.includes(':')||!Number.isFinite(start))return;
  const update=()=>setNow(Date.now());
  update();
  const timer=setInterval(update,1000);
  return ()=>clearInterval(timer);
 },[clock,status,observedAt,stale]);
 return clockForDisplay(clock,status,observedAt,now,stale);
}
