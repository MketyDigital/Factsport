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
