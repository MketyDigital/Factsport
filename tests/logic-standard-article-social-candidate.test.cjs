const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const source='infra/azure/logic-standard-article-social-candidate';
test('article scheduler is independent and cannot replay a provider delivery via HTTP retries',()=>{
 const w=JSON.parse(fs.readFileSync(source+'/article-social-dispatch/workflow.json','utf8'));
 assert.equal(w.kind,'Stateful');
 assert.equal(w.definition.triggers.Every_minute.runtimeConfiguration.concurrency.runs,1);
 const gate=w.definition.actions.Explicit_staging_gate;
 assert.equal(gate.expression,"@equals(appsetting('FACTSPORT_STANDARD_ARTICLE_SOCIAL_DISPATCH_ENABLED'),'true')");
 assert.deepEqual(gate.else.actions,{});
 const claim=gate.actions.Claim,check=gate.actions.Check_claim;
 const {Deliver,Record_result,Check_receipt}=check.actions;
 assert.deepEqual(claim.inputs.body,{limit:1});
 assert.match(check.expression,/equals\(length\(body\('Claim'\)\?\['jobs'\]\),1\)/);
 for(const [action,endpoint] of [[claim,'claim'],[Deliver,'deliver'],[Record_result,'result']]){
  assert.equal(action.inputs.uri,'https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/social/'+endpoint);
  assert.equal(action.inputs.retryPolicy.type,'none');
  assert.equal(action.operationOptions,'DisableAsyncPattern');
  assert.equal(action.inputs.headers.Authorization,"@concat('Bearer ', appsetting('FACTSPORT_STANDARD_SOCIAL_DISPATCH_TOKEN'))");
  assert.deepEqual(action.runtimeConfiguration.secureData.properties,['inputs','outputs']);
 }
 assert.deepEqual(Record_result.runAfter,{Deliver:['Succeeded']});
 assert.deepEqual(Check_receipt.runAfter,{Record_result:['Succeeded']});
 assert.equal(Check_receipt.else.actions.Terminate_failed.inputs.runStatus,'Failed');
 assert.match(Check_receipt.expression,/'completed'/);
 assert.match(Check_receipt.expression,/'retry'/);
 assert.doesNotMatch(Check_receipt.expression,/'dead_letter'/);
 assert.equal(check.else.actions.Check_empty.else.actions.Terminate_invalid_claim.inputs.runStatus,'Failed');
 for(const key of ['outboxId','publicationId','workerId','attemptNumber'])assert.equal(Deliver.inputs.body[key],Record_result.inputs.body[key]);
});
test('claim accepts a one-job command and a disabled authenticated staging probe without mutation',()=>{
 const s=fs.readFileSync('app/api/internal/social/claim/route.ts','utf8');
 const probe=s.slice(s.indexOf("if(keys?.length===1&&keys[0]==='probe'"),s.indexOf("if(!executeAuthorized)return"));
 assert.match(probe,/probeAuthorized/);
 assert.match(probe,/current_database\(\)='factsport_v2'/);
 assert.match(probe,/provider_started_at/);
 assert.match(probe,/runtimeEnabled/);
 assert.doesNotMatch(probe,/INSERT INTO|UPDATE public\.|DELETE FROM/);
 assert.match(s,/if\(!executeAuthorized\)return/);
 assert.match(s,/\.limit!==1/);
 assert.match(s,/const batchLimit=keys.length===1\?1:BATCH_LIMIT/);
 assert.match(s,/LIMIT \$\{batchLimit\}/);
});
test('sixth-workflow package preserves exact existing files and is disabled by default',()=>{
 const r=spawnSync('python3',['-c',String.raw`
import importlib.util,tempfile,pathlib,zipfile,json
p=pathlib.Path('infra/azure/prepare-standard-match-social-package.py')
s=importlib.util.spec_from_file_location('pkg',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
with tempfile.TemporaryDirectory() as d:
 d=pathlib.Path(d);base=d/'base.zip';inv=d/'inventory.json';out=d/'out.zip';settings=d/'settings.json'
 names=['factsport-v2-staging','sports-sync','match-social-process','match-social-dispatch','editorial-ai']
 files={n+'/workflow.json':n.encode()*30 for n in names}
 files.update({'host.json':b'{}','connections.json':b'{}','parameters.json':b'{}','extra.bin':b'X'*300})
 with zipfile.ZipFile(base,'w') as z:
  for k,v in files.items():z.writestr(k,v)
 def inventory(ns):inv.write_text(json.dumps({'hasNextPage':False,'workflows':[{'name':n,'kind':'Stateful','state':'Enabled' if n=='sports-sync' else 'Disabled'} for n in ns]}))
 def build():m.build(base,inv,out,settings,p.parent/'logic-standard-article-social-candidate',article_dispatch=True)
 inventory(names[:-1])
 try:build()
 except ValueError:pass
 else:raise AssertionError('incomplete inventory accepted')
 assert not out.exists()
 inventory(names);build()
 with zipfile.ZipFile(out) as z:
  assert set(z.namelist())==set(files)|{'article-social-dispatch/workflow.json'}
  assert all(z.read(k)==v for k,v in files.items())
 assert json.loads(settings.read_text())=={'Workflows.article-social-dispatch.FlowState':'Disabled','FACTSPORT_STANDARD_ARTICLE_SOCIAL_DISPATCH_ENABLED':'false'}
`],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});
