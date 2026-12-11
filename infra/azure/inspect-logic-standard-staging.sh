#!/usr/bin/env bash
# Read-only: never deploy, stop, enable, rotate or print a secret.
set -euo pipefail
umask 077
trap 'echo "Inspection stopped at line $LINENO (exit $?). No resources changed." >&2' ERR
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
M="$HERE/logic-standard-staging-manifest.json"
for cmd in az jq; do command -v "$cmd" >/dev/null || { echo "Missing $cmd"; exit 1; }; done
RG="$(jq -r .resourceGroup "$M")"
APP="$(jq -r .app "$M")"
PLAN="$(jq -r .plan "$M")"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
az group show -n "$RG" --query '{name:name,location:location}' -o json
echo 'Resource inventory (names/types only):'
az resource list -g "$RG" --query '[].{name:name,type:type,location:location}' -o table
for spec in "$PLAN Microsoft.Web/serverfarms" "$APP Microsoft.Web/sites" "$(jq -r .storage "$M") Microsoft.Storage/storageAccounts"; do
  read -r name type <<<"$spec"
  if ! az resource show -g "$RG" -n "$name" --resource-type "$type" -o json > "$TMP/$name.json"; then
    echo "Target resource missing or inaccessible: $name. Do not deploy."
    exit 1
  fi
done
jq '{name,location,sku:{name:.sku.name,tier:.sku.tier,capacity:.sku.capacity},kind,provisioningState:.properties.provisioningState}' "$TMP/$PLAN.json"
jq '{name,location,kind,state:.properties.state,httpsOnly:.properties.httpsOnly,planMatches:(.properties.serverFarmId|ascii_downcase|endswith("/serverfarms/asp-factsport-logic-standard-staging")),identityType:(.identity.type // "None")}' "$TMP/$APP.json"
jq -e '(.location|ascii_downcase|gsub(" ";""))=="westus" and .sku.name=="WS1" and .sku.capacity==1 and (.properties.reserved != true) and .properties.provisioningState=="Succeeded"' "$TMP/$PLAN.json" >/dev/null
STORAGE="$(jq -r .storage "$M")"
jq '{name,location,kind,provisioningState:.properties.provisioningState}' "$TMP/$STORAGE.json"
jq -e '(.location|ascii_downcase|gsub(" ";""))=="westus" and .properties.provisioningState=="Succeeded"' "$TMP/$STORAGE.json" >/dev/null
jq -e '(.location|ascii_downcase|gsub(" ";""))=="westus" and (.kind|contains("workflowapp")) and (.properties.serverFarmId|ascii_downcase|endswith("/resourcegroups/rg-factsport-v2-staging/providers/microsoft.web/serverfarms/asp-factsport-logic-standard-staging")) and .properties.httpsOnly==true' "$TMP/$APP.json" >/dev/null
jq -e '.properties.defaultHostName=="la-factsport-standard-staging.azurewebsites.net" and .properties.state=="Running" and (.properties.reserved != true)' "$TMP/$APP.json" >/dev/null
echo 'Target app setting presence only (no values):'
az webapp config appsettings list -g "$RG" -n "$APP" --only-show-errors -o json > "$TMP/settings.json"
jq '[.[]|select(.name|test("^(AzureWebJobsStorage|WEBSITE_CONTENT|FUNCTIONS_|APP_KIND|Workflows\\.|FACTSPORT_STANDARD_)"))|{name,configured:(.value!=null and .value!=""),keyVaultReference:(.value|strings|startswith("@Microsoft.KeyVault("))}]' "$TMP/settings.json"
jq -e 'any(.[];.name=="AzureWebJobsStorage" and (.value|length)>0) and any(.[];.name=="FUNCTIONS_EXTENSION_VERSION" and .value=="~4")' "$TMP/settings.json" >/dev/null
echo 'Expected Standard storage binding (match only, no values):'
jq --arg storage "$STORAGE" '{storageNameMatches:any(.[]; (.name=="AzureWebJobsStorage" or .name=="AzureWebJobsStorage__accountName") and ((.value // "")|contains($storage))),contentStorageNameMatches:any(.[];.name=="WEBSITE_CONTENTAZUREFILECONNECTIONSTRING" and ((.value // "")|contains($storage)))}' "$TMP/settings.json"
APP_ID="$(jq -r .id "$TMP/$APP.json")"
failed=0
echo 'Standard workflow inventory:'
# Management endpoint may be unavailable for stopped or not-yet-initialized runtime.
if az rest --method get --url "https://management.azure.com${APP_ID}/hostruntime/runtime/webhooks/workflow/api/management/workflows?api-version=2018-11-01" -o json > "$TMP/standard.json"; then
  if jq -e -f "$HERE/standard-workflow-inventory.jq" "$TMP/standard.json" > "$TMP/standard-summary.json"; then
    cat "$TMP/standard-summary.json"
    if ! jq -e '.hasNextPage==false and (.workflows|length)==0' "$TMP/standard-summary.json" >/dev/null; then
      echo 'STOP: target contains workflows or more inventory pages. Review before deployment.'
      failed=1
    fi
  else
    echo 'STOP: unrecognized Standard workflow inventory response. Review before deployment.'
    failed=1
  fi
else
  echo 'STOP: Standard workflow inventory unavailable; inspect portal Workflows before any ZIP deployment.'
  failed=1
