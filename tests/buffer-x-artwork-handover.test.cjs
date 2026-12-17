const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {discoverBufferOrganization}=require('../scripts/discover-buffer-organization.cjs');
const settings={FACTSPORT_BUFFER_API_KEY:'a'.repeat(64),FACTSPORT_LEGACY_SOCIAL_DESTINATION_PLAN:JSON.stringify({targets:[{key:'buf_x1',provider:'buffer',settings:{profile_id:'x1'}},{key:'buf_x2',provider:'buffer',settings:{profile_id:'x2'}}]})};
function api(orgs,channels){return async(url,init)=>{
 assert.equal(url,'https://api.buffer.com');assert.equal(init.redirect,'error');
 const {query}=JSON.parse(init.body);assert.ok(query.startsWith('query '));assert.ok(!query.includes('mutation'));
 const data=query.includes('FactsportOrganizations')?{account:{organizations:orgs.map(id=>({id}))}}:{channels:(channels[JSON.parse(query.match(/organizationId: ("[^"]+")/)[1])]||[]).map(id=>({id}))};
 return new Response(JSON.stringify({data}),{status:200});
};}
test('Buffer organization lookup verifies both exact X channels, never guessing across organizations',async()=>{
 assert.equal(await discoverBufferOrganization(settings,api(['org1','org2'],{org1:['x1','x2'],org2:['other']})),'org1');
 assert.equal(await discoverBufferOrganization(settings,api(['org1','org2'],{org1:['x1'],org2:['x2']})),null);
 assert.equal(await discoverBufferOrganization(settings,api(['org1','org2'],{org1:['x1','x2'],org2:['x1','x2']})),null);
 assert.equal(await discoverBufferOrganization({...settings,FACTSPORT_BUFFER_ORGANIZATION_ID:'org2'},api(['org1','org2'],{org1:['x1','x2'],org2:['other']})),null);
 assert.equal(await discoverBufferOrganization(settings,async()=>{throw Error('unavailable')}),null);
});
test('only X slots may fallback; the receipt never exposes raw provider data',async()=>{
 const {bufferXArtworkFallback}=await import('../lib/media/direct-social-provider-policy.mjs');
 const {matchReceiptSummary}=await import('../lib/media/match-social-dispatch.mjs');
 for(const key of ['buf_x1','buf_x2'])assert.equal(bufferXArtworkFallback({provider:'buffer',channelKey:key}),true);
 for(const key of ['buf_fb1','buf_fb2','fb1','tg_public_1'])assert.equal(bufferXArtworkFallback({provider:'buffer',channelKey:key}),false);
 assert.equal(bufferXArtworkFallback({provider:'meta',channelKey:'buf_x1'}),false);
 assert.deepEqual(matchReceiptSummary('buffer',{responseSummary:{artworkAttached:false,artworkFallback:'buffer_image_not_ready',secret:'no'}}),{provider:'buffer',artworkAttached:false,artworkFallback:'buffer_image_not_ready'});
 assert.deepEqual(matchReceiptSummary('buffer',{responseSummary:{artworkAttached:true,artworkFallback:'invalid'}}),{provider:'buffer',artworkAttached:true});
});
test('image fallback precedes createPost and ambiguous mutation outcomes never trigger a second send',()=>{
 const source=fs.readFileSync('lib/media/social-provider-delivery.ts','utf8');
 const body=source.slice(source.indexOf('async function dispatchBufferDirect'),source.indexOf('async function dispatchLogicApps'));
 const post=body.indexOf('fetch(BUFFER_ENDPOINT',body.indexOf('const payload=bufferTextRequest(job,assetIds)'));
 assert.ok(post>0);assert.ok(body.indexOf("fallback('buffer_image_not_ready')")<post);
 assert.ok(body.indexOf("fallback('buffer_image_upload_unconfirmed')")<post);
 assert.doesNotMatch(body.slice(post),/fallback\(/);
 const control=fs.readFileSync('workers/factsport-media-release-control.ts','utf8');
 assert.match(control,/c\.provider==='buffer'&&\['buf_x1','buf_x2'\]\.includes\(c\.channel_key\)/);
 const route=fs.readFileSync('app/api/internal/social/events/dispatch/route.ts','utf8');
 assert.match(route,/renderFallback=true/);assert.match(route,/artwork_snapshot_mismatch/);
});
