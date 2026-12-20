// Disposable React component harness. No live credentials, external providers,
// application deployment, or production data. The Next Link boundary is a plain
// local anchor in this harness; native Vinext production build remains a separate gate.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {build} from 'vite';
import react from '@vitejs/plugin-react';
const root=process.cwd(),dir=path.join(root,'.m441-harness');
const out=process.argv[2],playwright=process.argv[3];
if(!out||!playwright)throw Error('output directory and isolated Playwright module required');
fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(out,{recursive:true});
const write=(name,source)=>fs.writeFileSync(path.join(dir,name),source);
write('Link.tsx',"import React from 'react'; export default function Link({prefetch,...props}:any){return <a {...props}/>;}");
write('fixture.tsx',String.raw`import React from 'react';
import LeagueMatchGroup from '@/app/components/LeagueMatchGroup';
import HomeMatchdayGuide from '@/app/components/HomeMatchdayGuide';
import ViewerDateTime from '@/app/components/ViewerDateTime';
import LeagueLeaders from '@/app/components/LeagueLeaders';
import PlayerMatchPerformancesPanel from '@/app/components/PlayerMatchPerformancesPanel';
const rows=[
 {id:'m1',league:'Premier League',season:'2026',home_team:'Alpha FC',away_team:'Beta FC',home_score:2,away_score:1,status:'FT',match_date:'2026-12-19T23:30:00Z',final_result_provider:'espn',final_result_verified_at:'2026-12-20T01:30:00Z'},
 {id:'m2',league:'Premier League',season:'2026',home_team:'Gamma FC',away_team:'Delta FC',home_score:0,away_score:0,status:'SCHEDULED',match_date:'2099-12-20T00:30:00Z'},
 {id:'m3',league:'Premier League',season:'2026',home_team:'Echo FC',away_team:'Foxtrot FC',home_score:0,away_score:0,status:'SCHEDULED',match_date:'2099-12-20T01:30:00Z'}
];
const snapshot={goals:[{name:'Goal Leader',team:'Alpha FC',value:14,season:'2026',playerId:'espn:1'}],assists:[{name:'Assist Leader',team:'Beta FC',value:9,season:'2026',playerId:'espn:2'}],unavailable:false};
const performances={source:'espn-completed-match' as const,eventId:'123',home:[{playerId:'espn-101',teamId:'espn-1',name:'Home player',number:'10',position:'F',starter:true,stats:{totalGoals:0,goalAssists:2,totalShots:3}}],away:[{playerId:'espn-201',teamId:'espn-2',name:'Away goalkeeper',number:'1',position:'G',starter:true,stats:{saves:0,goalsConceded:2}}]};
export function Fixture(){return <main><HomeMatchdayGuide fixtures={[{...rows[1],match_date:'2026-12-19T23:30:00Z'}]} analysis={[{slug:'disposable-analysis',title:'Disposable match analysis',excerpt:'Test editorial excerpt',published_at:'2026-12-19T10:00:00Z',original_created_at:'2026-12-18T10:00:00Z'}]}/><HomeMatchdayGuide fixtures={[]} analysis={[]}/><section id="dates"><ViewerDateTime date="2026-12-19T23:30:00Z" format="time"/><ViewerDateTime date="2026-12-19T23:30:00Z" format="weekday"/></section><LeagueMatchGroup leagueName="Premier League Matches" matches={rows} editionManagedByPage/><LeagueLeaders leagueName="Premier League" edition="2026" snapshot={snapshot} compact/><PlayerMatchPerformancesPanel performances={performances} homeTeam="Alpha FC" awayTeam="Beta FC"/></main>}
`);
write('server.tsx',"import React from 'react';import {renderToString} from 'react-dom/server';import {Fixture} from './fixture';export const markup=()=>renderToString(<Fixture/>);");
write('client.tsx',"import React from 'react';import {hydrateRoot} from 'react-dom/client';import {Fixture} from './fixture';window.__recoverable=[];hydrateRoot(document.getElementById('root')!,<Fixture/>,{onRecoverableError:(e,info)=>window.__recoverable.push({message:String(e.message),stack:info.componentStack})});");
const config={configFile:false,root,plugins:[react()],resolve:{alias:{'@':root,'next/link':path.join(dir,'Link.tsx')}},logLevel:'warn',define:{'process.env.NODE_ENV':JSON.stringify('production')}};
await build({...config,build:{ssr:path.join(dir,'server.tsx'),outDir:path.join(dir,'ssr'),emptyOutDir:true,rollupOptions:{output:{entryFileNames:'server.mjs'}}}});
await build({...config,build:{outDir:path.join(dir,'client'),emptyOutDir:true,rollupOptions:{input:path.join(dir,'client.tsx'),output:{entryFileNames:'client.js',chunkFileNames:'chunk-[hash].js'}}}});
const {markup}=await import(pathToFileURL(path.join(dir,'ssr','server.mjs')).href);
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body><div id="root">'+markup()+'</div><script type="module" src="/client.js"></script></body></html>';
assert.ok(html.includes('23:30 UTC')&&html.includes('Saturday, 19 Dec 2026')&&html.includes('Goal Leader'),'expected first-paint markup missing');
assert.ok(html.includes('Matchday guide')&&html.includes('Featured match analysis')&&html.includes('/news/disposable-analysis')&&html.includes('/match/m2'),'Guide first paint missing');
assert.ok(html.includes('Player performances')&&html.includes('Home player')&&html.includes('Leading total'),'Player and competition spotlight first paint missing');
const server=http.createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
 const name=req.url?.slice(1)||'';
 if(!/^[\w.-]+\.js$/.test(name)){res.writeHead(404);res.end();return;}
 const file=path.join(dir,'client',name);
 if(!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 res.setHeader('Content-Type','application/javascript');res.end(fs.readFileSync(file));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const {chromium}=await import(pathToFileURL(playwright).href);
const browser=await chromium.launch({headless:true});
const results=[];
fs.writeFileSync(path.join(out,'first-paint.html'),html);
fs.writeFileSync(path.join(out,'bundle-files.json'),JSON.stringify(fs.readdirSync(path.join(dir,'client'))));
assert.ok(fs.existsSync(path.join(dir,'client','client.js')),'Browser entry was not emitted');
try{
 for(const [timezoneId,locale,viewport] of [['Africa/Lagos','en-GB',{width:390,height:844}],['America/Los_Angeles','en-US',{width:1440,height:960}],['Pacific/Auckland','en-NZ',{width:390,height:844}]]){
  const ctx=await browser.newContext({timezoneId,locale,viewport}),page=await ctx.newPage(),errors=[],requests=[];
  const diagnostics={timezoneId,locale,errors,console:[],network:[]};
  const save=()=>fs.writeFileSync(path.join(out,timezoneId.replaceAll('/','-')+'-diagnostics.json'),JSON.stringify(diagnostics,null,2));
  page.on('pageerror',e=>{errors.push(String(e.stack||e.message));save();});
  page.on('console',m=>{if(['error','warning'].includes(m.type())){diagnostics.console.push(m.text().slice(0,1500));save();}});
  page.on('response',r=>{if(r.status()>=400||r.request().resourceType()==='script'){diagnostics.network.push({url:r.url(),status:r.status()});save();}});
  page.on('requestfailed',r=>{diagnostics.network.push({url:r.url(),failure:r.failure()?.errorText});save();});
  save();
  page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/'))requests.push(r.url());});
  try{
  await page.goto('http://127.0.0.1:'+server.address().port+'/',{waitUntil:'load'});
  await page.waitForFunction(()=>Array.isArray(window.__recoverable)&&!document.querySelector('#dates time')?.textContent?.includes('UTC'));
  await page.getByRole('button',{name:'Assists',exact:true}).click();
  await page.getByRole('heading',{name:'Assist Leader',exact:true}).waitFor();
  await page.getByRole('button',{name:'Results',exact:true}).click();
  await page.getByText('1 of 3 fixtures shown for this season.',{exact:true}).waitFor();
  await page.getByRole('button',{name:'All matches',exact:true}).click();
  await page.getByText('3 of 3 fixtures shown for this season.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'Matchday guide',exact:true}).count(),1);
  assert.equal(await page.getByRole('heading',{name:'Featured match analysis',exact:true}).count(),1);
  const guide=page.locator('section[aria-labelledby="matchday-guide-title"]');
  assert.equal(await guide.getByRole('link',{name:'Match centre'}).getAttribute('href'),'/match/m2');
  assert.equal(await page.locator('section[aria-labelledby="featured-analysis-title"] time').getAttribute('datetime'),'2026-12-18T10:00:00.000Z');
  const panel=page.locator('[data-player-performances]');
  assert.equal(await panel.locator('[data-player-performance-row]').count(),1);
  await panel.getByText('Home player',{exact:true}).click();
  assert.equal(await panel.locator('details').getAttribute('open'),'');
  assert.equal(await panel.locator('dl').getByText('Goals',{exact:true}).count(),1);
  await panel.getByRole('button',{name:'Beta FC',exact:true}).click();
  assert.equal(await panel.getByRole('button',{name:'Beta FC',exact:true}).getAttribute('aria-pressed'),'true');
  await panel.getByText('Away goalkeeper',{exact:true}).click();
  assert.equal(await panel.locator('dl').getByText('Saves',{exact:true}).count(),1);
  assert.equal(await panel.locator('dl').getByText('0',{exact:true}).count(),1);
  assert.equal(await panel.locator('dl').getByText('Shots',{exact:true}).count(),0);
  assert.equal(await page.getByText('Leading total',{exact:true}).count(),1);
  const recovered=await page.evaluate(()=>window.__recoverable);
  const localized=await page.locator('#dates time').allTextContents();
  const result={timezoneId,locale,localized,errors,recovered,apiRequests:requests.length,filters:true,statSwitch:true,guideFirstPaint:true,analysisOriginalDate:true,emptySectionsHidden:true,playerTeamSwitch:true,playerDetails:true,explicitZero:true,spotlight:true};
  results.push(result);fs.writeFileSync(path.join(out,'receipt.json'),JSON.stringify({results},null,2));
  assert.deepEqual(errors,[]);assert.deepEqual(recovered,[]);assert.equal(requests.length,0);
  }catch(e){diagnostics.failure=String(e.message);diagnostics.pageState=await page.evaluate(()=>({bootstrapped:Array.isArray(window.__recoverable),recoverable:window.__recoverable||[],dates:[...document.querySelectorAll('#dates time')].map(x=>x.textContent),scripts:[...document.scripts].map(s=>s.src)})).catch(()=>null);save();console.log(JSON.stringify(diagnostics));await page.screenshot({path:path.join(out,timezoneId.replaceAll('/','-')+'-failure.png')}).catch(()=>{});throw e;}
  finally{await ctx.close();}
 }
 console.log(JSON.stringify({ok:true,isolatedComponentHarness:true,results}));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
