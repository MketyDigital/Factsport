import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {approvedCrestSource,teamCrestUrl} from '../lib/media/team-crest-source.mjs';
import {isPublicMediaReadPath,isMediaCommunityWritePath} from '../lib/media/staging-access.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('crest cache allows exact provider origins, not arbitrary remote content',()=>{
 const valid='https://crests.football-data.org/57.svg';
 assert.equal(approvedCrestSource(valid),valid);
 assert.equal(teamCrestUrl(valid),'/api/logos/crest?src='+encodeURIComponent(valid));
 assert.equal(approvedCrestSource('https://a.espncdn.com/i/teamlogos/soccer/500/359.png'),'https://a.espncdn.com/i/teamlogos/soccer/500/359.png');
 for(const bad of ['http://crests.football-data.org/57.svg','https://crests.football-data.org.example.com/57.svg','https://user@crests.football-data.org/57.svg','https://crests.football-data.org/57.svg?url=evil','https://a.espncdn.com/other/359.png','https://127.0.0.1/a.png'])assert.equal(approvedCrestSource(bad),null);
 assert.equal(teamCrestUrl('https://example.supabase.co/storage/v1/object/public/a.png'),undefined);
 const cache=read('lib/media/team-crest-store.ts');
 assert.match(cache,/redirect:'manual'/);
 assert.match(cache,/response\.status>=300&&response\.status<400/);
 assert.match(cache,/await authorizeMiss\(source\)/);
 assert.match(cache,/bucket\.put\(key/);
});
test('community route exceptions are exact and writes remain independently protected',()=>{
 for(const p of ['/api/media/chat/messages','/api/media/motm','/api/media/ratings']){
  assert.equal(isPublicMediaReadPath(p,'GET'),true);
  assert.equal(isPublicMediaReadPath(p,'POST'),false);
  assert.equal(isMediaCommunityWritePath(p,'POST'),true);
  assert.match(read('app'+p+'/route.ts'),/verifyMediaCommunityTurnstile/);
 }
 for(const p of ['/api/admin/news','/api/media/ratings/state','/api/internal/social/events/dispatch','/api/media/chat/messages/extra'])assert.equal(isMediaCommunityWritePath(p,'POST'),false);
 assert.match(read('middleware.ts'),/env\.FACTSPORT_MEDIA_COMMUNITY_WRITES === 'enabled'/);
});
test('archive selection accepts numeric years and keeps selected edition on the API path',()=>{
 const adapter=read('lib/adapters/postgres-matches.ts');
 const validation=adapter.match(/!\/\^\(19\|20\|21\)\[0-9\]\{2\}\$\/\.test\(edition\)/);
 assert.ok(validation,'edition regex must accept year digits, not a literal escaped d');
 assert.match(read('app/api/competitions/matches/route.ts'),/listPostgresLeagueMatches\(league, 1000, edition\)/);
 assert.match(read('app/components/LiveStandings.tsx'),/edition \? standingsData\.filter/);
 assert.match(read('app/tournaments/[league]/page.tsx'),/edition=\{selectedEdition\}/);
});
