#!/usr/bin/env python3
"""Read-only Standard match scheduler inventory and disabled acceptance receipt.

Does not deploy, change app settings, trigger workflows or download secure actions.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import os
import re

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("credential_handoff",HERE/"prepare-match-social-credentials.py")
handoff=importlib.util.module_from_spec(spec)
spec.loader.exec_module(handoff)
CANDIDATES={"match-social-process","match-social-dispatch"}
REQUIRED={"factsport-v2-staging","sports-sync"}

def normalized(raw):
    if not isinstance(raw,dict) or not isinstance(raw.get("value"),list) or raw.get("nextLink"):
        raise RuntimeError("complete Standard workflow inventory required")
    names={}
    for item in raw["value"]:
        p=item.get("properties",{})
        name=item.get("name","").split("/")[-1]
        kind=item.get("kind") or p.get("kind")
        state=p.get("flowState") or item.get("flowState") or p.get("state") or item.get("state")
        if not re.fullmatch(r"[A-Za-z0-9_-]+",name) or name in names or str(kind).lower()!="stateful" or str(state).lower() not in ("enabled","disabled"):
            raise RuntimeError("unexpected workflow name, kind, or state")
        names[name]={"name":name,"kind":"Stateful","state":state.capitalize()}
    if not REQUIRED<=names.keys():
        raise RuntimeError("required existing Standard workflows missing")
    return {"hasNextPage":False,"workflows":[names[k] for k in sorted(names)]}

def compare(before,after):
    if before.get("hasNextPage") is not False or after.get("hasNextPage") is not False:
        raise RuntimeError("complete inventory required")
    old={w["name"]:w for w in before["workflows"]}
    new={w["name"]:w for w in after["workflows"]}
    if len(old)!=len(before["workflows"]) or len(new)!=len(after["workflows"]) or not REQUIRED<=old.keys() or CANDIDATES&old.keys():
        raise RuntimeError("invalid baseline inventory")
    if new.keys()!=old.keys()|CANDIDATES or any(new[k]!=v for k,v in old.items()):
        raise RuntimeError("existing workflow inventory/state changed")
    if any(new[k]!={"name":k,"kind":"Stateful","state":"Disabled"} for k in CANDIDATES):
        raise RuntimeError("candidate workflow state is not Disabled")
    return True

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--save-inventory",type=Path,help="write sanitized inventory to a new private file")
    p.add_argument("--verify-against",type=Path,help="compare post-deployment inventory with saved baseline")
    args=p.parse_args()
    settings,gh=handoff.inventory()
    app_id=handoff.run("az","resource","show","-g",handoff.RG,"-n",handoff.APP,"--resource-type","Microsoft.Web/sites","--query","id","-o","tsv").strip()
    if not re.fullmatch(r"/subscriptions/[0-9a-fA-F-]{36}/resourcegroups/"+handoff.RG+r"/providers/microsoft.web/sites/"+handoff.APP,app_id,re.IGNORECASE):
        raise RuntimeError("unexpected Standard resource ID")
    raw=handoff.read_json("az","rest","--method","get","--url","https://management.azure.com"+app_id+"/workflows?api-version=2025-03-01","--only-show-errors","-o","json")
    inventory=normalized(raw)
    names={w["name"] for w in inventory["workflows"]}
    present=CANDIDATES&names
    report={"inventory":inventory,"candidateStatus":"absent" if not present else "both_present" if present==CANDIDATES else "partial",
      "credentials":{},"executionSettings":{}}
    for route,github,azure,_ in handoff.PAIRS:
        token=settings.get(azure)
        report["credentials"][route]={"githubConfigured":github in gh,"azureConfigured":bool(token),
          "disabledWorkerProbePassed":isinstance(token,str) and bool(handoff.TOKEN.fullmatch(token)) and handoff.probe(route,token)}
        name="match-social-"+route
        flow=settings.get("Workflows."+name+".FlowState")
        gate=settings.get("FACTSPORT_STANDARD_MATCH_SOCIAL_"+route.upper()+"_ENABLED")
        report["executionSettings"][route]={"flowDisabled":flow=="Disabled","executionGateFalse":gate=="false",
          "flowSettingAbsent":flow is None,"executionSettingAbsent":gate is None}
    print(json.dumps(report,indent=2),flush=True)
    if args.verify_against:
        compare(json.loads(args.verify_against.read_text()),inventory)
        if not all(r["flowDisabled"] and r["executionGateFalse"] for r in report["executionSettings"].values()):
            raise RuntimeError("candidate disable settings not verified")
        if not all(r["githubConfigured"] and r["azureConfigured"] and r["disabledWorkerProbePassed"] for r in report["credentials"].values()):
            raise RuntimeError("both scheduler credential probes must pass")
        print("Disabled scheduler inventory and credential acceptance passed. Definition parity and run receipts remain separate.")
    if args.save_inventory:
        fd=os.open(args.save_inventory,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,"w") as f:json.dump(inventory,f,indent=2)
    print("Read-only inspection complete; no settings or workflow states changed.")

if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError) as exc:raise SystemExit("STOP: "+str(exc))
