import test from 'node:test';
import assert from 'node:assert/strict';
import {makeAdapterReceipt} from '../lib/media/make-adapter-receipt.mjs';
const job={idempotencyKey:'job-123',channelKey:'make1',settings:{route_key:'public-facebook'}};
const good={contractVersion:'factsport-make-v1',idempotencyKey:'job-123',channelKey:'make1',routeKey:'public-facebook',status:'published',destinationConfirmed:true,providerPostId:'post-123',providerPostUrl:'https://example.com/posts/123'};
test('Make receipt must explicitly confirm correct downstream publication',()=>{
 assert.equal(makeAdapterReceipt(200,good,job).outcome,'succeeded');
 for(const [status,data] of [[200,'Accepted'],[200,{postId:'run-123'}],[202,good],[429,good],[500,good],[200,{...good,status:'queued'}],[200,{...good,channelKey:'make2'}],[200,{...good,routeKey:'private'}],[200,{...good,idempotencyKey:'other'}],[200,{...good,destinationConfirmed:false}],[200,{...good,providerPostId:''}],[200,{...good,providerPostUrl:'https://user:secret@example.com'}]])assert.equal(makeAdapterReceipt(status,data,job).outcome,'unknown_result');
});
