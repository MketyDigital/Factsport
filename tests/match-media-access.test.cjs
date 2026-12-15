const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const page = read('app/match/[id]/page.tsx');
const aboutPage = read('app/about/page.tsx');
const player = read('app/components/SecureMatchPlayer.tsx');
const playback = read('app/api/match/[id]/playback/route.ts');
const analysis = read('app/api/match/[id]/analysis/route.ts');
const proCard = read('app/components/ProBettingSlipLock.tsx');
const mobileHub = read('app/components/MatchMobileHub.tsx');
const fanChat = read('app/components/FanZoneChat.tsx');
const matchHeader = read('app/components/MatchHeaderClient.tsx');
const statTabs = read('app/components/StatsLineupsTabs.tsx');
const matchesView = read('app/components/MatchesClientView.tsx');
const liveMedia = read('app/components/LiveMediaClient.tsx');
const livePage = read('app/live/page.tsx');
const tournamentPage = read('app/tournaments/[league]/page.tsx');
const liveStandings = read('app/components/LiveStandings.tsx');
const leagueMatches = read('app/components/LeagueMatchGroup.tsx');
const markdownRenderer = read('app/components/MarkdownRenderer.tsx');
const liveMatchRoute = read('app/api/media/live/matches/[id]/route.ts');
const matchDataRoute = read('app/api/match-data/route.ts');
const matchPhase = read('lib/media/match-phase.ts');
const matchService = read('app/lib/matchService.ts');
const liveProvider = read('app/providers/MatchLiveProvider.tsx');
const liveRoute = read('app/api/media/live/matches/[id]/route.ts');

test('match center scoreboard scales responsively and preserves unknown scores', () => {
  assert.match(matchHeader, /const homeScore = liveData\?\.home_score \?\? dbData\?\.home_score \?\? null/);
  assert.match(matchHeader, /const awayScore = liveData\?\.away_score \?\? dbData\?\.away_score \?\? null/);
  assert.match(matchHeader, /\{homeScore \?\? '–'\}/);
  assert.match(matchHeader, /\{awayScore \?\? '–'\}/);
  assert.doesNotMatch(matchHeader, /home_score \?\? 0|away_score \?\? 0/);
  assert.match(matchHeader, /md:text-6xl/);
  assert.match(matchHeader, /focus-visible:ring-2/);
  assert.match(matchHeader, /aria-live="polite"/);
});

