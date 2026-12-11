#!/usr/bin/env bash
# Read-only: never deploy, stop, enable, rotate or print a secret.
set -euo pipefail
umask 077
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
for spec in "$PLAN Microsoft.Web/serverfarms" "$APP Microsoft.Web/sites"; do
  read -r name type <<<"$spec"
  if ! az resource show -g "$RG" -n "$name" --resource-type "$type" -o json > "$TMP/$name.json"; then
    echo "Target resource missing or inaccessible: $name. Do not deploy."
    exit 1
  fi
done
jq '{name,location,sku:{name:.sku.name,tier:.sku.tier,capacity:.sku.capacity},kind,provisioningState:.properties.provisioningState}' "$TMP/$PLAN.json"
jq '{name,location,kind,state:.properties.state,httpsOnly:.properties.httpsOnly,planMatches:(.properties.serverFarmId|ascii_downcase|endswith("/serverfarms/asp-factsport-logic-standard-staging")),identityType:(.identity.type // "None")}' "$TMP/$APP.json"
jq -e '.location=="westus" and .sku.name=="WS1" and .properties.provisioningState=="Succeeded"' "$TMP/$PLAN.json" >/dev/null
jq -e '.location=="westus" and (.kind|contains("workflowapp")) and (.properties.serverFarmId|ascii_downcase|endswith("/resourcegroups/rg-factsport-v2-staging/providers/microsoft.web/serverfarms/asp-factsport-logic-standard-staging")) and .properties.httpsOnly==true' "$TMP/$APP.json" >/dev/null
echo 'Target app setting presence only (no values):'
az webapp config appsettings list -g "$RG" -n "$APP" -o json > "$TMP/settings.json"
jq '[.[]|select(.name|test("^(AzureWebJobsStorage|WEBSITE_CONTENT|FUNCTIONS_|APP_KIND|Workflows\\.|FACTSPORT_STANDARD_)"))|{name,configured:(.value!=null and .value!=""),keyVaultReference:(.value|strings|startswith("@Microsoft.KeyVault("))}]' "$TMP/settings.json"
jq -e 'any(.[];.name=="AzureWebJobsStorage" and (.value|length)>0) and any(.[];.name=="FUNCTIONS_EXTENSION_VERSION" and .value=="~4")' "$TMP/settings.json" >/dev/null
APP_ID="$(jq -r .id "$TMP/$APP.json")"
echo 'Standard workflow inventory:'
# Management endpoint may be unavailable for stopped or not-yet-initialized runtime.
if az rest --method get --url "https://management.azure.com${APP_ID}/hostruntime/runtime/webhooks/workflow/api/management/workflows?api-version=2018-11-01" -o json > "$TMP/standard.json"; then
  jq '{workflows:[.value[]?|{name,kind:(.kind // .properties.kind),state:(.properties.state // .state)}],hasNextPage:(.nextLink!=null)}' "$TMP/standard.json"
else
  echo 'Standard workflow inventory unavailable; inspect portal Workflows before any ZIP deployment.'
fi
failed=0
while IFS=$'\t' read -r name source template; do
  az resource show -g "$RG" -n "$source" --resource-type Microsoft.Logic/workflows -o json > "$TMP/$name.json"
  # Compare definitions only, including nested actions, retries, parameters and triggers.
  jq -S '.properties.definition' "$TMP/$name.json" > "$TMP/$name.actual"
  jq -S '.resources[0].properties.definition' "$HERE/$template" > "$TMP/$name.expected"
  if cmp -s "$TMP/$name.actual" "$TMP/$name.expected"; then match=true; else match=false; failed=1; fi
  jq --argjson matches "$match" '{name,location,state:.properties.state,sourceDefinitionMatches:$matches,triggers:(.properties.definition.triggers|keys),topLevelActions:(.properties.definition.actions|keys),parameters:[.properties.definition.parameters|to_entries[]|{name:.key,type:.value.type}]}' "$TMP/$name.json"
  ID="$(jq -r .id "$TMP/$name.json")"
  az rest --method get --url "https://management.azure.com${ID}/runs?api-version=2019-05-01&%24top=10" --query 'value[].{status:properties.status,start:properties.startTime,end:properties.endTime}' -o table
done < <(jq -r '.workflows[]|[.name,.source,.template]|@tsv' "$M")
if [[ "$failed" != 0 ]]; then echo 'STOP: deployed source definition differs from checked-in template. Reconcile privately before migration.'; exit 1; fi
echo 'INSPECTION COMPLETE: no Azure resources or workflow states changed.'
