import fs from 'node:fs';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const out=process.argv[2],base='https://factsport.com';
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results=[];
try{
 for(const device of [{name:'desktop',width:1440,height:960},{name:'mobile',width:390,height:844}]){
  const context=await browser.newContext({viewport:{width:device.width,height:device.height},isMobile:device.name==='mobile',hasTouch:device.name==='mobile',deviceScaleFactor:1,locale:'en-GB',timezoneId:'Africa/Lagos',reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',()=>errors.push('uncaught_page_error'));
  const response=await page.goto(base+'/?release='+encodeURIComponent(process.env.GITHUB_RUN_ID||'acceptance'),{waitUntil:'domcontentloaded',timeout:60000});
  assert.equal(response?.status(),200);
  const html=await response.text();
  assert.ok(html.includes('home-competition-insights'),'New insights missing from server HTML');
  assert.ok(html.includes('Match center leagues'),'Match center missing from first paint');
  const insights=page.locator('#home-competition-insights');
  await insights.waitFor({state:'visible',timeout:30000});
  const section=page.locator('section[aria-labelledby="home-competition-insights"]');
  const goals=section.getByRole('button',{name:'Goals',exact:true}),assists=section.getByRole('button',{name:'Assists',exact:true});
  await section.getByText(/^Edition 20\d{2}$/).waitFor({state:'visible',timeout:30000});
  const goalRows=await section.locator('h4').count();
  assert.ok(goalRows>0,'Goals leaderboard empty');
  assert.equal(await goals.getAttribute('aria-pressed'),'true');
  await Promise.all([page.waitForResponse(r=>r.url().includes('/api/standings/leaders?')&&r.url().includes('stat=assists')&&r.status()===200,{timeout:30000}),assists.click()]);
  await section.getByText(/^Edition 20\d{2}$/).waitFor({state:'visible',timeout:30000});
  const assistRows=await section.locator('h4').count();
  assert.ok(assistRows>0,'Assists leaderboard empty');
  assert.equal(await assists.getAttribute('aria-pressed'),'true');
  const competitionLinks=await section.locator('a[href^="/tournaments/"]').count();
  assert.ok(competitionLinks>=6,'Competition directory incomplete');
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2);
  assert.equal(overflow,false,'Homepage viewport overflow');
  await page.screenshot({path:out+'/'+device.name+'-homepage.png',fullPage:true,animations:'disabled',timeout:30000});
  const checks=[];
  for(const league of ['Premier League','La Liga','Bundesliga','Serie A','Champions League']){
   const r=await page.goto(base+'/?league='+encodeURIComponent(league),{waitUntil:'domcontentloaded',timeout:60000});
   assert.equal(r?.status(),200);
   const tabs=page.getByRole('tablist',{name:league+' match center'});
   await tabs.waitFor({state:'visible',timeout:30000});
   const matches=tabs.getByRole('tab',{name:'Matches',exact:true}),standings=tabs.getByRole('tab',{name:'Standings',exact:true});
   const panel=page.locator('[id="'+await matches.getAttribute('aria-controls')+'"]');
   assert.ok(await panel.isVisible());
   const matchLinks=await panel.locator('a[href^="/match/"]').count();
   // An explicitly empty schedule is legitimate; the baseline proves the panel
   // should work, not that a particular number of matches exists forever.
   assert.ok(matchLinks>0||await panel.getByText(/No fixtures available right now/i).isVisible(),'No matches or valid empty state');
   await standings.click();
   const tablePanel=page.locator('[id="'+await standings.getAttribute('aria-controls')+'"]');
   await tablePanel.waitFor({state:'visible',timeout:15000});
   if(device.name==='desktop'){await standings.focus();await page.keyboard.press('Home');assert.equal(await matches.getAttribute('aria-selected'),'true');}
   else{await matches.click();await panel.waitFor({state:'visible',timeout:15000});}
   checks.push({league,matchLinks,standings:true});
   if(league==='Premier League')await page.screenshot({path:out+'/'+device.name+'-league.png',fullPage:true,animations:'disabled',timeout:30000});
  }
  assert.equal(errors.length,0,'Uncaught browser errors');
  results.push({device:device.name,serverFirstPaint:true,goalRows,assistRows,competitionLinks,overflow,leagueChecks:checks,uncaughtPageErrors:errors.length});
  fs.writeFileSync(out+'/receipt.json',JSON.stringify({candidate:true,results},null,2));
  await context.close();
 }
 console.log(JSON.stringify({results}));
}finally{await browser.close();}
