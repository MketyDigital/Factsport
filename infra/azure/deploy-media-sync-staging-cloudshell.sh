#!/usr/bin/env bash
set -euo pipefail
umask 077

# Run from the root of MketyDigital/Factsport in Azure Cloud Shell.
# This deploys only staging Workers and a disabled staging Logic App.
# It does not change production routes, DNS, data, or schedules.

RESOURCE_GROUP="rg-factsport-v2-staging"
WORKFLOW_NAME="la-factsport-media-sports-sync-staging"
WORKERS_DOMAIN="dry-glitter-7e16"
WORKDIR="$(pwd)"
TEMP_DIR="$(mktemp -d)"
cleanup() {
  unset SCHEDULE_TOKEN ESPN_TOKEN CUP_TOKEN COMPETITION_TOKEN CLOUDFLARE_API_TOKEN
  rm -rf "$TEMP_DIR"
}
trap cleanup EXIT

for tool in az npm npx jq openssl curl; do
  command -v "$tool" >/dev/null || { echo "Required command is missing: $tool" >&2; exit 1; }
done

test -f "$WORKDIR/infra/azure/logic-app-media-sports-sync-staging.json" || {
  echo "Run this script from the Factsport repository root." >&2; exit 1;
}

AZURE_ACCOUNT="$(az account show --query id -o tsv 2>/dev/null || true)"
[ -n "$AZURE_ACCOUNT" ] || { echo "Azure Cloud Shell has no active subscription context." >&2; exit 1; }
az group show --name "$RESOURCE_GROUP" --query id -o tsv >/dev/null || {
  echo "Expected staging resource group not found: $RESOURCE_GROUP" >&2; exit 1;
}

read -r -p "Cloudflare account ID: " CLOUDFLARE_ACCOUNT_ID
read -r -s -p "Cloudflare API token (Workers Scripts: Edit): " CLOUDFLARE_API_TOKEN
printf '\n'
[ -n "$CLOUDFLARE_ACCOUNT_ID" ] && [ -n "$CLOUDFLARE_API_TOKEN" ] || {
  echo "Cloudflare account ID and API token are required." >&2; exit 1;
}
export CLOUDFLARE_ACCOUNT_ID CLOUDFLARE_API_TOKEN

echo "Installing the repository's locked dependencies..."
npm ci --ignore-scripts --no-audit --no-fund

echo "Deploying the four staging Workers with the current checked-in bindings..."
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-schedule-sync.jsonc
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-espn-live-sync.jsonc
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-espn-cup-fixture-sync.jsonc
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-competition-sync.jsonc

SCHEDULE_TOKEN="$(openssl rand -hex 32)"
ESPN_TOKEN="$(openssl rand -hex 32)"
CUP_TOKEN="$(openssl rand -hex 32)"
COMPETITION_TOKEN="$(openssl rand -hex 32)"

put_secret() {
  local config="$1" name="$2" value="$3"
  printf '%s' "$value" | npx --yes wrangler@4.158.0 secret put "$name" --config "$config" >/dev/null
}

put_secret wrangler.factsport-schedule-sync.jsonc FACTSPORT_SYNC_TOKEN "$SCHEDULE_TOKEN"
put_secret wrangler.factsport-espn-live-sync.jsonc FACTSPORT_ESPN_SYNC_TOKEN "$ESPN_TOKEN"
put_secret wrangler.factsport-espn-live-sync.jsonc FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED 1
put_secret wrangler.factsport-espn-cup-fixture-sync.jsonc FACTSPORT_ESPN_CUP_SYNC_TOKEN "$CUP_TOKEN"
put_secret wrangler.factsport-espn-cup-fixture-sync.jsonc FACTSPORT_ESPN_CUP_FIXTURES_WRITES_ENABLED 1
put_secret wrangler.factsport-competition-sync.jsonc FACTSPORT_COMPETITION_SYNC_TOKEN "$COMPETITION_TOKEN"

write_curl_config() {
  local file="$1" token="$2"
  printf 'header = "Authorization: Bearer %s"\n' "$token" > "$file"
  chmod 600 "$file"
}
write_curl_config "$TEMP_DIR/schedule.curl" "$SCHEDULE_TOKEN"
write_curl_config "$TEMP_DIR/espn.curl" "$ESPN_TOKEN"
write_curl_config "$TEMP_DIR/cup.curl" "$CUP_TOKEN"
write_curl_config "$TEMP_DIR/competition.curl" "$COMPETITION_TOKEN"

SCHEDULE_URL="https://factsport-v2-schedule-sync.$WORKERS_DOMAIN.workers.dev"
ESPN_URL="https://factsport-v2-espn-live-sync.$WORKERS_DOMAIN.workers.dev"
CUP_URL="https://factsport-v2-espn-cup-fixture-sync.$WORKERS_DOMAIN.workers.dev"
COMPETITION_URL="https://factsport-v2-competition-sync.$WORKERS_DOMAIN.workers.dev"

