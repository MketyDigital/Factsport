#!/usr/bin/env bash
# Stage the two reviewed workflows DISABLED into the existing empty WS1 app.
# Never provision resources, rotate tokens, enable a workflow or alter Consumption.
set -euo pipefail
set +x
umask 077
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
M="$HERE/logic-standard-staging-manifest.json"
RG=rg-factsport-v2-staging
APP=la-factsport-standard-staging
SOURCE=la-factsport-media-sports-sync-staging
fail(){ echo "STOP: $*" >&2; exit 1; }
[[ "${FACTSPORT_CONFIRM_STANDARD_STAGE:-}" == DEPLOY-BOTH-DISABLED ]] || fail "Explicit staging deployment confirmation is required."
for cmd in az jq python3 zip; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
[[ "$(git branch --show-current)" == refactor/factsport-v2 ]] || fail "Check out the reviewed refactor branch."
[[ -z "$(git status --porcelain)" ]] || fail "Use a clean reviewed repository checkout."
az logicapp deployment source config-zip --help >/dev/null || fail "The Azure CLI Logic Apps Standard extension is required."
bash "$HERE/inspect-logic-standard-staging.sh" || fail "Inspection/parity did not pass; no deployment."
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# Both settings and source responses can contain secrets. Never send their raw bodies to stdout.
az resource show -g "$RG" -n "$SOURCE" --resource-type Microsoft.Logic/workflows --only-show-errors -o json > "$TMP/source.json"
az webapp config appsettings list -g "$RG" -n "$APP" --only-show-errors -o json > "$TMP/current-settings.json"
APP_ID="$(az resource show -g "$RG" -n "$APP" --resource-type Microsoft.Web/sites --query id -o tsv)"
[[ -n "$APP_ID" ]] || fail "Target identity missing."
# Prefer existing values; when Azure redacts SecureString values, require
# original values from the operator's approved secret store, not regenerated ones.
python3 - "$M" "$TMP/source.json" "$TMP/current-settings.json" "$TMP/settings.json" "${FACTSPORT_STANDARD_HANDOFF_PATH:-}" <<'PY'
import json, sys, re, getpass, os, stat
manifest, source, current = [json.load(open(path)) for path in sys.argv[1:4]]
handoff={}
if sys.argv[5]:
    path=sys.argv[5]
    mode=os.lstat(path)
    if not stat.S_ISREG(mode.st_mode) or mode.st_uid != os.getuid() or stat.S_IMODE(mode.st_mode) != 0o600:
        sys.exit("STOP: private local handoff must be a regular owner-only file")
    handoff=json.load(open(path))
    if set(handoff)!={"scheduleToken","espnSyncToken","footballDataResultToken","espnCupSyncToken","competitionSyncToken"}:
        sys.exit("STOP: incomplete staging credential handoff")
if source["properties"]["state"] != "Enabled":
    sys.exit("STOP: source sports scheduler is not Enabled")
entries=next(w["bindings"] for w in manifest["workflows"] if w["name"]=="sports-sync")
params=source["properties"]["parameters"]
existing={item["name"]:item.get("value") for item in current}
expected_urls={
    "scheduleWorkerUrl":"https://factsport-v2-schedule-sync.dry-glitter-7e16.workers.dev",
    "espnWriterUrl":"https://factsport-v2-espn-live-sync.dry-glitter-7e16.workers.dev",
    "espnCupFixtureWorkerUrl":"https://factsport-v2-espn-cup-fixture-sync.dry-glitter-7e16.workers.dev",
    "competitionWorkerUrl":"https://factsport-v2-competition-sync.dry-glitter-7e16.workers.dev"
}
out={}
for param,binding in entries.items():
    name=binding["setting"]
    value=params.get(param,{}).get("value")
    if binding["secret"]:
        def valid(v):
            return isinstance(v,str) and re.fullmatch(r"[A-Za-z0-9._~-]{32,4096}",v) is not None
        if handoff:
            candidate=handoff[param]
            if not valid(candidate):
                sys.exit("STOP: invalid synchronized staging credential handoff")
            if valid(value) and value != candidate:
                sys.exit("STOP: ARM returned a different secure parameter than the handoff")
            value=candidate
        if not valid(value):
            # Values are normally redacted by ARM GET; do not assume that a
            # target setting is identical to the live source or rotate it.
            try:
                value=getpass.getpass("Existing "+param+" (hidden; Enter to abort if unavailable): ")
            except (EOFError, KeyboardInterrupt):
                sys.exit("STOP: existing secure parameter unavailable")
        if not valid(value):
            sys.exit("STOP: existing secure parameter unavailable or invalid; no settings changed")
    elif value != expected_urls.get(param):
        sys.exit("STOP: deployed staging Worker origin differs from reviewed source")
    if name in existing and existing[name] not in (None,"",value):
        sys.exit("STOP: target already has a different value for "+name+"; review before overwriting")
    out[name]=value
