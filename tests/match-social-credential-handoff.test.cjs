const test=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const path=require('node:path');
const script=path.join(__dirname,'../infra/azure/prepare-match-social-credentials.py');
test('credential handoff initializes only missing pairs, refuses rotation and is resumable',()=>{
 const code=String.raw`
import importlib.util,sys,contextlib,io
spec=importlib.util.spec_from_file_location("handoff",sys.argv[1]); m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
azure={}; github=set(); calls=[]
m.inventory=lambda:(dict(azure),set(github))
m.successful_preflight=lambda run:{"processCredentialConfigured":False,"dispatchCredentialConfigured":False}
m.probe=lambda route,token:False
def az(values):
    calls.append("azure")
    assert not set(values)&set(azure)
    azure.update(values)
def gh(name,value):
    assert name not in github
    assert value in azure.values()
    calls.append(name);github.add(name)
m.set_azure=az;m.set_github=gh
def invoke(*args):
    sys.argv=["helper",*args]
    with contextlib.redirect_stdout(io.StringIO()) as capture:m.main()
    for token in azure.values():assert token not in capture.getvalue()
invoke()
assert not calls
invoke("--initialize-missing","--staging-run","123")
assert len(azure)==2 and len(github)==2 and len(calls)==3
assert len(set(azure.values()))==2
invoke("--initialize-missing","--staging-run","123")
assert len(calls)==3
# Simulate an interrupted GitHub write after Azure was configured.
github.remove(m.PAIRS[0][1]); old=dict(azure)
invoke("--initialize-missing","--staging-run","123")
assert azure==old and len(calls)==4
# Never rotate a deployed Worker credential with no matching existing copy.
github.clear();azure.clear();calls.clear()
m.successful_preflight=lambda run:{"processCredentialConfigured":True,"dispatchCredentialConfigured":False}
try:invoke("--initialize-missing","--staging-run","123")
except RuntimeError as e:assert "recovery" in str(e)
else:raise AssertionError("expected credential recovery stop")
assert not calls
`;
 const r=spawnSync('python3',['-c',code,script],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});

test('Azure probe uses exact HTTPS route, stdin credential, no redirects and sanitized receipt',()=>{
 const code=String.raw`
import importlib.util,sys,types,json
s=importlib.util.spec_from_file_location("handoff",sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
token="a"*64
calls=[]
def mock(args,**kwargs):
 calls.append(args)
 assert token not in repr(args)
 assert kwargs["input"]=="Authorization: Bearer "+token+"\n"
 assert args[1]=="-q" and "--location" not in args and "-L" not in args
 assert args[args.index("--proto")+1]=="=https"
 assert args[args.index("--data")+1]=='{"probe":true}'
 assert args[-1]==m.BASE+"/api/internal/social/events/process"
 return types.SimpleNamespace(returncode=0,stdout=json.dumps({"status":"probe","identityOk":True,"runtimeEnabled":False,"captureEnabled":False,"secret":token})+"\n200",stderr=token)
m.subprocess.run=mock
r=m.probe_receipt("process",token)
assert r=={"passed":True,"curlExitCode":0,"httpStatus":200,"reason":"verified_disabled"}
assert token not in repr(r)
assert not m.probe("unexpected",token)
assert not m.probe("process","bad\nheader")
assert len(calls)==1
for code,body,status in [(0,'{"identityOk":true}','200'),(0,'{}','302'),(28,'','000'),(0,'not json','200'),(0,'[]','200'),(0,'{"status":"probe","identityOk":true,"runtimeEnabled":true,"captureEnabled":false}','200')]:
 m.subprocess.run=lambda *a,**k:types.SimpleNamespace(returncode=code,stdout=body+"\n"+status,stderr=token)
 r=m.probe_receipt("process",token)
 assert r["passed"] is False and token not in repr(r)
`;
 const r=spawnSync('python3',['-c',code,script],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});
