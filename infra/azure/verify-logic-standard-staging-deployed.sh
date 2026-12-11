#!/usr/bin/env bash
# Read-only receipt for the existing Standard deployment. Never rotate, redeploy,
# expose parameters, activate workflows, or alter the Consumption scheduler.
set -euo pipefail
set +x
umask 077
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
RG=rg-factsport-v2-staging
APP=la-factsport-standard-staging
M="$HERE/logic-standard-staging-manifest.json"
fail(){ echo "STOP: $*" >&2; exit 1; }
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
az resource show -g "$RG" -n "$APP" --resource-type Microsoft.Web/sites --only-show-errors -o json > "$TMP/app.json"
jq -e '.name=="la-factsport-standard-staging" and (.kind|contains("workflowapp")) and .properties.state=="Running" and .properties.httpsOnly==true and .properties.defaultHostName=="la-factsport-standard-staging.azurewebsites.net" and (.properties.serverFarmId|ascii_downcase|endswith("/resourcegroups/rg-factsport-v2-staging/providers/microsoft.web/serverfarms/asp-factsport-logic-standard-staging"))' "$TMP/app.json" >/dev/null || fail "Target app identity/state mismatch"
APP_ID="$(jq -r .id "$TMP/app.json")"
# Documented Web Apps List Workflows API, with explicit flowState and health fields.
az rest --method get --url "https://management.azure.com${APP_ID}/workflows?api-version=2025-03-01" --only-show-errors -o json > "$TMP/inventory.json"
jq -e -f "$HERE/standard-workflow-inventory.jq" "$TMP/inventory.json" > "$TMP/summary.json" || fail "Unrecognized workflow inventory; inspect portal Workflows"
cat "$TMP/summary.json"
jq -e '.hasNextPage==false and ([.workflows[]|.name|split("/")[-1]]|sort)==["factsport-v2-staging","sports-sync"] and all(.workflows[];(.kind|ascii_downcase)=="stateful" and (.state|ascii_downcase)=="disabled")' "$TMP/summary.json" >/dev/null || fail "Expected two Stateful Disabled workflows; do not enable anything"
jq '{health:[.value[] | {name,health:(.properties.health.state // "Unknown"),errorCode:(.properties.health.error.code // null)}]}' "$TMP/inventory.json"
jq -e 'all(.value[]; .properties.health.state=="Healthy")' "$TMP/inventory.json" >/dev/null || fail "Workflow health not confirmed; inspect portal, do not enable"
az webapp config appsettings list -g "$RG" -n "$APP" --only-show-errors -o json > "$TMP/settings.json"
az resource show -g "$RG" -n la-factsport-media-sports-sync-staging --resource-type Microsoft.Logic/workflows --only-show-errors -o json > "$TMP/source.json"
az resource show -g "$RG" -n la-factsport-v2-staging --resource-type Microsoft.Logic/workflows --only-show-errors --query properties.state -o tsv | grep -Fxq Disabled || fail "Consumption healthcheck state changed"
python3 - "$M" "$TMP/settings.json" "$TMP/source.json" <<'PY'
import json,sys,re
manifest,settings,source=[json.load(open(p)) for p in sys.argv[1:]]
values={s['name']:s.get('value') for s in settings}
if source['properties']['state']!='Enabled':sys.exit('STOP: Consumption sports is not Enabled')
for w in manifest['workflows']:
    if values.get('Workflows.'+w['name']+'.FlowState')!='Disabled':sys.exit('STOP: Standard disable setting missing')
count=0
for param,binding in next(w['bindings'] for w in manifest['workflows'] if w['name']=='sports-sync').items():
    val=values.get(binding['setting'])
    if binding['secret']:
        if not isinstance(val,str) or not re.fullmatch(r'[A-Za-z0-9._~-]{32,4096}',val):sys.exit('STOP: protected setting missing or malformed: '+binding['setting'])
        count+=1
    elif val!=source['properties']['parameters'].get(param,{}).get('value'):
        sys.exit('STOP: Worker URL does not match source: '+param)
print('Verified both disable settings, all four Worker origins and '+str(count)+' protected settings (presence/format only). No values printed.')
PY
echo 'Recent Consumption sports run status:'
ID="$(jq -r .id "$TMP/source.json")"
az rest --method get --url "https://management.azure.com${ID}/runs?api-version=2019-05-01&%24top=10" --only-show-errors --query 'value[].{status:properties.status,start:properties.startTime,end:properties.endTime}' -o table
echo 'STANDARD DEPLOYMENT RECEIPT: both workflows Stateful, Disabled and Healthy; source sports Enabled, healthcheck Disabled. No changes made.'
echo 'Runtime schedule/action acceptance and controlled cutover remain separate.'
