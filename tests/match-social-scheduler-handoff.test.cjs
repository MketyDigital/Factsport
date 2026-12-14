const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('credential probes are read only, staging-only, and cannot authorize execution',()=>{
 const process=read('app/api/internal/social/events/process/route.ts');
 const dispatch=read('app/api/internal/social/events/dispatch/route.ts');
 const auth=read('app/api/internal/social/_auth.ts');
 assert.match(process,/keys\.length===1&&keys\[0\]==='probe'/);
 assert.match(process,/FACTSPORT_ENVIRONMENT!=='staging'/);
 assert.match(process,/if\(b\.FACTSPORT_MEDIA_AUTOMATION_READY!=='true'\)/);
 assert.match(dispatch,/if\(!executeAuthorized\)return/);
 assert.match(dispatch,/keys\.length===1&&keys\[0\]==='probe'/);
 assert.match(auth,/FACTSPORT_ENVIRONMENT==='staging' && await matchesDispatcherCredential/);
 for(const [source,call,boundary] of [[process,'processNextMatchSocialTransition(sql)',"if(b.FACTSPORT_MEDIA_AUTOMATION_READY!=='true')"],[dispatch,'claimNextMatchDelivery(sql,','if(!executeAuthorized)return']]){
  assert.ok(source.indexOf("status:'probe'")<source.indexOf(call));
  const start=source.indexOf("keys.length===1&&keys[0]==='probe'");
  const end=source.indexOf(boundary,start);
  assert.ok(start>=0&&end>start&&end<source.indexOf(call));
  const probe=source.slice(start,end);
  assert.doesNotMatch(probe,/INSERT INTO|UPDATE public\.|dispatchSocialProvider\(|claimNextMatchDelivery\(|processNextMatchSocialTransition\(/);
 }
 const ci=read('.github/workflows/v2-app-staging.yml');
 assert.match(ci,/--data '\{"probe":true\}'/);
 assert.match(ci,/\.runtimeEnabled==\$release and \.\[\$gate\]==false/);
 assert.match(ci,/if \[ "\$EXPECTED_RELEASE" = false \]; then/);
 assert.match(ci,/EXPECTED_RELEASE=false/);
});
test('Standard package builder preserves existing workflows and rejects incomplete inventories',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'factsport-social-package-'));
 try{
  const base=path.join(dir,'base.zip'),inventory=path.join(dir,'inventory.json'),out=path.join(dir,'out.zip'),settings=path.join(dir,'settings.json');
  const names=['factsport-v2-staging','sports-sync','editorial-ai'];
  const fixture=spawnSync('python3',['-c','import zipfile,sys; z=zipfile.ZipFile(sys.argv[1],"w",compression=zipfile.ZIP_DEFLATED,compresslevel=1); [z.writestr(n,b"{}") for n in ["host.json","connections.json","parameters.json"]]; [z.writestr(n+"/workflow.json",n.encode()*1000) for n in sys.argv[2:]]; z.writestr("extra.bin",b"X"*4000,compress_type=zipfile.ZIP_STORED); z.close()',base,...names]);
  assert.equal(fixture.status,0,String(fixture.stderr));
  const writeInventory=ns=>fs.writeFileSync(inventory,JSON.stringify({hasNextPage:false,workflows:ns.map(name=>({name,kind:'Stateful',state:'Enabled'}))}));
  const invoke=()=>spawnSync('python3',[path.join(root,'infra/azure/prepare-standard-match-social-package.py'),'--base',base,'--inventory',inventory,'--output',out,'--settings',settings],{encoding:'utf8'});
  writeInventory(names.slice(0,2));
  assert.notEqual(invoke().status,0);
  assert.equal(fs.existsSync(out),false);
  writeInventory(names);
  const result=invoke();
  assert.equal(result.status,0,result.stderr);
  const report=JSON.parse(result.stdout);
  assert.equal(report.deployPerformed,false);
  assert.deepEqual(report.existingWorkflows,names.slice().sort());
  const values=JSON.parse(fs.readFileSync(settings,'utf8'));
  assert.deepEqual(Object.values(values).sort(),['Disabled','Disabled','false','false']);
  const check=spawnSync('python3',['-c','import zipfile,sys; a=zipfile.ZipFile(sys.argv[1]); b=zipfile.ZipFile(sys.argv[2]); assert len(b.namelist())==len(a.namelist())+2; assert all(a.read(n)==b.read(n) for n in a.namelist())',base,out]);
  assert.equal(check.status,0,String(check.stderr));
  assert.notEqual(invoke().status,0);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