echo "Running read-only staging preflight checks..."
curl -fsS --max-time 30 --config "$TEMP_DIR/schedule.curl" \
  "$SCHEDULE_URL/__internal/schedule-check" > "$TEMP_DIR/schedule.json"
jq -e '.ok == true and .writerRoleVerified == true and .cannotInsertOrUpdateScores == true' \
  "$TEMP_DIR/schedule.json" >/dev/null

curl -fsS --max-time 30 --config "$TEMP_DIR/competition.curl" \
  "$COMPETITION_URL/__internal/competition-sync" > "$TEMP_DIR/competition.json"
jq -e '.ok == true and .writerRoleVerified == true' "$TEMP_DIR/competition.json" >/dev/null

curl -fsS --max-time 90 --config "$TEMP_DIR/espn.curl" -X POST \
  -H 'Content-Type: application/json' --data '{"dryRun":true,"source":"cloudshell-staging-preflight"}' \
  "$ESPN_URL/__internal/espn-live-sync" > "$TEMP_DIR/espn.json"
jq -e '.ok == true and .dryRun == true and .writesPerformed == 0' "$TEMP_DIR/espn.json" >/dev/null

CURRENT_YEAR="$(date -u +%Y)"
curl -fsS --max-time 90 --config "$TEMP_DIR/cup.curl" -X POST \
  -H 'Content-Type: application/json' \
  --data "{\"dryRun\":true,\"competition\":\"Europa League\",\"calendarYear\":$CURRENT_YEAR,\"source\":\"cloudshell-staging-preflight\"}" \
  "$CUP_URL/__internal/espn-cup-fixtures" > "$TEMP_DIR/cup.json"
jq -e '.ok == true and .dryRun == true and .writesPerformed == 0' "$TEMP_DIR/cup.json" >/dev/null

LOCATION="$(az group show --name "$RESOURCE_GROUP" --query location -o tsv)"
jq -n \
  --arg workflowName "$WORKFLOW_NAME" \
  --arg location "$LOCATION" \
  --arg scheduleWorkerUrl "$SCHEDULE_URL" \
  --arg espnWriterUrl "$ESPN_URL" \
  --arg espnCupFixtureWorkerUrl "$CUP_URL" \
  --arg competitionWorkerUrl "$COMPETITION_URL" \
  --arg scheduleToken "$SCHEDULE_TOKEN" \
  --arg espnSyncToken "$ESPN_TOKEN" \
  --arg espnCupSyncToken "$CUP_TOKEN" \
  --arg competitionSyncToken "$COMPETITION_TOKEN" \
  '{workflowName:$workflowName,location:$location,scheduleWorkerUrl:$scheduleWorkerUrl,
    espnWriterUrl:$espnWriterUrl,espnCupFixtureWorkerUrl:$espnCupFixtureWorkerUrl,
    competitionWorkerUrl:$competitionWorkerUrl,scheduleToken:$scheduleToken,
    espnSyncToken:$espnSyncToken,espnCupSyncToken:$espnCupSyncToken,
    competitionSyncToken:$competitionSyncToken,enabled:false}' \
  > "$TEMP_DIR/logic-app.parameters.json"

echo "Deploying the staging Logic App in DISABLED state..."
az deployment group create \
  --resource-group "$RESOURCE_GROUP" \
  --name "factsport-media-sync-staging-$(date -u +%Y%m%d%H%M%S)" \
  --template-file "$WORKDIR/infra/azure/logic-app-media-sports-sync-staging.json" \
  --parameters "@$TEMP_DIR/logic-app.parameters.json" \
  --query 'properties.provisioningState' -o tsv

jq -n \
  --arg scheduleCheck "$(jq -c '{ok,writerRoleVerified,premierLeagueRows}' "$TEMP_DIR/schedule.json")" \
  --arg competitionCheck "$(jq -c '{ok,writerRoleVerified,standingsRows,scorerRows}' "$TEMP_DIR/competition.json")" \
  --arg espnPreview "$(jq -c '{ok,dryRun,writesPerformed,fixturesScanned,reviewCases}' "$TEMP_DIR/espn.json")" \
  --arg cupPreview "$(jq -c '{ok,dryRun,writesPerformed,competitions,providerErrors}' "$TEMP_DIR/cup.json")" \
  '{scheduleCheck:($scheduleCheck|fromjson),competitionCheck:($competitionCheck|fromjson),
    espnPreview:($espnPreview|fromjson),cupPreview:($cupPreview|fromjson)}'

echo "Preflight complete. The Logic App is disabled and both Cloudflare Crons remain active."
echo "Review the JSON above before any scheduler handoff. No production endpoint was changed."
