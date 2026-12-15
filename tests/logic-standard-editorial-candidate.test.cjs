const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('candidate editorial workflow is not bundled into active Standard sports package',()=>{
 const m=JSON.parse(fs.readFileSync('infra/azure/logic-standard-staging-manifest.json','utf8'));
 assert.equal(m.workflows.length,2);
 const wf=JSON.parse(fs.readFileSync('infra/azure/logic-standard-editorial-candidate/editorial-ai/workflow.json','utf8'));
 assert.equal(wf.kind,'Stateful');
 assert.equal(wf.definition.triggers.Editorial_slots.recurrence.frequency,'Day');
 assert.deepEqual(wf.definition.triggers.Editorial_slots.recurrence.schedule.hours,[5,6,10,12,14,18,21,22]);
 assert.deepEqual(wf.definition.triggers.Editorial_slots.recurrence.schedule.minutes,[0,40]);
 assert.equal(wf.definition.triggers.Editorial_slots.runtimeConfiguration.concurrency.runs,1);
 const actions=Object.values(wf.definition.actions).filter(x=>x.type==='If');
 assert.equal(actions.length,4);
 for(const action of actions){
  assert.ok(action.expression.startsWith("@and(equals(appsetting('FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED'),'true'),"));
  assert.equal(Object.keys(action.actions).length,1);
  const http=Object.values(action.actions)[0];
  assert.equal(http.inputs.retryPolicy.type,'none');
  assert.deepEqual(http.runtimeConfiguration.secureData.properties,['inputs','outputs']);
  assert.match(http.inputs.uri,/factsport-v2-staging\./);
  assert.match(http.inputs.headers.Authorization,/appsetting\('FACTSPORT_STANDARD_EDITORIAL_AI_TOKEN'\)/);
 }
 assert.equal(wf.definition.actions.Morning_preview.actions.Generate_morning_preview_draft.inputs.body.digest,true);
 assert.equal(wf.definition.actions.Individual_preview.actions.Generate_individual_preview_draft.inputs.body.digest,false);
 assert.equal(wf.definition.actions.Evening_roundup.actions.Generate_evening_roundup_draft.inputs.body.digest,true);
});

test('morning editorial slot begins at 05 UTC / 06 WAT',()=>{
 const wf=JSON.parse(fs.readFileSync('infra/azure/logic-standard-editorial-candidate/editorial-ai/workflow.json','utf8'));
 assert.match(wf.definition.actions.Morning_preview.expression, /'HH'\),'05'/);
});

