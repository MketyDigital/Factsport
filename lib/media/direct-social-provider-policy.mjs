// Pure provider request/receipt contract. No credentials, fetch or side effects.
export const BUFFER_ENDPOINT='https://api.buffer.com';
export function bufferTextRequest(job,assetIds=[]){
 const channelId=job?.settings?.profile_id;
 if(typeof channelId!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(channelId)||!Array.isArray(job?.media)||!Array.isArray(assetIds)||assetIds.length!==job.media.length+(job.upload?1:0)||assetIds.length>4||assetIds.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(id)))return null;
 const text=typeof job.contentText==='string'?job.contentText.trim():'';
 if(!text)return null;
 const content=job.linkUrl&&!text.includes(job.linkUrl)?text+'\n'+job.linkUrl:text;
 return {query:'mutation FactsportCreatePost($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id assets { id mimeType } } } ... on MutationError { message } } }',
 variables:{input:{text:content,channelId,schedulingType:'automatic',mode:'shareNow',needsApproval:false,assets:assetIds.map(id=>({image:{id}}))}}};
}
export function bufferReceipt(status,data){
 // A transport exception, ambiguous GraphQL result or a missing ID must not replay.
 if(status===429)return {outcome:'retryable_failure',errorCode:'buffer_rate_limited'};
 if(status===401||status===403)return {outcome:'permanent_failure',errorCode:'buffer_unauthorized'};
 if(status!==200||!data||!Array.isArray(data.errors)&&!data.data)return {outcome:'unknown_result',errorCode:'buffer_unconfirmed_response'};
 if(data.errors?.length)return {outcome:'unknown_result',errorCode:'buffer_graphql_errors'};
 const result=data.data?.createPost;
 // MutationError is an interface; createPost returns concrete union types.
 // https://developers.buffer.com/guides/error-handling.html
 // Explicit rejections are terminal for this delivery. Unexpected/REST proxy
 // errors can have an ambiguous side effect: never automatically replay them.
 const type=result?.__typename;
 if(result&&result.post==null&&typeof result.message==='string'&&result.message.trim()){
  const rejected=new Map([
   ['MutationError','buffer_mutation_rejected'],
   ['InvalidInputError','buffer_invalid_input'],
   ['NotFoundError','buffer_destination_not_found'],
   ['UnauthorizedError','buffer_destination_unauthorized'],
   ['LimitReachedError','buffer_limit_reached']
  ]);
  if(rejected.has(type))return {outcome:'permanent_failure',errorCode:rejected.get(type)};
  if(type==='UnexpectedError')return {outcome:'unknown_result',errorCode:'buffer_unexpected_error'};
  if(type==='RestProxyError')return {outcome:'unknown_result',errorCode:'buffer_rest_proxy_error'};
  if(typeof type==='string'&&type!=='PostActionSuccess')return {outcome:'unknown_result',errorCode:'buffer_unrecognized_mutation_error'};
 }
 const id=result?.post?.id;
 if(result?.__typename!=='PostActionSuccess'||typeof id!=='string'||!id.trim()||id.length>300)return {outcome:'unknown_result',errorCode:'buffer_post_id_missing'};
 return {outcome:'succeeded',providerPostId:id};
}
export function metaTokenForChannel(bindings,channelKey){
 // Legacy FB2 is a separate page; never silently use the first page's token.
 if(channelKey==='fb2')return typeof bindings.FACTSPORT_META_PAGE_2_ACCESS_TOKEN==='string'?bindings.FACTSPORT_META_PAGE_2_ACCESS_TOKEN:'';
 if(channelKey==='fb1')return typeof bindings.FACTSPORT_META_PAGE_1_ACCESS_TOKEN==='string'?bindings.FACTSPORT_META_PAGE_1_ACCESS_TOKEN:String(bindings.FACTSPORT_META_PAGE_ACCESS_TOKEN||'');
 return String(bindings.FACTSPORT_META_PAGE_ACCESS_TOKEN||'');
}

export const BUFFER_UPLOAD_ENDPOINT='https://uploads.buffer.com/uploads';
export function bufferUploadMetadata(organizationId){
 if(typeof organizationId!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(organizationId))return null;
 return 'filename '+btoa('factsport.png')+',organizationId '+btoa(organizationId);
}
export function bufferUploadedImage(status,data){
 if(![200,201].includes(status)||data?.status!=='ready'||data?.type!=='image'||typeof data.id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(data.id))return null;
 return data.id;
}
export function bufferPublicImageRequest(asset,organizationId){
 if(!bufferUploadMetadata(organizationId)||typeof asset?.url!=='string'||!Number.isSafeInteger(asset.byte_size)||asset.byte_size<=0||asset.byte_size>2500000)return null;
 const extensions={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'};
 const ext=extensions[asset.content_type];
 if(!ext)return null;
 try{
  const u=new URL(asset.url);
  if(u.protocol!=='https:'||!['factsport.com','www.factsport.com','factsport-v2-staging.dry-glitter-7e16.workers.dev'].includes(u.hostname)||u.username||u.password||u.port||u.search||u.hash||!u.pathname.startsWith('/api/media/'))return null;
  return {url:u.href,metadata:{name:'factsport.'+ext,organizationId}};
 }catch{return null;}
}

// Only the two reviewed X slots may degrade from artwork to text, and only
// before createPost has been attempted. Other destinations retain strict media policy.
export function bufferXArtworkFallback(job){
 return job?.provider==='buffer'&&['buf_x1','buf_x2'].includes(job.channelKey);
}

export function bufferAssetStatusRequest(organizationId,id){
 if(!bufferUploadMetadata(organizationId)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(id))return null;
 // Strictly bounded IDs, never interpolate arbitrary user strings.
 return {query:'query FactsportAssetStatus { assets(input:{organizationId:"'+organizationId+'",ids:["'+id+'"]}){edges{node{id status type}}}}'};
}
export function bufferAssetStatus(data,id){
 const nodes=data?.data?.assets?.edges?.map(e=>e?.node);
 if(data?.errors?.length||!Array.isArray(nodes)||nodes.length!==1||nodes[0]?.id!==id)return null;
 const item=nodes[0];
 return item.status==='processing'?'processing':item.status==='ready'&&item.type==='image'?'ready':item.status==='failed'?'failed':null;
}