test('match detail tabs expose accessible selection and keyboard navigation', () => {
  assert.match(mobileHub, /role="tablist" aria-label="Match details"/);
  assert.match(mobileHub, /role="tab"/);
  assert.match(mobileHub, /aria-selected=\{selected\}/);
  assert.match(mobileHub, /aria-controls=\{panelId\(tab\)\}/);
  assert.match(mobileHub, /id=\{panelId\(tab\)\}[\s\S]*role="tabpanel"[\s\S]*aria-labelledby=\{tabId\(tab\)\}[\s\S]*hidden=\{!selected\}/);
  assert.equal((mobileHub.match(/availableTabs\.map\(\(tab\) => \{/g) || []).length, 2);
  assert.match(mobileHub, /event\.key === 'ArrowRight'/);
  assert.match(mobileHub, /event\.key === 'ArrowLeft'/);
  assert.match(mobileHub, /event\.key === 'Home'/);
  assert.match(mobileHub, /event\.key === 'End'/);
  assert.match(mobileHub, /focusedTabRef\.current === activeTab && document\.hasFocus\(\) && document\.activeElement === document\.body/);
  assert.match(mobileHub, /document\.getElementById\(`\$\{tablistId\}-stats-tab`\)\?\.focus\(\)/);
  assert.match(mobileHub, /if \(!isUniversallyFinished\) availableTabs\.push\('table'\)/);
  assert.match(mobileHub, /isFinishedMatchStatus\(currentStatus\)/);
  assert.doesNotMatch(mobileHub, /minutesToKick|matchDateMs/);
});

test('match lifecycle only closes live features for explicit terminal provider statuses', () => {
  assert.match(matchPhase, /export function isLiveMatchStatus\(/);
  assert.match(matchPhase, /'PAUSED', 'SUSPENDED'/);
  assert.match(matchHeader, /isLiveMatchStatus\(currentStatus\)/);
  assert.match(matchHeader, /isHalfTimeMatchStatus\(currentStatus\)/);
  assert.match(matchHeader, /const isPaused = isPausedMatchStatus\(currentStatus\)/);
  assert.match(matchHeader, /isCalmLiveStatus \? 'border-amber-300\/30 bg-amber-700'/);
  assert.doesNotMatch(matchHeader, /'HALF-TIME', 'PAUSED'/);
  assert.match(matchHeader, /liveData\?\.status \|\| dbData\?\.status/);
  assert.match(matchPhase, /export function isFinishedMatchStatus\(/);
  assert.match(matchPhase, /export function isHalfTimeMatchStatus\(/);
  assert.match(matchPhase, /'FT'.*'FINISHED'.*'POST'.*'ENDED'/);
  assert.match(matchPhase, /FINISHED_STATUSES\.has\(status\.trim\(\)\.toUpperCase\(\)\)/);
  assert.match(fanChat, /const isUniversallyFinished = isFinished;/);
  assert.doesNotMatch(fanChat, /minutesToKick|matchDateMs/);
});

test('Media homepage and match lists share the canonical match-status classifier', () => {
  const mediaViews = [
    read('app/page.tsx'),
    read('app/components/HomeDashboardClient.tsx'),
    read('app/components/CompactMatchRow.tsx'),
    read('app/components/GoalRushTicker.tsx'),
    read('app/components/HeroMatchCards.tsx'),
    read('app/components/LiveScoreLabel.tsx'),
    liveMedia,
    livePage,
    tournamentPage,
    liveStandings,
    leagueMatches,
    fanChat,
    markdownRenderer,
    liveMatchRoute,
    matchDataRoute,
    matchesView,
  ];
  for (const source of mediaViews) {
    assert.match(source, /from '@\/lib\/media\/match-phase'/);
    assert.doesNotMatch(source, /const (?:LIVE|FINISHED)_STATUSES = \[/);
  }
  assert.match(mediaViews[4], /isScheduledMatchStatus\(match\.status\)/);
  assert.match(liveMedia, /isLiveMatchStatus\(m\.status\)/);
  assert.match(liveMedia, /isFinishedMatchStatus\(m\.status\)/);
  assert.match(liveMedia, /const isScheduled = isScheduledMatchStatus\(match\.status\)/);
  assert.match(liveMedia, /STATUS UNCONFIRMED/);
  for (const source of [livePage, tournamentPage, liveStandings, leagueMatches, fanChat, markdownRenderer, liveMatchRoute, matchDataRoute]) {
    assert.match(source, /from '@\/lib\/media\/match-phase'/);
    assert.doesNotMatch(source, /\['LIVE', '1H', '2H', 'HT'/);
  }
  assert.match(liveMatchRoute, /if \(isLiveMatchStatus\(status\)\) return 3/);
  assert.match(matchDataRoute, /const isLive = isLiveMatchStatus\(match\.status\)/);
});

test('paused and suspended live states stay distinct from halftime in Media labels', () => {
  const hero = read('app/components/HeroMatchCards.tsx');
  const ticker = read('app/components/GoalRushTicker.tsx');
  const liveScore = read('app/components/LiveScoreLabel.tsx');
  assert.match(matchPhase, /'PAUSED', 'SUSPENDED'/);
  assert.match(matchPhase, /export function isPausedMatchStatus\(/);
  assert.match(matchHeader, /isHalfTimeMatchStatus\(currentStatus\)/);
  assert.match(matchHeader, /isPausedMatchStatus\(currentStatus\)/);
  assert.match(hero, /isPaused \? currentStatus/);
  assert.match(hero, /isCalmLiveStatus \? \(/);
  assert.match(ticker, /isPaused \? currentStatus/);
  assert.match(ticker, /isCalmLiveStatus \? 'text-amber-400'/);
  assert.match(liveScore, /const isPaused = isPausedMatchStatus\(cleanStatus\)/);
  assert.match(liveScore, /const statusStyle = isHT \|\| isPaused/);
  assert.match(liveScore, /text-amber-700 bg-amber-50 border border-amber-200/);
  assert.doesNotMatch(liveMedia, /const isLive(?:Now)? = \[/);
  assert.doesNotMatch(liveScore, /data\.(?:home|away) \?\? 0/);
  assert.match(liveScore, /data\.home \?\? '–'/);
  assert.match(liveScore, /data\.away \?\? '–'/);
  assert.match(leagueMatches, /isPausedMatchStatus\(m\.status\)/);
  assert.match(markdownRenderer, /isPausedMatchStatus\(match\.status\)/);
});

test('match-data adapter preserves unknown scores instead of fabricating 0-0', () => {
  assert.match(matchService, /score: dbData\.home_score \?\? null/);
  assert.match(matchService, /score: dbData\.away_score \?\? null/);
  assert.doesNotMatch(matchService, /score: dbData\.(?:home|away)_score \?\? 0/);
});

test('unlinked Football-data match pages poll PostgreSQL slowly while linked matches use shared ESPN rooms', () => {
  assert.match(page, /source: dbData\.source/);
  assert.match(read('lib/adapters/postgres-matches.ts'), /m\.predictor, m\.source, m\.source_updated_at/);
  assert.match(page, /MatchLiveProvider matchId=\{dbData\.id\} espnId=\{dbData\.espn_id\} source=\{dbData\.source\}/);
  assert.match(liveProvider, /const isUnlinkedFootballData = !espnId && source === 'football-data'/);
  assert.match(liveProvider, /const acceptedDatabaseFallback = data\?\.source === 'postgres_snapshot'/);
  assert.match(liveProvider, /pollInterval = 300000/);
  assert.match(liveProvider, /pollInterval = finalResultVerified \|\| finalResultCheckWindowComplete \? null : \(isFinished \? 300000 : isLive \? 30000 : 60000\)/);
  assert.match(liveProvider, /subscribeLiveMatch\(matchId, espnId/);
  assert.match(matchHeader, /Delayed updates/);
  assert.doesNotMatch(matchHeader, /Football-data · delayed updates/);
});

test('matches browser subscribes only visible live fixtures to shared ESPN rooms', () => {
  assert.match(matchesView, /matchesInView = \(activeTab === 'fixtures' \? teamFixtures : teamResults\)\.slice\(0, visibleCount\)/);
  assert.match(matchesView, /matchesInView = \(activeTab === 'fixtures' \? fixtures : results\)\.slice\(0, visibleCount\)/);
  assert.match(matchesView, /getLocalYMD\(m\.match_date\) === selectedDate && !collapsedLeagues\[m\.league\]/);
  assert.match(matchesView, /const activeMatches = matchesInView\.filter\(m =>/);
  assert.match(matchesView, /subscribeLiveMatch\(match\.id, match\.espn_id/);
  assert.match(matchesView, /fetchLiveScoreSnapshotDeduplicated\(\)/);
  assert.match(matchesView, /setInterval\(\(\) => void refreshStatuses\(\), 60_000\)/);
  assert.doesNotMatch(matchesView, /useSmartInterval|fetchLiveMatchDeduplicated/);
  assert.equal((matchesView.match(/<CompactMatchRow[^>]*disablePolling=\{true\}/g) || []).length, 3);
  assert.doesNotMatch(matchesView, /<CompactMatchRow[^>]*disablePolling=\{false\}/);
});

test('production live route briefly caches canonical PostgreSQL projections at Cloudflare edge', () => {
  assert.ok(liveRoute.indexOf('await cacheStore.match(projectionKey)') < liveRoute.indexOf('await getPostgresMatchById(params.id)'));
  assert.match(liveRoute, /const ttl = linkedToEspn \? 3 : 60/);
  assert.match(liveRoute, /if \(match && cacheStore\)/);
  assert.match(liveRoute, /const isStaging = env\.FACTSPORT_ENVIRONMENT === 'staging'/);
  assert.match(liveRoute, /!isStaging[\s\S]*caches\?\.default/);
  assert.doesNotMatch(liveRoute.slice(liveRoute.indexOf('const projection ='), liveRoute.indexOf('await cacheStore.put')), /predictor|provider_widget_id|chat_pin/);
});

test('match stats and lineup tabs expose roving focus, labelled panels and reduced motion', () => {
  assert.match(statTabs, /role="tablist" aria-label="Match statistics and lineups"/);
  assert.match(statTabs, /role="tab" aria-selected=\{activeTab === 'stats'\}/);
  assert.match(statTabs, /role="tab" aria-selected=\{activeTab === 'lineups'\}/);
  assert.match(statTabs, /aria-controls=\{panelId\('stats'\)\}/);
  assert.match(statTabs, /aria-controls=\{panelId\('lineups'\)\}/);
  assert.match(statTabs, /id=\{panelId\('stats'\)\} role="tabpanel" aria-labelledby=\{tabId\('stats'\)\} hidden=\{activeTab !== 'stats'\}/);
  assert.match(statTabs, /id=\{panelId\('lineups'\)\} role="tabpanel" aria-labelledby=\{tabId\('lineups'\)\} hidden=\{activeTab !== 'lineups'\}/);
  assert.match(statTabs, /\['ArrowRight', 'ArrowLeft', 'Home', 'End'\]\.includes\(event\.key\)/);
  assert.match(statTabs, /event\.key === 'ArrowRight' \? \(tab === 'stats' \? 'lineups' : 'stats'\)/);
  assert.match(statTabs, /: \(tab === 'stats' \? 'lineups' : 'stats'\);/);
  assert.match(statTabs, /motion-safe:animate-in/);
  assert.doesNotMatch(statTabs, /className="animate-in/);
});

test('fixture and result switches are accessible tabs with keyboard navigation', () => {
  const tablists = [...matchesView.matchAll(/<div role="tablist" aria-label=\{`\$\{(?:selectedLeague|teamFilter)\} matches`\}[\s\S]*?<\/div>/g)].map(([source]) => source);
  assert.equal(tablists.length, 2);
  assert.ok(tablists.every(tablist => !tablist.includes('<Link')), 'tablists contain only tab controls');
  assert.match(matchesView, /aria-label=\{`View \$\{selectedLeague\} standings table`\}/);
  assert.equal((matchesView.match(/role="tab" aria-selected=\{activeTab === '(?:fixtures|results)'\}/g) || []).length, 4);
  assert.equal((matchesView.match(/id="fixtures-panel" role="tabpanel" aria-labelledby="fixtures-tab" hidden=\{activeTab !== 'fixtures'\}/g) || []).length, 2);
  assert.equal((matchesView.match(/id="results-panel" role="tabpanel" aria-labelledby="results-tab" hidden=\{activeTab !== 'results'\}/g) || []).length, 2);
  assert.match(matchesView, /event\.key === 'Home'/);
  assert.match(matchesView, /event\.key === 'End'/);
  assert.match(matchesView, /event\.key === 'ArrowRight' \|\| event\.key === 'ArrowDown'/);
  assert.match(matchesView, /event\.key === 'ArrowLeft' \|\| event\.key === 'ArrowUp'/);
});

test('match page does not serialize raw stream or VIP analysis data into client props', () => {
  assert.match(page, /const clientMatchData = \{/);
  assert.match(page, /MatchHeaderClient dbData=\{clientMatchData\}/);
  assert.match(page, /MatchMobileHub matchId=\{dbData\.id\} espnId=\{dbData\.espn_id\} dbData=\{clientMatchData\}/);
  assert.doesNotMatch(page, /mediaUrl=\{activeVideoUrl\}|mediaUrl=\{activeAudioUrl\}/);
  assert.doesNotMatch(page, /pro_analysis|campaign_id/);
  assert.match(page, /mediaUnlocked = !isStaleScheduled && \(isFinished \|\| isLive/);
  assert.match(page, /isLiveMatchStatus\(status\)/);
  assert.doesNotMatch(page, /const LIVE_STATUSES = \[/);
  assert.doesNotMatch(page, /!SCHEDULED_STATUSES\.includes/);
  assert.match(page, /trimmed\.toLowerCase\(\) === 'streamio'/);
  assert.match(page, /new URL\(trimmed, 'https:\/\/factsport\.invalid'\)/);
  assert.match(page, /announcement_text, announcement_link, announcement_enabled/);
});

test('playback endpoint withholds media URLs until the server-side 15-minute unlock', () => {
  assert.match(playback, /getPostgresMatchPlaybackById\(id\)/);
  assert.match(playback, /FACTSPORT_MATCH_DETAIL_BACKEND/);
  assert.doesNotMatch(playback, /supabase|createClient|\.from\(/i);
  assert.match(playback, /Date\.now\(\) < unlockAt/);
  assert.match(playback, /const isLive = LIVE\.has\(status\)/);
  assert.match(playback, /isStaleScheduledMatch\(status, match\.match_date\)/);
  assert.match(playback, /if \(isStaleScheduledMatch\(status, match\.match_date\)\)/);
  assert.doesNotMatch(playback, /!SCHEDULED\.has\(status\) && !isFinished/);
  assert.match(playback, /UNAVAILABLE\.has\(status\)/);
  assert.match(playback, /trimmed\.startsWith\('\/'\)/);
  assert.match(playback, /String\.fromCharCode\(92\)/);
  assert.match(playback, /const isLive = LIVE\.has\(status\)/);
  assert.doesNotMatch(playback, /!SCHEDULED\.has\(status\) && !isFinished/);
  assert.match(playback, /UNAVAILABLE\.has\(status\)/);
  assert.match(playback, /trimmed\.startsWith\('\/'\)/);
  const lockedBranch = playback.slice(playback.indexOf("status: 'locked'"), playback.indexOf('const videoSource'));
  assert.doesNotMatch(lockedBranch, /mediaUrl\s*:|videoUrl\s*:|audioUrl\s*:/);
  assert.match(playback, /safePlaybackUrl/);
  assert.match(playback, /audioUrl: videoUrl \? audioUrl : null/);
  assert.match(player, /audioUrl=\{playback\.audioUrl\}/);
  assert.match(playback, /\['https:', 'http:'\]/);
  assert.match(player, /\/api\/match\/.*\/playback/);
  assert.match(player, /state === 'ready' && playback\?\.mediaUrl/);
});

test('VIP analysis is only returned after server-side session and profile verification', () => {
  assert.match(analysis, /supabase\.auth\.getUser\(\)/);
  assert.match(analysis, /from\('profiles'\)/);
  assert.match(analysis, /select\('is_vip'\)/);
  assert.match(analysis, /if \(profile\?\.is_vip === true\)/);
  assert.match(proCard, /\/api\/match\/.*\/analysis/);
  assert.doesNotMatch(proCard, /createClient/);
  assert.doesNotMatch(mobileHub, /dbData\.pro_analysis/);
});


test('About page includes the required visible football-data attribution', () => {
  assert.match(aboutPage, /Football data is also provided by the Football-Data\.org API/);
});


test('live broadcast empty-state date uses accessible emphasis contrast', () => {
  assert.match(liveMedia, /Come back on <span className="text-red-400">\{nextDateText\}<\/span> for the next broadcast\./);
  assert.doesNotMatch(liveMedia, /Come back on <span className="text-red-500">/);
});

test('live match detail watchdog remains dormant while room frames are fresh',()=>{
 const source=fs.readFileSync('app/providers/MatchLiveProvider.tsx','utf8');
 assert.match(source,/Date\.now\(\)-lastFreshRoomAt\.current<65_000/);
 assert.match(source,/isLive \? 30000 : 60000/);
});
