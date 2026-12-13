#!/usr/bin/env python3
"""Initialize a separate scheduler token only; never rotate the operator token."""
import argparse
import importlib.util
import json
from pathlib import Path
import re
import secrets

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("editorial_inspector",HERE/"inspect-standard-editorial-ai.py")
inspector=importlib.util.module_from_spec(spec)
spec.loader.exec_module(inspector)
h=inspector.handoff
GH="FACTSPORT_EDITORIAL_SCHEDULER_TOKEN"
AZ="FACTSPORT_STANDARD_EDITORIAL_AI_TOKEN"
OLD="FACTSPORT_MEDIA_AI_AUTOMATION_TOKEN"
DISABLED={"Workflows.editorial-ai.FlowState":"Disabled","FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED":"false"}

def safe(settings,names):
    if OLD not in names:raise RuntimeError("existing operator credential absent; stop")
    if any(k in settings and settings[k]!=v for k,v in DISABLED.items()):raise RuntimeError("unexpected editorial flow or gate state")
    if not all(h.probe(route,settings.get(az)) for route,_,az,_ in h.PAIRS):raise RuntimeError("match social disabled probes not confirmed")

def initialize():
    settings,names=h.inventory()
    safe(settings,names)
    existing=settings.get(AZ)
    if GH in names:
        if not isinstance(existing,str) or not re.fullmatch(r"[a-f0-9]{64}",existing):raise RuntimeError("independent GitHub credential exists but Azure counterpart unavailable; do not rotate")
        print("Both settings exist. No changes. Redeploy staging if needed, then run the receipt inspector.")
        return
    if existing:raise RuntimeError("Azure token already exists; refusing to overwrite or copy an unknown credential")
    token=secrets.token_hex(32)
    latest,latest_names=h.inventory()
    safe(latest,latest_names)
    if GH in latest_names or latest.get(AZ)!=existing or any(latest.get(k)!=settings.get(k) for k in DISABLED):raise RuntimeError("inventory changed; stop")
    h.set_azure({AZ:token,**DISABLED})
    after,after_names=h.inventory()
    if after.get(AZ)!=token or any(after.get(k)!=v for k,v in DISABLED.items()) or GH in after_names:raise RuntimeError("Azure readback or GitHub inventory changed; stop")
    try:h.set_github(GH,token)
    except RuntimeError:
        raise RuntimeError("Azure token saved but GitHub write failed; use explicit recovery after inspecting inventory, do not rotate")
    print("Independent editorial scheduler credential configured in Azure and GitHub; existing operator token preserved.")
    print("Execution remains disabled. Redeploy staging, then run inspect-standard-editorial-ai.py.")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--initialize-missing",action="store_true",required=True)
    p.parse_args()
    initialize()

if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError) as exc:raise SystemExit("STOP: "+str(exc))
