import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialSeason,exactEditorialStanding} from '../lib/media/editorial-standings.mjs';
test('season inference is limited to known season structures',()=>{
 assert.equal(editorialSeason(null,'Premier League','2026-12-12T15:00:00Z'),'2026');
 assert.equal(editorialSeason(null,'Premier League','2027-02-12T15:00:00Z'),'2026');
 assert.equal(editorialSeason(null,'Campeonato Brasileiro Série A','2027-02-12T15:00:00Z'),'2027');
 assert.equal(editorialSeason('2026/27','World Cup','2027-02-12T15:00:00Z'),'2026');
 assert.equal(editorialSeason('2026/29','Premier League','2027-02-12T15:00:00Z'),null);
 assert.equal(editorialSeason(null,'World Cup','2027-02-12T15:00:00Z'),null);
});
test('exact provider short name is allowed; no fuzzy or ambiguous team match',()=>{
 const a={team_name:'Arsenal FC',team_short_name:'Arsenal',points:30};
 const b={team_name:'Arsenal Academy',team_short_name:'Academy',points:25};
 assert.equal(exactEditorialStanding([a,b],'Arsenal'),a);
 assert.equal(exactEditorialStanding([a,b],'Arsen'),null);
 assert.equal(exactEditorialStanding([a,{...b,team_short_name:'Arsenal'}],'Arsenal'),null);
});
