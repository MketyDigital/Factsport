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

test('legacy format differences retain original payload and produce valid private draft fields',async()=>{
 const {archiveFields,archiveCounts}=await import('./cohort.mjs');
 const row={id:'12345678-1234-4123-8123-123456789012',slug:'Old_Slug--2026',title:'A'.repeat(300),body:'Original text',author:'X'};
 const fields=archiveFields(row);
 assert.equal(fields.slug,'legacy-'+row.id);
 assert.equal(fields.title.length,240);
 assert.equal(fields.body,row.body);
 assert.equal(row.slug,'Old_Slug--2026');
 assert.equal(row.title.length,300);
 assert.equal(archiveCounts([row]).slugAdjusted,1);
 assert.equal(archiveFields({...row,body:null,content:null}).needsBodyReview,true);
 assert.equal(archiveFields({...row,slug:'valid-slug',title:'Valid title'}).slug,'valid-slug');
});

test('archive JSON is sent as text before PostgreSQL JSONB conversion',async()=>{
 const fs=await import('node:fs/promises');
 const source=await fs.readFile(new URL('./worker.mjs',import.meta.url),'utf8');
 const casts=source.match(/\$\{JSON\.stringify\([^\n]+?\)\}::text::jsonb/g)||[];
 assert.equal(casts.length,3);
});
