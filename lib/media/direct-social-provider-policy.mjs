// Pure provider request/receipt contract. No credentials, fetch or side effects.
export const BUFFER_ENDPOINT='https://api.buffer.com';
export function bufferTextRequest(job){
 const channelId=job?.settings?.profile_id;
 if(typeof channelId!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(channelId)||job?.upload||!Array.isArray(job?.media)||job.media.length)return null;
 const text=typeof job.contentText==='string'?job.contentText.trim():'';
 if(!text)return null;
 const content=job.linkUrl&&!text.includes(job.linkUrl)?text+'\n'+job.linkUrl:text;
 return {query:'mutation FactsportCreatePost($input: CreatePostInput!) { createPost(input: $input) { __typename ... on PostActionSuccess { post { id } } ... on MutationError { message } } }',
 variables:{input:{text:content,channelId,schedulingType:'automatic',mode:'shareNow',assets:[]}}};
}
export function bufferReceipt(status,data){
 // A transport exception, ambiguous GraphQL result or a missing ID must not replay.
 if(status===429)return {outcome:'retryable_failure',errorCode:'buffer_rate_limited'};
 if(status===401||status===403)return {outcome:'permanent_failure',errorCode:'buffer_unauthorized'};
 if(status!==200||!data||!Array.isArray(data.errors)&&!data.data)return {outcome:'unknown_result',errorCode:'buffer_unconfirmed_response'};
 if(data.errors?.length)return {outcome:'unknown_result',errorCode:'buffer_graphql_errors'};
 const result=data.data?.createPost;
 if(result?.__typename==='MutationError')return {outcome:'permanent_failure',errorCode:'buffer_mutation_rejected'};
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
