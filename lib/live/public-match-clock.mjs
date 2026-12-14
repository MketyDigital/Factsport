// A clock is only a clock when the feed actually supplied a valid value.
const playing=new Set(['LIVE','IN_PLAY','IN','1H','2H','ET','EXTRA TIME']);
export function normalizeMatchClock(value){
 if(typeof value!=='string')return '';
 const v=value.trim().replace(/’/g,"'");
 if(/^\d{1,3}:[0-5]\d$/.test(v)&&Number(v.split(':')[0])<=130)return v;
 const m=/^(\d{1,3})(?:\s*\+\s*(\d{1,2}))?\s*'?$/.exec(v);
 if(!m||Number(m[1])>130||Number(m[2]||0)>30)return '';
 return m[1]+(m[2]?'+'+m[2]:'')+"'";
}
export function clockForDisplay(value,status,observedAt,now=Date.now(),stale=false){
 const clock=normalizeMatchClock(value);
 if(!clock||!playing.has(String(status||'').trim().toUpperCase()))return '';
 // Minute-only and added-time observations retain their original precision.
 // Only a fresh seconds-level playing clock can interpolate locally.
 const anchor=Date.parse(String(observedAt||''));
 if(stale||!clock.includes(':')||!Number.isFinite(anchor)||!Number.isFinite(now)||now<anchor||now-anchor>75000)return clock;
 const [m,s]=clock.split(':').map(Number);
 // Do not cross a regulation or extra-time period boundary without a new feed observation.
 const boundary=[45,90,105,120].find(n=>n>m);
 if(boundary===undefined||[45,90,105,120].includes(m))return clock;
 const elapsed=Math.min((boundary*60)-1,m*60+s+Math.floor((now-anchor)/1000));
 return Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
}
