import fs from 'node:fs';
import {chromium} from 'playwright';
const out=process.argv[2],base='https://factsport.com';
if(!out)throw Error('output directory required');
const browser=await chromium.launch({headless:true});
const results=[];
try{
 for(const device of [{name:'desktop',width:1440,height:960},{name:'mobile',width:390,height:844}]){
  const context=await browser.newContext({viewport:{width:device.width,height:device.height},isMobile:device.name==='mobile',hasTouch:device.name==='mobile',deviceScaleFactor:1,locale:'en-GB',timezoneId:'Africa/Lagos',reducedMotion:'reduce'});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',()=>errors.push('uncaught_page_error'));
  const response=await page.goto(base+'/',{waitUntil:'domcontentloaded',timeout:60000});
  const matchCenter=page.getByRole('navigation',{name:'Match center leagues'});
  await matchCenter.waitFor({state:'visible',timeout:30000}).catch(()=>{});
  const main={http:response?.status()??null,matchCenter:await matchCenter.isVisible(),appBanner:await page.getByRole('button',{name:'Install',exact:true}).isVisible().catch(()=>false),viewport:device.width,overflow:await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+2),headlines:await page.getByRole('region',{name:'Top football stories'}).count(),competitionInsights:await page.getByRole('heading',{name:'Competition insights'}).count(),matchLinks:await page.locator('a[href^="/match/"]').count()};
  await page.screenshot({path:out+'/'+device.name+'-homepage.png',fullPage:true,animations:'disabled',timeout:30000});
  const leagueChecks=[];
  for(const league of ['Premier League','La Liga','Bundesliga','Serie A','Champions League']){
   const r=await page.goto(base+'/?league='+encodeURIComponent(league),{waitUntil:'domcontentloaded',timeout:60000});
   const tabs=page.getByRole('tablist',{name:league+' match center'});
   await tabs.waitFor({state:'visible',timeout:15000}).catch(()=>{});
   const matches=tabs.getByRole('tab',{name:'Matches',exact:true}),standings=tabs.getByRole('tab',{name:'Standings',exact:true});
   const item={league,http:r?.status()??null,tabsVisible:await tabs.isVisible(),matchLinks:0,standingsVisible:false,keyboardNavigation:false,appBannerRetained:await page.getByRole('button',{name:'Install',exact:true}).isVisible().catch(()=>false)};
   if(item.tabsVisible){
    const panelId=await matches.getAttribute('aria-controls');
    if(panelId)item.matchLinks=await page.locator('[id="'+panelId+'"] a[href^="/match/"]').count();
    await standings.click().catch(()=>{});
    const tablePanel=await standings.getAttribute('aria-controls');
    item.standingsVisible=tablePanel?await page.locator('[id="'+tablePanel+'"]').isVisible():false;
    if(device.name==='desktop'){
     await standings.focus().catch(()=>{});
     await page.keyboard.press('Home');
     item.keyboardNavigation=(await matches.getAttribute('aria-selected'))==='true';
    }else await matches.click().catch(()=>{});
   }
   leagueChecks.push(item);
   if(league==='Premier League')await page.screenshot({path:out+'/'+device.name+'-league-tab.png',fullPage:true,animations:'disabled',timeout:30000});
  }
  results.push({device:device.name,main,leagueChecks,uncaughtPageErrors:errors.length});
  fs.writeFileSync(out+'/receipt.json',JSON.stringify({baseline:true,results},null,2));
  await context.close();
 }
 console.log(JSON.stringify({results})); 
}finally{await browser.close();}
