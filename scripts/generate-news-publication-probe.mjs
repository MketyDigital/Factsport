// Compile the actual server action into a temporary rollback-only diagnostic.
import fs from 'node:fs';
const source=fs.readFileSync('app/admin/news/actions.ts','utf8');

const actionStart=source.indexOf('export async function publishApprovedEditorial('),actionEnd=source.indexOf('export async function restoreEditorialRevision(',actionStart);
if(actionStart<0||actionEnd<=actionStart)throw Error('Publication probe source boundary');
const action=source.slice(actionStart,actionEnd).replace('export async function publishApprovedEditorial','async function publishApprovedEditorial');
const queueSource=fs.readFileSync('lib/media/queue-published-article-shares.ts','utf8');
const queueStart=queueSource.indexOf('export const DAILY_SOCIAL_POLICY=');
if(queueStart<0)throw Error('Publication queue probe source boundary');
const helpers=queueSource.slice(queueStart).replace('export const DAILY_SOCIAL_POLICY','const DAILY_SOCIAL_POLICY').replace('export async function queuePublishedArticleShares','async function queuePublishedArticleShares')+'\n';
const header=`import {inspectPublicMediaArticle,PUBLIC_MEDIA_POLICY_VERSION} from '../lib/public-media-content-policy';
import {canPublishEditorialRevision} from '../lib/media/editorial-release-policy.mjs';
import {planPublishedArticleShares} from '../lib/media/daily-article-social.mjs';
export async function rehearsePublication(sql:any,row:any){
 type ActionResult={success:true;data?:unknown}|{success:false;error:string};
 type FactsportSocialProvider=string;
 const rollback=Symbol('rollback');
 let rolledBack=false,queryCount=0,stage='authorization',sqlState:string|null=null,constraint:string|null=null,policyReasons:string[]=[];
 const authorizeMediaEditorialAction=async(_:string)=>({ok:true,user:{domainUserId:row.actor_id},error:''});
 const isFactsportStreamVideoReady=()=>true;
 const isFactsportSocialDispatchReady=()=>true;
 const isFactsportSocialChannelReady=(_provider:string,_key:string)=>true;
 const isFactsportSocialMediaProviderReady=(_provider:string)=>true;
 const env={FACTSPORT_SOCIAL_CANARY_ONLY:'false'};
 const revalidateEditorial=(_slugs:string[]=[])=>{};
 const safeEditorialError=(error:any,_fallback:string)=>{
   sqlState=/^[0-9A-Z]{5}$/.test(error?.code||'')?error.code:null;
   constraint=typeof error?.constraint_name==='string'&&/^[a-z0-9_]{1,100}$/.test(error.constraint_name)?error.constraint_name:null;
   const message=String(error?.message||'');
   if(message.includes('betting promotion'))policyReasons.push('public_content_policy');
   else if(message.includes('external video'))policyReasons.push('external_video_rights');
   else if(message.includes('rights approval')||message.includes('valid rights')||message.includes('withdrawn or expired'))policyReasons.push('media_rights');
   else if(message.includes('alt text'))policyReasons.push('image_alt_text');
   else if(message.includes('corresponding team name'))policyReasons.push('team_name_required');
   else if(message.includes('original date'))policyReasons.push('original_date');
   else if(message.includes('saved revision'))policyReasons.push('revision_changed');
   return 'diagnostic_only';
 };
 const withFactsportEditorialPostgres=async(operation:any)=>{
  let value:any;
  try{
   await sql.begin(async(tx:any)=>{
    await tx\`SET LOCAL lock_timeout='2s'\`;
    await tx\`SET LOCAL statement_timeout='8s'\`;
    const traced=(parts:TemplateStringsArray,...values:any[])=>{
     queryCount++;
     const query=parts.join('?').replace(/\\s+/g,' ').trim();
     const table=query.match(/(?:FROM|UPDATE|INTO) public\\.([a-z_]+)/i);
     stage=(query.match(/^(SELECT|UPDATE|INSERT|DELETE)/i)?.[1]||'SQL')+':'+(table?.[1]||'other')+':'+queryCount;
     return tx(parts,...values);
    };
    value=await operation({begin:(cb:any)=>cb(traced)});
    // The outer transaction cannot commit on either success or failure.
    throw rollback;
   });
   throw Error('unexpected_commit');
  }catch(e){if(e!==rollback)throw e;rolledBack=true;return value;}
 };
`;
const footer=`
 const result=await publishApprovedEditorial(row.article_id,true,row.revision_id);
 return {success:result.success&&rolledBack,rolledBack,queryCount,stage,sqlState,constraint,policyReasons};
}
`;
fs.writeFileSync('workers/factsport-news-publication-probe.generated.ts',header+helpers+action+footer,{mode:0o600});
