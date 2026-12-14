const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {prepare,safeFailure}=require('../scripts/prepare-staging-social-canary.cjs');
const {verify}=require('../scripts/verify-staging-editorial-scheduler.cjs');
const token='a'.repeat(64);
const base={FACTSPORT_EDITORIAL_SCHEDULER_TOKEN:token,FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN:'b'.repeat(64),FACTSPORT_MEDIA_AI_AUTOMATION_READY:'true'};
test('editorial gate requires independent credential and explicit opt-in, never enables social automation',()=>{
 assert.equal(prepare(base,'off').FACTSPORT_EDITORIAL_SCHEDULER_READY,'false');
 const armed=prepare(base,'off',undefined,true);
 assert.equal(armed.FACTSPORT_EDITORIAL_SCHEDULER_READY,'true');
 for(const flag of ['FACTSPORT_SOCIAL_DISPATCH_READY','FACTSPORT_MATCH_SOCIAL_DISPATCH_READY','FACTSPORT_MEDIA_AUTOMATION_READY','FACTSPORT_SOCIAL_CANARY_ONLY'])assert.equal(armed[flag],'false');
 for(const bad of [{...base,FACTSPORT_EDITORIAL_SCHEDULER_TOKEN:'bad'},{...base,FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN:token},{...base,FACTSPORT_MEDIA_AI_AUTOMATION_READY:'false'}])assert.throws(()=>prepare(bad,'off',undefined,true));
 assert.throws(()=>prepare(base,'off',undefined,'true'));
});
test('independent scheduler verification is read-only and refuses unresolved recent receipts',async()=>{
 const calls=[];
 const mock=(enabled,status='draft_created')=>async(url,init)=>{
  calls.push({url,body:JSON.parse(init.body)});
  assert.equal(init.redirect,'error');
  const {task}=JSON.parse(init.body);
  return new Response(JSON.stringify({ok:true,task,receiptOnly:true,schedulerCredential:true,schedulerExecutionEnabled:enabled,receipts:[{status}]}),{status:200});
 };
 const results=await verify({token,enabled:true},mock(true));
 assert.equal(results.length,3);
 assert.ok(calls.every(x=>x.url.startsWith('https://factsport-v2-staging.')&&x.body.dryRun===true&&x.body.receiptOnly===true));
 await assert.rejects(()=>verify({token,enabled:true},mock(false)));
 await assert.rejects(()=>verify({token,enabled:true},mock(true,'needs_reconciliation')));
 await assert.rejects(()=>verify({token,enabled:true},mock(true,'generating')));
 assert.equal((await verify({token,enabled:false},mock(false,'needs_reconciliation')))[0].unresolved,1);
});
test('Azure activation changes only editorial settings after exact deployment and read-only checks',()=>{
 const helper=fs.readFileSync('infra/azure/activate-standard-editorial-ai.py','utf8');
 assert.ok(helper.includes('h.successful_preflight(run_id,release_prepared=release_prepared,motion_prepared=motion_prepared)'));
 assert.ok(helper.indexOf('h.successful_preflight(run_id,release_prepared=release_prepared,motion_prepared=motion_prepared)')<helper.indexOf('h.set_azure(ENABLED)'));
 assert.ok(helper.indexOf('checks=[receipt(')<helper.indexOf('h.set_azure(ENABLED)'));
 assert.match(helper,/ENABLED=\{FLOW:"Enabled",GATE:"true"\}/);
 assert.match(helper,/DISABLED=\{FLOW:"Disabled",GATE:"false"\}/);
 assert.doesNotMatch(helper,/"dryRun":False/);
 const stage=fs.readFileSync('.github/workflows/v2-app-staging.yml','utf8');
 assert.match(stage,/enable_editorial_scheduler:[\s\S]*?type: boolean\s+default: false/);
 assert.match(stage,/verify-staging-editorial-scheduler.cjs/);
});

test('existing operator tokens accepted by runtime need not be base64url; new scheduler remains independent',()=>{
 const legacyOperator='example+operator/credential='.repeat(3);
 const prepared=prepare({...base,FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN:legacyOperator},'off',undefined,true);
 assert.equal(prepared.FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN,legacyOperator);
 assert.equal(prepared.FACTSPORT_EDITORIAL_SCHEDULER_READY,'true');
 for(const value of ['', 'short', 'x'.repeat(4097)])assert.throws(()=>prepare({...base,FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN:value},'off',undefined,true),/operator_credential_invalid/);
 assert.throws(()=>prepare({...base,FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN:token},'off',undefined,true),/scheduler_credential_not_independent/);
 assert.equal(safeFailure(Error('operator_credential_invalid')),'operator_credential_invalid');
 assert.equal(safeFailure(Error('secret '+legacyOperator)),'configuration_or_file_error');
});
