import {approvedCrestSource} from './team-crest-source.mjs';
export const slots={hero:'image_url',team_1:'team_1_logo',team_2:'team_2_logo'};
export function legacyArtworkUrl(raw,slot){
 if(typeof raw!=='string'||raw.length>2048||!Object.hasOwn(slots,slot))return null;
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return null;
  if(slot!=='hero')return approvedCrestSource(u.href);
  if(['img.youtube.com','i.ytimg.com'].includes(u.hostname)&&/^\/vi\/[A-Za-z0-9_-]{11}\/[A-Za-z0-9_-]+\.(?:jpg|webp)$/i.test(u.pathname)&&!u.search)return u.href;
  if(['e0.365dm.com','e2.365dm.com'].includes(u.hostname)&&/^\/[A-Za-z0-9/_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname)&&!u.search)return u.href;
  if(['factsport.com','www.factsport.com'].includes(u.hostname)&&/^\/[A-Za-z0-9/_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname)&&!u.search)return u.href;
 }catch{}
 return null;
}
export const legacyKey=(id,slot,sha)=>'editorial/legacy/'+id.replaceAll('-','')+'/'+slot+'/'+sha;
