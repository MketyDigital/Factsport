import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAiEvidenceCatalog, fingerprintAiFacts, validateAiEditorialBody } from '../lib/media/ai-editorial-jobs.mjs';
import {validateNewsroomStory} from '../lib/media/editorial-newsroom-story.mjs';

const sources = [
  {
    id: 'match-a', league: 'Premier Division', home_team: 'North FC', away_team: 'South FC',
    match_date: '2026-12-12T15:00:00.000Z', status: 'SCHEDULED', home_score: null, away_score: null,
    stats: {}, match_events: [],
  },
  {
    id: 'match-b', league: 'National Cup', home_team: 'East FC', away_team: 'West FC',
    match_date: '2026-12-13T18:00:00.000Z', status: 'SCHEDULED', home_score: null, away_score: null,
    stats: {}, match_events: [],
  },
];
const good = JSON.stringify({
  bodyMarkdown: 'The fixture is scheduled for Saturday at 15:00 UTC, according to the current Factsport match record.\n\nThe match record lists North FC against South FC for the Premier Division fixture.',
  claimEvidence: [
    { text: 'The fixture is scheduled for Saturday at 15:00 UTC, according to the current Factsport match record.', claims: [
      { sourceId: 'match-a', path: 'match_date', value: '2026-12-12T15:00:00.000Z' },
      { sourceId: 'match-a', path: 'status', value: 'SCHEDULED' },
    ] },
    { text: 'The match record lists North FC against South FC for the Premier Division fixture.', claims: [
      { sourceId: 'match-a', path: 'home_team', value: 'North FC' },
      { sourceId: 'match-a', path: 'away_team', value: 'South FC' },
      { sourceId: 'match-a', path: 'league', value: 'Premier Division' },
    ] },
  ],
});

test('AI source snapshot fingerprint is stable and changes when facts change', async () => {
  assert.equal(await fingerprintAiFacts({ ids: ['a'], score: 1 }), await fingerprintAiFacts({ ids: ['a'], score: 1 }));
  assert.notEqual(await fingerprintAiFacts({ ids: ['a'], score: 1 }), await fingerprintAiFacts({ ids: ['a'], score: 2 }));
});

test('AI article body requires exact paragraph coverage with canonical field/value evidence', () => {
  const result = validateAiEditorialBody(good, sources);
  assert.equal(result.claimSourceRefs.length, 2);
  assert.deepEqual(result.claimSourceRefs[0], { paragraph: 1, claims: [
    { sourceId: 'match-a', path: 'match_date', value: '2026-12-12T15:00:00.000Z' },
    { sourceId: 'match-a', path: 'status', value: 'SCHEDULED' },
  ] });
});

test('AI article body rejects missing references, invented source IDs, and uncovered prose', () => {
  const noRef = JSON.parse(good); noRef.claimEvidence[1].claims = [];
  assert.throws(() => validateAiEditorialBody(JSON.stringify(noRef), sources), /claim_evidence/);
  const unknown = JSON.parse(good); unknown.claimEvidence[1].claims[0].sourceId = 'unknown';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(unknown), sources), /claim_field_value/);
  const wrongValue = JSON.parse(good); wrongValue.claimEvidence[1].claims[0].value = 'North United';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(wrongValue), sources), /claim_field_value_mismatch/);
  const unsupportedPath = JSON.parse(good); unsupportedPath.claimEvidence[1].claims[0].path = 'scoreline';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(unsupportedPath), sources), /claim_field_invalid/);
  const extra = JSON.parse(good); extra.bodyMarkdown += '\n\nThis sentence has no evidence.';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(extra), sources), /claim_coverage/);
});

test('AI article evidence rejects ambiguous source snapshots and duplicate field citations', () => {
  assert.throws(() => validateAiEditorialBody(good, [sources[0], sources[0]]), /source_snapshot_ambiguous/);
  const duplicate = JSON.parse(good);
  duplicate.claimEvidence[0].claims.push({ ...duplicate.claimEvidence[0].claims[0] });
  assert.throws(() => validateAiEditorialBody(JSON.stringify(duplicate), sources), /claim_duplicate/);
});

test('AI article body rejects non-JSON and canned AI language', () => {
  assert.throws(() => validateAiEditorialBody('A fluent but unstructured response.', sources), /not_json/);
  const canned = JSON.parse(good);
  canned.bodyMarkdown = 'As an AI, I cannot verify that, and this sentence is deliberately long enough to pass the minimum article body check.\n\nThe match record lists North FC against South FC.';
  canned.claimEvidence[0].text = 'As an AI, I cannot verify that, and this sentence is deliberately long enough to pass the minimum article body check.';
  assert.throws(() => validateAiEditorialBody(JSON.stringify(canned), sources), /coverage/);
});

