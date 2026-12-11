const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const root='infra/azure/';
const read=path=>JSON.parse(fs.readFileSync(root+path,'utf8'));
test('Standard stateful package preserves both Consumption definitions except parameter location',()=>{
  const manifest=read('logic-standard-staging-manifest.json');
  const parameters=read('logic-standard-staging/parameters.json');
  assert.equal(manifest.sku,'WS1');
  assert.equal(manifest.workflows.length,2);
  assert.deepEqual(manifest.workflows.map(w=>w.source),['la-factsport-v2-staging','la-factsport-media-sports-sync-staging']);
  assert.equal(manifest.storage,'fsplogicstd693b87c2');
  assert.equal(manifest.frontDoor.profile,'afd-mkety-shared');
  assert.equal(manifest.frontDoor.endpoint,'factsport-media-edge-693b87c2');
  const allNames=new Set();
  for(const entry of manifest.workflows){
    const original=read(entry.template).resources[0].properties.definition;
    const actual=read('logic-standard-staging/'+entry.name+'/workflow.json');
    assert.equal(actual.kind,'Stateful');
    for(const [key,value] of Object.entries(original.parameters)){
      assert.ok(!allNames.has(key),'shared parameter name collision');
      allNames.add(key);
      assert.equal(entry.bindings[key].secret,value.type.toLowerCase()==='securestring');
      assert.deepEqual(parameters[key],{type:'String',value:"@appsetting('"+entry.bindings[key].setting+"')"});
    }
    delete original.parameters;
    assert.deepEqual(actual.definition,original);
    function check(actions){for(const action of Object.values(actions||{})){
      if(action.type==='Http'){
        assert.deepEqual(action.runtimeConfiguration.secureData.properties,['inputs','outputs']);
        assert.match(action.inputs.headers.Authorization,/parameters\('/);
      }
      check(action.actions);check(action.else?.actions);
    }}
    check(actual.definition.actions);
  }
  assert.deepEqual(Object.keys(parameters).sort(),[...allNames].sort());
});

 test('Standard inventory accepts Azure array and paginated shapes and rejects unknown responses',()=>{
  const {spawnSync}=require('node:child_process');
  const parse=value=>spawnSync('jq',['-e','-f',root+'standard-workflow-inventory.jq'],{input:JSON.stringify(value),encoding:'utf8'});
  for(const input of [[],{value:[]}]){const r=parse(input);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout),{workflows:[],hasNextPage:false});}
  const item={name:'sports-sync',properties:{kind:'Stateful',state:'Disabled'}};
  for(const input of [[item],{value:[item],nextLink:'next'}]){const r=parse(input);assert.equal(r.status,0,r.stderr);assert.deepEqual(JSON.parse(r.stdout).workflows,[{name:'sports-sync',kind:'Stateful',state:'Disabled'}]);assert.equal(JSON.parse(r.stdout).hasNextPage,!Array.isArray(input));}
  for(const input of [{error:{code:'Unauthorized'}},{},null,[null]])assert.notEqual(parse(input).status,0);
  const script=fs.readFileSync(root+'inspect-logic-standard-staging.sh','utf8');assert.match(script,/hasNextPage==false and \(\.workflows\|length\)==0/);
 });

 test('Azure evaluated recurrence metadata is ignored only when identical to the declared recurrence',()=>{
  const {spawnSync}=require('node:child_process');const rec={frequency:'Minute',interval:1,timeZone:'UTC'};
  const run=value=>spawnSync('jq',['-e','-f',root+'normalize-standard-source-definition.jq'],{input:JSON.stringify(value),encoding:'utf8'});
  const original={triggers:{EveryMinute:{type:'Recurrence',recurrence:rec}},actions:{}};
  const evaluated=structuredClone(original);evaluated.triggers.EveryMinute.evaluatedRecurrence=rec;
  const good=run(evaluated);assert.equal(good.status,0,good.stderr);assert.deepEqual(JSON.parse(good.stdout),original);
  evaluated.triggers.EveryMinute.evaluatedRecurrence={...rec,interval:2};assert.notEqual(run(evaluated).status,0);
 });
