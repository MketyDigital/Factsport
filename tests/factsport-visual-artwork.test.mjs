import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {editorialArtworkSpec,editorialLeadMatch,matchArtworkSpec,decodeDispatchMedia} from '../lib/media/visual-artwork.mjs';
test('article art uses different scene types and only verified scores',()=>{
 const f={home_team:'North',away_team:'South',home_score:2,away_score:1,status:'FT',final_result_provider:'football-data',final_result_verified_at:'2026-12-12T20:00:00Z'};
 assert.equal(editorialArtworkSpec({task:'editorial-preview',facts:[f]}).lines[0],'North vs South');
 assert.equal(editorialArtworkSpec({task:'results-roundup',facts:[f]}).lines[0],'North 2 – 1 South');
 assert.equal(editorialArtworkSpec({task:'match-analysis',facts:[{...f,final_result_provider:null}]}).lines[0],'North vs South');
 assert.equal(editorialArtworkSpec({slug:'ai-match-analysis-abc'}).scene,'tactics');
 assert.equal(editorialArtworkSpec({slug:'evening-football-roundup-2026-12-12'}).scene,'scoreboard');
 assert.equal(matchArtworkSpec('goals',{...f,home_score:null}).lines.length,0);
 assert.equal(matchArtworkSpec('unknown',f),null);
});
test('driver-neutral media decoding fails closed for malformed and revoked assets',()=>{
 const asset={id:'abc',url:'https://factsport.com/api/media/editorial/generated/abc'};
 assert.deepEqual(decodeDispatchMedia('1',JSON.stringify([asset])),[asset]);
 assert.deepEqual(decodeDispatchMedia(0,'[]'),[]);
 assert.equal(decodeDispatchMedia(1,'[]'),null);
 assert.equal(decodeDispatchMedia(1,'invalid'),null);
 assert.equal(decodeDispatchMedia(null,'[]'),null);
 assert.equal(decodeDispatchMedia(5,Array(5).fill(asset)),null);
});
test('generated cover stays private and human rights review is preserved',()=>{
 const store=fs.readFileSync('lib/media/store-generated-cover.ts','utf8');
 assert.match(store,/'pending',\$\{ARTWORK_VERSION\},false/);
 assert.match(store,/if\(existing.length\)return null/);
 assert.match(store,/ORDER BY revision_number DESC LIMIT 1 FOR UPDATE/);
 assert.match(store,/revision\[0\]\?\.workflow_status!=='draft'/);
 const generate=fs.readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
 assert.match(generate,/const cover=await createPrivateGeneratedCover/);
 assert.match(generate,/coverStatus:cover.status/);
 const claim=fs.readFileSync('app/api/internal/social/claim/route.ts','utf8');
 const deliver=fs.readFileSync('app/api/internal/social/deliver/route.ts','utf8');
 for(const code of [claim,deliver]){assert.match(code,/cardinality\(/);assert.match(code,/decodeDispatchMedia/);}
 assert.match(deliver,/channel_no_longer_eligible/);
});

test('shared renderer selects event-specific vector artwork without changing durable artwork specs',()=>{
 const scene=fs.readFileSync('app/components/FootballArtworkScene.tsx','utf8');
 const render=fs.readFileSync('lib/media/render-factsport-artwork.tsx','utf8');
 const news=fs.readFileSync('app/components/NewsArtwork.tsx','utf8');
 assert.match(scene,/variant==='goal'\|\|variant==='penalty'/);
 assert.match(scene,/variant==='transfer'/);
 assert.match(scene,/variant==='live'\|\|variant==='kickoff'/);
 assert.match(scene,/Perspective stadium tiers and floodlights/);
 assert.match(scene,/goalScene&&/);
 assert.match(render,/scene=\{spec.scene\} variant=\{spec.type\}/);
 assert.match(news,/scene=\{design.scene\} variant=\{design.type\}/);
 const f={home_team:'North',away_team:'South',home_score:2,away_score:1,league:'Premier League'};
 assert.equal(matchArtworkSpec('goals',f).scene,'stadium');
 assert.equal(matchArtworkSpec('goals',f).type,'goal');
 assert.equal(matchArtworkSpec('penalty_awarded',f).type,'penalty');
 assert.equal(editorialArtworkSpec({category:'Transfers'}).type,'transfer');
});

test('editorial cover uses the saved lead match even when recovery facts are in fixture order',()=>{
 const first={id:'first',home_team:'North',away_team:'South'};
 const lead={id:'lead',home_team:'East',away_team:'West'};
 assert.equal(editorialLeadMatch({facts:[first,lead],team_1_name:'East',team_2_name:'West'}),lead);
 assert.equal(editorialLeadMatch({facts:[lead,first]}),lead);
 assert.equal(editorialLeadMatch({facts:[first,lead],team_1_name:'Other',team_2_name:'West'}),undefined);
 assert.equal(editorialLeadMatch({team_1_name:'East',team_2_name:'West'}),undefined);
 const store=fs.readFileSync('lib/media/store-generated-cover.ts','utf8');
 const render=fs.readFileSync('lib/media/render-factsport-artwork.tsx','utf8');
 assert.match(store,/renderEditorialCover\(spec,await loadMatchPosterAssets\(lead\),lead\)/);
 assert.match(render,/crest\(lead.home_team,assets.home,0\)/);
 assert.match(render,/crest\(lead.away_team,assets.away,1\)/);
 assert.doesNotMatch(render,/ORIGINAL EDITORIAL ILLUSTRATION/i);
});

test('stadium photograph is subtly blurred before compositing; badges and branding stay sharp',()=>{
 const assets=fs.readFileSync('lib/media/match-poster-assets.ts','utf8');
 const render=fs.readFileSync('lib/media/render-factsport-artwork.tsx','utf8');
 assert.match(assets,/repoAssetBytes\('\/tournaments\/default-bg\.jpg','image\/jpeg',700000\)/);
 assert.match(assets,/const width=600/);
 assert.match(assets,/gaussian_blur\(scaled,2\)/);
 assert.match(assets,/Promise\.all\(\[loadSoftenedStadium\(\),repoAsset\('\/logo\.png'/);
 assert.match(assets,/scaled\?\.free\(\)/);
 assert.match(assets,/original\?\.free\(\)/);
 assert.equal((render.match(/src=\{assets\.background\}/g)||[]).length,2);
 assert.doesNotMatch(render,/filter:\s*['"]blur/);
});
