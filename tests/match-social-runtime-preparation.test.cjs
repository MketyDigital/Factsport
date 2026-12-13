const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
test('Standard match scheduler candidates are gated, bounded, single-run, and do not retry HTTP',()=>{
 for(const [name,endpoint,token,gate] of [
 ['match-social-process','process','FACTSPORT_STANDARD_MEDIA_AUTOMATION_TOKEN','FACTSPORT_STANDARD_MATCH_SOCIAL_PROCESS_ENABLED'],
 ['match-social-dispatch','dispatch','FACTSPORT_STANDARD_SOCIAL_DISPATCH_TOKEN','FACTSPORT_STANDARD_MATCH_SOCIAL_DISPATCH_ENABLED']
 ]){
  const w=JSON.parse(read('infra/azure/logic-standard-social-candidate/'+name+'/workflow.json'));
  assert.equal(w.kind,'Stateful');
  assert.equal(w.definition.triggers.Every_minute.runtimeConfiguration.concurrency.runs,1);
  const guard=w.definition.actions.Explicit_staging_gate;
  assert.ok(guard.expression.includes(gate));
  const loop=guard.actions.Drain_bounded;
  assert.equal(loop.type,'Until');
  assert.ok(loop.limit.count<=20);
  const http=loop.actions.Process_one;
  assert.equal(http.inputs.uri,'https://factsport-v2-staging.dry-glitter-7e16.workers.dev/api/internal/social/events/'+endpoint);
  assert.equal(http.inputs.retryPolicy.type,'none');
  assert.deepEqual(http.inputs.body,{execute:true});
  assert.ok(http.inputs.headers.Authorization.includes(token));
  assert.deepEqual(http.runtimeConfiguration.secureData.properties,['inputs','outputs']);
  assert.deepEqual(loop.actions.Stop_on_failure.runAfter.Process_one,['Failed','TimedOut','Skipped']);
 }
});
test('automation provisioner is manual, isolated, refuses existing login and never enables dispatch',()=>{
 const worker=read('workers/factsport-media-automation-role-provision.ts');
 const workflow=read('.github/workflows/v2-media-automation-runtime-provision.yml');
 assert.match(workflow,/workflow_dispatch:/);
 assert.doesNotMatch(workflow,/^  push:/m);
 assert.match(workflow,/github.event_name == 'workflow_dispatch'/);
 assert.match(workflow,/ref: \$\{\{ github.sha \}\}/);
 assert.match(worker,/migration_0064_0065_required/);
 assert.match(worker,/existing_login_no_rotation/);
 assert.match(worker,/can_enable_dispatch/);
 assert.doesNotMatch(worker,/ALTER ROLE|UPDATE public\.media_social_capture_control/);
 assert.match(workflow,/origin_connection_limit: 5/);
 assert.match(workflow,/caching: \{ disabled: true \}/);
 assert.match(workflow,/sslmode: "require"/);
});

test('scheduler failures and unrecognized results stop draining and fail the run',()=>{
 for(const name of ['match-social-process','match-social-dispatch']){
  const w=JSON.parse(read('infra/azure/logic-standard-social-candidate/'+name+'/workflow.json'));
  const actions=w.definition.actions;
  const guard=actions.Explicit_staging_gate;
  const loop=guard.actions.Drain_bounded.actions;
  assert.ok(actions.Initialize_stop.inputs.variables.some(v=>v.name==='failure'&&v.value===false));
  assert.equal(loop.Record_http_failure.inputs.value,true);
  assert.deepEqual(loop.Record_http_failure.runAfter,{Stop_on_failure:['Succeeded']});
  assert.match(loop.Stop_on_empty_or_disabled.inputs.value,/^@not\(contains\(/);
  assert.match(loop.Record_unexpected_result.inputs.value,/invalid/);
  assert.equal(guard.actions.Fail_on_delivery_error.actions.Terminate_failed.inputs.runStatus,'Failed');
  assert.deepEqual(guard.actions.Fail_on_delivery_error.runAfter,{Drain_bounded:['Succeeded']});
  if(name.endsWith('dispatch')){
   assert.doesNotMatch(loop.Stop_on_empty_or_disabled.inputs.value,/'dead_letter'/);
   assert.doesNotMatch(loop.Record_unexpected_result.inputs.value,/'dead_letter'/);
  }
 }
});
test('Standard inventory verification refuses changed existing states or enabled candidates',()=>{
 const {spawnSync}=require('node:child_process');
 const path=require('node:path');
 const result=spawnSync('python3',['-c',String.raw`
import importlib.util,sys,copy
s=importlib.util.spec_from_file_location("inspect_social",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def item(name,state):
 return {"name":"la-factsport-standard-staging/"+name,"kind":"Stateful","properties":{"flowState":state}}
old=[item("factsport-v2-staging","Disabled"),item("sports-sync","Enabled"),item("editorial-ai","Enabled")]
new=old+[item("match-social-process","Disabled"),item("match-social-dispatch","Disabled")]
before=m.normalized({"value":old})
after=m.normalized({"value":new})
assert m.compare(before,after)
for name in ("sports-sync","match-social-process"):
 bad=copy.deepcopy(after)
 for row in bad["workflows"]:
  if row["name"]==name:row["state"]="Disabled" if name=="sports-sync" else "Enabled"
 try:m.compare(before,bad)
 except RuntimeError:pass
 else:raise AssertionError("unsafe inventory accepted")
try:m.normalized({"value":old,"nextLink":"more"})
except RuntimeError:pass
else:raise AssertionError("pagination accepted")
`,path.join(__dirname,'../infra/azure/inspect-standard-match-social.py')],{encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
});
