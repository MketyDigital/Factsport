import test from 'node:test';
import assert from 'node:assert/strict';
import {selectDailyBriefing} from '../lib/media/home-daily-briefing.mjs';
const now=new Date('2026-12-17T18:00:00Z');
const row=(slug,published_at,extra={})=>({slug,published_at,title:'Published football coverage',origin:'automated',...extra});
test('choose latest published digest per scheduler kind, not headline guesses',()=>{
 const morning=row('morning-football-preview-2026-12-17','2026-12-17T06:00:00Z');
 const evening=row('evening-football-roundup-2026-12-16','2026-12-17T00:30:00Z');
 const rows=[row('morning-football-preview-2026-12-16','2026-12-16T06:00:00Z'),evening,morning,row('manual-preview','2026-12-17T09:00:00Z')];
 assert.deepEqual(selectDailyBriefing(rows,now).map(x=>[x.kind,x.day,x.article]),[['morning','2026-12-17',morning],['evening','2026-12-16',evening]]);
});
test('do not invent missing slots or surface stale, future, invalid or non-automated stories',()=>{
 const rows=[row('morning-football-preview-2026-12-13','2026-12-13T06:00:00Z'),row('morning-football-preview-2026-12-17','2026-12-17T19:00:00Z'),row('evening-football-roundup-2026-02-30','2026-12-17T06:00:00Z'),row('morning-football-preview-2026-12-17','2026-12-17T06:00:00Z',{origin:'imported'}),row('evening-football-roundup-2026-12-17',null)];
 assert.deepEqual(selectDailyBriefing(rows,now),[]);
 assert.equal(selectDailyBriefing([row('morning-football-preview-2026-12-17','2026-12-17T06:00:00Z')],now).length,1);
});
