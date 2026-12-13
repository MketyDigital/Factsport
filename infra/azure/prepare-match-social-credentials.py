#!/usr/bin/env python3
"""Inspect or initialize missing scheduler authentication in existing staging only.

Run in authenticated Azure Cloud Shell with gh installed. No Azure resource
creation, deployments, provider sends, flow enablement, or token rotation.
"""
import argparse
import json
import os
import re
import secrets
import subprocess
import tempfile

REPO="MketyDigital/Factsport"
RG="rg-factsport-v2-staging"
APP="la-factsport-standard-staging"
BASE="https://factsport-v2-staging.dry-glitter-7e16.workers.dev"
PAIRS=(
 ("process","FACTSPORT_MEDIA_AUTOMATION_TOKEN","FACTSPORT_STANDARD_MEDIA_AUTOMATION_TOKEN","processCredentialConfigured"),
 ("dispatch","FACTSPORT_SOCIAL_DISPATCH_TOKEN","FACTSPORT_STANDARD_SOCIAL_DISPATCH_TOKEN","dispatchCredentialConfigured"),
)
TOKEN=re.compile(r"[A-Za-z0-9._~-]{32,4096}")

def run(*args):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    if p.returncode:raise RuntimeError("command failed: "+args[0]+" "+args[1]+" (private output withheld)")
    return p.stdout

def read_json(*args):return json.loads(run(*args))

def inventory():
    app=read_json("az","resource","show","-g",RG,"-n",APP,"--resource-type","Microsoft.Web/sites","--only-show-errors","-o","json")
    props=app["properties"]
    if app["name"]!=APP or "workflowapp" not in app["kind"] or props.get("state")!="Running" or props.get("httpsOnly") is not True or props.get("defaultHostName")!=APP+".azurewebsites.net" or not props["serverFarmId"].lower().endswith("/resourcegroups/"+RG+"/providers/microsoft.web/serverfarms/asp-factsport-logic-standard-staging"):
        raise RuntimeError("unexpected Standard app identity")
    actual=read_json("az","webapp","config","appsettings","list","-g",RG,"-n",APP,"--only-show-errors","-o","json")
    settings={x["name"]:x.get("value") for x in actual}
    gh=read_json("gh","secret","list","--repo",REPO,"--json","name")
    names={x["name"] for x in gh}
    return settings,names

def successful_preflight(run_id, *, release_prepared=False, motion_prepared=False):
    # Explicit receipt must be the latest staging deploy for the current V2 head.
    if not re.fullmatch(r"[0-9]+",run_id):raise RuntimeError("invalid workflow receipt")
    current=read_json("gh","api","repos/"+REPO+"/git/ref/heads/refactor/factsport-v2")["object"]["sha"]
    run_info=read_json("gh","run","view",run_id,"--repo",REPO,"--json","headSha,headBranch,conclusion,workflowName")
    if run_info!={"headSha":current,"headBranch":"refactor/factsport-v2","conclusion":"success","workflowName":"Factsport v2 staging + read-only database preflight"}:
        raise RuntimeError("receipt is not a successful exact-head V2 staging deployment")
    logs=run("gh","run","view",run_id,"--repo",REPO,"--log")
    out={}
    for field in ("processCredentialConfigured","dispatchCredentialConfigured","automationBound","dispatcherBound","processRuntimeEnabled","dispatchRuntimeEnabled","motionRuntimeEnabled","capture_enabled","dispatch_enabled"):
        # JSON receipt lines only, not the shell commands echoed by Actions.
        found=re.findall(r'(?m)^.*?\s+"'+field+r'":\s*(true|false),?\s*$',logs)
        if len(found)!=1:raise RuntimeError("missing or ambiguous preflight receipt field: "+field)
        out[field]=found[0]=="true"
    if not(out["automationBound"] and out["dispatcherBound"]) or any(out[k] for k in ("capture_enabled","dispatch_enabled")) or any(out[k] != release_prepared for k in ("processRuntimeEnabled","dispatchRuntimeEnabled")) or out["motionRuntimeEnabled"] != motion_prepared or (motion_prepared and not release_prepared):
        raise RuntimeError("runtime bindings or disabled switches not verified")
    return out

