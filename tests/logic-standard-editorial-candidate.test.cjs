const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('candidate editorial workflow is not bundled into active Standard sports package',()=>{
 const m=JSON.parse(fs.readFileSync('infra/azure/logic-standard-staging-manifest.json','utf8'));
 assert.equal(m.workflows.length,2);
 const wf=JSON.parse(fs.readFileSync('infra/azure/logic-standard-editorial-candidate/editorial-ai/workflow.json','utf8'));
 assert.equal(wf.kind,'Stateful');
 assert.deepEqual(wf.definition.triggers.Editorial_slots.recurrence.schedule.minutes,[0,40]);
 assert.equal(wf.definition.triggers.Editorial_slots.runtimeConfiguration.concurrency.runs,1);
 const actions=Object.values(wf.definition.actions).filter(x=>x.type==='If');
 assert.equal(actions.length,4);
 for(const action of actions){
  const http=action.actions.Generate_draft;
  assert.equal(http.inputs.retryPolicy.type,'none');
  assert.deepEqual(http.runtimeConfiguration.secureData.properties,['inputs','outputs']);
  assert.match(http.inputs.uri,/factsport-v2-staging\./);
  assert.match(http.inputs.headers.Authorization,/appsetting\('FACTSPORT_STANDARD_EDITORIAL_AI_TOKEN'\)/);
 }
 assert.equal(wf.definition.actions.Morning_preview.actions.Generate_draft.inputs.body.digest,true);
 assert.equal(wf.definition.actions.Individual_preview.actions.Generate_draft.inputs.body.digest,false);
 assert.equal(wf.definition.actions.Evening_roundup.actions.Generate_draft.inputs.body.digest,true);
});

test('morning editorial slot begins at 05 UTC / 06 WAT',()=>{
 const wf=JSON.parse(fs.readFileSync('infra/azure/logic-standard-editorial-candidate/editorial-ai/workflow.json','utf8'));
 assert.match(wf.definition.actions.Morning_preview.expression, /'HH'\),'05'/);
});
