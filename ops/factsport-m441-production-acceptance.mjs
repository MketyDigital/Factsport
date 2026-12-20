import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const [out,reference,playerReference]=process.argv.slice(2),base='https://factsport.com';
fs.mkdirSync(out,{recursive:true});
const expected=Object.fromEntries(['goals','assists'].map(s=>[s,JSON.parse(fs.readFileSync(reference+'/PL-'+s+'.json','utf8'))]));
for(const stat of ['goals','assists'])assert.ok(expected[stat].length>0&&expected[stat].length<=5);
assert.ok(expected.goals.every(r=>r.season===expected.assists[0].season));
const edition=expected.goals[0].season;
const verifiedPlayers=JSON.parse(fs.readFileSync(playerReference+'/receipt.json','utf8'));
assert.equal(verifiedPlayers.readOnly,true);
assert.equal(verifiedPlayers.references.length,2);
const browser=await chromium.launch({headless:true});
const results=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function navigate(page,path){
 for(let i=0;i<3;i++){
  let response;
  try{response=await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:60000});}catch(e){if(i===2||e.name!=='TimeoutError')throw e;await wait(10000);continue;}
  if(response?.status()===200)return response;
  if(![429,502,503,504].includes(response?.status())||i===2)throw Error('Public page HTTP '+response?.status());
  const retry=response.headers()['retry-after'];
  const delay=retry?(/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()):10000*(i+1);
  if(Number.isFinite(delay)&&delay>60000)throw Error('Public edge requires a longer retry interval');
  await wait(Math.max(10000,Number.isFinite(delay)?delay:10000));
 }
 throw Error('Navigation not confirmed');
}
async function widgetCheck(page,scope,requests){
 const goals=scope.getByRole('button',{name:'Goals',exact:true}),assists=scope.getByRole('button',{name:'Assists',exact:true});
 await scope.getByText('Edition '+edition,{exact:true}).waitFor({state:'visible',timeout:30000});
 const read=async()=>({names:await scope.locator('h4').allTextContents(),values:await scope.locator('div.bg-blue-50 span').allTextContents()});
 const matches=async stat=>{
  const r=await read(),label=stat==='goals'?'G':'A';
  return JSON.stringify(r.names)===JSON.stringify(expected[stat].map(x=>x.name))&&JSON.stringify(r.values)===JSON.stringify(expected[stat].flatMap(x=>[String(x.value),label]));
 };
 assert.equal(await goals.getAttribute('aria-pressed'),'true');
 assert.ok(await matches('goals'),'Rendered goals differ from verified current snapshot');
 const before=requests.length;
 await assists.scrollIntoViewIfNeeded();
 // First paint is server-rendered; allow the hydration event handlers to attach.
 for(let i=0;i<3;i++){
  if((await assists.getAttribute('aria-pressed'))==='true')break;
  await assists.click();
  await page.waitForTimeout(1500);
 }
 assert.equal(await assists.getAttribute('aria-pressed'),'true','Assists selection did not activate');
 assert.ok(await matches('assists'),'Rendered assists differ from verified current snapshot');
 await goals.click();
 await page.waitForTimeout(500);
 assert.equal(await goals.getAttribute('aria-pressed'),'true');
 assert.ok(await matches('goals'),'Goals selection failed after switching back');
 assert.equal(requests.length,before,'Switching statistics unexpectedly made an API request');
 return {goalRows:expected.goals.length,assistRows:expected.assists.length,networkFreeSwitch:true};
}

