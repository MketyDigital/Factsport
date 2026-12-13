#!/usr/bin/env python3
"""Enable only the existing staging editorial scheduler after an exact-head deployment.
This starts scheduled, potentially paid draft generation. It does not publish articles.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import subprocess

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("handoff",HERE/"prepare-match-social-credentials.py")
h=importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)
FLOW="Workflows.editorial-ai.FlowState"
GATE="FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED"
TOKEN="FACTSPORT_STANDARD_EDITORIAL_AI_TOKEN"
TASKS=("editorial-preview","match-analysis","results-roundup")
DISABLED={FLOW:"Disabled",GATE:"false"}
ENABLED={FLOW:"Enabled",GATE:"true"}

def receipt(token,task):
    if not isinstance(token,str) or not re.fullmatch(r"[a-f0-9]{64}",token):
        raise RuntimeError("independent Azure scheduler credential missing or invalid")
    result=subprocess.run(["curl","-q","-sS","--max-time","30","--proto","=https","--max-redirs","0",
      "--max-filesize","32768","-H","@-","-H","Content-Type: application/json",
      "--data",json.dumps({"task":task,"dryRun":True,"receiptOnly":True}),
      "-w","\n%{http_code}",h.BASE+"/api/internal/editorial-ai/generate"],
      input="Authorization: Bearer "+token+"\n",capture_output=True,text=True,timeout=35)
    body,_,status=result.stdout.rpartition("\n")
    if result.returncode or status!="200":raise RuntimeError("independent scheduler receipt unavailable")
    data=json.loads(body)
    if data.get("ok") is not True or data.get("task")!=task or data.get("receiptOnly") is not True or data.get("schedulerCredential") is not True or data.get("schedulerExecutionEnabled") is not True or not isinstance(data.get("receipts"),list):
        raise RuntimeError("deployed independent scheduler execution gate not confirmed")
    if any(row.get("status") in ("needs_reconciliation","generating") for row in data["receipts"]):
        raise RuntimeError("recent generation requires reconciliation")
    return {"task":task,"executionEnabled":True,"recentReceiptCount":len(data["receipts"])}

def activate(run_id,release_prepared=False,motion_prepared=False):
    h.successful_preflight(run_id,release_prepared=release_prepared,motion_prepared=motion_prepared)
    before,names=h.inventory()
    if "FACTSPORT_EDITORIAL_SCHEDULER_TOKEN" not in names:raise RuntimeError("independent GitHub scheduler credential absent")
    if any(before.get(k)!=v for k,v in DISABLED.items()):
        raise RuntimeError("expected disabled editorial settings; inspect existing state")
    checks=[receipt(before.get(TOKEN),task) for task in TASKS]
    after,_=h.inventory()
    if after.get(TOKEN)!=before.get(TOKEN) or any(after.get(k)!=v for k,v in DISABLED.items()):
        raise RuntimeError("editorial settings changed during preflight")
    h.set_azure(ENABLED)
    final,_=h.inventory()
    if any(final.get(k)!=v for k,v in ENABLED.items()):
        raise RuntimeError("editorial activation readback failed; inspect and disarm")
    if final.get(TOKEN)!=before.get(TOKEN) or any(final.get(k)!=v for k,v in after.items() if k not in ENABLED):
        raise RuntimeError("unexpected other setting change; inspect before continuing")
    print(json.dumps({"editorialSettingsEnabled":True,"receiptChecks":checks,"otherExistingSettingsUnchanged":True},indent=2))
    print("Staging editorial scheduler configured. Check workflow run history and draft receipts. Human review remains required.")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--enable",action="store_true")
    p.add_argument("--disable",action="store_true")
    p.add_argument("--staging-run")
    p.add_argument("--release-prepared",action="store_true",help="verify combined release runtime readiness with database switches still off")
    p.add_argument("--motion-prepared",action="store_true")
    args=p.parse_args()
    if args.enable==args.disable:raise RuntimeError("choose exactly one action")
    if args.disable:
        h.inventory()
        h.set_azure(DISABLED)
        after,_=h.inventory()
        if any(after.get(k)!=v for k,v in DISABLED.items()):raise RuntimeError("disable readback failed")
        print("Staging editorial scheduler settings disabled.")
    else:
        if not args.staging_run:raise RuntimeError("successful exact-head staging deployment receipt required")
        activate(args.staging_run,args.release_prepared,args.motion_prepared)
if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError,subprocess.TimeoutExpired) as exc:
        raise SystemExit("STOP: "+str(exc))