for workflow in manifest["workflows"]:
    name="Workflows."+workflow["name"]+".FlowState"
    if name in existing and existing[name] not in (None,"","Disabled"):
        sys.exit("STOP: unexpected target flow state setting")
    out[name]="Disabled"
json.dump(out,open(sys.argv[4],"w"))
print("Reviewed origins and five existing secure parameters collected; no values printed.")
PY
# Package exact tracked project files only. No connection strings or settings included.
(
 cd "$HERE/logic-standard-staging"
 zip -q "$TMP/workflows.zip" host.json connections.json parameters.json factsport-v2-staging/workflow.json sports-sync/workflow.json
)
# Recheck inventory before first write, fail closed if any other workflow exists.
inventory() {
 az rest --method get --url "https://management.azure.com${APP_ID}/workflows?api-version=2025-03-01" --only-show-errors -o json > "$TMP/inventory.json"
 jq -e -f "$HERE/standard-workflow-inventory.jq" "$TMP/inventory.json" > "$TMP/summary.json"
}
inventory
jq -e '.hasNextPage==false and (.workflows|length)==0' "$TMP/summary.json" >/dev/null || fail "Target no longer empty."
# App settings are encrypted at rest. Keep secure I/O on all HTTP actions.
# No new Key Vault or managed identity is created by this handoff.
az webapp config appsettings set -g "$RG" -n "$APP" --settings "@$TMP/settings.json" --only-show-errors -o none > "$TMP/settings-apply.log" 2>&1 || fail "Target app settings write failed (private output withheld). Consumption unchanged."
az webapp config appsettings list -g "$RG" -n "$APP" --only-show-errors -o json > "$TMP/applied.json"
python3 - "$TMP/settings.json" "$TMP/applied.json" <<'PY'
import json,sys
expected=json.load(open(sys.argv[1]))
actual={x["name"]:x.get("value") for x in json.load(open(sys.argv[2]))}
if any(actual.get(k)!=v for k,v in expected.items()):
    sys.exit("STOP: target settings read-back mismatch; no ZIP deployed")
print("Target app settings verified, both workflow states Disabled; no values printed.")
PY
az logicapp deployment source config-zip -g "$RG" -n "$APP" --src "$TMP/workflows.zip" --only-show-errors -o none > "$TMP/deploy.log" 2>&1 || fail "ZIP deployment failed; target settings remain Disabled, Consumption unchanged."
for attempt in $(seq 1 18); do
 if inventory && jq -e '.hasNextPage==false and (.workflows|length)==2 and ([.workflows[]|.name|split("/")[-1]]|sort)==["factsport-v2-staging","sports-sync"] and all(.workflows[];(.kind|ascii_downcase)=="stateful" and (.state|ascii_downcase)=="disabled")' "$TMP/summary.json" >/dev/null; then
    cat "$TMP/summary.json"
    break
 fi
 [[ "$attempt" != 18 ]] || fail "Runtime state not verified; inspect Standard Workflows portal. Do not enable either workflow."
 sleep 5
done
az resource show -g "$RG" -n "$SOURCE" --resource-type Microsoft.Logic/workflows --query properties.state -o tsv | grep -Fxq Enabled || fail "Unexpected source sports state."
az resource show -g "$RG" -n la-factsport-v2-staging --resource-type Microsoft.Logic/workflows --query properties.state -o tsv | grep -Fxq Disabled || fail "Unexpected source healthcheck state."
bash "$HERE/verify-logic-standard-staging-deployed.sh"
echo 'STANDARD STAGING COMPLETE: both Stateful workflows deployed Disabled; Consumption sports remains Enabled; healthcheck remains Disabled.'
