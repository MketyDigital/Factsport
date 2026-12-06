#!/usr/bin/env bash
set -euo pipefail
umask 077

# Stage the Football-data final-result job as its own Logic App. The existing
# enabled ESPN/schedule workflow and its write-only secure parameters are left
# untouched; Azure rejected PATCH for that resource type.

RESOURCE_GROUP="rg-factsport-v2-staging"
MAIN_WORKFLOW="la-factsport-media-sports-sync-staging"
RESULT_WORKFLOW="la-factsport-media-fd-results-staging"
WORKER_URL="https://factsport-v2-espn-live-sync.dry-glitter-7e16.workers.dev"
COMPETITION_WORKER_URL="https://factsport-v2-competition-sync.dry-glitter-7e16.workers.dev"
WORKERS_DOMAIN="dry-glitter-7e16"
WORKDIR="$(pwd)"
TEMP_DIR="$(mktemp -d)"
cleanup() {
  unset RESULT_TOKEN COMPETITION_PREFLIGHT_TOKEN CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
  rm -rf "$TEMP_DIR"
}
trap cleanup EXIT

for tool in az npm npx jq openssl curl node; do
  command -v "$tool" >/dev/null || { echo "Required command is missing: $tool" >&2; exit 1; }
done

test -f "$WORKDIR/infra/azure/logic-app-media-fd-results-staging.json" || {
  echo "Run this script from the Factsport repository root." >&2; exit 1;
}

az account show --query id -o tsv >/dev/null 2>&1 || {
  echo "Azure Cloud Shell has no active subscription context." >&2; exit 1;
}
az group show --name "$RESOURCE_GROUP" --query id -o tsv >/dev/null || {
  echo "Expected staging resource group not found: $RESOURCE_GROUP" >&2; exit 1;
}
MAIN_STATE="$(az resource show --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$MAIN_WORKFLOW" \
  --query properties.state -o tsv 2>/dev/null || true)"
[ "$MAIN_STATE" = "Enabled" ] || {
  echo "Expected existing staging workflow to remain enabled; found '$MAIN_STATE'. No change made." >&2; exit 1;
}
RESULT_STATE="$(az resource show --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$RESULT_WORKFLOW" \
  --query properties.state -o tsv 2>/dev/null || true)"
[ "$RESULT_STATE" != "Enabled" ] || {
  echo "The dedicated result workflow is already enabled; refusing to create a second schedule." >&2; exit 1;
}
read -r -p "Cloudflare account ID: " CLOUDFLARE_ACCOUNT_ID
if [ -n "${CLOUDFLARE_API_TOKEN_2:-}" ]; then
  CLOUDFLARE_API_TOKEN="$CLOUDFLARE_API_TOKEN_2"
  echo "Using the configured CLOUDFLARE_API_TOKEN_2."
else
  read -r -s -p "Cloudflare API token (Workers Scripts: Edit): " CLOUDFLARE_API_TOKEN
  printf '\n'
fi
[ -n "$CLOUDFLARE_ACCOUNT_ID" ] && [ -n "$CLOUDFLARE_API_TOKEN" ] || {
  echo "Cloudflare account ID and API token are required." >&2; exit 1;
}
export CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN

echo "Installing the repository's locked dependencies..."
npm ci --ignore-scripts --no-audit --no-fund

echo "Deploying the updated staging ESPN/result Worker without changing its existing schedule or token..."
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-espn-live-sync.jsonc
echo "Deploying the staging competition snapshot Worker without changing its existing Logic App token..."
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-competition-sync.jsonc

RESULT_TOKEN="$(openssl rand -hex 32)"
printf '%s' "$RESULT_TOKEN" | npx --yes wrangler@4.158.0 secret put \
  FACTSPORT_ESPN_RESULT_SYNC_TOKEN --config wrangler.factsport-espn-live-sync.jsonc >/dev/null
sleep 10

write_curl_config() {
  printf 'header = "Authorization: Bearer %s"\n' "$2" > "$1"
  chmod 600 "$1"
}
write_curl_config "$TEMP_DIR/result.curl" "$RESULT_TOKEN"

echo "Checking that the new credential is accepted and dry-run performs no writes..."
ANON_STATUS="$(curl -sS --max-time 20 -o /dev/null -w '%{http_code}' \
  -X POST "$WORKER_URL/__internal/football-data-result-sync")"
[ "$ANON_STATUS" = "404" ] || {
  echo "The result endpoint did not fail closed for anonymous requests (HTTP $ANON_STATUS)." >&2; exit 1;
}
curl -fsS --max-time 90 --config "$TEMP_DIR/result.curl" -X POST \
  -H 'Content-Type: application/json' \
  --data '{"dryRun":true,"source":"cloudshell-fd-results-preflight"}' \
  "$WORKER_URL/__internal/football-data-result-sync" > "$TEMP_DIR/result-preview.json"
