// Stable first-paint labels must not depend on the server's ICU data,
// operating-system locale or browser time zone. Localize only after hydration.
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const LONG_MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DAYS=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const pad=n=>String(n).padStart(2,'0');
export function formatInitialUtcDate(value,format='daytime',fallback='—'){
 const d=value instanceof Date?value:new Date(value);
 if(value==null||value===''||!Number.isFinite(d.getTime()))return fallback;
 const day=d.getUTCDate(),month=MONTHS[d.getUTCMonth()],year=d.getUTCFullYear(),weekday=DAYS[d.getUTCDay()];
 const short=day+' '+month,clock=pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+' UTC';
 switch(format){
  case 'time':return clock;
  case 'date':return day+' '+LONG_MONTHS[d.getUTCMonth()]+' '+year;
  case 'full':return short+' '+year+', '+clock;
  case 'weekday':return weekday+', '+short+' '+year;
  case 'short':case 'relative-date':return short;
  case 'group-short':return weekday.slice(0,3)+', '+short;
  case 'group-year':return weekday.slice(0,3)+', '+short+' '+year;
  default:return weekday.slice(0,3)+', '+short+', '+clock;
 }
}
