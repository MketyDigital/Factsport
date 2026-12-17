import fs from 'node:fs';
import {chromium} from 'playwright';
const out=process.argv[2],version=process.argv[3],candidate='af54d3b4-2d4b-4bd0-abd1-71a2b943b76c',old='117fc7f6-b29f-4614-957a-bb191437f898';
if(![candidate,old].includes(version))throw Error('Unexpected active version');
const base='https://factsport.com';
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results=[];
try{
 for(const d of [{name:'desktop',width:1440,height:960},{name:'mobile',width:390,height:844}]){
  const context=await browser.newContext({viewport:{width:d.width,height:d.height},isMobile:d.name==='mobile',hasTouch:d.name==='mobile',locale:'en-GB',timezoneId:'Africa/Lagos',reducedMotion:'reduce'});
  const page=await context.newPage();
  const item={device:d.name,version,requests:[],errors:[],checks:[]};
  const record=(check,passed,details={})=>{item.checks.push({check,passed,...details});};
  function leaderboard(url){try{const u=new URL(url);return u.origin===base&&u.pathname==='/api/standings/leaders'?{league:u.searchParams.get('league'),stat:u.searchParams.get('stat'),edition:u.searchParams.get('edition')}:null;}catch{return null;}}
  page.on('request',r=>{const q=leaderboard(r.url());if(q)item.requests.push({event:'request',...q});});
  page.on('response',r=>{const q=leaderboard(r.url());if(q)item.requests.push({event:'response',status:r.status(),...q});});
  page.on('requestfailed',r=>{const q=leaderboard(r.url());if(q)item.requests.push({event:'failed',...q});});
  page.on('pageerror',e=>item.errors.push({kind:'pageerror',name:e.name}));
  try{
   const r=await page.goto(base+'/?reconcile='+encodeURIComponent(process.env.GITHUB_RUN_ID||'audit'),{waitUntil:'domcontentloaded',timeout:60000});
   record('homepage-http',r?.status()===200,{http:r?.status()});
   const html=await r.text();
   record('homepage-version-markup',html.includes('home-competition-insights')===(version===candidate));
   await page.getByRole('navigation',{name:'Match center leagues'}).waitFor({state:'visible',timeout:30000});
   record('match-center',true);
   await page.screenshot({path:out+'/'+d.name+'-homepage.png',fullPage:true,animations:'disabled',timeout:30000});
   if(version===old)await page.goto(base+'/tournaments/Premier%20League?edition=2026',{waitUntil:'domcontentloaded',timeout:60000});
   const heading=page.getByRole('heading',{name:'Premier League Stats Leaders',exact:true});
   await heading.waitFor({state:'visible',timeout:30000});
   // Scope to the widget itself, not the surrounding editorial section.
   const widget=heading.locator('../../..');
   const goals=widget.getByRole('button',{name:'Goals',exact:true}),assists=widget.getByRole('button',{name:'Assists',exact:true});
   await widget.getByText(/^Edition 20\d{2}$/).waitFor({state:'visible',timeout:30000});
   const goalsRows=await widget.locator('h4').allTextContents();
   record('goals-rendered',goalsRows.length>0,{rows:goalsRows.length,pressed:await goals.getAttribute('aria-pressed')});
   await assists.scrollIntoViewIfNeeded();
   await page.screenshot({path:out+'/'+d.name+'-goals.png',animations:'disabled',timeout:30000});
   await assists.click();
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(b=>b.textContent?.trim()==='Assists'&&b.getAttribute('aria-pressed')==='true'),{},{timeout:10000}).catch(()=>{});
   const pressed=await assists.getAttribute('aria-pressed');
   record('assists-selected',pressed==='true',{pressed});
   const deadline=Date.now()+30000;
   let matches=false,rows=0,expectedRows=0;
   // Confirm actual rendered player names against the real API response,
   // rather than depending on whether a browser network event was emitted.
   const api=await context.request.get(base+'/api/standings/leaders?league=PL&stat=assists'+(version===old?'&edition=2026':''));
   const expected=api.ok()?await api.json():null;
   if(Array.isArray(expected))expectedRows=expected.length;
   while(Date.now()<deadline){
    const names=await widget.locator('h4').allTextContents();
    rows=names.length;
    const visibleValues=await widget.locator('div.bg-blue-50 span').allTextContents();
    const expectedNames=Array.isArray(expected)?expected.slice(0,names.length).map(x=>x.name):[];
    const expectedValues=Array.isArray(expected)?expected.slice(0,names.length).flatMap(x=>[String(x.value),'A']):[];
    matches=pressed==='true'&&names.length>0&&JSON.stringify(names)===JSON.stringify(expectedNames)&&JSON.stringify(visibleValues)===JSON.stringify(expectedValues);
    if(matches)break;
    await page.waitForTimeout(500);
   }
   record('assists-rendered-matches-api',matches,{rows,expectedRows,apiHttp:api.status()});
   await page.screenshot({path:out+'/'+d.name+'-assists.png',animations:'disabled',timeout:30000});
   record('no-overflow',!(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2)));
  }catch(e){item.failure={name:e.name,step:item.checks.at(-1)?.check||'navigation'};await page.screenshot({path:out+'/'+d.name+'-failure.png',animations:'disabled',timeout:15000}).catch(()=>{});}
  results.push(item);
  fs.writeFileSync(out+'/browser.json',JSON.stringify({version,results},null,2));
  console.log(JSON.stringify(item));
  await context.close();
 }
}finally{await browser.close();}