jq -e '.ok == true and .dryRun == true and .updatesApplied == 0' \
  "$TEMP_DIR/result-preview.json" >/dev/null || {
    echo "Football-data result dry-run failed validation; no Logic App was enabled." >&2; exit 1;
  }

COMPETITION_PREFLIGHT_TOKEN="$(openssl rand -hex 32)"
printf '%s' "$COMPETITION_PREFLIGHT_TOKEN" | npx --yes wrangler@4.158.0 secret put \
  FACTSPORT_COMPETITION_PREFLIGHT_TOKEN --config wrangler.factsport-competition-sync.jsonc >/dev/null
sleep 10
write_curl_config "$TEMP_DIR/competition.curl" "$COMPETITION_PREFLIGHT_TOKEN"
echo "Checking the standings/scorers dry-run before scheduling it..."
curl -fsS --max-time 180 --config "$TEMP_DIR/competition.curl" -X POST \
  -H 'Content-Type: application/json' \
  --data '{"competition":"all","dryRun":true}' \
  "$COMPETITION_WORKER_URL/__internal/competition-sync" > "$TEMP_DIR/competition-preview.json"
jq -e '.ok == true and .dryRun == true and (.competitions | length == 6)' \
  "$TEMP_DIR/competition-preview.json" >/dev/null || {
    echo "Competition snapshot dry-run failed validation; no schedule was enabled." >&2; exit 1;
  }

LOCATION="$(az group show --name "$RESOURCE_GROUP" --query location -o tsv)"
export FACTSPORT_RESULT_WORKFLOW_NAME="$RESULT_WORKFLOW"
export FACTSPORT_RESULT_LOCATION="$LOCATION"
export FACTSPORT_RESULT_WORKER_URL="$WORKER_URL"
export FACTSPORT_RESULT_TOKEN="$RESULT_TOKEN"
node <<'NODE' > "$TEMP_DIR/result.parameters.json"
const p = process.env;
const values = {
  workflowName: p.FACTSPORT_RESULT_WORKFLOW_NAME,
  location: p.FACTSPORT_RESULT_LOCATION,
  espnWriterUrl: p.FACTSPORT_RESULT_WORKER_URL,
  footballDataResultToken: p.FACTSPORT_RESULT_TOKEN,
  enabled: false,
};
for (const [key, value] of Object.entries(values)) {
  if (value === undefined || value === '') throw new Error(`Missing Logic App parameter: ${key}`);
}
process.stdout.write(JSON.stringify({
  '$schema': 'https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#',
  contentVersion: '1.0.0.0',
  parameters: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])),
}, null, 2));
NODE
unset FACTSPORT_RESULT_WORKFLOW_NAME FACTSPORT_RESULT_LOCATION FACTSPORT_RESULT_WORKER_URL FACTSPORT_RESULT_TOKEN

echo "Creating the separate five-minute result workflow disabled..."
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --name "factsport-fd-results-stage-$(date -u +%Y%m%d%H%M%S)" \
  --template-file "$WORKDIR/infra/azure/logic-app-media-fd-results-staging.json" \
  --parameters "@$TEMP_DIR/result.parameters.json" \
  --query 'properties.provisioningState' -o tsv

jq -e '.parameters.enabled.value == false and
  (.parameters.footballDataResultToken.value | type == "string")' \
  "$TEMP_DIR/result.parameters.json" >/dev/null
jq '.parameters.enabled.value = true' "$TEMP_DIR/result.parameters.json" \
  > "$TEMP_DIR/result-enabled.parameters.json"

echo "Enabling only the dedicated Football-data final-result workflow..."
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --name "factsport-fd-results-enable-$(date -u +%Y%m%d%H%M%S)" \
  --template-file "$WORKDIR/infra/azure/logic-app-media-fd-results-staging.json" \
  --parameters "@$TEMP_DIR/result-enabled.parameters.json" \
  --query 'properties.provisioningState' -o tsv

RESULT_STATE="$(az resource show --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$RESULT_WORKFLOW" \
  --query properties.state -o tsv)"
[ "$RESULT_STATE" = "Enabled" ] || {
  echo "Dedicated result workflow did not reach Enabled state." >&2; exit 1;
}
jq '{provider,dryRun,providerRows,eligibleResults,canonicalMatches,proposedUpdates,updatesApplied,ignored,finalCandidatesAwaitingConfirmation}' \
  "$TEMP_DIR/result-preview.json"
echo "Competition preview:"
jq '{ok,dryRun,competitions}' "$TEMP_DIR/competition-preview.json"
echo "Enabled: $RESULT_WORKFLOW checks verified final results every five minutes."
echo "The existing main Logic App continues its current standings/scorers half-hour cadence."
echo "The existing ESPN and schedule Logic App was not patched or redeployed."
echo "Verify the result workflow and next existing competition action in Azure run history."