fi
echo 'Shared Front Door inventory — only the approved Factsport endpoint:'
AFD_RG="$(jq -r .frontDoor.resourceGroup "$M")"
AFD_PROFILE="$(jq -r .frontDoor.profile "$M")"
AFD_ENDPOINT="$(jq -r .frontDoor.endpoint "$M")"
# Use ARM GET directly: fresh ephemeral shells can print extension installation
# prompts into stdout, corrupting the JSON produced by az afd.
SUB="$(az account show --query id -o tsv)"
[[ "$SUB" =~ ^[0-9a-fA-F-]{36}$ ]] || { echo 'Unexpected subscription identifier'; exit 1; }
AFD_ARM="https://management.azure.com/subscriptions/$SUB/resourceGroups/$AFD_RG/providers/Microsoft.Cdn/profiles/$AFD_PROFILE"
AFD_API=2025-04-15
az rest --method get --url "$AFD_ARM?api-version=$AFD_API" --only-show-errors -o json > "$TMP/afd-profile.json"
jq -e '{name,sku:.sku.name,provisioningState:.properties.provisioningState}' "$TMP/afd-profile.json"
jq -e '.sku.name=="Standard_AzureFrontDoor" and .properties.provisioningState=="Succeeded"' "$TMP/afd-profile.json" >/dev/null
az rest --method get --url "$AFD_ARM/afdEndpoints/$AFD_ENDPOINT?api-version=$AFD_API" --only-show-errors -o json > "$TMP/afd-endpoint.json"
jq '{name,hostName:.properties.hostName,enabledState:.properties.enabledState,provisioningState:.properties.provisioningState}' "$TMP/afd-endpoint.json"
jq -e --arg host "$(jq -r .frontDoor.hostname "$M")" '.properties.hostName==$host and .properties.enabledState=="Enabled" and .properties.provisioningState=="Succeeded"' "$TMP/afd-endpoint.json" >/dev/null
az rest --method get --url "$AFD_ARM/afdEndpoints/$AFD_ENDPOINT/routes?api-version=$AFD_API" --only-show-errors -o json > "$TMP/afd-routes.json"
jq -e 'if type=="object" and (.value|type)=="array" and .nextLink==null then .value | map({name,enabledState:.properties.enabledState,originGroup:.properties.originGroup.id,patterns:.properties.patternsToMatch,customDomainCount:((.properties.customDomains // [])|length)}) else error("Unrecognized or paginated Factsport route inventory") end' "$TMP/afd-routes.json"
while IFS=$'\t' read -r name source template expected_state; do
  az resource show -g "$RG" -n "$source" --resource-type Microsoft.Logic/workflows -o json > "$TMP/$name.json"
  # Compare definitions only, including nested actions, retries, parameters and triggers.
  jq '.properties.definition' "$TMP/$name.json" > "$TMP/$name.raw"
  if ! jq -S -e -f "$HERE/normalize-standard-source-definition.jq" "$TMP/$name.raw" > "$TMP/$name.actual"; then
    echo "STOP: evaluated recurrence does not equal declared recurrence for $source."
    failed=1
    cp "$TMP/$name.raw" "$TMP/$name.actual"
  fi
  jq -S '.resources[0].properties.definition' "$HERE/$template" > "$TMP/$name.expected"
  if cmp -s "$TMP/$name.actual" "$TMP/$name.expected"; then match=true; else match=false; failed=1; fi
  jq --argjson matches "$match" '{name,location,state:.properties.state,sourceDefinitionMatches:$matches,triggers:(.properties.definition.triggers|keys),topLevelActions:(.properties.definition.actions|keys),parameters:[.properties.definition.parameters|to_entries[]|{name:.key,type:.value.type}]}' "$TMP/$name.json"
  jq -e --arg expected "$expected_state" '.properties.state==$expected' "$TMP/$name.json" >/dev/null || { echo "STOP: unexpected source state: $source"; failed=1; }
  if [[ "$match" != true ]]; then
    echo 'Definition drift paths only (no literal values):'
    jq -n --slurpfile actual "$TMP/$name.actual" --slurpfile expected "$TMP/$name.expected" '
      $actual[0] as $a | $expected[0] as $e |
      ([($a|paths(scalars)),($e|paths(scalars))]|unique) |
      map(select(. as $p | (try ($a|getpath($p)) catch null) != (try ($e|getpath($p)) catch null))) |
      map(select(length>0)) | .[:80]'
  fi
  echo 'Deployed parameter presence only (no values):'
  jq '[.properties.parameters // {} | to_entries[]|{name:.key,returnedValuePresent:(.value.value!=null and .value.value!="")}]' "$TMP/$name.json"
  ID="$(jq -r .id "$TMP/$name.json")"
  az rest --method get --url "https://management.azure.com${ID}/runs?api-version=2019-05-01&%24top=10" --query 'value[].{status:properties.status,start:properties.startTime,end:properties.endTime}' -o table
done < <(jq -r '.workflows[]|[.name,.source,.template,.expectedSourceState]|@tsv' "$M")
if [[ "$failed" != 0 ]]; then echo 'STOP: one or more inspection gates failed. Reconcile privately before migration.'; exit 1; fi
echo 'INSPECTION COMPLETE: no Azure resources or workflow states changed.'
