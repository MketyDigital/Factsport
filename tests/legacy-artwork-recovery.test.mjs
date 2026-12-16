import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyArtworkUrl,legacyKey} from '../lib/media/legacy-artwork-recovery.mjs';
test('legacy restoration only uses bounded known image origins',()=>{
 assert.equal(legacyArtworkUrl('https://img.youtube.com/vi/abcdefghijk/hqdefault.jpg','hero'),'https://img.youtube.com/vi/abcdefghijk/hqdefault.jpg');
 for(const u of ['http://factsport.com/a.png','https://factsport.com.evil.example/a.png','https://factsport.com/api/admin/a','https://user@factsport.com/a.png','https://factsport.com/a.png?key=secret','https://127.0.0.1/a.png'])assert.equal(legacyArtworkUrl(u,'hero'),null);
 assert.equal(legacyArtworkUrl('https://crests.football-data.org/64.png','team_1'),'https://crests.football-data.org/64.png');
 assert.match(legacyKey('abc-def','hero','hash'),/^editorial\/legacy\/abcdef\/hero\/hash$/);
});
