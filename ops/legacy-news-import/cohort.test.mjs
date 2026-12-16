import test from 'node:test';
import assert from 'node:assert/strict';
import {selectAuditedCandidates,digest} from './cohort.mjs';
const row=i=>({id:'12345678-1234-4123-8123-'+String(i).padStart(12,'0'),slug:'editorial-story-'+i,title:'Editorial story '+i,body:'Body',created_at:'2026-03-01T12:00:00Z'});
test('exact historic cohort excludes automation and later articles',()=>{
 const rows=Array.from({length:42},(_,i)=>row(i));
 rows.push({...row(44),slug:'daily-briefing-2026-03-01'},{...row(45),slug:'factsport-matchday-round-up-serie-a-2026-03-01'},{...row(46),slug:'matchday-roundup-2026-03-01'},{...row(47),created_at:'2026-08-01T12:00:00Z'});
 assert.equal(selectAuditedCandidates(rows).length,42);
 assert.throws(()=>selectAuditedCandidates(rows.slice(1)));
 assert.throws(()=>selectAuditedCandidates([...rows,row(48)]));
 assert.notEqual(digest(rows[0]),digest({...rows[0],body:'changed'}));
});
