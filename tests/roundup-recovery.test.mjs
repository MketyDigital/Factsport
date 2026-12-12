import test from 'node:test';
import assert from 'node:assert/strict';
import {selectRoundupSubject,roundupResultHints,ROUNDUP_REJECTION} from '../lib/media/roundup-recovery.mjs';
import {buildAiEvidenceCatalog} from '../lib/media/ai-editorial-jobs.mjs';
const key='daily-2026-12-11';
const failed={subject_key:key,status:'skipped',error_code:ROUNDUP_REJECTION,article_id:null,revision_id:null};
test('only one explicit staging recovery subject for rejected roundup, preserving original ledger',()=>{
 assert.equal(selectRoundupSubject(key,[],false),key);
 assert.equal(selectRoundupSubject(key,[failed],false),null);
 assert.equal(selectRoundupSubject(key,[failed],true),key+'-retry1');
 assert.equal(selectRoundupSubject(key,[failed,{...failed,subject_key:key+'-retry1'}],true),null);
 for(const r of [{...failed,status:'needs_reconciliation'},{...failed,article_id:'x'},{...failed,revision_id:'x'},{...failed,error_code:'unknown'}])assert.equal(selectRoundupSubject(key,[r],true),null);
});
test('roundup hints contain exact core field reference IDs for each result',()=>{
 const f={id:'m',home_team:'North',away_team:'South',home_score:2,away_score:0,league:'Cup'};
 const catalog=buildAiEvidenceCatalog([f]);
 const [h]=roundupResultHints(catalog,[f]);
 assert.deepEqual(h.requiredRefs.map(ref=>catalog[ref-1].path),['home_team','away_team','home_score','away_score']);
 assert.throws(()=>roundupResultHints(buildAiEvidenceCatalog([{...f,home_score:null}]),[f]),/result_coverage_invalid/);
});
