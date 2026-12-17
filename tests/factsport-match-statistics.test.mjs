import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTeamMatchStats,mergeMatchStats,validMatchStat,MATCH_STAT_DEFINITIONS} from '../lib/live/match-statistics.mjs';
import {normalizeLegacyEspnSummary} from '../lib/live/legacy-espn-summary.mjs';
import {mergePublicMatchDetail} from '../lib/live/merge-public-match-detail.mjs';
const teams=[
 {team:{id:'1'},statistics:[{name:'possessionPct',displayValue:'56.2%'},{name:'totalShots',displayValue:'11'},{name:'shotsSummary',displayValue:'11(4)'},{name:'shotsOnTarget',displayValue:'4'},{name:'redCards',displayValue:'0'},{name:'passPct',displayValue:'84.5%'},{name:'interceptions',displayValue:'7'}]},
 {team:{id:'2'},statistics:[{name:'wonCorners',displayValue:'0'},{name:'totalTackles',displayValue:'12'},{name:'totalPasses',displayValue:'unknown'}]},
 {team:{id:'99'},statistics:[{name:'wonCorners',displayValue:'99'}]},
];
test('expanded stats are bound to verified team IDs and preserve zero and unknown',()=>{
 const s=normalizeTeamMatchStats(teams,'1','2','in');
 assert.deepEqual(s.home,{possession:'56.2%',shots:'11',shotsOnTarget:'4',passPct:'84.5%',interceptions:'7',redCards:'0'});
 assert.deepEqual(s.away,{corners:'0',totalTackles:'12'});
 assert.deepEqual(normalizeTeamMatchStats(teams,'1','2','pre'),{home:{},away:{}});
 assert.deepEqual(normalizeTeamMatchStats([...teams,teams[0]],'1','2','in').home,{});
 assert.equal(validMatchStat('101%',true),null);
 assert.equal(validMatchStat('11(4)'),null);
 assert.equal(validMatchStat('0'),'0');
 assert.equal(MATCH_STAT_DEFINITIONS.length,29);
});
test('canonical match summary and partial live updates share the expanded statistics',()=>{
 const raw={header:{id:'123',competitions:[{id:'123',competitors:[{homeAway:'home',team:{id:'1'}},{homeAway:'away',team:{id:'2'}}],status:{type:{state:'in'},displayClock:"30'"}}]},boxscore:{teams}};
 const s=normalizeLegacyEspnSummary(raw,'123');
 assert.equal(s.stats.home.passPct,'84.5%');
 assert.equal(s.stats.away.corners,'0');
 const merged=mergeMatchStats(s.stats,{home:{shots:'0',redCards:null},away:{}});
 assert.equal(merged.home.shots,'0');
 assert.equal(merged.home.redCards,'0');
 assert.equal(merged.away.totalTackles,'12');
 const frame=mergePublicMatchDetail({id:'m',status:'LIVE',stats:s.stats},{id:'m',status:'LIVE',stats:{home:{shots:'12'},away:{}}});
 assert.equal(frame.stats.home.shots,'12');
 assert.equal(frame.stats.home.passPct,'84.5%');
 assert.equal(frame.stats.away.corners,'0');
});
