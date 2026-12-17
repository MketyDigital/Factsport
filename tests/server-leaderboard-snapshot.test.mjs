import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('server leaderboard reads only the fresh public snapshot and caps each list',()=>{
 const sql=read('lib/adapters/postgres-homepage.ts').split('export async function listCurrentCompetitionLeaderboardSnapshot')[1].split('export async function listCurrentCompetitionDirectory')[0];
 assert.match(sql,/FROM public\.public_competition_player_stats/);
 assert.match(sql,/source_updated_at >= now\(\) - interval '36 hours'/);
 assert.match(sql,/SELECT season FROM eligible GROUP BY season ORDER BY season DESC LIMIT 1/);
 assert.match(sql,/goals > 0 AND season IN \(SELECT season FROM chosen\)/);
 assert.match(sql,/assists > 0 AND season IN \(SELECT season FROM chosen\)/);
 assert.match(sql,/SELECT \* FROM goal_leaders WHERE rank <= 5[\s\S]*SELECT \* FROM assist_leaders WHERE rank <= 5/);
});
test('preloaded snapshot switches locally and does not fall back to browser fetch even when empty',()=>{
 const client=read('app/components/LeagueLeaders.tsx'),server=read('app/components/ServerLeagueLeaders.tsx');
 assert.match(client,/useEffect\(\(\) => \{\s*if \(snapshot\) return;/);
 assert.match(client,/activeList = snapshot \? snapshot\[leadersType\] : fetchedList/);
 assert.match(client,/hasError = snapshot \? snapshot\.unavailable : fetchError/);
 assert.match(server,/listCurrentCompetitionLeaderboardSnapshot\(code,edition\)/);
 assert.match(server,/snapshot=\{snapshot\}/);
 assert.match(read('app/components/HomeCompetitionInsights.tsx'),/<ServerLeagueLeaders /);
 assert.match(read('app/tournaments/[league]/page.tsx'),/<ServerLeagueLeaders /);
 assert.doesNotMatch(server,/fetch\(|createClient/);
});
