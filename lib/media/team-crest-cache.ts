import 'server-only';
import {env} from 'cloudflare:workers';
import {getStoredTeamCrest,type Bucket} from './team-crest-store';
export {crestDataUri} from './team-crest-store';
export function getTeamCrest(value:unknown, authorizeMiss:(source:string)=>Promise<boolean>, refresh=false){
 return getStoredTeamCrest((env as unknown as {FACTSPORT_MEDIA_BUCKET?:Bucket}).FACTSPORT_MEDIA_BUCKET,value,authorizeMiss,refresh);
}
