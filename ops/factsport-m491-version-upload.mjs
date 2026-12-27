// M486's version-only upload transport, pinned to the M491 source and live baseline.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import ignore from 'ignore';
import mimeTypes from 'mime-types';
const [oldPath,receiptPath]=process.argv.slice(2);
const rehearsal=process.env.FACTSPORT_UPLOAD_REHEARSAL==='1';
let old=JSON.parse(fs.readFileSync(oldPath,'utf8')).result;
const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN,sha=process.env.EXPECTED_SHA;
const worker='factsport-v2-staging';
const baselineVersion='b4ef325c-47b5-4e61-b9ac-e133c0ae64fe';
const candidateSha='75d67a31e1495d2b8ecb803bdba11f4f58e847dd';
const root='.cloudflare/output/v0/workers/default',bundle=path.join(root,'bundle'),assetRoot=path.join(root,'assets');
const cfg=JSON.parse(fs.readFileSync(path.join(root,'worker.config.json'),'utf8'));
const api='https://api.cloudflare.com/client/v4/accounts/'+account;
const legacy='/workers/scripts/'+worker,versions='/workers/workers/'+worker+'/versions';
let mockLive,mockCreated,mockManifest,mockHashes=new Set(),mockWrites=0;
const mockId='aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const eq=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function gate(ok,reason){if(!ok)throw Error(reason);}
async function request(route,method='GET',body,auth=token){
 if(rehearsal){
  // Entire transport is mocked in rehearsal; no external request can escape.
  if(method==='GET'&&route===legacy+'/deployments')return {deployments:[{versions:[{percentage:100,version_id:old.id}]}]};
  if(method==='GET'&&route===legacy+'/versions?per_page=10')return {items:[{number:1,id:old.id}]};
  if(method==='GET'&&route===legacy+'/subdomain')return {previews_enabled:false};
  if(method==='GET'&&route===versions+'/'+old.id)return mockLive;
  if(method==='POST'&&route===legacy+'/assets-upload-session'){
   gate(!mockManifest&&body?.manifest&&Object.keys(body.manifest).length>0,'rehearsal invalid manifest');
   mockManifest=body.manifest;mockWrites++;
   const hashes=[...new Set(Object.values(mockManifest).map(x=>x.hash))];
   return {jwt:'rehearsal-upload-token-not-real',buckets:Array.from({length:Math.ceil(hashes.length/30)},(_,i)=>hashes.slice(i*30,i*30+30))};
  }
  if(method==='POST'&&route==='/workers/assets/upload?base64=true'){
   gate(auth==='rehearsal-upload-token-not-real'&&body instanceof FormData,'rehearsal asset auth or form');
   for(const [hash,part] of body.entries()){
    const entry=Object.entries(mockManifest).find(([,v])=>v.hash===hash);
    gate(entry&&part instanceof Blob&&!mockHashes.has(hash),'rehearsal asset mismatch');
    const raw=Buffer.from(await part.text(),'base64');
    const ext=path.extname(decodeURIComponent(entry[0])).slice(1);
    gate(raw.length===entry[1].size&&crypto.createHash('sha256').update(raw.toString('base64')+ext).digest('hex').slice(0,32)===hash,'rehearsal asset byte mismatch');
    mockHashes.add(hash);
   }
   mockWrites++;
   return mockHashes.size===new Set(Object.values(mockManifest).map(x=>x.hash)).size?{jwt:'rehearsal-completion-token-not-real'}:{};
  }
  if(method==='POST'&&route===versions+'?deploy=false'){
   gate(!mockCreated&&body.assets.jwt==='rehearsal-completion-token-not-real'&&mockHashes.size===new Set(Object.values(mockManifest).map(x=>x.hash)).size,'rehearsal incomplete assets');
   gate(body.bindings.every(b=>b.type==='assets'||b.type==='inherit'&&b.version_id===old.id),'rehearsal binding inheritance');
   gate(body.modules.some(m=>m.name===body.main_module&&m.content_type==='application/javascript+module'),'rehearsal main module');
   gate(new Set(body.modules.map(m=>m.name)).size===body.modules.length,'rehearsal duplicate modules');
   for(const m of body.modules)gate(typeof m.content_base64==='string'&&Buffer.from(m.content_base64,'base64').toString('base64')===m.content_base64,'rehearsal module bytes');
   gate(body.deploy===false&&eq(body.compatibility_flags,mockLive.compatibility_flags||[])&&body.compatibility_date===mockLive.compatibility_date,'rehearsal runtime flags');
   gate(eq(body.assets.config,mockLive.assets.config),'rehearsal asset routing');
   for(const k of ['cache_options','limits','usage_model','placement','exports'])gate(eq(body[k]??null,mockLive[k]??null),'rehearsal runtime metadata: '+k);
   for(const name of ['_headers','_redirects'])if(assetNames.includes(name))gate(body.modules.some(m=>m.name===name&&m.content_type==='text/plain'&&Buffer.from(m.content_base64,'base64').equals(safeFile(assetRoot,name)))&&!Object.hasOwn(mockManifest,'/'+name),'rehearsal control module');
   mockCreated={...mockLive,id:mockId,annotations:body.annotations};mockWrites++;
   return {...mockCreated,exports_reconciliation:{created:[],deleted:[],renamed:[],transferred:[],transfer_pending:[],updated:[]}};
  }
  if(method==='GET'&&route===versions+'/'+mockId&&mockCreated)return mockCreated;
  throw Error('rehearsal unrecognized request');
 }
 const headers={Authorization:'Bearer '+auth};
 if(body&&!(body instanceof FormData))headers['Content-Type']='application/json';
 const r=await fetch(api+route,{method,headers,body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(180000)});
 let j;try{j=await r.json();}catch{throw Error('API response not JSON, HTTP '+r.status);}
 if(!r.ok||j.success!==true){
  console.error(JSON.stringify({operation:route.replace(account,'[account]'),http:r.status,codes:(j.errors||[]).map(e=>Number(e.code)).filter(Number.isFinite)}));
  throw Error('Cloudflare API request failed');
 }
 return j.result;
}
async function baseline(){
 const [d,v,routing]=await Promise.all([request(legacy+'/deployments'),request(legacy+'/versions?per_page=10'),request(legacy+'/subdomain')]);
 gate(routing.previews_enabled===false,'version preview URLs are not confirmed disabled');
 const current=d.deployments?.[0]?.versions;
 gate(current?.length===1&&current[0].percentage===100&&current[0].version_id===old.id,'active version drift');
 gate(v.items?.length&&v.items.reduce((a,b)=>a.number>b.number?a:b).id===baselineVersion,'latest version drift');
}
function walk(dir,base=dir){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const p=path.join(dir,e.name);gate(!e.isSymbolicLink(),'unexpected symlink in build');
  if(e.isDirectory())return walk(p,base);
  gate(e.isFile(),'unexpected build file type');return [path.relative(base,p).split(path.sep).join('/')];
 });
}
function safeFile(dir,name){
 gate(typeof name==='string'&&name.length<512&&!name.startsWith('/')&&!name.includes('\\')&&!name.split('/').some(p=>p==='..'||p==='.'||!p),'unsafe module path');
 const p=path.join(dir,name);gate(fs.lstatSync(p).isFile(),'missing build file');return fs.readFileSync(p);
}
gate(/^[a-f0-9]{32}$/.test(account)&&token&&sha===candidateSha,'invalid release identity');
gate(old.id===baselineVersion&&cfg.name===worker,'unexpected target');
if(rehearsal){
 mockLive={...old.rehearsalLive,id:old.id,bindings:old.resources.bindings};
 gate(mockLive.bindings.length>0,'rehearsal missing configuration');
}
await baseline();
const live=await request(versions+'/'+old.id);
gate(live.id===old.id&&Array.isArray(live.bindings)&&live.bindings.length>0,'active metadata unavailable');
const cleanBinding=b=>b.type==='secret_text'||b.type==='assets'?{name:b.name,type:b.type}:b;
const sorted=a=>a.map(cleanBinding).sort((x,y)=>x.name.localeCompare(y.name));
gate(eq(sorted(live.bindings),sorted(old.resources.bindings)),'active API binding views differ');
const bindings=live.bindings.map(b=>b.type==='assets'?{name:b.name,type:'assets'}:{name:b.name,type:'inherit',version_id:old.id});
gate(bindings.filter(b=>b.type==='assets').length===1&&bindings.some(b=>b.name==='ASSETS'&&b.type==='assets'),'assets binding missing');
const names=new Set(bindings.map(b=>b.name));
gate(names.size===bindings.length&&Object.keys(cfg.env||{}).every(n=>names.has(n)),'candidate adds unreviewed binding');
gate(live.compatibility_date===cfg.compatibilityDate&&eq([...(live.compatibility_flags||[])].sort(),[...(cfg.compatibilityFlags||[])].sort()),'runtime configuration differs');
gate(live.assets?.config&&typeof live.assets.config==='object','active asset routing config unavailable');
gate(!live.containers?.length,'unexpected container configuration');
const exports=live.exports||old.resources?.script_runtime?.exports;
if(exports){
 gate(Object.values(exports).every(e=>!e.state||e.state==='created'),'nonlive export lifecycle');
 gate(Object.keys(cfg.exports||{}).every(n=>Object.hasOwn(exports,n)),'candidate changes exports');
}
const manifest=cfg.manifest;
gate(manifest&&['complete','partial'].includes(manifest.type)&&typeof manifest.mainModule==='string','unexpected bundle manifest');
const inventory=new Map(Object.entries(manifest.modules||{}));
if(manifest.type==='partial'){
 for(const p of walk(bundle)){
  if(!inventory.has(p)&&/\.(js|mjs|map)$/.test(p))inventory.set(p,{type:p.endsWith('.map')?'source-map':'esm'});
 }
}
if(!inventory.has(manifest.mainModule))inventory.set(manifest.mainModule,{type:'esm'});
const types={esm:'application/javascript+module',commonjs:'application/javascript',text:'text/plain',data:'application/octet-stream',wasm:'application/wasm','compiled-wasm':'application/wasm','source-map':'application/source-map',sourcemap:'application/source-map',json:'application/json'};
const modules=[];
let total=0;
for(const [name,m] of inventory){
 const type=types[typeof m==='string'?m:m?.type];
 gate(type,'unsupported module type '+String(m?.type||m));
 const bytes=safeFile(bundle,name);total+=bytes.length;
 modules.push({name:name===manifest.mainModule?name:'./'+name,content_type:type,content_base64:bytes.toString('base64')});
}
gate(modules.length>0&&modules.length<3000&&total<100000000,'module inventory bound');
const assetManifest=Object.create(null),files=new Map();
const controlFiles=new Set(['_headers','_redirects','.assetsignore']);
const assetNames=walk(assetRoot);
const filter=ignore();
if(assetNames.includes('.assetsignore')){
 const rules=new TextDecoder('utf-8',{fatal:true}).decode(safeFile(assetRoot,'.assetsignore'));
 gate(!rules.includes('\0')&&rules.length<100000,'invalid asset ignore rules');
 filter.add(rules);
}
let ignored=0;
const controls=[];
for(const name of ['_headers','_redirects']){
 if(!assetNames.includes(name))continue;
 const bytes=safeFile(assetRoot,name);
 const decoded=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
 gate(!decoded.includes('\0')&&bytes.length<=256000,'invalid asset control file');
 gate(!modules.some(m=>m.name===name||m.name==='./'+name),'duplicate asset control module');
 modules.push({name,content_type:'text/plain',content_base64:bytes.toString('base64')});
 controls.push(name);
 total+=bytes.length;
}
for(const name of assetNames){
 if(controlFiles.has(name)||filter.ignores(name)){ignored++;continue;}
 // Do not accidentally serve local runtime configuration or credentials.
 gate(!name.split('/').some(p=>p==='.dev.vars'||p==='.env'||p.startsWith('.env.')||p==='.git'||p==='worker.config.json'||p==='wrangler.json'||p==='wrangler.toml'||p==='wrangler.jsonc'),'unexpected private asset');
 const bytes=safeFile(assetRoot,name),ext=path.extname(name).slice(1);
 gate(bytes.length<=25*1024*1024,'asset too large');
 const hash=crypto.createHash('sha256').update(bytes.toString('base64')+ext).digest('hex').slice(0,32);
 const manifestPath='/'+name.split('/').map(encodeURIComponent).join('/');
 gate(!Object.hasOwn(assetManifest,manifestPath),'duplicate asset path');
 assetManifest[manifestPath]={hash,size:bytes.length};
 const previous=files.get(hash);
 gate(!previous||previous.bytes.equals(bytes),'asset hash collision');
 files.set(hash,{bytes,type:mimeTypes.lookup(name)||'application/octet-stream'});
}
gate(!Object.keys(assetManifest).some(p=>controlFiles.has(p.slice(1))),'asset controls exposed');
gate(modules.length<3000&&total<100000000,'module inventory bound after controls');
gate(Object.keys(assetManifest).length>0&&Object.keys(assetManifest).length<20000,'asset inventory bound');
console.log(JSON.stringify({source:live.source||old.metadata?.source||'unknown',modules:modules.length,moduleBytes:total,assets:Object.keys(assetManifest).length,bindings:bindings.length,explicitInheritance:true,controlModules:controls,ignoredAssets:ignored,rehearsal}));
await baseline();
const session=await request(legacy+'/assets-upload-session','POST',{manifest:assetManifest});
gate(typeof session.jwt==='string'&&Array.isArray(session.buckets),'invalid asset session');
let completion=session.buckets.length?null:session.jwt;
for(const bucket of session.buckets){
 gate(Array.isArray(bucket)&&bucket.length>0,'invalid asset upload bucket');
 const form=new FormData();
 for(const h of bucket){
  const f=files.get(h);gate(f,'unknown requested asset hash');
  form.append(h,new Blob([f.bytes.toString('base64')],{type:f.type}),h);
 }
 const result=await request('/workers/assets/upload?base64=true','POST',form,session.jwt);
 if(result?.jwt)completion=result.jwt;
}
gate(typeof completion==='string'&&completion.length>20,'asset completion missing');
await baseline();
const payload={main_module:manifest.mainModule,modules,bindings,compatibility_date:live.compatibility_date,compatibility_flags:live.compatibility_flags||[],assets:{jwt:completion,config:live.assets.config},annotations:{'workers/tag':'media-'+sha,'workers/message':'Factsport verified source '+sha},deploy:false};
for(const k of ['cache_options','limits','usage_model','placement'])if(live[k]!=null)payload[k]=live[k];
if(exports)payload.exports=exports;
const created=await request(versions+'?deploy=false','POST',payload);
gate(/^[a-f0-9-]{36}$/.test(created.id)&&created.id!==old.id,'invalid version creation receipt');
console.log('Inactive version API receipt: '+created.id);
fs.writeFileSync(receiptPath,JSON.stringify({id:created.id,sha,previous:old.id}),{mode:0o600});
const recon=created.exports_reconciliation;
if(recon)for(const k of ['created','deleted','renamed','transferred','transfer_pending','updated'])gate(!recon[k]?.length,'unexpected durable object reconciliation');
const candidate=await request(versions+'/'+created.id);
gate(candidate.id===created.id&&candidate.annotations?.['workers/tag']==='media-'+sha,'candidate tag mismatch');
gate(eq(sorted(candidate.bindings||[]),sorted(live.bindings)),'candidate binding mismatch');
for(const k of ['compatibility_date','compatibility_flags','cache_options','limits','usage_model','placement','exports'])gate(eq(candidate[k]??null,live[k]??null),'candidate runtime mismatch: '+k);
gate(eq(candidate.assets?.config,live.assets.config),'candidate asset routing mismatch');
console.log('Version API binding, runtime and asset routing parity passed.');
if(rehearsal){gate(mockCreated&&mockWrites>=3,'rehearsal did not exercise upload stages');console.log('Full package transport rehearsal passed; zero external writes.');}
