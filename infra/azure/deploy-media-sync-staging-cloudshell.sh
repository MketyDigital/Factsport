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
  unset SCHEDULE_TOKEN ESPN_TOKEN FD_RESULT_TOKEN CUP_TOKEN COMPETITION_TOKEN CLOUDFLARE_API_TOKEN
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
EXISTING_APP_STATE="$(az resource show --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$WORKFLOW_NAME" \
  --query properties.state -o tsv 2>/dev/null || true)"
if [ "$EXISTING_APP_STATE" = "Enabled" ]; then
  echo "Staging Logic App is already enabled; refusing to stage Cron-enabled Workers again." >&2
  echo "Use the Logic App run history for monitoring; this one-time setup script is already complete." >&2
  exit 1
fi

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

echo "Preparing staging schedule-worker configs while preserving the current scheduler..."
jq '.triggers = {crons:["15 3,15 * * *"]}' wrangler.factsport-schedule-sync.jsonc \
  > "$TEMP_DIR/schedule-with-cron.jsonc"
jq '.triggers = {crons:["0 4,16 * * *"]}' wrangler.factsport-competition-sync.jsonc \
  > "$TEMP_DIR/competition-with-cron.jsonc"

echo "Deploying the four staging Workers with the current checked-in bindings..."
npx --yes wrangler@4.158.0 deploy --config "$TEMP_DIR/schedule-with-cron.jsonc"
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-espn-live-sync.jsonc
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-espn-cup-fixture-sync.jsonc
npx --yes wrangler@4.158.0 deploy --config "$TEMP_DIR/competition-with-cron.jsonc"

SCHEDULE_TOKEN="$(openssl rand -hex 32)"
ESPN_TOKEN="$(openssl rand -hex 32)"
FD_RESULT_TOKEN="$(openssl rand -hex 32)"
CUP_TOKEN="$(openssl rand -hex 32)"
COMPETITION_TOKEN="$(openssl rand -hex 32)"

put_secret() {
  local config="$1" name="$2" value="$3"
  printf '%s' "$value" | npx --yes wrangler@4.158.0 secret put "$name" --config "$config" >/dev/null
}

put_secret wrangler.factsport-schedule-sync.jsonc FACTSPORT_SYNC_TOKEN "$SCHEDULE_TOKEN"
put_secret wrangler.factsport-espn-live-sync.jsonc FACTSPORT_ESPN_SYNC_TOKEN "$ESPN_TOKEN"
put_secret wrangler.factsport-espn-live-sync.jsonc FACTSPORT_ESPN_RESULT_SYNC_TOKEN "$FD_RESULT_TOKEN"
put_secret wrangler.factsport-espn-live-sync.jsonc FACTSPORT_ESPN_LIVE_SYNC_WRITES_ENABLED 1
put_secret wrangler.factsport-espn-cup-fixture-sync.jsonc FACTSPORT_ESPN_CUP_SYNC_TOKEN "$CUP_TOKEN"
put_secret wrangler.factsport-espn-cup-fixture-sync.jsonc FACTSPORT_ESPN_CUP_FIXTURES_WRITES_ENABLED 1
put_secret wrangler.factsport-competition-sync.jsonc FACTSPORT_COMPETITION_SYNC_TOKEN "$COMPETITION_TOKEN"
echo "Waiting for Cloudflare to propagate the rotated Worker secrets..."
sleep 10

write_curl_config() {
  local file="$1" token="$2"
  printf 'header = "Authorization: Bearer %s"\n' "$token" > "$file"
  chmod 600 "$file"
}
write_curl_config "$TEMP_DIR/schedule.curl" "$SCHEDULE_TOKEN"
write_curl_config "$TEMP_DIR/espn.curl" "$ESPN_TOKEN"
write_curl_config "$TEMP_DIR/fd-results.curl" "$FD_RESULT_TOKEN"
write_curl_config "$TEMP_DIR/cup.curl" "$CUP_TOKEN"
write_curl_config "$TEMP_DIR/competition.curl" "$COMPETITION_TOKEN"

