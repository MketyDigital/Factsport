import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeMatchClock,clockForDisplay} from '../lib/live/public-match-clock.mjs';
import {normalizeLegacyEspnSummary} from '../lib/live/legacy-espn-summary.mjs';
const observed='2026-12-14T15:00:00Z';
const now=Date.parse(observed);
test('public clocks display real minutes, seconds and stoppage time without inventing a missing value',()=>{
 for(const [input,expected] of [["37'","37'"],["45+2'","45+2'"],['67:09','67:09'],['LIVE',''],['HT',''],[null,''],['garbage','']])assert.equal(normalizeMatchClock(input),expected);
 assert.equal(clockForDisplay('67:09','LIVE',observed,now+13000),'67:22');
 assert.equal(clockForDisplay("37'",'LIVE',observed,now+65000),"37'");
 assert.equal(clockForDisplay('44:55','LIVE',observed,now+20000),'44:59');
 assert.equal(clockForDisplay('67:09','LIVE',observed,now+80000),'67:09');
 assert.equal(clockForDisplay('67:09','LIVE',observed,now+13000,true),'67:09');
 for(const status of ['HT','PAUSED','SUSPENDED','FT','PENALTIES','SCHEDULED'])assert.equal(clockForDisplay('67:09',status,observed,now+13000),'');
});
test('live normalization retains added time and never invents zero minutes for a missing feed clock',()=>{
 const summary={header:{id:'game1',competitions:[{id:'game1',competitors:[{homeAway:'home',score:'1',team:{id:'h'}},{homeAway:'away',score:'0',team:{id:'a'}}],status:{type:{state:'in',description:'In Progress'}}}]}};
 assert.equal(normalizeLegacyEspnSummary(summary,'game1').displayClock,'');
 summary.header.competitions[0].status.displayClock="45+3'";
 summary.commentary=[{time:{displayValue:"45+2'"},text:'Match update'}];
 assert.equal(normalizeLegacyEspnSummary(summary,'game1').displayClock,"45+3'");
});
test('match centre initial and shared live paths use actual clock observations',()=>{
 const read=p=>fs.readFileSync(p,'utf8');
 assert.match(read('app/lib/matchService.ts'),/displayClock: detailedClock \|\| normalizeMatchClock/);
 assert.match(read('app/components/MatchHeaderClient.tsx'),/usePublicMatchClock\(liveData\?\.displayClock/);
 assert.match(read('app/providers/MatchLiveProvider.tsx'),/mergePublicMatchDetail\(prev,data\)/);
 assert.match(read('lib/live/merge-public-match-detail.mjs'),/observedAt:incoming\.observedAt\?\?incoming\.source_updated_at\?\?previous\.observedAt/);
 assert.match(read('app/components/LiveScoreLabel.tsx'),/usePublicMatchClock\(data\.clock/);
});
