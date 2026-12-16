import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {matchStandingSnippet} from '../lib/media/match-standing-snippet.mjs';
const read=p=>fs.readFileSync(p,'utf8');
test('match table keeps only unique participants and immediate neighbours',()=>{
 const rows=Array.from({length:20},(_,i)=>({team_id:i+1,team_name:'Club '+(i+1),position:i+1,points:40-i}));
 const result=matchStandingSnippet(rows,'Club 2','Club 15');
 assert.deepEqual(result[0].rows.map(r=>r.position),[1,2,3,14,15,16]);
 assert.deepEqual(result[0].rows.filter(r=>r.participant).map(r=>r.position),[2,15]);
 assert.deepEqual(matchStandingSnippet(rows,'Unknown','Unknown2'),[]);
 assert.deepEqual(matchStandingSnippet(rows,'Club 1','Club 2')[0].rows.map(r=>r.position),[1,2,3]);
});
test('match table handles league aliases, different groups and one known team',()=>{
 const rows=[{team_name:'Liverpool FC',position:1,match_group:'A'},{team_name:'Other',position:2,match_group:'A'},{team_name:'Manchester City',position:1,match_group:'B'},{team_name:'Another',position:2,match_group:'B'}];
 assert.equal(matchStandingSnippet(rows,'Liverpool','Man City').length,2);
 assert.equal(matchStandingSnippet(rows,'Liverpool','Missing').length,1);
 assert.deepEqual(matchStandingSnippet([...rows,{...rows[0],match_group:'B'}],'Liverpool','Missing'),[]);
});
test('inactive tab panels do not mount heavy children and match table has no competition fixture polling',()=>{
 const hub=read('app/components/MatchMobileHub.tsx'), table=read('app/components/MatchStandingSnippet.tsx');
 assert.match(hub,/selected && tab === 'chat'/);
 assert.match(hub,/selected && tab === 'stats'/);
 assert.match(hub,/selected && tab === 'table'/);
 assert.doesNotMatch(table,/subscribeLiveMatch|api\/competitions\/matches/);
 assert.match(table,/document.hidden/);assert.match(table,/active\?\.abort/);assert.match(table,/controller===request/);assert.match(table,/View full standings/);
});
test('share is guarded against repeated taps and has a nonnavigation fallback',()=>{
 const share=read('app/components/ShareButton.tsx');
 assert.match(share,/pending.current/);assert.match(share,/navigator.share\(payload\)/);assert.match(share,/AbortError/);assert.match(share,/readOnly/);
 assert.doesNotMatch(share,/window\.open\(|location\.reload\(|location\.href\s*=/);
});
