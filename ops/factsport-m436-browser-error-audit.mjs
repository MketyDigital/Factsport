import fs from 'node:fs';
import {chromium} from 'playwright';
const [out,version]=process.argv.slice(2),base='https://factsport.com';
if(!['117fc7f6-b29f-4614-957a-bb191437f898','900abd00-633b-47a2-b4e4-c31d6f9ce6ef'].includes(version))throw Error('Unexpected active version');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results=[];
const clean=s=>String(s??'').replace(/https?:\/\/[^\s)"']+/g,u=>{try{const p=new URL(u);return p.origin+p.pathname;}catch{return '[url]';}}).replace(/[A-Za-z0-9_-]{80,}/g,'[redacted]').slice(0,1200);
try{
 for(const d of [{name:'desktop',width:1440,height:960},{name:'mobile',width:390,height:844}]){
  const context=await browser.newContext({viewport:{width:d.width,height:d.height},isMobile:d.name==='mobile',hasTouch:d.name==='mobile',locale:'en-GB',timezoneId:'Africa/Lagos',reducedMotion:'reduce'});
  const page=await context.newPage();
  const item={device:d.name,version,pages:[],errors:[],failedRequests:[],httpErrors:[]};
  let stage='initial';
  const pathOnly=u=>{try{const p=new URL(u);return p.origin+p.pathname;}catch{return ''; }};
  page.on('pageerror',e=>item.errors.push({stage,name:e.name,message:clean(e.message),stack:clean(e.stack)}));
  page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(base))item.httpErrors.push({stage,path:pathOnly(r.url()),status:r.status(),resource:r.request().resourceType()});});
  page.on('requestfailed',r=>{if(r.url().startsWith(base))item.failedRequests.push({stage,path:pathOnly(r.url()),error:clean(r.failure()?.errorText),resource:r.resourceType()});});
  for(const path of ['/','/?league=Premier%20League','/?league=La%20Liga','/?league=Bundesliga','/?league=Serie%20A','/?league=Champions%20League','/tournaments/Premier%20League?edition=2026']){
   stage=path;
   const result={path};
   try{
    const r=await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:45000});
    result.http=r?.status();
    if(result.http===200){
     await page.waitForTimeout(2500);
     result.insights=await page.locator('#home-competition-insights').count();
     const tabs=page.getByRole('tablist',{name:/match center/});
     if(await tabs.count()){
      await tabs.getByRole('tab',{name:'Standings',exact:true}).click({timeout:5000});
      await page.waitForTimeout(1000);
      await tabs.getByRole('tab',{name:'Matches',exact:true}).click({timeout:5000});
     }
     const assists=page.getByRole('button',{name:'Assists',exact:true});
     if(await assists.count()===1&&await assists.isVisible()){
      await assists.click({timeout:5000});await page.waitForTimeout(1500);
      result.assistsSelected=await assists.getAttribute('aria-pressed');
     }
     await page.waitForTimeout(1000);
     result.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2);
    }
   }catch(e){result.failure={name:e.name,message:clean(e.message)};}
   item.pages.push(result);
   fs.writeFileSync(out+'/'+d.name+'.json',JSON.stringify(item,null,2));
   await page.waitForTimeout(1800);
  }
  results.push(item);console.log(JSON.stringify(item));await context.close();
 }
 fs.writeFileSync(out+'/browser.json',JSON.stringify({version,results},null,2));
}finally{await browser.close();}