def probe_receipt(route,token):
    # Same transport proven from both GitHub Actions and Azure Cloud Shell.
    # Token travels via stdin, never process arguments, logs or redirect targets.
    if route not in ("process","dispatch") or not isinstance(token,str) or not TOKEN.fullmatch(token):
        return {"passed":False,"reason":"invalid_route_or_credential"}
    try:
        result=subprocess.run([
            "curl","-q","-sS","--max-time","30","--proto","=https",
            "--max-redirs","0","--max-filesize","4096","-H","@-",
            "-H","Content-Type: application/json","--data",'{"probe":true}',
            "-w","\n%{http_code}",BASE+"/api/internal/social/events/"+route
        ],input="Authorization: Bearer "+token+"\n",capture_output=True,text=True,timeout=35)
        body,_,status=result.stdout.rpartition("\n")
        receipt={"passed":False,"curlExitCode":result.returncode,"httpStatus":int(status) if re.fullmatch(r"[0-9]{3}",status) else None}
        if result.returncode!=0 or status!="200":
            return {**receipt,"reason":"transport_or_http_failure"}
        data=json.loads(body)
        if not isinstance(data,dict):
            return {**receipt,"reason":"invalid_response"}
        gate="captureEnabled" if route=="process" else "dispatchEnabled"
        passed=data.get("status")=="probe" and data.get("identityOk") is True and data.get("runtimeEnabled") is False and data.get(gate) is False
        return {**receipt,"passed":passed,"reason":"verified_disabled" if passed else "identity_or_disabled_gate_unconfirmed"}
    except (OSError,ValueError,subprocess.TimeoutExpired):
        return {"passed":False,"reason":"transport_or_parse_failure"}

def probe(route,token):
    return probe_receipt(route,token)["passed"]

def set_azure(values):
    with tempfile.TemporaryDirectory(prefix="factsport-secret-") as d:
        path=os.path.join(d,"settings.json")
        fd=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:json.dump(values,f)
        run("az","webapp","config","appsettings","set","-g",RG,"-n",APP,"--settings","@"+path,"--only-show-errors","-o","none")

def set_github(name,value):
    p=subprocess.run(["gh","secret","set",name,"--repo",REPO],input=value,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    if p.returncode:raise RuntimeError("GitHub secret handoff failed for "+name+"; private output withheld")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--initialize-missing",action="store_true",help="explicitly authorize creating absent credentials only")
    p.add_argument("--staging-run",help="successful exact-head staging run containing new credential presence receipt")
    args=p.parse_args()
    settings,names=inventory()
    report={}
    for route,gh,az,field in PAIRS:
        value=settings.get(az)
        report[route]={"githubConfigured":gh in names,"azureConfigured":bool(value),"azureCredentialProbe":probe(route,value) if isinstance(value,str) and TOKEN.fullmatch(value) else False}
    print(json.dumps(report,indent=2),flush=True)
    if not args.initialize_missing:
        print("Inspection only; no settings changed.")
        return
    if not args.staging_run:raise RuntimeError("--staging-run required for safe initialization")
    flags=successful_preflight(args.staging_run)
    planned=[]
    for route,gh,az,field in PAIRS:
        value=settings.get(az)
        if gh in names:
            if not isinstance(value,str) or not TOKEN.fullmatch(value):raise RuntimeError("existing GitHub secret lacks a usable Azure counterpart; coordinate existing credential handoff, do not rotate")
            # Already configured: never overwrite either side.
            continue
        if value:
            if not isinstance(value,str) or not TOKEN.fullmatch(value):raise RuntimeError("existing Azure credential requires manual review")
            if flags[field] and not probe(route,value):raise RuntimeError("existing Worker credential does not match Azure; do not rotate")
            planned.append((gh,az,value,False))
        else:
            if flags[field]:raise RuntimeError("existing Worker credential requires recovery; refusing rotation")
            planned.append((gh,az,secrets.token_hex(32),True))
    if not planned:
        print("Both credential pairs already exist; no writes. Verify deployed probes.")
        return
    # Re-read before writes to detect unexpected operator changes.
    check_settings,check_names=inventory()
    for gh,az,value,create in planned:
        if gh in check_names or check_settings.get(az)!=settings.get(az):raise RuntimeError("credential inventory changed; stop without writes")
    # Azure first permits safe resumption if GitHub write fails. No flow states touched.
    new_values={az:value for gh,az,value,create in planned if create}
    if new_values:set_azure(new_values)
    after,_=inventory()
    if any(after.get(az)!=value for gh,az,value,create in planned):raise RuntimeError("Azure credential readback mismatch; no GitHub writes")
    for gh,az,value,create in planned:
        _,latest_names=inventory()
        if gh in latest_names:raise RuntimeError("GitHub secret appeared during handoff; refusing overwrite")
        set_github(gh,value)
        print("Configured missing credential: "+gh,flush=True)
    print("Credential handoff complete. Redeploy staging; verify probe receipts before any activation. No scheduler state changed.")

if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError) as exc:
        raise SystemExit("STOP: "+str(exc))
