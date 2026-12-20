import test from 'node:test';
import assert from 'node:assert/strict';
import {selectTableSpotlight,leadingTotalLabel} from '../lib/media/home-competition-spotlight.mjs';
const now=new Date('2026-12-20T05:00:00Z');
const row=(id,position,points,extra={})=>({league_code:'PL',season:'2026',match_group:'',team_id:id,team_name:'Club '+id,position,points,source_updated_at:'2026-12-20T04:00:00Z',...extra});
test('spotlight derives actual first and second points, preserves edition and handles ties',()=>{
 const first=row('a',1,'42'),second=row('b',2,40);
 assert.deepEqual(selectTableSpotlight([second,first],now),{season:'2026',team:'Club a',crest:undefined,points:42,gap:2});
 assert.equal(selectTableSpotlight([first,row('b',2,42)],now).gap,0);
 assert.equal(selectTableSpotlight([row('a',1,0),row('b',2,0)],now).gap,0);
});
test('spotlight hides stale, mixed, incomplete or invalid snapshots',()=>{
 const first=row('a',1,42),second=row('b',2,40);
 for(const rows of [[first],[first,{...second,season:'2025'}],[first,{...second,match_group:'B'}],[first,{...second,league_code:'PD'}],[first,{...second,team_id:'a'}],[first,{...second,position:1}],[first,{...second,position:3}],[first,{...second,points:null}],[first,{...second,points:43}],[first,{...second,source_updated_at:'2026-12-18T00:00:00Z'}],[first,{...second,source_updated_at:'2026-12-21T00:00:00Z'}]])assert.equal(selectTableSpotlight(rows,now),null);
});
test('player spotlight distinguishes shared leading totals without inventing player data',()=>{
 assert.equal(leadingTotalLabel([{value:10},{value:9}],0),'Leading total');
 assert.equal(leadingTotalLabel([{value:10},{value:10}],0),'Joint-leading total');
 assert.equal(leadingTotalLabel([{value:10},{value:10}],1),null);
 assert.equal(leadingTotalLabel([],0),null);
 assert.equal(leadingTotalLabel([{value:null}],0),null);
});
