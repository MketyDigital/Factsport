import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {selectLeagueHomeMatches} from '../lib/media/home-league-matches.mjs';

const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('UTC first paint is independent of the browser local date',()=>{
 const league='Premier League',now=new Date('2026-12-17T00:30:00Z');
 const rows=[{id:'today',league,match_date:'2026-12-17T01:00:00Z',status:'SCHEDULED'},{id:'yesterday',league,match_date:'2026-12-16T23:00:00Z',status:'FT',home_score:1,away_score:0}];
 assert.deepEqual(selectLeagueHomeMatches(rows,league,now,true).rows.map(x=>x.id),['today']);
});
test('homepage starts with match content rather than a hydration-only placeholder',()=>{
 const dashboard=read('app/components/HomeDashboardClient.tsx'),page=read('app/page.tsx');
 assert.match(dashboard,/useState<any>\(\(\) => buildDashboard\(globalMatches, featuredMatches, selectedLeague, new Date\(initialNow\), true\)\)/);
 assert.doesNotMatch(dashboard,/aria-label="Loading match center"/);
 assert.match(page,/const now = new Date\(\);/);
 assert.match(page,/initialNow=\{now\.toISOString\(\)\}/);
 assert.doesNotMatch(page,/selectMatchdayGuide|guideFixtures/);
 assert.match(page,/HomeMatchdayGuide analysis=\{featuredAnalysis\}/);
 const guide=read('app/components/HomeMatchdayGuide.tsx');
 assert.doesNotMatch(guide,/matchday-guide-title|The next 48 hours|fixtures\.map/);
 assert.match(guide,/Featured match analysis/);
 assert.match(page,/selectDailyBriefing\(news, now\)/);
 assert.match(dashboard,/\{installBannerNode\}/);
 assert.match(dashboard,/fetchLiveScoreSnapshotDeduplicated/);
 assert.match(page,/showStandings=\{!selectedLeague\}/);
});
test('homepage insights reuse existing leaderboards and real competition routes',()=>{
 const insights=read('app/components/HomeCompetitionInsights.tsx');
 assert.match(insights,/ServerLeagueLeaders key=\{name\} leagueName=\{name\} compact/);
 assert.match(insights,/showStandings && <div[^>]*><MiniStandings/);
 assert.match(insights,/getPublicMediaCompetition\(n\)/);
 assert.match(insights,/\/tournaments\/'\+encodeURIComponent\(n\)/);
});