SCHEDULE_URL="https://factsport-v2-schedule-sync.$WORKERS_DOMAIN.workers.dev"
ESPN_URL="https://factsport-v2-espn-live-sync.$WORKERS_DOMAIN.workers.dev"
CUP_URL="https://factsport-v2-espn-cup-fixture-sync.$WORKERS_DOMAIN.workers.dev"
COMPETITION_URL="https://factsport-v2-competition-sync.$WORKERS_DOMAIN.workers.dev"

echo "Running read-only staging preflight checks..."
echo "Checking the Football-data.org schedule writer..."
curl -fsS --max-time 30 --config "$TEMP_DIR/schedule.curl" \
  "$SCHEDULE_URL/__internal/schedule-check" > "$TEMP_DIR/schedule.json"
jq -e '.ok == true and .writerRoleVerified == true and .cannotInsertOrUpdateScores == true' \
  "$TEMP_DIR/schedule.json" >/dev/null

echo "Checking the competition snapshot writer..."
curl -fsS --max-time 30 --config "$TEMP_DIR/competition.curl" \
  "$COMPETITION_URL/__internal/competition-sync" > "$TEMP_DIR/competition.json"
jq -e '.ok == true and .writerRoleVerified == true' "$TEMP_DIR/competition.json" >/dev/null

echo "Checking the ESPN live sync in dry-run mode..."
curl -fsS --max-time 90 --config "$TEMP_DIR/espn.curl" -X POST \
  -H 'Content-Type: application/json' --data '{"dryRun":true,"source":"cloudshell-staging-preflight"}' \
  "$ESPN_URL/__internal/espn-live-sync" > "$TEMP_DIR/espn.json"
jq -e '.ok == true and .dryRun == true and .writesPerformed == 0' "$TEMP_DIR/espn.json" >/dev/null

echo "Checking Football-data final-result verification in dry-run mode..."
curl -fsS --max-time 120 --config "$TEMP_DIR/fd-results.curl" -X POST \
  -H 'Content-Type: application/json' --data '{"dryRun":true,"source":"cloudshell-staging-preflight"}' \
  "$ESPN_URL/__internal/football-data-result-sync" > "$TEMP_DIR/fd-results.json"
jq -e '.ok == true and .dryRun == true and .updatesApplied == 0' \
  "$TEMP_DIR/fd-results.json" >/dev/null

CURRENT_YEAR="$(date -u +%Y)"
echo "Checking the ESPN cup importer in dry-run mode..."
curl -fsS --max-time 90 --config "$TEMP_DIR/cup.curl" -X POST \
  -H 'Content-Type: application/json' \
  --data "{\"dryRun\":true,\"competition\":\"Europa League\",\"calendarYear\":$CURRENT_YEAR,\"source\":\"cloudshell-staging-preflight\"}" \
  "$CUP_URL/__internal/espn-cup-fixtures" > "$TEMP_DIR/cup.json"
jq -e '.ok == true and .dryRun == true and .writesPerformed == 0' "$TEMP_DIR/cup.json" >/dev/null

