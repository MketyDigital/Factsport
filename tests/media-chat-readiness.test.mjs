import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(p,'utf8');
test('chat can be enabled independently from anonymous voting and requires all security bindings',()=>{
 const readiness=read('lib/media/community-chat-readiness.ts');
 assert.match(readiness,/FACTSPORT_MEDIA_CHAT_WRITES==='enabled'/);
 assert.match(readiness,/FACTSPORT_MEDIA_VISITOR_SECRET\.length>=48/);
 assert.match(readiness,/FACTSPORT_MEDIA_NETWORK_PEPPER\.length>=48/);
 assert.match(readiness,/FACTSPORT_MEDIA_TURNSTILE_SECRET\.length>=20/);
 assert.match(readiness,/current_user='factsport_v2_community_app'/);
 assert.match(readiness,/NOT has_table_privilege\(current_user,'public\.media_match_chat_messages'/);
 const route=read('app/api/media/chat/messages/route.ts');
 assert.match(route,/!mediaChatConfigured\(\)/);
 assert.match(route,/verifyMediaCommunityTurnstile\(request, body.turnstileToken, 'media-chat'\)/);
 assert.match(read('app/components/MatchMobileHub.tsx'),/<FanZoneChat communityWrites=\{chatWrites\}/);
 assert.match(read('app/components/MatchMobileHub.tsx'),/<MOTMVoteWidget communityWrites=\{communityWrites\}/);
 assert.match(read('app/api/internal/community/chat-readiness/route.ts'),/readinessOnly:true/);
});

test('chat verifies the isolated database before writing and removes hidden messages on refresh',()=>{
 const route=read('app/api/media/chat/messages/route.ts');
 assert.ok(route.indexOf('await verifyMediaChatDatabase()')<route.indexOf('SELECT public.submit_media_chat_with_email'));
 const ui=read('app/components/FanZoneChat.tsx');
 assert.match(ui,/prev\.length===next\.length&&prev\.every/);
 assert.doesNotMatch(ui,/latestNewId === latestOldId/);
});
