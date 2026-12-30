import test from 'node:test';
import assert from 'node:assert/strict';
import {BUFFER_ENDPOINT,bufferTextRequest,bufferReceipt,metaTokenForChannel,bufferUploadMetadata,bufferUploadedImage,bufferPublicImageRequest} from '../lib/media/direct-social-provider-policy.mjs';
test('direct Buffer sends a single channel text mutation and never silently discards media',()=>{
 const job={settings:{profile_id:'channel_1'},contentText:'Match update https://factsport.com/match/example',linkUrl:'https://factsport.com/match/example',media:[]};
 const request=bufferTextRequest(job);
 assert.equal(BUFFER_ENDPOINT,'https://api.buffer.com');
 assert.deepEqual(request.variables.input,{text:job.contentText,channelId:'channel_1',schedulingType:'automatic',mode:'shareNow',needsApproval:false,assets:[]});
 assert.match(request.query,/PostActionSuccess/);
 assert.match(request.query,/MutationError/);
 assert.equal(bufferTextRequest({...job,media:[{url:'https://factsport.com/image.png'}]}),null);
 assert.equal(bufferTextRequest({...job,upload:new Blob(['image'])}),null);
 assert.equal(bufferTextRequest({...job,settings:{profile_id:'bad url'}}),null);
});
test('Buffer success requires a confirmed post ID; ambiguous results cannot be blindly retried',()=>{
 const accepted={data:{createPost:{__typename:'PostActionSuccess',post:{id:'buffer-123'}}}};
 assert.deepEqual(bufferReceipt(200,accepted),{outcome:'succeeded',providerPostId:'buffer-123'});
 for(const [status,data] of [[200,{}],[200,{errors:[{message:'uncertain'}]}],[200,{data:{createPost:{__typename:'PostActionSuccess'}}}],[500,accepted],[302,accepted]])assert.equal(bufferReceipt(status,data).outcome,'unknown_result');
 assert.equal(bufferReceipt(429,{}).outcome,'retryable_failure');
 assert.equal(bufferReceipt(200,{data:{createPost:{__typename:'MutationError',message:'rejected'}}}).outcome,'permanent_failure');
});
test('Facebook second page has no first page token fallback',()=>{
 const b={FACTSPORT_META_PAGE_ACCESS_TOKEN:'legacy-first',FACTSPORT_META_PAGE_1_ACCESS_TOKEN:'first',FACTSPORT_META_PAGE_2_ACCESS_TOKEN:'second'};
 assert.equal(metaTokenForChannel(b,'fb1'),'first');
 assert.equal(metaTokenForChannel(b,'fb2'),'second');
 assert.equal(metaTokenForChannel({FACTSPORT_META_PAGE_ACCESS_TOKEN:'legacy-first'},'fb2'),'');
 assert.equal(metaTokenForChannel({FACTSPORT_META_PAGE_ACCESS_TOKEN:'legacy-first'},'fb1'),'legacy-first');
});

test('Buffer media is attached only using ready hosted asset IDs',()=>{
 const job={settings:{profile_id:'channel_1'},contentText:'Match update',media:[],upload:new Blob(['png'],{type:'image/png'})};
 assert.equal(bufferTextRequest(job),null);
 assert.deepEqual(bufferTextRequest(job,['asset-1']).variables.input.assets,[{image:{id:'asset-1'}}]);
 assert.equal(bufferTextRequest(job,['asset-1','asset-2']),null);
 assert.equal(bufferUploadMetadata('org_1'),'filename ZmFjdHNwb3J0LnBuZw==,organizationId b3JnXzE=');
 assert.equal(bufferUploadMetadata('bad value'),null);
 assert.equal(bufferUploadedImage(201,{id:'asset-1',type:'image',status:'ready'}),'asset-1');
 assert.equal(bufferUploadedImage(202,{id:'asset-1',type:'image',status:'processing'}),null);
 assert.equal(bufferUploadedImage(201,{id:'asset-1',type:'video',status:'ready'}),null);
 const asset={url:'https://factsport.com/api/media/example.png',byte_size:1024,content_type:'image/png'};
 assert.deepEqual(bufferPublicImageRequest(asset,'org_1'),{url:asset.url,metadata:{name:'factsport.png',organizationId:'org_1'}});
 for(const url of ['https://unknown.example/api/media/x','https://factsport.com/api/media/x?token=x','https://factsport.com/private/x','http://factsport.com/api/media/x'])assert.equal(bufferPublicImageRequest({...asset,url},'org_1'),null);
});

test('X lineup and kickoff may fall back before post submission',async()=>{
 const {bufferXArtworkFallback}=await import('../lib/media/direct-social-provider-policy.mjs');
 for(const eventType of ['lineups','kickoff'])for(const channelKey of ['buf_x1','buf_x2'])assert.equal(bufferXArtworkFallback({provider:'buffer',channelKey,eventType}),true);
 assert.equal(bufferXArtworkFallback({provider:'buffer',channelKey:'buf_x1',eventType:'goals'}),true);
});

test('Buffer concrete mutation errors are not mislabeled as missing post IDs',()=>{
 const types={
  InvalidInputError:['permanent_failure','buffer_invalid_input'],
  NotFoundError:['permanent_failure','buffer_destination_not_found'],
  UnauthorizedError:['permanent_failure','buffer_destination_unauthorized'],
  LimitReachedError:['permanent_failure','buffer_limit_reached'],
  UnexpectedError:['unknown_result','buffer_unexpected_error'],
  RestProxyError:['unknown_result','buffer_rest_proxy_error'],
  FutureError:['unknown_result','buffer_unrecognized_mutation_error']
 };
 for(const [type,[outcome,errorCode]] of Object.entries(types)){
  const payload={data:{createPost:{__typename:type,message:'Provider details must not be returned'}}};
  assert.deepEqual(bufferReceipt(200,payload),{outcome,errorCode});
  assert.equal(bufferReceipt(500,payload).outcome,'unknown_result');
  assert.equal(bufferReceipt(200,{...payload,errors:[{message:'uncertain'}]}).outcome,'unknown_result');
  assert.equal(bufferReceipt(200,{data:{createPost:{__typename:type}}}).outcome,'unknown_result');
 }
 assert.equal(bufferReceipt(200,{data:{createPost:{__typename:'InvalidInputError',message:'rejected',post:{id:'contradictory'}}}}).outcome,'unknown_result');
 assert.equal(bufferReceipt(200,{data:{createPost:{__typename:'PostActionSuccess',post:null,message:'unexpected'}}}).outcome,'unknown_result');
 assert.deepEqual(bufferReceipt(200,{data:{createPost:{__typename:'PostActionSuccess',post:{id:'confirmed'}}}}),{outcome:'succeeded',providerPostId:'confirmed'});
});
