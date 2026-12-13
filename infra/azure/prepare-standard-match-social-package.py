#!/usr/bin/env python3
"""Add two disabled-by-setting Standard workflow candidates to a verified base ZIP.
No Azure calls, secret reads, resource changes or deployment.
"""
import argparse
from copy import copy
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import zipfile

CANDIDATES=("match-social-process","match-social-dispatch")
REQUIRED={"factsport-v2-staging","sports-sync"}
MAX_BYTES=64*1024*1024

def safe_entries(z):
    entries={}
    total=0
    for info in z.infolist():
        name=info.filename
        p=PurePosixPath(name)
        if not name or "\\" in name or p.is_absolute() or any(x in ("",".","..") for x in name.rstrip("/").split("/")) or ":" in name or name in entries:
            raise ValueError("unsafe or duplicate ZIP path")
        if stat.S_ISLNK(info.external_attr>>16) or info.flag_bits&1:
            raise ValueError("symlink or encrypted ZIP entry")
        if p.name.lower() in ("local.settings.json",".env",".env.local") or p.suffix.lower() in (".pem",".pfx",".key"):
            raise ValueError("credential-like file is not allowed in deployment package")
        total+=info.file_size
        if total>MAX_BYTES:raise ValueError("base ZIP exceeds reviewed size bound")
        entries[name]=info
    return entries

def workflow_names(entries):
    return {p.parts[0] for name in entries if len((p:=PurePosixPath(name)).parts)==2 and p.name=="workflow.json"}

def build(base,inventory,output,settings,source,editorial=False,article_dispatch=False):
    if editorial and article_dispatch:raise ValueError('choose one additive package mode')
    candidates=('editorial-ai',) if editorial else CANDIDATES
    required=REQUIRED|set(CANDIDATES) if editorial else REQUIRED
    disable_settings={'Workflows.editorial-ai.FlowState':'Disabled','FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED':'false'} if editorial else {'Workflows.match-social-process.FlowState':'Disabled','Workflows.match-social-dispatch.FlowState':'Disabled','FACTSPORT_STANDARD_MATCH_SOCIAL_PROCESS_ENABLED':'false','FACTSPORT_STANDARD_MATCH_SOCIAL_DISPATCH_ENABLED':'false'}
    if article_dispatch:
        candidates=('article-social-dispatch',)
        required=REQUIRED|set(CANDIDATES)|{'editorial-ai'}
        disable_settings={'Workflows.article-social-dispatch.FlowState':'Disabled','FACTSPORT_STANDARD_ARTICLE_SOCIAL_DISPATCH_ENABLED':'false'}
    if output.exists() or settings.exists() or output.resolve()==settings.resolve():
        raise ValueError("output already exists; no overwrite")
    raw=json.loads(inventory.read_text())
    if raw.get("hasNextPage") is not False or not isinstance(raw.get("workflows"),list):
        raise ValueError("complete sanitized Standard inventory required")
    names=[]
    for item in raw["workflows"]:
        name=item["name"].split("/")[-1]
        if not name or "/" in name or item["kind"].lower()!="stateful" or item["state"].lower() not in ("enabled","disabled"):
            raise ValueError("unrecognized existing workflow")
        names.append(name)
    deployed=set(names)
    if len(names)!=len(deployed) or not required<=deployed or deployed.intersection(candidates):
        raise ValueError("unexpected existing workflow inventory; do not overwrite")
    with zipfile.ZipFile(base) as z:
        entries=safe_entries(z)
        if "host.json" not in entries or "connections.json" not in entries or "parameters.json" not in entries or workflow_names(entries)!=deployed:
            raise ValueError("base package does not exactly match deployed workflow inventory")
        if z.testzip() is not None:
            raise ValueError('base ZIP failed integrity check')
        additions={}
        for name in candidates:
            data=(source/name/"workflow.json").read_bytes()
            w=json.loads(data)
            actions=w["definition"]["actions"]
            gate_ok=(all(a.get("expression","").startswith("@and(equals(appsetting('FACTSPORT_STANDARD_EDITORIAL_AI_ENABLED'),'true'),") for a in actions.values() if a.get("type")=="If") and sum(a.get("type")=="If" for a in actions.values())==4) if editorial else "Explicit_staging_gate" in actions
            if article_dispatch:
                gate_ok=actions.get('Explicit_staging_gate',{}).get('expression')=="@equals(appsetting('FACTSPORT_STANDARD_ARTICLE_SOCIAL_DISPATCH_ENABLED'),'true')"
            if w.get("kind")!="Stateful" or not gate_ok:
                raise ValueError("candidate missing independent enable gate")
            additions[name+"/workflow.json"]=data
        with zipfile.ZipFile(output,"x",compression=zipfile.ZIP_DEFLATED) as out:
            for name,info in entries.items():
                # writestr mutates ZipInfo offsets and flags; never reuse input metadata.
                out.writestr(copy(info),z.read(info))
            for name,data in additions.items():out.writestr(name,data)
        with zipfile.ZipFile(output) as check:
            if workflow_names(safe_entries(check))!=deployed|set(candidates) or any(z.read(info)!=check.read(name) for name,info in entries.items()):
                raise ValueError("existing package preservation failed")
    with settings.open("x") as f:
        json.dump(disable_settings,f,indent=2)
        f.write("\n")
    print(json.dumps({"existingWorkflows":sorted(deployed),"addedWorkflows":list(candidates),
      "sha256":hashlib.sha256(output.read_bytes()).hexdigest(),"deployPerformed":False,"settingsApplied":False},indent=2))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--base",type=Path,required=True,help="exact currently deployed full Standard project ZIP")
    p.add_argument("--inventory",type=Path,required=True,help="fresh sanitized Standard workflow inventory")
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--settings",type=Path,required=True)
    p.add_argument("--editorial",action="store_true",help="add disabled editorial-ai only to the already deployed four-workflow package")
    p.add_argument("--article-dispatch",action="store_true",help="add disabled article-social-dispatch to the five-workflow Standard package")
    a=p.parse_args()
    source="logic-standard-article-social-candidate" if a.article_dispatch else "logic-standard-editorial-candidate" if a.editorial else "logic-standard-social-candidate"
    try:build(a.base,a.inventory,a.output,a.settings,Path(__file__).parent/source,editorial=a.editorial,article_dispatch=a.article_dispatch)
    except (ValueError,KeyError,TypeError,OSError,zipfile.BadZipFile) as e:
        p.exit(1,"STOP: package validation failed; do not deploy. "+str(e)+"\n")
if __name__=="__main__":main()