test('enriched canonical evidence is validated, including nested arrays and late events', () => {
  const fixture = structuredClone(sources[0]);
  fixture.context = { lineups: { home: { players: [{ name: 'Ada Player' }] } }, home_standing: { points: 25 }, home_recent: [{ home_score: 2 }] };
  fixture.match_events = Array.from({length: 65}, (_, i) => ({time: i, type: 'event'}));
  const output = JSON.parse(good);
  output.claimEvidence[0].claims = [
    {sourceId: fixture.id, path: 'context.lineups.home.players.0.name', value: 'Ada Player'},
    {sourceId: fixture.id, path: 'context.home_standing.points', value: 25},
    {sourceId: fixture.id, path: 'context.home_recent.0.home_score', value: 2},
    {sourceId: fixture.id, path: 'match_events.64.time', value: 64},
  ];
  assert.equal(validateAiEditorialBody(JSON.stringify(output), [fixture]).claimSourceRefs[0].claims.length, 4);
  output.claimEvidence[0].claims[1].value = 99;
  assert.throws(() => validateAiEditorialBody(JSON.stringify(output), [fixture]), /field_value_mismatch/);
});
test('result drafts must cite both teams and scores for every selected result', () => {
  const fixture = {...sources[0], status:'FT', home_score:2, away_score:1};
  const output = JSON.parse(good);
  output.claimEvidence[0].claims = ['home_team','away_team','home_score','away_score'].map(path => ({sourceId: fixture.id,path,value:fixture[path]}));
  assert.doesNotThrow(() => validateAiEditorialBody(JSON.stringify(output), [fixture], 'results-roundup'));
  assert.throws(() => validateAiEditorialBody(JSON.stringify(output), [fixture,{...sources[1], home_score:0,away_score:0}], 'results-roundup'), /result_coverage/);
});

test('compact editorial JSON and a single outer JSON fence preserve exact evidence', () => {
  const old = JSON.parse(good);
  const compact = JSON.stringify({paragraphs:old.claimEvidence});
  assert.deepEqual(validateAiEditorialBody(compact,sources),validateAiEditorialBody(good,sources));
  assert.deepEqual(validateAiEditorialBody('\x60\x60\x60json\n'+compact+'\n\x60\x60\x60',sources),validateAiEditorialBody(good,sources));
  assert.throws(()=>validateAiEditorialBody('Here is the draft: '+compact,sources),/not_json/);
  assert.throws(()=>validateAiEditorialBody(compact.slice(0,-2),sources),/not_json/);
  const altered=JSON.parse(compact); altered.paragraphs[1].claims[0].value='Wrong team';
  assert.throws(()=>validateAiEditorialBody(JSON.stringify(altered),sources),/field_value_mismatch/);
  altered.paragraphs[1].extra='unexpected';
  assert.throws(()=>validateAiEditorialBody(JSON.stringify(altered),sources),/schema_invalid/);
});

test('v6 references resolve to exact canonical fields without model-generated paths or values', () => {
  const original = JSON.parse(good);
  const catalog = buildAiEvidenceCatalog(sources);
  const compact = {paragraphs:original.claimEvidence.map(p=>({text:p.text,refs:p.claims.map(c=>catalog.find(f=>f.sourceId===c.sourceId && f.path===c.path).ref)}))};
  assert.deepEqual(validateAiEditorialBody(JSON.stringify(compact),sources,undefined,true),validateAiEditorialBody(good,sources));
  const bad = structuredClone(compact); bad.paragraphs[0].refs[0]=catalog.length+1;
  assert.throws(()=>validateAiEditorialBody(JSON.stringify(bad),sources,undefined,true),/claim_field_invalid/);
  bad.paragraphs[0].refs[0]='1';
  assert.throws(()=>validateAiEditorialBody(JSON.stringify(bad),sources,undefined,true),/claim_field_invalid/);
  const dup=structuredClone(compact); dup.paragraphs[0].refs.push(dup.paragraphs[0].refs[0]);
  assert.throws(()=>validateAiEditorialBody(JSON.stringify(dup),sources,undefined,true),/claim_duplicate/);
  assert.throws(()=>validateAiEditorialBody(good,sources,undefined,true),/schema_invalid/);
});

test('roundup accepts up to twelve distinct verified references but other tasks retain eight',()=>{
 const fixture={...sources[0],status:'FT',home_score:2,away_score:1,stats:{shots:10,onTarget:4,corners:3,fouls:7},context:{season:'2026',home_standing:{position:2}}};
 const catalog=buildAiEvidenceCatalog([fixture]);
 const core=['home_team','away_team','home_score','away_score'];
 const fields=core.map(path=>catalog.find(r=>r.path===path).ref);
 const optional=catalog.filter(r=>!fields.includes(r.ref)).slice(0,5).map(r=>r.ref);
 const output=JSON.stringify({paragraphs:[{text:'North FC beat South FC by two goals to one in the Premier Division, with several other recorded match statistics available.',refs:[...fields,...optional]},{text:'The result is recorded in the competition match record, which contains the confirmed teams and final score.',refs:fields}]});
 assert.doesNotThrow(()=>validateAiEditorialBody(output,[fixture],'results-roundup',true));
 assert.throws(()=>validateAiEditorialBody(output,[fixture],'match-analysis',true),/claim_evidence_invalid/);
});

