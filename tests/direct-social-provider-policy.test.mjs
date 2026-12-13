import test from 'node:test';
import assert from 'node:assert/strict';
import {BUFFER_ENDPOINT,bufferTextRequest,bufferReceipt,metaTokenForChannel} from '../lib/media/direct-social-provider-policy.mjs';
test('direct Buffer sends a single channel text mutation and never silently discards media',()=>{
 const job={settings:{profile_id:'channel_1'},contentText:'Match update https://factsport.com/match/example',linkUrl:'https://factsport.com/match/example',media:[]};
 const request=bufferTextRequest(job);
 assert.equal(BUFFER_ENDPOINT,'https://api.buffer.com');
 assert.deepEqual(request.variables.input,{text:job.contentText,channelId:'channel_1',schedulingType:'automatic',mode:'shareNow',assets:[]});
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
