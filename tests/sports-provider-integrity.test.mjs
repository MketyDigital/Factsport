import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FACTSPORT_ESPN_SOCCER_COMPETITIONS,normalizeEspnScoreboardEvent} from '../lib/ingestion/factsport-espn-reconciliation.mjs';
const read=p=>fs.readFileSync(p,'utf8');
test('ESPN live writer uses complete catalog and preserves provider score provenance',()=>{
 const worker=read('workers/factsport-espn-live-sync.mjs');
 assert.match(worker,/WHERE league IN \$\{sql\(Object.keys\(COMPETITIONS\)\)\}/);
 for(const league of ['Primeira Liga','Eredivisie','Championship','Campeonato Brasileiro Série A'])assert.ok(FACTSPORT_ESPN_SOCCER_COMPETITIONS[league]);
 assert.match(worker,/summary.home_score === \(changes.home_score \?\? match.home_score\)/);
 assert.match(worker,/AND home_score IS NOT DISTINCT FROM/);
 assert.match(worker,/invalid_or_truncated_scoreboard_payload/);
});
test('scoreboard status requires explicit completed final rather than generic post',()=>{
 const event={id:'123',date:'2026-12-11T15:00:00Z',competitions:[{competitors:[{homeAway:'home',team:{displayName:'North'},score:'1'},{homeAway:'away',team:{displayName:'South'},score:'0'}]}],status:{type:{state:'post',completed:true,name:'STATUS_CANCELED'}}};
 assert.equal(normalizeEspnScoreboardEvent(event,'Premier League').status,'UNKNOWN');
 event.status.type.name='STATUS_FULL_TIME';
 assert.equal(normalizeEspnScoreboardEvent(event,'Premier League').status,'FT');
 event.status.type.completed=false;
 assert.equal(normalizeEspnScoreboardEvent(event,'Premier League').status,'UNKNOWN');
});