test('large evidence catalogs keep required result facts for every highlight within deterministic byte budget',()=>{
 const facts=Array.from({length:4},(_,i)=>({id:'fixture-'+i,league:'League',home_team:'Home '+i,away_team:'Away '+i,home_score:2,away_score:1,match_events:Array.from({length:200},(_,j)=>({time:j,type:'event',text:'x'.repeat(500),player:'p'.repeat(150),team:'home'}))}));
 const catalog=buildAiEvidenceCatalog(facts);
 assert.ok(new TextEncoder().encode(JSON.stringify(catalog)).length<=120000);
 for(const f of facts)for(const path of ['home_team','away_team','home_score','away_score'])assert.ok(catalog.some(c=>c.sourceId===f.id&&c.path===path));
 assert.deepEqual(catalog,buildAiEvidenceCatalog(facts));
 assert.ok(catalog.every((c,i)=>c.ref===i+1));
});

test('one highlighted roundup result permits one concise paragraph but still requires every core result reference',()=>{
 const fact={...sources[0],status:'FT',home_score:2,away_score:1};
 const catalog=buildAiEvidenceCatalog([fact]);
 const refs=['home_team','away_team','home_score','away_score'].map(path=>catalog.find(r=>r.path===path).ref);
 const text='North FC defeated South FC 2–1.';
 const output=JSON.stringify({paragraphs:[{text,refs}]});
 const result=validateAiEditorialBody(output,[fact],'results-roundup',true);
 assert.equal(result.bodyMarkdown,text);
 assert.equal(result.claimSourceRefs.length,1);
 assert.throws(()=>validateAiEditorialBody(output,[fact],'match-analysis',true),/output_content_invalid/);
 assert.throws(()=>validateAiEditorialBody(output,[fact],'editorial-preview',true),/output_content_invalid/);
 assert.throws(()=>validateAiEditorialBody(output,[fact,{...sources[1],status:'FT',home_score:0,away_score:0}],'results-roundup',true),/output_content_invalid/);
 const missing=JSON.stringify({paragraphs:[{text,refs:refs.slice(0,3)}]});
 assert.throws(()=>validateAiEditorialBody(missing,[fact],'results-roundup',true),/result_coverage_invalid/);
 const repeated=JSON.stringify({paragraphs:[{text,refs:[...refs,refs[0]]}]});
 assert.throws(()=>validateAiEditorialBody(repeated,[fact],'results-roundup',true),/claim_duplicate/);
 assert.throws(()=>validateAiEditorialBody(JSON.stringify({paragraphs:[{text:'Too short',refs}]}),[fact],'results-roundup',true),/output_content_invalid/);
});

test('newsroom story follows the headline lead, uses canonical inline links and local kickoff, and rejects internal prose',()=>{
 const facts=sources.map((f,i)=>({...f,id:'00000000-0000-4000-8000-00000000000'+(i+1)}));
 const catalog=buildAiEvidenceCatalog(facts);
 const refs=(f,paths)=>paths.map(path=>catalog.find(r=>r.sourceId===f.id&&r.path===path).ref);
 const story={headline:'East FC face West FC as National Cup takes centre stage',
 headlineRefs:refs(facts[1],['home_team','away_team','league']),
 paragraphs:[
 {text:'East FC will face West FC in the National Cup, with the two clubs set to meet in the competition.',refs:refs(facts[1],['home_team','away_team','league','status'])},
 {text:'North FC host South FC in a separate Premier Division fixture, with both sides scheduled to play.',refs:refs(facts[0],['home_team','away_team','league','status'])}
 ]};
 const result=validateNewsroomStory(JSON.stringify(story),facts,'editorial-preview');
 assert.equal(result.leadMatchId,facts[1].id);
 assert.match(result.bodyMarkdown,new RegExp('/match/'+facts[1].id));
 assert.match(result.bodyMarkdown,new RegExp('/match/'+facts[0].id));
 assert.match(result.bodyMarkdown,/\/__factsport-time\/2026-12-13T18:00:00\.000Z/);
 assert.ok(result.bodyMarkdown.indexOf(facts[1].id)<result.bodyMarkdown.indexOf(facts[0].id));
 assert.doesNotMatch(result.excerpt,/Match centre/);
 const bad=structuredClone(story);bad.paragraphs[0].text+=' Editorial review required.';
 assert.throws(()=>validateNewsroomStory(JSON.stringify(bad),facts,'editorial-preview'),/content_invalid/);
 const interleaved=structuredClone(story);interleaved.paragraphs.push(story.paragraphs[0]);
 assert.throws(()=>validateNewsroomStory(JSON.stringify(interleaved),facts,'editorial-preview'),/claim_coverage_invalid/);
});
