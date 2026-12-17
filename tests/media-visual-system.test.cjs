const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

test('visual stat parser preserves unknown sports values instead of fabricating zeros', () => {
  const source = read('app/components/VisualStatCompare.tsx');
  const start = source.indexOf('export function parseVisualStat(');
  const end = source.indexOf('export default function VisualStatCompare(', start);
  assert.ok(start >= 0 && end > start);
  const helper = source.slice(start, end)
    .replace('export function parseVisualStat(value: Value): number | null {', 'function parseVisualStat(value) {');
  const parse = vm.runInNewContext(helper + '\nparseVisualStat', { Number, String }, { timeout: 1000 });
  for (const value of [null, undefined, '', 'unknown', 'N/A', '-1', '—', '50 apples', {}, NaN]) {
    assert.equal(parse(value), null, String(value));
  }
  assert.equal(parse('55%'), 55);
  assert.equal(parse('45.5%'), 45.5);
  assert.equal(parse('0'), 0);
  assert.equal(parse(12), 12);
  assert.match(source, /aria-label=\{hasBoth \?/);
  assert.match(source, /hasBoth && total > 0/);
  assert.match(source, /fs-visual-panel/);
});

test('match Stats tab uses rich comparisons and preserves missing ESPN data', () => {
  const stats = read('app/components/StatsLineupsTabs.tsx');
  assert.match(stats, /VisualStatCompare/);
  assert.match(stats, /homeTeam=\{homeTeam\} awayTeam=\{awayTeam\}/);
  assert.match(stats, /home:stats\?\.home\?\.possession/);
  assert.match(stats, /MATCH_STAT_DEFINITIONS/);
  assert.match(stats, /'Attack','Passing','Defence','Discipline'/);
  assert.match(stats, /Match statistics will appear after kickoff/);
  assert.match(stats, /getSafeShots\(stats\?\.home\)/);
  assert.match(stats, /col-span-full.*MatchTimeline/);
  assert.match(stats, /<PitchLineup/);
  assert.match(stats, /PlayerRatingsWidget/);
  assert.doesNotMatch(stats, /possession \|\| '50%'/);
  assert.doesNotMatch(stats, /function StatRow/);
  assert.match(stats, /\/\^\\d\+\$\//);
});

test('homepage and match listings use light depth, canonical fast source and stale protection', () => {
  const hero = read('app/components/HeroMatchCards.tsx');
  const match = read('app/components/CompactMatchRow.tsx');
  const css = read('app/globals.css');
  assert.match(hero, /fs-visual-card-interactive/);
  assert.match(hero, /fs-visual-card fs-stadium-fixture p-4/);
  assert.match(match, /fs-visual-panel fs-visual-card-interactive/);
  for (const source of [hero, match]) {
    assert.match(source, /data\.stale === true/);
    assert.match(source, /subscribeLiveMatch\(/);
  }
  assert.match(hero, /fetchLiveScoreSnapshotDeduplicated\(\)/);
  assert.match(match, /subscribeLiveMatch\(/);
  assert.match(css, /\.fs-visual-panel/);
  assert.match(css, /\.fs-visual-card/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /@keyframes.*infinite/);
});

test('compact FT badges and dark Goal Rush score separators meet text contrast', () => {
  const compact = read('app/components/CompactMatchRow.tsx');
  const ticker = read('app/components/GoalRushTicker.tsx');
  assert.match(compact, /text-\[8px\] font-black text-slate-600[^\n]*>FT</);
  assert.match(ticker, /text-slate-300 text-\[8px\]/);
  assert.match(ticker, /text-slate-300 font-black text-\[7px\].*FT/);
});

test('standings preserve semantic table while adding rank, point and form visuals', () => {
  const page = read('app/standings/page.tsx');
  assert.match(page, /<table className=/);
  assert.match(page, /fs-standings-rank/);
  assert.match(page, /<caption className="sr-only">/);
  assert.match(page, /<th scope="row"/);
  assert.match(page, /scope="col"/);
  assert.match(page, /\{entry\.position\}<\/span>/);
  assert.match(page, /rounded-lg bg-slate-900.*\{entry\.points\}/);
  assert.match(page, /aria-label=\{result === 'W'/);
  assert.match(page, /hasFormData/);
});

test('standings shares reuse existing 1200x630 OG renderer with controlled league metadata', () => {
  const page = read('app/standings/page.tsx');
  const og = read('app/api/og/route.tsx');
  assert.match(page, /Object\.prototype\.hasOwnProperty\.call\(LEAGUE_MAP, requestedLeague\)/);
  assert.match(page, /type: 'standings', league/);
  assert.match(page, /\/api\/og\?data=/);
  assert.match(page, /openGraph:/);
  assert.match(page, /images: \[\{ url: ogImage, width: 1200, height: 630/);
  assert.match(page, /twitter:[\s\S]*images: \[ogImage\]/);
  assert.match(og, /parsedData\.type === 'standings'/);
  assert.match(og, /THE RACE FOR THE TOP/);
  assert.match(og, /TABLE · POINTS · RECENT FORM/);
  assert.match(og, /\{ width: 1200, height: 630 \}/);
  assert.match(og, /parsedData\.type === 'versus'/);
  assert.match(og, /parsedData\.type === 'pitch'/);
});

test('live match social preview is branded and preserves unknown scores', () => {
  const page = read('app/match/[id]/page.tsx');
  const og = read('app/api/og/route.tsx');
  assert.match(page, /const ogDataObj = motmLeader[\s\S]*?: isLive[\s\S]*?type: 'live'/);
  assert.match(page, /homeScore: hScore[\s\S]*?awayScore: aScore/);
  assert.match(og, /parsedData\.type === 'live'/);
  assert.match(og, /matchArtworkSpec\('live'/);
  const visual=read('lib/media/visual-artwork.mjs');
  assert.match(visual,/verifiedScore\(fact.home_score\)&&verifiedScore\(fact.away_score\)/);
  assert.match(visual,/LIVE MATCH/);
  assert.match(og, /width: 1200, height: 630/);
});

test('finished match MOTM preview requires a unique stored fan-vote leader and discloses poll status', () => {
  const page = read('app/match/[id]/page.tsx');
  const community = read('lib/adapters/postgres-community.ts');
  const og = read('app/api/og/route.tsx');
  assert.match(page, /isFinished && communityBackend === 'postgres'/);
  assert.match(page, /getPostgresPublicMotmShareLeader\(resolvedParams\.id\)\.catch\(\(\) => null\)/);
  assert.match(page, /type: 'motm'/);
  assert.match(community, /rows\[1\] && rows\[1\]\.votes === leader\.votes/);
  assert.match(og, /parsedData\.type === 'motm'/);
  assert.match(og, /FAN VOTE LEADER/);
  assert.match(og, /FAN POLL · NOT AN OFFICIAL AWARD/);
  assert.match(og, /width: 1200, height: 630/);
});

test('news artwork lazy-loads non-lead images and respects reduced motion', () => {
  const artwork = read('app/components/NewsArtwork.tsx');
  const listing = read('app/news/page.tsx');
  const article = read('app/news/[slug]/page.tsx');
  assert.match(artwork, /loading = 'lazy', fetchPriority = 'auto', decoding = 'async'/);
  assert.match(artwork, /loading=\{loading\}/);
  assert.match(artwork, /fetchPriority=\{fetchPriority\}/);
  assert.match(listing, /loading="eager" fetchPriority="high"/);
  assert.match(article, /loading="eager"[\s\S]*?fetchPriority="high"/);
  assert.equal((listing.match(/motion-reduce:transition-none/g) || []).length, 3);
  assert.match(article, /motion-reduce:transition-none/);
});

test('homepage news rotators stop automatic movement and transitions for reduced-motion users', () => {
  const ticker = read('app/components/NewsTicker.tsx');
  const slider = read('app/components/HeadlinesSlider.tsx');
  assert.match(ticker, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(ticker, /tickerNews\.length <= 1 \|\| reducedMotion/);
  assert.match(ticker, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(ticker, /transition: none/);
  assert.match(ticker, /clearTimeout\(transitionTimeoutRef\.current\)/);
  assert.match(ticker, /motion-reduce:animate-none/);
  assert.match(slider, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(slider, /userPaused \?\? reducedMotion/);
  assert.match(slider, /headlines\.length < 2 \|\| paused/);
  assert.match(slider, /Math\.min\(index, Math\.max\(0, headlines\.length - 1\)\)/);
  assert.match(slider, /motion-reduce:transition-none/);
  assert.match(slider, /motion-reduce:transform-none/);
  const highlights = read('app/components/HighlightsSlider.tsx');
  assert.match(highlights, /aria-label="Match highlights"/);
  assert.match(highlights, /opens in a new tab/);
  assert.match(highlights, /motion-safe:group-hover:-translate-y-1/);
  assert.match(highlights, /motion-safe:group-hover:scale-110/);
});

test('Goal Rush can be paused by keyboard and honors reduced-motion preferences', () => {
  const ticker = read('app/components/GoalRushTicker.tsx');
  assert.match(ticker, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(ticker, /data-motion-override=\{/);
  assert.match(ticker, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(ticker, /\.goal-rush-duplicate \{ display: none; \}/);
  assert.match(ticker, /aria-label=\{isPaused \? 'Play Goal Rush scrolling' : 'Pause Goal Rush scrolling'\}/);
  assert.match(ticker, /aria-pressed=\{isPaused\}/);
  assert.match(ticker, /motion-safe:animate-pulse/);
  assert.match(ticker, /aria-hidden=\{isDuplicate\}[\s\S]*?inert=\{isDuplicate\}/);
});

test('public live and media-room indicators animate only when motion is allowed', () => {
  const sources = [
    read('app/components/GoalRushTicker.tsx'),
    read('app/components/LiveScoreLabel.tsx'),
    read('app/components/LiveStandings.tsx'),
    read('app/components/LeagueMatchGroup.tsx'),
    read('app/components/MatchHeaderClient.tsx'),
    read('app/components/MatchRow.tsx'),
    read('app/components/HeroMatchCards.tsx'),
    read('app/components/LiveMediaClient.tsx'),
    read('app/components/FanZoneChat.tsx'),
    read('app/components/FactSportPlayer.tsx'),
    read('app/components/FactSportMediaRoom.tsx'),
    read('app/components/SecureMatchPlayer.tsx'),
    read('app/components/MarkdownRenderer.tsx'),
    read('app/components/LeagueLeaders.tsx'),
    read('app/components/LatestNewsList.tsx'),
    read('app/components/StickyAffiliateBanner.tsx'),
    read('app/components/HomeDashboardClient.tsx'),
    read('app/components/MediaVideoPlayer.tsx'),
    read('app/components/MatchesClientView.tsx'),
    read('app/live/page.tsx'),
    read('app/news/page.tsx'),
    read('app/news/[slug]/page.tsx'),
    read('app/tournaments/[league]/page.tsx'),
  ];
  for (const source of sources) {
    assert.doesNotMatch(source.replaceAll('motion-safe:animate-pulse', ''), /animate-pulse/);
    assert.doesNotMatch(source.replaceAll('motion-safe:animate-spin', ''), /animate-spin/);
    assert.doesNotMatch(source.replaceAll('motion-safe:animate-bounce', ''), /animate-bounce/);
  }
  const player = read('app/components/FactSportPlayer.tsx');
  assert.match(player, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.animate-fs-marquee \{[\s\S]*?animation: none !important;[\s\S]*?white-space: normal;/);
});

test('remaining public Media entrance and ping effects respect reduced motion', () => {
  const sources = [
    read('app/live/page.tsx'),
    read('app/components/FactSportMediaRoom.tsx'),
    read('app/components/FactSportPlayer.tsx'),
    read('app/components/FanZoneChat.tsx'),
    read('app/components/HeadToHeadStats.tsx'),
    read('app/components/LiveStandings.tsx'),
    read('app/components/LeagueMatchGroup.tsx'),
    read('app/components/MOTMVoteWidget.tsx'),
    read('app/components/StickyAffiliateBanner.tsx'),
    read('app/components/Footer.tsx'),
    read('app/components/InstallAppBanner.tsx'),
    read('app/not-found.tsx'),
    read('app/error.tsx'),
  ];
  const motionSafeClasses = [
    'animate-in',
    'animate-ping',
    'animate-bounce',
    'animate-pulse',
    'animate-spin',
  ];
  for (const source of sources) {
    const withoutMotionSafeClasses = motionSafeClasses.reduce(
      (result, className) => result.replaceAll(`motion-safe:${className}`, ''),
      source,
    );
    assert.doesNotMatch(withoutMotionSafeClasses, /\banimate-(?:in|ping|bounce|pulse|spin)\b/);
  }
});

test('match head-to-head and recent form are accessible and keep invalid values unknown', () => {
  const h2h = read('app/components/HeadToHeadStats.tsx');
  const header = read('app/components/MatchHeaderClient.tsx');
  assert.match(h2h, /aria-expanded=\{isExpanded\}/);
  assert.match(h2h, /aria-controls="h2h-recent-meetings-panel"/);
  assert.match(h2h, /focus-visible:ring-2 focus-visible:ring-blue-700/);
  assert.match(h2h, /Number\.isSafeInteger\(value\).*value >= 0/);
  assert.match(h2h, /Date unavailable/);
  assert.match(h2h, /Outcome totals unavailable\./);
  assert.match(h2h, /motion-reduce:transition-none/);
  assert.match(header, /role="img" className="mt-2 flex items-center gap-1 drop-shadow-md" aria-label=\{`\$\{homeTeamName\} recent form:/);
  assert.match(header, /\$\{awayTeamName\} recent form:/);
});

test('newsroom exposes published coverage search and one accessible card system', () => {
  const page = read('app/news/page.tsx');
  assert.match(page, /<form role="search" action="\/search" method="get"/);
  assert.match(page, /name="q" type="search" maxLength=\{100\}/);
  assert.match(page, /<label htmlFor="newsroom-search" className="sr-only">Search published FactSport coverage<\/label>/);
  assert.match(page, /rest\.map\(\(item\) =>/);
  assert.doesNotMatch(page, /firstHalf|secondHalf/);
  assert.match(page, /fs-editorial-card flex flex-col h-full focus-visible:outline-none focus-visible:ring-2/);
  assert.match(page, /item\.body\.slice\(0, 150\)/);
});

test('highlights use one accessible card and never display incomplete scores', () => {
  const page = read('app/highlights/page.tsx');
  assert.match(page, /function PublicHighlightCard/);
  assert.match(page, /safeHighlights\.map\(\(item: PublicHighlight\) => <PublicHighlightCard/);
  assert.doesNotMatch(page, /firstHalf|secondHalf/);
  assert.match(page, /focus-visible:ring-2 focus-visible:ring-red-400/);
  assert.match(page, /Number\.isSafeInteger\(item\.home_score\)[\s\S]*?Number\.isSafeInteger\(item\.away_score\)/);
  assert.match(page, /Date unavailable/);
  assert.match(page, /opens in a new tab/);
  assert.doesNotMatch(page, /safeHighlights\.length > 0 &&\s*\(\s*<div className="col-span/);
});


test('editorial article metadata uses the branded text-only Factsport share renderer', () => {
  const page = read('app/news/[slug]/page.tsx');
  const og = read('app/api/og/route.tsx');
  assert.match(page, /type: 'article'/);
  assert.match(page, /images: \[\{ url: ogImage, width: 1200, height: 630/);
  assert.match(page, /twitter:[\s\S]*images: \[ogImage\]/);
  assert.match(og, /parsedData\.type === 'article'/);
  assert.match(og, /renderFactsportArtwork\(editorialArtworkSpec/);
  assert.match(og, /getPublicEditorialArticle\(publishedSlug\)/);
  assert.doesNotMatch(read('lib/media/render-factsport-artwork.tsx'),/ORIGINAL EDITORIAL ILLUSTRATION/i);
  assert.doesNotMatch(og, /fetch\([^)]*parsedData/);
});

test('2D lineup pitch uses only verified formations and preserves player lists', () => {
  const pitch = read('app/components/PitchLineup.tsx');
  assert.match(pitch, /starting eleven in the source formation/);
  assert.match(pitch, /shadow-\[0_7px_10px/);
  assert.match(pitch, /bench\.map/);
  assert.match(pitch, /starters = roster\.filter\(\(player\) => player\.is_starter === true\)/);
  assert.match(pitch, /formation = parseFormation/);
  assert.match(pitch, /starters\.length === 11 && formation !== null/);
  assert.match(pitch, /Pitch positions are not confirmed/);
  assert.doesNotMatch(pitch, /4-3-3/);
  assert.match(pitch, /role="group"/);
  assert.doesNotMatch(pitch, /cursor-pointer animate-in zoom-in/);
});

test('match scoreboard uses a decorative 2D pitch and reduced-motion-safe stadium lighting', () => {
  const header = read('app/components/MatchHeaderClient.tsx');
  const css = read('app/globals.css');
  assert.match(header, /fs-match-pitch/);
  assert.match(header, /aria-hidden="true"/);
  assert.match(header, /fs-match-score/);
  assert.match(css, /\.fs-match-pitch svg/);
  assert.match(css, /@keyframes fs-stadium-glow/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*?\.fs-match-light \{\s*animation: none/);
});

test('match timeline adds motion-safe 2.5D event cards without changing event data', () => {
  const timeline = read('app/components/MatchTimeline.tsx');
  const espn = read('app/lib/espn.ts');
  const css = read('app/globals.css');
  assert.match(timeline, /fs-match-timeline-rail/);
  assert.match(timeline, /fs-match-timeline-entry/);
  assert.match(timeline, /fs-match-timeline-card/);
  assert.match(timeline, /safeEvents\.map/);
  assert.match(timeline, /role="list" aria-labelledby="match-timeline-heading"/);
  assert.match(timeline, /Number\.isSafeInteger\(value\).*value >= 0/);
  assert.match(timeline, /Minute unavailable/);
  const canonical=read('lib/live/legacy-espn-summary.mjs');
  assert.match(espn,/normalizeLegacyEspnSummary\(data,gameId\)/);
  assert.match(canonical,/const time = [^\n]*Number\.isSafeInteger\(c\.time\?\.displayValue\)[^\n]*:null/);
  assert.doesNotMatch(canonical, /const time = c\.time\?\.displayValue \|\| "0'/);
  assert.match(css, /\.fs-match-timeline-entry:hover \.fs-match-timeline-card/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*?\.fs-match-timeline-entry \{ animation: none/);
});

test('live match clock retains sufficient contrast on its red badge',()=>{
 const header=read('app/components/MatchHeaderClient.tsx');
 assert.match(header,/className="text-white tabular-nums" aria-label=\{\x27Match clock \x27\+liveClock\}/);
 assert.doesNotMatch(header,/<span className="text-red-100">\{liveData.displayClock\}/);
});
