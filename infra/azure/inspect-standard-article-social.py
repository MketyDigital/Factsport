#!/usr/bin/env python3
"""Read-only Standard article scheduler acceptance; no provider calls or deployment."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("match_inspector",HERE/"inspect-standard-match-social.py")
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
h=m.handoff
NAME="article-social-dispatch"
REQUIRED={"factsport-v2-staging","sports-sync","match-social-process","match-social-dispatch","editorial-ai"}

def probe(token):
    if not isinstance(token,str) or not h.TOKEN.fullmatch(token):
        return {"passed":False,"reason":"credential_missing_or_invalid"}
    try:
        r=subprocess.run(["curl","-q","-sS","--max-time","30","--proto","=https","--max-redirs","0","--max-filesize","4096","-H","@-","-H","Content-Type: application/json","--data",'{"probe":true}',"-w","\n%{http_code}",h.BASE+"/api/internal/social/claim"],input="Authorization: Bearer "+token+"\n",capture_output=True,text=True,timeout=35)
        body,_,status=r.stdout.rpartition("\n")
        if r.returncode or status!="200":return {"passed":False,"reason":"transport_or_http_failure","httpStatus":int(status) if re.fullmatch(r"[0-9]{3}",status) else None}
        data=json.loads(body)
        passed=data.get("status")=="probe" and data.get("identityOk") is True and data.get("runtimeEnabled") is False and data.get("canaryOnly",False) is False and data.get("releasePrepared",False) is False
        return {"passed":passed,"httpStatus":200,"reason":"verified_disabled" if passed else "identity_or_gate_unconfirmed"}
    except (OSError,ValueError,subprocess.TimeoutExpired):
        return {"passed":False,"reason":"transport_or_parse_failure"}

def compare(before,after):
    if before.get("hasNextPage") is not False or after.get("hasNextPage") is not False:raise RuntimeError("complete inventories required")
    a={w["name"]:w for w in before["workflows"]}
    b={w["name"]:w for w in after["workflows"]}
    if len(a)!=len(before["workflows"]) or len(b)!=len(after["workflows"]) or not REQUIRED<=a.keys() or NAME in a:raise RuntimeError("invalid baseline")
    if b.keys()!=a.keys()|{NAME} or any(b[k]!=v for k,v in a.items()) or b[NAME]!={"name":NAME,"kind":"Stateful","state":"Disabled"}:raise RuntimeError("existing workflow state or candidate state changed")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--save-inventory",type=Path)
    p.add_argument("--verify-against",type=Path)
    a=p.parse_args()
    settings,names=h.inventory()
    app_id=h.run("az","resource","show","-g",h.RG,"-n",h.APP,"--resource-type","Microsoft.Web/sites","--query","id","-o","tsv").strip()
    if not re.fullmatch(r"/subscriptions/[0-9a-fA-F-]{36}/resourcegroups/"+h.RG+r"/providers/microsoft.web/sites/"+h.APP,app_id,re.IGNORECASE):raise RuntimeError("unexpected Standard resource ID")
    inv=m.normalized(h.read_json("az","rest","--method","get","--url","https://management.azure.com"+app_id+"/workflows?api-version=2025-03-01","--only-show-errors","-o","json"))
    deployed={w["name"] for w in inv["workflows"]}
    if not REQUIRED<=deployed:raise RuntimeError("required five Standard workflows missing")
    token=settings.get("FACTSPORT_STANDARD_SOCIAL_DISPATCH_TOKEN")
    report={"inventory":inv,"candidatePresent":NAME in deployed,"githubCredentialConfigured":"FACTSPORT_SOCIAL_DISPATCH_TOKEN" in names,"azureCredentialConfigured":bool(token),"probe":probe(token),"flowDisabled":settings.get("Workflows."+NAME+".FlowState")=="Disabled","executionGateFalse":settings.get("FACTSPORT_STANDARD_ARTICLE_SOCIAL_DISPATCH_ENABLED")=="false"}
    print(json.dumps(report,indent=2),flush=True)
    if a.verify_against:
        compare(json.loads(a.verify_against.read_text()),inv)
        if not all(report[k] for k in ("githubCredentialConfigured","azureCredentialConfigured","flowDisabled","executionGateFalse")) or not report["probe"]["passed"]:raise RuntimeError("disabled scheduler acceptance incomplete")
        print("PASS: disabled article scheduler inventory and credential acceptance. Exact live file parity and execution receipts remain separate.")
    if a.save_inventory:
        fd=os.open(a.save_inventory,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:json.dump(inv,f,indent=2)
    print("Read-only; no settings, workflow states or provider requests changed.")

if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError) as exc:raise SystemExit("STOP: "+str(exc))
