#!/usr/bin/env python3
"""Prepare/disable the three existing staging social Azure schedulers.
The separate owner database switch is the last activation boundary.
"""
import argparse
import importlib.util
import json
from pathlib import Path
import subprocess

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("handoff",HERE/"prepare-match-social-credentials.py")
h=importlib.util.module_from_spec(spec)
spec.loader.exec_module(h)
FLOWS={
 "match-social-process":"FACTSPORT_STANDARD_MATCH_SOCIAL_PROCESS_ENABLED",
 "match-social-dispatch":"FACTSPORT_STANDARD_MATCH_SOCIAL_DISPATCH_ENABLED",
 "article-social-dispatch":"FACTSPORT_STANDARD_ARTICLE_SOCIAL_DISPATCH_ENABLED",
}

def settings(enabled):
    return {k:v for name,gate in FLOWS.items() for k,v in (
      ("Workflows."+name+".FlowState","Enabled" if enabled else "Disabled"),
      (gate,"true" if enabled else "false"))}

def probe(path,token):
    if not isinstance(token,str) or not h.TOKEN.fullmatch(token):raise RuntimeError("scheduler credential missing")
    r=subprocess.run(["curl","-q","-sS","--max-time","30","--proto","=https","--max-redirs","0",
      "--max-filesize","4096","-H","@-","-H","Content-Type: application/json",
      "--data",'{"probe":true}',"-w","\n%{http_code}",h.BASE+path],
      input="Authorization: Bearer "+token+"\n",capture_output=True,text=True,timeout=35)
    body,_,status=r.stdout.rpartition("\n")
    if r.returncode or status!="200":raise RuntimeError("scheduler probe unavailable")
    data=json.loads(body)
    if data.get("status")!="probe" or data.get("identityOk") is not True or data.get("runtimeEnabled") is not True:raise RuntimeError("prepared runtime not confirmed")
    return data

def prepare(run_id,motion_prepared=False):
    h.successful_preflight(run_id,release_prepared=True,motion_prepared=motion_prepared)
    before,names=h.inventory()
    if any(before.get(k)!=v for k,v in settings(False).items()):raise RuntimeError("expected all three social schedulers disabled")
    for route,gh,az,_ in h.PAIRS:
        if gh not in names:raise RuntimeError("GitHub credential missing")
        check=probe("/api/internal/social/events/"+route,before.get(az))
        if check.get("captureEnabled" if route=="process" else "dispatchEnabled") is not False:raise RuntimeError("database execution switch not closed")
    article=probe("/api/internal/social/claim",before.get("FACTSPORT_STANDARD_SOCIAL_DISPATCH_TOKEN"))
    if article.get("releasePrepared") is not True or article.get("canaryOnly") is not True:raise RuntimeError("article release hold not confirmed")
    latest,_=h.inventory()
    if latest!=before:raise RuntimeError("settings changed during preflight")
    h.set_azure(settings(True))
    final,_=h.inventory()
    if any(final.get(k)!=v for k,v in settings(True).items()):raise RuntimeError("scheduler setting readback failed")
    if any(final.get(k)!=v for k,v in latest.items() if k not in settings(True)):raise RuntimeError("unexpected other setting change")
    print("Three existing social schedulers prepared; database gates remain closed. No provider delivery requested.")

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--prepare",action="store_true")
    p.add_argument("--disable",action="store_true")
    p.add_argument("--staging-run")
    p.add_argument("--motion-prepared",action="store_true")
    a=p.parse_args()
    if a.prepare==a.disable:raise RuntimeError("choose exactly one action")
    if a.prepare:
        if not a.staging_run:raise RuntimeError("exact staging run required")
        prepare(a.staging_run,a.motion_prepared)
    else:
        h.inventory()
        h.set_azure(settings(False))
        after,_=h.inventory()
        if any(after.get(k)!=v for k,v in settings(False).items()):raise RuntimeError("disable readback failed")
        print("Three social schedulers disabled; pause the database gate independently.")
if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError,TypeError,subprocess.TimeoutExpired) as exc:raise SystemExit("STOP: "+str(exc))
