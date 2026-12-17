// Only approved football provider crest locations. No arbitrary URL proxy,
// Supabase, authenticated upstream requests, redirects or inferred identities.
export function approvedCrestSource(value) {
 if(typeof value!=='string'||value.length>300)return null;
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)return null;
  if(u.hostname==='crests.football-data.org'&&/^\/[A-Za-z0-9_-]{1,70}\.(?:png|svg|jpg|jpeg|webp)$/i.test(u.pathname))return u.href;
  if(u.hostname==='a.espncdn.com'&&/^\/i\/teamlogos\/(?:soccer|countries)\/(?:500|500-dark|200|200-dark)\/[A-Za-z0-9_-]{1,60}\.png$/i.test(u.pathname))return u.href;
 }catch{}
 return null;
}
/** Client-safe public URL. Unsupported nonlegacy logos remain visible while
 * their source is reviewed; never redirect a browser to retired Supabase. */
export function teamCrestUrl(value){
 const source=approvedCrestSource(value);
 if(source)return '/api/logos/crest?src='+encodeURIComponent(source);
 if(typeof value!=='string'||!value)return undefined;
 try{
  const u=new URL(value);
  if(u.protocol==='https:'&&!u.username&&!u.password&&!/(^|\.)supabase\.(co|in|com)$/i.test(u.hostname))return u.href;
 }catch{if(/^\/(?!\/)[a-zA-Z0-9/_\-.]+$/.test(value))return value;}
 return undefined;
}
