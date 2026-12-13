#!/usr/bin/env python3
"""Supply the existing editorial token through a hidden terminal prompt.

Never reads GitHub secret values, rotates credentials, invokes generation,
enables a flow, or deploys a package.
"""
import argparse
import getpass
import importlib.util
import json
from pathlib import Path
import warnings

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("editorial_inspector",HERE/"inspect-standard-editorial-ai.py")
inspector=importlib.util.module_from_spec(spec)
spec.loader.exec_module(inspector)
handoff=inspector.handoff
KEY="FACTSPORT_STANDARD_EDITORIAL_AI_TOKEN"
GITHUB_KEY="FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN"
DISABLED={"Workflows.editorial-ai.FlowState":"Disabled","FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED":"false"}
TASKS=("editorial-preview","match-analysis","results-roundup")

def require_safe_settings(settings,names):
    if GITHUB_KEY not in names:
        raise RuntimeError("existing GitHub editorial credential missing; separate recovery required")
    for key,value in DISABLED.items():
        if key in settings and settings[key]!=value:
            raise RuntimeError("unexpected editorial flow or gate state; refusing changes")
    if not all(handoff.probe(route,settings.get(az)) for route,_,az,_ in handoff.PAIRS):
        raise RuntimeError("existing match social disabled-state probes did not pass")

def verify(token):
    if not isinstance(token,str) or not handoff.TOKEN.fullmatch(token):
        raise RuntimeError("credential format invalid; no settings changed")
    checks={task:inspector.receipt(token,task) for task in TASKS}
    if not all(r["passed"] for r in checks.values()):
        raise RuntimeError("existing credential was not accepted for every receipt check; no settings changed")
    return checks

def sync():
    settings,names=handoff.inventory()
    require_safe_settings(settings,names)
    existing=settings.get(KEY)
    if existing:
        print(json.dumps({"alreadyConfigured":True,"receiptChecks":verify(existing),"settingsChanged":False},indent=2))
        return
    if KEY in settings and settings[KEY] not in ("",None):
        raise RuntimeError("unexpected existing editorial credential")
    with warnings.catch_warnings():
        warnings.simplefilter("error",getpass.GetPassWarning)
        token=getpass.getpass("Existing editorial automation token (hidden): ")
    checks=verify(token)
    latest,latest_names=handoff.inventory()
    require_safe_settings(latest,latest_names)
    if latest.get(KEY)!=settings.get(KEY) or any(latest.get(k)!=settings.get(k) for k in DISABLED):
        raise RuntimeError("editorial settings changed during verification; refusing overwrite")
    handoff.set_azure({KEY:token,**DISABLED})
    after,after_names=handoff.inventory()
    if after.get(KEY)!=token or any(after.get(k)!=v for k,v in DISABLED.items()):
        raise RuntimeError("Azure readback not confirmed; inspect settings before retrying")
    require_safe_settings(after,after_names)
    checks=verify(after[KEY])
    print(json.dumps({"azureCredentialConfigured":True,"flowDisabled":True,"executionGateFalse":True,"receiptChecks":checks},indent=2))
    print("Existing credential synchronized. No generation, publication or deployment.")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--sync-existing",action="store_true",required=True,help="authorize adding the existing token to the missing Azure setting and set editorial gates off")
    p.parse_args()
    sync()

if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError,getpass.GetPassWarning,EOFError) as exc:
        raise SystemExit("STOP: "+str(exc))