test('editorial additive package preserves all four deployed workflow files and defaults off',()=>{
 const {spawnSync}=require('node:child_process');
 const r=spawnSync('python3',['-c',String.raw`
import importlib.util,tempfile,pathlib,zipfile,json
p=pathlib.Path('infra/azure/prepare-standard-match-social-package.py')
s=importlib.util.spec_from_file_location('pkg',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
with tempfile.TemporaryDirectory() as d:
 d=pathlib.Path(d); base=d/'base.zip';inv=d/'inventory.json';out=d/'out.zip';settings=d/'settings.json'
 names=['factsport-v2-staging','sports-sync','match-social-process','match-social-dispatch']
 files={n+'/workflow.json':b'{"kind":"Stateful"}' for n in names}
 files.update({'host.json':b'{}','connections.json':b'{}','parameters.json':b'{}'})
 with zipfile.ZipFile(base,'w',compression=zipfile.ZIP_DEFLATED) as z:
  for k,v in files.items():z.writestr(k,v)
 def inventory(names):
  inv.write_text(json.dumps({'hasNextPage':False,'workflows':[{'name':n,'kind':'Stateful','state':'Enabled' if n=='sports-sync' else 'Disabled'} for n in names]}))
 inventory(names[:2])
 try:m.build(base,inv,out,settings,p.parent/'logic-standard-editorial-candidate',editorial=True)
 except ValueError:pass
 else:raise AssertionError('missing social workflows accepted')
 inventory(names)
 m.build(base,inv,out,settings,p.parent/'logic-standard-editorial-candidate',editorial=True)
 with zipfile.ZipFile(out) as z:
  assert set(z.namelist())==set(files)|{'editorial-ai/workflow.json'}
  assert all(z.read(k)==v for k,v in files.items())
 assert json.loads(settings.read_text())=={'Workflows.editorial-ai.FlowState':'Disabled','FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED':'false'}
`],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});

test('editorial credential handoff verifies before writing and preserves existing credentials',()=>{
 const {spawnSync}=require('node:child_process');
 const r=spawnSync('python3',['-c',String.raw`
import importlib.util,contextlib,io
p='infra/azure/sync-standard-editorial-credential.py'
s=importlib.util.spec_from_file_location('sync',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
settings={};names={m.GITHUB_KEY};calls=[];token='a'*64
m.handoff.inventory=lambda:(dict(settings),set(names))
m.handoff.probe=lambda route,value:True
m.inspector.receipt=lambda value,task:{"passed":value==token}
m.getpass.getpass=lambda prompt:token
def write(values):
 calls.append(dict(values));settings.update(values)
m.handoff.set_azure=write
def sync():
 with contextlib.redirect_stdout(io.StringIO()) as capture:m.sync()
 assert token not in capture.getvalue()
sync()
assert calls==[{m.KEY:token,**m.DISABLED}]
sync()
assert len(calls)==1
settings.clear();calls.clear();m.getpass.getpass=lambda prompt:'b'*64
try:sync()
except RuntimeError:pass
else:raise AssertionError('invalid credential accepted')
assert not calls
settings.update({m.KEY:token,"FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED":"true"})
try:sync()
except RuntimeError:pass
else:raise AssertionError('enabled gate accepted')
assert not calls
`],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});

test('independent scheduler credential initializes missing settings only and preserves operator credential',()=>{
 const {spawnSync}=require('node:child_process');
 const r=spawnSync('python3',['-c',String.raw`
import importlib.util,contextlib,io
p='infra/azure/initialize-editorial-scheduler-credential.py'
s=importlib.util.spec_from_file_location('init',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
settings={};names={m.OLD};calls=[];token='a'*64
m.h.inventory=lambda:(dict(settings),set(names))
m.h.probe=lambda route,value:True
m.secrets.token_hex=lambda size:token
def azure(values):
 calls.append('azure');settings.update(values)
def github(key,value):
 assert key==m.GH and value==token and m.OLD in names
 calls.append('github');names.add(key)
m.h.set_azure=azure;m.h.set_github=github
def invoke():
 with contextlib.redirect_stdout(io.StringIO()) as capture:m.initialize()
 assert token not in capture.getvalue()
invoke()
assert calls==['azure','github']
assert settings=={m.AZ:token,**m.DISABLED}
invoke()
assert calls==['azure','github']
names.remove(m.GH)
try:invoke()
except RuntimeError:pass
else:raise AssertionError('unknown existing Azure token accepted')
assert calls==['azure','github']
settings.clear();settings['FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED']='true'
try:invoke()
except RuntimeError:pass
else:raise AssertionError('enabled scheduler accepted')
assert calls==['azure','github']
`],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});
test('scheduler credential is independent, staging-only and cannot use operator recovery actions',()=>{
 const auth=fs.readFileSync('app/api/internal/editorial-ai/_auth.ts','utf8');
 const route=fs.readFileSync('app/api/internal/editorial-ai/generate/route.ts','utf8');
 const deploy=fs.readFileSync('.github/workflows/v2-app-staging.yml','utf8');
 assert.match(auth,/FACTSPORT_ENVIRONMENT!=='staging'/);
 assert.match(auth,/FACTSPORT_EDITORIAL_SCHEDULER_TOKEN/);
 assert.match(route,/new Set\(\['task','dryRun','receiptOnly','digest'\]\)/);
 assert.match(route,/scheduler_execution_disabled/);
 assert.ok(route.indexOf('scheduler_execution_disabled')<route.indexOf("diagnosticPhase = 'cover_recovery'"));
 assert.match(deploy,/FACTSPORT_EDITORIAL_SCHEDULER_READY:"false"/);
 assert.match(deploy,/Editorial credentials must be independent/);
});

test('all six Standard definitions have globally unique trigger and nested action names',()=>{
 const paths=['logic-standard-staging/factsport-v2-staging','logic-standard-staging/sports-sync','logic-standard-social-candidate/match-social-process','logic-standard-social-candidate/match-social-dispatch','logic-standard-editorial-candidate/editorial-ai','logic-standard-article-social-candidate/article-social-dispatch'];
 for(const path of paths){
  const d=JSON.parse(fs.readFileSync('infra/azure/'+path+'/workflow.json','utf8')).definition;
  const seen=new Set();
  const add=name=>{const key=name.toLowerCase();assert.ok(!seen.has(key),path+': duplicate '+name);seen.add(key);};
  function walk(actions){for(const [name,action] of Object.entries(actions||{})){add(name);walk(action.actions);walk(action.else?.actions);for(const c of Object.values(action.cases||{}))walk(c.actions);walk(action.default?.actions);}}
  Object.keys(d.triggers||{}).forEach(add);walk(d.actions);
 }
});
