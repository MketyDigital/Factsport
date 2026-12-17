// Public mobile-engine acceptance. Does not post chat, vote, or invoke a real OS share sheet.
import fs from 'node:fs/promises';
import {webkit,chromium,devices} from 'playwright';
const base=process.env.FACTSPORT_MOBILE_BASE||'https://factsport.com';
const out=process.env.FACTSPORT_MOBILE_OUTPUT||'artifacts/factsport-mobile-match';
await fs.mkdir(out,{recursive:true});
const r=await fetch(new URL('/api/matches?league=Premier%20League&type=fixtures&cursor='+encodeURIComponent(new Date().toISOString()),base),{signal:AbortSignal.timeout(25000)});
if(!r.ok)throw Error('Fixture discovery HTTP '+r.status);
const matches=await r.json();
const match=Array.isArray(matches)&&matches.find(m=>/^[a-f0-9-]{36}$/i.test(m.id)&&!m.widget_id);
if(!match)throw Error('No canonical upcoming fixture available for mobile review');
const url=new URL('/match/'+match.id,base).href;
const receipts=[];
for(const [name,engine,device] of [['webkit',webkit,devices['iPhone 13']],['chromium',chromium,devices['Pixel 7']]]){
 const browser=await engine.launch({headless:true});
 const context=await browser.newContext({...device});
 const page=await context.newPage();
 const errors=[],requests=[];
 let navigations=0,crashed=false,shareCalls=0;
 page.on('crash',()=>{crashed=true;});
 page.on('pageerror',e=>errors.push(String(e.message).slice(0,220)));
 page.on('framenavigated',f=>{if(f===page.mainFrame())navigations++;});
 page.on('request',req=>{try{const u=new URL(req.url());if(u.origin===new URL(base).origin&&u.pathname.startsWith('/api/'))requests.push(u.pathname);}catch{}});
 await context.addInitScript(()=>{
  window.__factsportShareCalls=0;
  Object.defineProperty(navigator,'canShare',{configurable:true,value:()=>true});
  Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{window.__factsportShareCalls++;throw new DOMException('Test denied','NotAllowedError');}});
 });
 const receipt={name,url,checks:{},errors};
 try{
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
  const tabs=page.getByRole('tablist',{name:'Match details'});
  await tabs.waitFor({timeout:30000});
  await page.waitForTimeout(1500);
  const baseline=navigations;
  const before=requests.length;
  receipt.checks.hiddenStandingsNotFetched=!requests.includes('/api/cache/standings')&&!requests.includes('/api/competitions/matches');
  await tabs.getByRole('tab',{name:'Table',exact:true}).click();
  const snippet=page.getByRole('region',{name:'Match standings',exact:true});
  await snippet.waitFor({timeout:15000});
  await snippet.getByRole('link',{name:'View full standings'}).waitFor({timeout:15000});
  await snippet.locator('tbody tr[data-match-participant]').first().waitFor({timeout:25000});
  const participantCount=await snippet.locator('tbody tr[data-match-participant=true]').count();
  const rowCount=await snippet.locator('tbody tr').count();
  receipt.checks.compactTable=participantCount===2&&rowCount<=7;
  receipt.checks.noCompetitionFixtureFetch=!requests.slice(before).includes('/api/competitions/matches');
  await page.screenshot({path:out+'/'+name+'-standings.png'});
  await tabs.getByRole('tab',{name:'Stats & XI',exact:true}).click();
  receipt.checks.tableUnmounted=await snippet.count()===0;
  const share=page.getByRole('button',{name:'Share match',exact:true});
  await share.click();
  const manual=page.getByRole('textbox',{name:'Share link'});
  await manual.waitFor({timeout:10000});
  shareCalls=await page.evaluate(()=>window.__factsportShareCalls);
  receipt.checks.shareFallback=shareCalls===1&&(await manual.inputValue())==='https://factsport.com/match/'+match.id;
  const chat=tabs.getByRole('tab',{name:'Live Chat',exact:true});
  if(await chat.count()){await chat.click();await tabs.getByRole('tab',{name:'Stats & XI',exact:true}).click();}
  await page.waitForTimeout(65000);
  receipt.checks.stablePage=!crashed&&navigations===baseline&&page.url()===url;
  receipt.checks.noPageErrors=errors.length===0;
  await page.screenshot({path:out+'/'+name+'-stable.png'});
 }catch(e){receipt.error=String(e.message||e).slice(0,500);}
 finally{
  receipt.navigations=navigations;receipt.crashed=crashed;receipt.shareCalls=shareCalls;
  receipt.requestCounts=Object.fromEntries([...new Set(requests)].map(p=>[p,requests.filter(x=>x===p).length]));
  receipts.push(receipt);
  await context.close().catch(()=>{});await browser.close().catch(()=>{});
 }
}
await fs.writeFile(out+'/receipt.json',JSON.stringify(receipts,null,2));
console.log(JSON.stringify(receipts.map(({name,checks,error,crashed})=>({name,checks,error,crashed}))));
if(receipts.some(r=>r.error||r.crashed||!Object.values(r.checks).every(Boolean)))process.exitCode=1;
