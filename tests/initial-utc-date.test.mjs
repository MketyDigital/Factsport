import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {formatInitialUtcDate} from '../lib/media/initial-utc-date.mjs';
const input='2026-12-19T23:30:00Z';
test('first-paint labels are deterministic UTC strings, including day boundaries',()=>{
 assert.equal(formatInitialUtcDate(input,'weekday'),'Saturday, 19 Dec 2026');
 assert.equal(formatInitialUtcDate(input,'time'),'23:30 UTC');
 assert.equal(formatInitialUtcDate(input,'daytime'),'Sat, 19 Dec, 23:30 UTC');
 assert.equal(formatInitialUtcDate(input,'full'),'19 Dec 2026, 23:30 UTC');
 assert.equal(formatInitialUtcDate(input,'date'),'19 December 2026');
 assert.equal(formatInitialUtcDate(input,'group-year'),'Sat, 19 Dec 2026');
 assert.equal(formatInitialUtcDate('2026-12-20T00:00:00Z','group-short'),'Sun, 20 Dec');
 assert.equal(formatInitialUtcDate(null,'time'),'—');
 assert.equal(formatInitialUtcDate('invalid','weekday','Scheduled Matches'),'Scheduled Matches');
});
test('initial labels do not change across server/browser timezone and locale choices',()=>{
 const module=new URL('../lib/media/initial-utc-date.mjs',import.meta.url).href;
 const script='import {formatInitialUtcDate as f} from '+JSON.stringify(module)+'; console.log(f('+JSON.stringify(input)+',"weekday")+"|"+f('+JSON.stringify(input)+',"time"));';
 const outputs=['UTC','Africa/Lagos','America/Los_Angeles','Pacific/Auckland'].map(TZ=>execFileSync(process.execPath,['--input-type=module','-e',script],{env:{...process.env,TZ,LANG:TZ==='UTC'?'en_GB.UTF-8':'en_US.UTF-8'}}).toString().trim());
 assert.deepEqual(outputs,Array(4).fill('Saturday, 19 Dec 2026|23:30 UTC'));
});
test('first-paint format is shared and viewer localization runs after mount',()=>{
 const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const date=read('app/components/ViewerDateTime.tsx'),tournament=read('app/components/LeagueMatchGroup.tsx'),home=read('app/components/HomeDashboardClient.tsx');
 assert.match(date,/mounted \? new Intl\.DateTimeFormat\(undefined,opts\)\.format\(value\) : formatInitialUtcDate/);
 assert.match(tournament,/viewerReady \? new Date\(m\.match_date\)\.toLocaleDateString/);
 assert.match(tournament,/formatInitialUtcDate\(m\.match_date,'weekday'/);
 assert.match(home,/utc \? formatInitialUtcDate\(m\.match_date/);
 assert.match(tournament,/loading="lazy" decoding="async"/);
 assert.match(tournament,/href=\{`/match/\$\{m\.id\}`\} prefetch=\{false\}/);
});