async function guideCheck(page,html,league){
 const guide=page.locator('section[aria-labelledby="matchday-guide-title"]');
 const analysis=page.locator('section[aria-labelledby="featured-analysis-title"]');
 const result={guideCards:0,analysisCards:0,guidePresent:false,analysisPresent:false};
 if(await guide.count()){
  assert.equal(await guide.count(),1);
  assert.ok(html.includes('id="matchday-guide-title"'),'Guide missing from server first paint');
  const cards=await guide.locator('article').evaluateAll(items=>items.map(card=>({href:card.querySelector('a[href^="/match/"]')?.getAttribute('href'),date:card.querySelector('time')?.getAttribute('datetime'),league:card.querySelector('a[href^="/tournaments/"]')?.textContent||card.querySelector('p')?.textContent,title:card.querySelector('h3')?.textContent})));
  assert.ok(cards.length>=1&&cards.length<=4);
  assert.equal(new Set(cards.map(x=>x.href)).size,cards.length);
  const now=Date.now();
  assert.ok(cards.every(x=>x.href&&/^\/match\/[^/?#]+$/.test(x.href)&&x.title&&Number.isFinite(Date.parse(x.date))&&Date.parse(x.date)>=now-180000&&Date.parse(x.date)<=now+48*3600000+180000));
  if(league)assert.ok(cards.every(x=>x.league?.trim()===league));
  result.guideCards=cards.length;result.guidePresent=true;
 }
 if(await analysis.count()){
  assert.equal(await analysis.count(),1);assert.equal(league,undefined);
  assert.ok(html.includes('id="featured-analysis-title"'),'Analysis missing from server first paint');
  const cards=await analysis.locator('a[href^="/news/"]').evaluateAll(items=>items.map(a=>({href:a.getAttribute('href'),title:a.querySelector('h3')?.textContent,date:a.querySelector('time')?.getAttribute('datetime')})));
  assert.ok(cards.length>=1&&cards.length<=3&&cards.every(x=>x.title&&Number.isFinite(Date.parse(x.date))));
  assert.equal(new Set(cards.map(x=>x.href)).size,cards.length);
  const briefingLinks=await page.locator('section[aria-labelledby="daily-briefing-title"] a[href^="/news/"]').evaluateAll(items=>items.map(a=>a.getAttribute('href')));
  assert.ok(cards.every(x=>!briefingLinks.includes(x.href)));
  result.analysisCards=cards.length;result.analysisPresent=true;
 }
 return result;
}
async function playerCheck(page,reference){
 const response=await navigate(page,'/match/'+reference.id+'?release='+encodeURIComponent(process.env.GITHUB_RUN_ID||'acceptance'));
 const html=await response.text();
 assert.ok(html.includes('data-player-performances'),'Verified player panel missing from server first paint');
 const panel=page.locator('[data-player-performances]');
 await panel.waitFor({state:'visible',timeout:30000});
 assert.equal(await panel.count(),1);
 assert.ok(await panel.getByText('Completed match statistics · ESPN · Separate from fan ratings',{exact:true}).isVisible());
 const result={matchId:reference.id,league:reference.league,homeRows:0,awayRows:0,verifiedDetails:true};
 for(const side of ['home','away']){
  const button=panel.getByRole('button',{name:side==='home'?reference.homeTeam:reference.awayTeam,exact:true});
  for(let i=0;i<3;i++){if(await button.getAttribute('aria-pressed')==='true')break;await button.click();await page.waitForTimeout(1000);}
  assert.equal(await button.getAttribute('aria-pressed'),'true');
  const expectedRows=reference.performances[side],rows=panel.locator('[data-player-performance-row]');
  assert.equal(await rows.count(),expectedRows.length);
  for(let i=0;i<expectedRows.length;i++){
   const p=expectedRows[i],row=rows.nth(i);
   assert.equal(await row.locator('summary > span').first().locator('span').first().textContent(),p.name);
   for(const [j,key,label] of [[1,'totalGoals','Goals'],[2,'goalAssists','Assists'],[3,'totalShots','Shots']]){
    assert.equal(await row.locator('summary > span').nth(j).textContent(),label+': '+String(p.stats[key]??'—'));
   }
  }
  const first=rows.first(),p=expectedRows[0];
  if(await first.getAttribute('open')===null)await first.locator('summary').click();
  assert.equal(await first.getAttribute('open'),'');
  const details=await first.locator('dl > div').evaluateAll(items=>items.map(x=>[x.querySelector('dt')?.textContent,x.querySelector('dd')?.textContent]));
  assert.deepEqual(details,verifiedPlayers.fields.filter(f=>Object.hasOwn(p.stats,f.key)).map(f=>[f.label,String(p.stats[f.key])]));
  result[side+'Rows']=expectedRows.length;
 }
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2),false,'Match page horizontal overflow');
 return result;
}
try{
 for(const device of [{name:'desktop',width:1440,height:960},{name:'mobile',width:390,height:844}]){
  const context=await browser.newContext({viewport:{width:device.width,height:device.height},isMobile:device.name==='mobile',hasTouch:device.name==='mobile',deviceScaleFactor:1,locale:'en-GB',timezoneId:'Africa/Lagos',reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[],requests=[];
  let stage='homepage';
  page.on('pageerror',e=>errors.push({stage,message:String(e.message).slice(0,500)}));
  page.on('request',r=>{const u=new URL(r.url());if(u.origin===base&&u.pathname==='/api/standings/leaders')requests.push(u.searchParams.get('stat'));});
  const item={device:device.name};
  try{
   const response=await navigate(page,'/?release='+encodeURIComponent(process.env.GITHUB_RUN_ID||'acceptance'));
   const html=await response.text();
   assert.ok(html.includes('id="home-competition-insights"'),'New insights missing from server HTML');
   assert.ok(html.includes('Match center leagues'),'Match center missing from first paint');
   assert.ok(/<h4[^>]*>[^<]+<\/h4>/.test(html),'Player names missing from first paint');
   const section=page.locator('section[aria-labelledby="home-competition-insights"]');
   await section.waitFor({state:'visible',timeout:30000});
   Object.assign(item,await widgetCheck(page,section,requests));
   assert.equal(requests.length,0,'Homepage unexpectedly requested client leaderboard data');
   item.serverFirstPaint=true;
   const leadLabel=expected.goals.slice(1).some(x=>x.value===expected.goals[0].value)?'Joint-leading total':'Leading total';
   assert.equal(await section.getByText(leadLabel,{exact:true}).count(),1,'Verified player spotlight missing');
   item.playerSpotlight=true;
   const table=section.locator('section[aria-label="Premier League standings snapshot"]');
   const spotlight=table.locator('[aria-label="Table spotlight"]');
   item.tableSpotlight=await spotlight.count()===1;
   if(item.tableSpotlight){
    const pts=await table.locator('tbody tr').evaluateAll(rows=>rows.slice(0,2).map(r=>Number(r.lastElementChild?.textContent)));
    assert.ok(pts.length===2&&pts.every(Number.isSafeInteger)&&pts[0]>=pts[1]);
    assert.equal(await spotlight.locator('p.tabular-nums').textContent(),String(pts[0]));
    const gap=pts[0]-pts[1];
    assert.ok(await spotlight.getByText(gap===0?'Level on points with second place':gap+' '+(gap===1?'point':'points')+' ahead of second place',{exact:true}).isVisible());
   }
   item.competitionLinks=await section.locator('a[href^="/tournaments/"]').count();
   assert.ok(item.competitionLinks>=6);
   item.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
   assert.equal(item.overflow,false);
   const briefing=page.locator('section[aria-labelledby="daily-briefing-title"]');
   item.briefingLinks=await briefing.locator('a[href^="/news/"]').count();
   if(await briefing.count()){
    const hrefs=await briefing.locator('a[href^="/news/"]').evaluateAll(links=>links.map(x=>x.getAttribute('href')));
    assert.ok(hrefs.length>=1&&hrefs.length<=2&&hrefs.every(x=>/^\/news\/(morning-football-preview|evening-football-roundup)-\d{4}-\d{2}-\d{2}$/.test(x)));
   }
   item.guide=await guideCheck(page,html);
   await page.screenshot({path:out+'/'+device.name+'-homepage.png',fullPage:true,animations:'disabled',timeout:30000});
   item.leagueChecks=[];
   // Preserve full five-league coverage while pacing navigations.
   for(const league of ['Premier League','La Liga','Bundesliga','Serie A','Champions League']){
    await wait(1500);
    stage=league;
    const leagueResponse=await navigate(page,'/?league='+encodeURIComponent(league));
    const leagueGuide=await guideCheck(page,await leagueResponse.text(),league);
    const tabs=page.getByRole('tablist',{name:league+' match center'});
    await tabs.waitFor({state:'visible',timeout:30000});
    const matches=tabs.getByRole('tab',{name:'Matches',exact:true}),standings=tabs.getByRole('tab',{name:'Standings',exact:true});
    const panel=page.locator('[id="'+await matches.getAttribute('aria-controls')+'"]');
    const matchLinks=await panel.locator('a[href^="/match/"]').count();
    assert.ok(matchLinks>0||await panel.getByText(/No fixtures available right now/i).isVisible());
    for(let i=0;i<3;i++){if(await standings.getAttribute('aria-selected')==='true')break;await standings.click();await page.waitForTimeout(1000);}
    assert.equal(await standings.getAttribute('aria-selected'),'true');
    await page.locator('[id="'+await standings.getAttribute('aria-controls')+'"]').waitFor({state:'visible',timeout:15000});
    if(device.name==='desktop'){await standings.focus();await page.keyboard.press('Home');assert.equal(await matches.getAttribute('aria-selected'),'true');}
    else{await matches.click();await panel.waitFor({state:'visible',timeout:15000});}
    item.leagueChecks.push({league,matchLinks,standings:true,guide:leagueGuide});
    if(league==='Premier League')await page.screenshot({path:out+'/'+device.name+'-league.png',fullPage:true,animations:'disabled',timeout:30000});
   }
   if(device.name==='desktop'){
    stage='tournament';
    await navigate(page,'/tournaments/Premier%20League?edition='+edition);
    const heading=page.getByRole('heading',{name:'Premier League Stats Leaders',exact:true});
    await heading.waitFor({state:'visible',timeout:30000});
    item.tournament=await widgetCheck(page,heading.locator('../../..'),requests);
   }
   assert.equal(requests.length,0,'Server snapshot pages made leaderboard API calls');
   stage='completed-match-player-performances';
   await wait(2000);
   item.playerPerformances=await playerCheck(page,verifiedPlayers.references[device.name==='desktop'?0:1]);
   await page.screenshot({path:out+'/'+device.name+'-player-performances.png',fullPage:true,animations:'disabled',timeout:30000});
   assert.equal(errors.length,0,'Uncaught browser errors');
   item.uncaughtPageErrors=0;item.leaderboardRequests=0;
   results.push(item);
   fs.writeFileSync(out+'/receipt.json',JSON.stringify({candidate:true,results},null,2));
  }catch(e){item.failure={name:e.name,message:String(e.message).slice(0,300)};fs.writeFileSync(out+'/failure.json',JSON.stringify({item,requests,errors},null,2));await page.screenshot({path:out+'/'+device.name+'-failure.png',animations:'disabled',timeout:15000}).catch(()=>{});throw e;}
  finally{await context.close();}
 }
 console.log(JSON.stringify({results}));
}finally{await browser.close();}
