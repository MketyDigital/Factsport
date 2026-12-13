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
