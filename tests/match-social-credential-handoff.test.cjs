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
