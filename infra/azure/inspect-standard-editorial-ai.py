#!/usr/bin/env python3
"""Read-only editorial scheduler credential and receipt inspection.
Never creates drafts, invokes AI generation, modifies settings or prints secrets.
"""
import importlib.util
import json
from pathlib import Path
import subprocess
import re

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("credential_handoff",HERE/"prepare-match-social-credentials.py")
handoff=importlib.util.module_from_spec(spec)
spec.loader.exec_module(handoff)

def receipt(token,task,*,scheduler=False):
    if not isinstance(token,str) or not handoff.TOKEN.fullmatch(token):
        return {"passed":False,"reason":"credential_missing_or_invalid"}
    if task not in ("editorial-preview","match-analysis","results-roundup"):
        raise ValueError("unexpected task")
    try:
        result=subprocess.run([
          "curl","-q","-sS","--max-time","30","--proto","=https","--max-redirs","0",
          "--max-filesize","32768","-H","@-","-H","Content-Type: application/json",
          "--data",json.dumps({"task":task,"dryRun":True,"receiptOnly":True}),
          "-w","\n%{http_code}",handoff.BASE+"/api/internal/editorial-ai/generate"
        ],input="Authorization: Bearer "+token+"\n",capture_output=True,text=True,timeout=35)
        body,_,status=result.stdout.rpartition("\n")
        report={"passed":False,"httpStatus":int(status) if re.fullmatch(r"[0-9]{3}",status) else None}
        if result.returncode or status!="200":return {**report,"reason":"transport_or_http_failure"}
        data=json.loads(body)
        if not isinstance(data,dict) or data.get("ok") is not True or data.get("receiptOnly") is not True or data.get("task")!=task or not isinstance(data.get("receipts"),list):
            return {**report,"reason":"receipt_not_confirmed"}
        if scheduler and (data.get("schedulerCredential") is not True or data.get("schedulerExecutionEnabled") is not False):
            return {**report,"reason":"independent_disabled_scheduler_not_confirmed"}
        return {**report,"passed":True,"recentReceiptCount":len(data["receipts"])}
    except (OSError,ValueError,subprocess.TimeoutExpired):
        return {"passed":False,"reason":"transport_or_parse_failure"}

def main():
    settings,names=handoff.inventory()
    token=settings.get("FACTSPORT_STANDARD_EDITORIAL_AI_TOKEN")
    result={"githubCredentialConfigured":"FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN" in names,
      "independentGithubCredentialConfigured":"FACTSPORT_EDITORIAL_SCHEDULER_TOKEN" in names,
      "azureCredentialConfigured":bool(token),
      "flowDisabled":settings.get("Workflows.editorial-ai.FlowState")=="Disabled",
      "executionGateFalse":settings.get("FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED")=="false",
      "receiptChecks":{task:receipt(token,task,scheduler="FACTSPORT_EDITORIAL_SCHEDULER_TOKEN" in names) for task in ("editorial-preview","match-analysis","results-roundup")}}
    print(json.dumps(result,indent=2))
    print("Inspection only. No generation, publication or settings changes.")

if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError) as exc:
        raise SystemExit("STOP: "+str(exc))