LOCATION="$(az group show --name "$RESOURCE_GROUP" --query location -o tsv)"
export FACTSPORT_PARAM_WORKFLOW_NAME="$WORKFLOW_NAME"
export FACTSPORT_PARAM_LOCATION="$LOCATION"
export FACTSPORT_PARAM_SCHEDULE_URL="$SCHEDULE_URL"
export FACTSPORT_PARAM_ESPN_URL="$ESPN_URL"
export FACTSPORT_PARAM_CUP_URL="$CUP_URL"
export FACTSPORT_PARAM_COMPETITION_URL="$COMPETITION_URL"
export FACTSPORT_PARAM_SCHEDULE_TOKEN="$SCHEDULE_TOKEN"
export FACTSPORT_PARAM_ESPN_TOKEN="$ESPN_TOKEN"
export FACTSPORT_PARAM_FD_RESULT_TOKEN="$FD_RESULT_TOKEN"
export FACTSPORT_PARAM_CUP_TOKEN="$CUP_TOKEN"
export FACTSPORT_PARAM_COMPETITION_TOKEN="$COMPETITION_TOKEN"
node <<'NODE' > "$TEMP_DIR/logic-app.parameters.json"
const p = process.env;
const values = {
  workflowName: p.FACTSPORT_PARAM_WORKFLOW_NAME,
  location: p.FACTSPORT_PARAM_LOCATION,
  scheduleWorkerUrl: p.FACTSPORT_PARAM_SCHEDULE_URL,
  espnWriterUrl: p.FACTSPORT_PARAM_ESPN_URL,
  espnCupFixtureWorkerUrl: p.FACTSPORT_PARAM_CUP_URL,
  competitionWorkerUrl: p.FACTSPORT_PARAM_COMPETITION_URL,
  scheduleToken: p.FACTSPORT_PARAM_SCHEDULE_TOKEN,
  espnSyncToken: p.FACTSPORT_PARAM_ESPN_TOKEN,
  footballDataResultToken: p.FACTSPORT_PARAM_FD_RESULT_TOKEN,
  espnCupSyncToken: p.FACTSPORT_PARAM_CUP_TOKEN,
  competitionSyncToken: p.FACTSPORT_PARAM_COMPETITION_TOKEN,
  enabled: false,
};
for (const [key, value] of Object.entries(values)) {
  if (value === undefined || value === '') throw new Error(`Missing Logic App parameter: ${key}`);
}
const parameters = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
process.stdout.write(JSON.stringify({
  '$schema': 'https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#',
  contentVersion: '1.0.0.0',
  parameters,
}, null, 2));
NODE
unset FACTSPORT_PARAM_WORKFLOW_NAME FACTSPORT_PARAM_LOCATION FACTSPORT_PARAM_SCHEDULE_URL \
  FACTSPORT_PARAM_ESPN_URL FACTSPORT_PARAM_CUP_URL FACTSPORT_PARAM_COMPETITION_URL \
  FACTSPORT_PARAM_SCHEDULE_TOKEN FACTSPORT_PARAM_ESPN_TOKEN FACTSPORT_PARAM_FD_RESULT_TOKEN FACTSPORT_PARAM_CUP_TOKEN \
  FACTSPORT_PARAM_COMPETITION_TOKEN
jq -e '.parameters.enabled.value == false and
  (.parameters.scheduleToken.value | type == "string") and
  (.parameters.espnSyncToken.value | type == "string") and
  (.parameters.footballDataResultToken.value | type == "string") and
  (.parameters.espnCupSyncToken.value | type == "string") and
  (.parameters.competitionSyncToken.value | type == "string")' \
  "$TEMP_DIR/logic-app.parameters.json" >/dev/null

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

echo "Preflight passed. The Logic App is staged and disabled; both Cloudflare Crons are still active."
read -r -p "To hand staging scheduling to Azure Logic Apps now, type CUTOVER STAGING: " CONFIRM
if [ "$CONFIRM" != "CUTOVER STAGING" ]; then
  echo "Stopped after staging preflight. Logic App remains disabled; Cloudflare Crons remain active."
  exit 0
fi

cp "$TEMP_DIR/schedule-with-cron.jsonc" "$TEMP_DIR/schedule-cron.jsonc"
cp "$TEMP_DIR/competition-with-cron.jsonc" "$TEMP_DIR/competition-cron.jsonc"
CUTOVER_STARTED=1
APP_ENABLED=0
CUTOVER_COMPLETE=0

