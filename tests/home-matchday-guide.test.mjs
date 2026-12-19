import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMatchdayGuide,selectFeaturedAnalysis} from '../lib/media/home-matchday-guide.mjs';
const now=new Date('2026-12-19T12:00:00Z');
const fixture=(id,league,hours,status='SCHEDULED')=>({id,league,home_team:'Home '+id,away_team:'Away '+id,status,match_date:new Date(now.getTime()+hours*3600000).toISOString()});
test('guide selects only confirmed upcoming fixtures, favors featured and diversifies competitions',()=>{
 const rows=[fixture('a','PL',2),fixture('b','PL',5),fixture('c','PD',6),fixture('d','SA',7),fixture('e','BL1',8),fixture('past','PL',-1),fixture('late','PL',49),fixture('unknown','PL',1,'TBD'),fixture('cancel','PL',1,'CANCELLED')];
 const featured=[fixture('b','PL',5),fixture('cancel','PL',1)];
 assert.deepEqual(selectMatchdayGuide(rows,featured,now).map(r=>r.id),['b','c','d','e']);
 assert.deepEqual(selectMatchdayGuide(rows,featured,now,'PL').map(r=>r.id),['b','a']);
 assert.deepEqual(selectMatchdayGuide([],[],now),[]);
});
test('published analysis requires exact tag, recent publication and unique slug',()=>{
 const row=(slug,tags=['Match analysis'],published_at='2026-12-19T10:00:00Z')=>({slug,title:slug,tags,published_at});
 const rows=[row('headline'),row('valid'),row('valid'),row('preview',['Match preview']),row('old',['Match analysis'],'2026-12-01T00:00:00Z'),row('future',['Match analysis'],'2026-12-20T00:00:00Z'),row('valid2')];
 assert.deepEqual(selectFeaturedAnalysis(rows,['headline'],now).map(r=>r.slug),['valid','valid2']);
});
