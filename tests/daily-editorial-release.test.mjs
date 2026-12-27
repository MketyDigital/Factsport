import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {buildAiEvidenceCatalog} from '../lib/media/ai-editorial-jobs.mjs';
import {validateNewsroomStory} from '../lib/media/editorial-newsroom-story.mjs';
const read=p=>fs.readFileSync(p,'utf8');
const fixture={id:'10000000-0000-4000-8000-000000000001',home_team:'Arsenal',away_team:'Chelsea',league:'Premier League',status:'SCHEDULED',match_date:'2026-12-17T19:00:00Z',context:{home_standing:{position:2,points:30},away_standing:{position:5,points:25}}};
const catalog=buildAiEvidenceCatalog([fixture]);
const refs=(...keys)=>keys.map(k=>catalog.find(x=>x.path===k).ref);
function story(text,keys){return JSON.stringify({headline:'Arsenal face Chelsea with five points separating the rivals',headlineRefs:refs('home_team','away_team','context.home_standing.points','context.away_standing.points'),paragraphs:[{text,refs:refs(...keys)}]});}
test('daily release rejects fixture-list prose and requires substantive supporting evidence',()=>{
 const thin=story('Arsenal face Chelsea in the Premier League. The game is scheduled for later.', ['home_team','away_team','league']);
 assert.throws(()=>validateNewsroomStory(thin,[fixture],'editorial-preview',{daily:true}),/ai_editorial_output_content_invalid/);
});
test('daily stories retain canonical match links but do not append repetitive kickoff time lines',()=>{
 const text='Arsenal face Chelsea with five points separating the two sides in the Premier League standings, a gap that gives this meeting particular significance. Arsenal sit second while Chelsea are fifth, so a victory could help either side in its pursuit of a stronger position, although the final table will depend on other results.';
 // Two paragraphs are required by the base preview contract.
 const value=JSON.parse(story(text,['home_team','away_team','league','context.home_standing.points','context.away_standing.points','context.home_standing.position','context.away_standing.position']));
 value.paragraphs.push({text:'Chelsea have the opportunity to narrow the gap, while Arsenal can protect their advantage. The current positions make this more than a routine fixture.',refs:refs('home_team','away_team','context.home_standing.points','context.away_standing.points')});
 const result=validateNewsroomStory(JSON.stringify(value),[fixture],'editorial-preview',{daily:true});
 assert.match(result.bodyMarkdown,/\/match\/10000000-0000-4000-8000-000000000001/);
 assert.doesNotMatch(result.bodyMarkdown,/Kick-off is scheduled|__factsport-time/);
});
test('automatic publication is scheduler-scoped, tied to a new untouched revision and records a persistent review notice',()=>{
 const route=read('app/api/internal/editorial-ai/generate/route.ts'),release=read('lib/media/automatic-daily-editorial.ts'),sql=read('db/migrations/0076_factsport_scheduled_daily_editorial_release.sql');
 assert.match(route,/const autoDaily=scheduler&&digest&&!dryRun/);
 assert.match(route,/const releasePolicy=autoDaily\?DAILY_AUTO_POLICY/);
 assert.match(route,/automaticReleasePolicy:releasePolicy/);
 assert.match(release,/r.revision_number!==1/);
 assert.match(release,/r.changed_by!==null/);
 assert.match(release,/source\.automaticReleasePolicy!==policy/);
 assert.match(release,/inspectPublicMediaArticle\(snapshot\).eligible/);
 assert.match(release,/object.customMetadata\?\.sha256/);
 assert.match(release,/automatic_review_pending=true/);
 assert.match(release,/published_at=COALESCE\(original_created_at,created_at\)/);
 assert.doesNotMatch(release,/INSERT INTO public.media_social_publications|reviewed_by=/);
 assert.match(release,/queuePublishedArticleShares\(tx,\{\.\.\.input,origin:'automated',snapshot,actorId:null\}\)/);
 assert.match(sql,/public_social_article_release and public_social_media_assets are unchanged/);
});
test('optional editorial metadata never bypasses withdrawn media or signed playback',()=>{
 const sql=read('db/migrations/0075_factsport_optional_editorial_media_metadata.sql');
 const actions=read('app/admin/news/actions.ts');
 assert.match(sql,/rights_status NOT IN \('rejected','expired'\)/);
 assert.match(sql,/signed_playback_required/);
 assert.match(sql,/source.rights_status IN \('rejected','expired'\)/);
 assert.doesNotMatch(sql,/CREATE OR REPLACE VIEW public.public_social_media_assets/);
 assert.match(actions,/WHEN origin='automated' THEN COALESCE\(original_created_at, created_at\)/);
});