rollback_staging_cutover() {
  local status=$?
  if [ "$status" -ne 0 ] && [ "${CUTOVER_STARTED:-0}" = 1 ] && [ "${CUTOVER_COMPLETE:-0}" != 1 ]; then
    echo "Staging cutover failed; disabling Logic App and restoring the prior Cloudflare Crons..." >&2
    if [ "${APP_ENABLED:-0}" = 1 ]; then
      az resource update --resource-group "$RESOURCE_GROUP" \
        --resource-type Microsoft.Logic/workflows --name "$WORKFLOW_NAME" \
        --set properties.state=Disabled >/dev/null 2>&1 || true
    fi
    cp "$TEMP_DIR/schedule-cron.jsonc" wrangler.factsport-schedule-sync.jsonc
    cp "$TEMP_DIR/competition-cron.jsonc" wrangler.factsport-competition-sync.jsonc
    npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-schedule-sync.jsonc || true
    npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-competition-sync.jsonc || true
    for ENTRY in "factsport-v2-schedule-sync|15 3,15 * * *" \
      "factsport-v2-competition-sync|0 4,16 * * *"; do
      WORKER="${ENTRY%%|*}"
      CRON="${ENTRY#*|}"
      URL="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/scripts/$WORKER/schedules"
      printf '[{"cron":"%s"}]' "$CRON" > "$TEMP_DIR/restore-cron.json"
      curl -sS --max-time 30 -o /dev/null -X PUT \
        -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
        -H 'Content-Type: application/json' --data-binary @"$TEMP_DIR/restore-cron.json" "$URL" || true
    done
  fi
  cleanup
  return "$status"
}
trap rollback_staging_cutover EXIT

jq 'del(.triggers)' wrangler.factsport-schedule-sync.jsonc > "$TEMP_DIR/schedule-no-cron.jsonc"
jq 'del(.triggers)' wrangler.factsport-competition-sync.jsonc > "$TEMP_DIR/competition-no-cron.jsonc"
mv "$TEMP_DIR/schedule-no-cron.jsonc" wrangler.factsport-schedule-sync.jsonc
mv "$TEMP_DIR/competition-no-cron.jsonc" wrangler.factsport-competition-sync.jsonc
echo "Retiring the two staging Cloudflare Crons..."
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-schedule-sync.jsonc
npx --yes wrangler@4.158.0 deploy --config wrangler.factsport-competition-sync.jsonc

echo "Enabling the staging Logic App..."
az resource update --resource-group "$RESOURCE_GROUP" \
  --resource-type Microsoft.Logic/workflows --name "$WORKFLOW_NAME" \
  --set properties.state=Enabled >/dev/null
APP_ENABLED=1

SUBSCRIPTION_ID="$AZURE_ACCOUNT"
RUNS_URL="https://management.azure.com/subscriptions/$SUBSCRIPTION_ID/resourceGroups/$RESOURCE_GROUP/providers/Microsoft.Logic/workflows/$WORKFLOW_NAME/runs?api-version=2019-05-01&\$top=5"
RUN_STATE=""
for attempt in $(seq 1 18); do
  RUNS="$(az rest --method get --url "$RUNS_URL" 2>/dev/null || true)"
  RUN_STATE="$(jq -r '.value[0].properties.status // empty' <<<"$RUNS" 2>/dev/null || true)"
  case "$RUN_STATE" in
    Succeeded) break ;;
    Failed|Cancelled|Aborted) echo "First Logic App run ended $RUN_STATE." >&2; exit 1 ;;
  esac
  sleep 10
done
[ "$RUN_STATE" = Succeeded ] || { echo "No successful staging Logic App run was observed within three minutes." >&2; exit 1; }

CUTOVER_COMPLETE=1
trap cleanup EXIT
echo "Staging scheduler cutover passed: the Logic App completed a run and owns the schedule."
echo "Cloudflare fixture and competition Crons are retired. Production routes and DNS are unchanged."
