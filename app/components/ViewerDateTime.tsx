'use client';
import { useEffect, useState } from 'react';
import { formatInitialUtcDate } from '@/lib/media/initial-utc-date.mjs';
type Format = 'time'|'date'|'short'|'daytime'|'relative-date'|'weekday'|'full';
export default function ViewerDateTime({ date, format='daytime', fallback='—' }: {date: string | Date | null | undefined; format?: Format; fallback?: string}) {
  const [mounted,setMounted]=useState(false);
  useEffect(()=>{setMounted(true)},[]);
  if (!date) return <span>{fallback}</span>;
  const value = date instanceof Date ? date : new Date(date);
  if(!Number.isFinite(value.getTime())) return <span>{fallback}</span>;
  const iso=value.toISOString();
  const opts: Intl.DateTimeFormatOptions = format==='time' ? {hour:'2-digit',minute:'2-digit'} :
    format==='date' ? {day:'numeric',month:'long',year:'numeric'} :
    format==='full' ? {day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'} :
    format==='weekday' ? {weekday:'long',day:'numeric',month:'short',year:'numeric'} :
    format==='short'||format==='relative-date' ? {day:'numeric',month:'short'} :
    {weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'};
  // UTC fallback is explicit and identical on server and initial hydration.
  const label = mounted && format==='relative-date' && value.toDateString()===new Date().toDateString() ? 'Today' :
    mounted ? new Intl.DateTimeFormat(undefined,opts).format(value) : formatInitialUtcDate(value,format,fallback);
  return <time dateTime={iso}>{label}</time>;
}
