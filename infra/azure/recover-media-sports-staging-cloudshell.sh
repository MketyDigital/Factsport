#!/usr/bin/env bash
# Coordinated staging-only credential recovery. No app deployment or Cron changes.
set -euo pipefail
set +x
umask 077
RG=rg-factsport-v2-staging
APP=la-factsport-media-sports-sync-staging
API=2019-05-01
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TEMPLATE="$ROOT/infra/azure/logic-app-media-sports-sync-staging.json"
TMP="$(mktemp -d)"
PHASE=preflight
cleanup() {
  local rc=$?
  rm -rf "$TMP"
  if (( rc != 0 )); then
    echo "Stopped at phase: $PHASE. No production action performed." >&2
    if [[ "$PHASE" != preflight ]]; then
      echo "Check the staging Logic App state. Do not manually enable an unmatched definition. Rerun this recovery after resolving the error; all five tokens will be coordinated again." >&2
    fi
  fi
}
trap cleanup EXIT
fail() { echo "ERROR: $*" >&2; exit 1; }
for tool in az jq curl openssl python3; do command -v "$tool" >/dev/null || fail "Missing $tool"; done
jq -e '.resources[0].properties.definition.actions.Capture_run_minute.type == "Compose"' "$TEMPLATE" >/dev/null || fail "M181 template missing"
APP_ID="$(az resource show -g "$RG" -n "$APP" --resource-type Microsoft.Logic/workflows --query id -o tsv)"
[[ "$APP_ID" == */resourceGroups/"$RG"/providers/Microsoft.Logic/workflows/"$APP" ]] || fail "Unexpected Azure resource"
ARM="https://management.azure.com$APP_ID"
az resource show --ids "$APP_ID" --query '{location:location,state:properties.state,schedule:properties.parameters.scheduleWorkerUrl.value,espn:properties.parameters.espnWriterUrl.value,cup:properties.parameters.espnCupFixtureWorkerUrl.value,competition:properties.parameters.competitionWorkerUrl.value}' -o json > "$TMP/azure.json"
jq -e '.state == "Enabled" or .state == "Disabled"' "$TMP/azure.json" >/dev/null || fail "Unexpected workflow state"
read -rp 'Cloudflare account ID: ' CF_ACCOUNT
[[ "$CF_ACCOUNT" =~ ^[a-fA-F0-9]{32}$ ]] || fail "Invalid account ID"
read -rsp 'Cloudflare Workers Scripts Write API token: ' CF_TOKEN
echo
[[ "$CF_TOKEN" =~ ^[A-Za-z0-9_-]+$ ]] || fail "Invalid API token format"
printf 'header = "Authorization: Bearer %s"\n' "$CF_TOKEN" > "$TMP/cf.curl"
unset CF_TOKEN
CF="https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT"
cf_get() {
  curl -fsS --max-time 30 --config "$TMP/cf.curl" "$CF/$1" > "$TMP/cf.json" || fail "Cloudflare read failed: $1"
  jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Cloudflare rejected read: $1"
}
cf_get workers/subdomain
DOMAIN="$(jq -r '.result.subdomain // empty' "$TMP/cf.json")"
[[ "$DOMAIN" == dry-glitter-7e16 ]] || fail "Unexpected Workers subdomain"
for spec in 'schedule|factsport-v2-schedule-sync' 'espn|factsport-v2-espn-live-sync' 'cup|factsport-v2-espn-cup-fixture-sync' 'competition|factsport-v2-competition-sync'; do
  key="$(cut -d '|' -f 1 <<< "$spec")"
  worker="$(cut -d '|' -f 2 <<< "$spec")"
  origin="$(jq -r --arg k "$key" '.[$k] // empty' "$TMP/azure.json")"
  [[ "$origin" == "https://$worker.$DOMAIN.workers.dev" ]] || fail "Unexpected staging origin for $worker"
  cf_get "workers/scripts/$worker/schedules"
  jq -e '.result | if type == "array" then length == 0 else (.schedules | type == "array" and length == 0) end' "$TMP/cf.json" >/dev/null || fail "Unexpected Cron on $worker; review before continuing"
  cf_get "workers/scripts/$worker/secrets"
  echo "Verified existing staging Worker and empty Cron: $worker"
done
# Only generated tokens are included; other Worker bindings are untouched.
python3 - "$TMP" <<'PY'
import json, pathlib, secrets, sys
p = pathlib.Path(sys.argv[1])
a = json.loads((p/'azure.json').read_text())
workers = {
 'factsport-v2-schedule-sync': [('scheduleToken','FACTSPORT_SYNC_TOKEN')],
 'factsport-v2-espn-live-sync': [('espnSyncToken','FACTSPORT_ESPN_SYNC_TOKEN'),('footballDataResultToken','FACTSPORT_ESPN_RESULT_SYNC_TOKEN')],
 'factsport-v2-espn-cup-fixture-sync': [('espnCupSyncToken','FACTSPORT_ESPN_CUP_SYNC_TOKEN')],
 'factsport-v2-competition-sync': [('competitionSyncToken','FACTSPORT_COMPETITION_SYNC_TOKEN')],
}
values = {'workflowName':'la-factsport-media-sports-sync-staging','location':a['location'],'enabled':False,
 'scheduleWorkerUrl':a['schedule'],'espnWriterUrl':a['espn'],'espnCupFixtureWorkerUrl':a['cup'],'competitionWorkerUrl':a['competition']}
for worker, bindings in workers.items():
    payload = {}
    for param, name in bindings:
        token = secrets.token_hex(32)
        values[param] = token
        payload[name] = {'name':name,'type':'secret_text','text':token}
        (p/(param+'.curl')).write_text('header = "Authorization: Bearer '+token+'"\n')
    (p/(worker+'.json')).write_text(json.dumps({'secrets':payload}))
(p/'params.json').write_text(json.dumps({k:{'value':v} for k,v in values.items()}))
PY
az deployment group validate -g "$RG" --template-file "$TEMPLATE" --parameters "@$TMP/params.json" --only-show-errors -o none > "$TMP/arm.log" 2>&1 || fail "ARM validation failed; no resources changed"
echo "Preflight passed. This rotates five staging bearer tokens; no provider keys, production credentials, code, DNS or Cron schedules change."
read -rp 'Type RECOVER-STAGING to disable, drain and repair the existing scheduler: ' CONFIRM
[[ "$CONFIRM" == RECOVER-STAGING ]] || exit 0
PHASE=drain
az rest --method post --url "$ARM/disable?api-version=$API" -o none
[[ "$(az resource show --ids "$APP_ID" --query properties.state -o tsv)" == Disabled ]] || fail "Scheduler did not disable"
# Check the newest run history for active/pending work. No run cancellation.
for attempt in $(seq 1 30); do
  az rest --method get --url "$ARM/runs?api-version=$API&%24top=100" -o json > "$TMP/runs.json"
  if jq -e '(.value | type == "array") and ([.value[].properties.status] | all(. == "Succeeded" or . == "Failed" or . == "Cancelled" or . == "Aborted" or . == "TimedOut" or . == "Skipped" or . == "Faulted" or . == "Ignored"))' "$TMP/runs.json" >/dev/null; then break; fi
  [[ "$attempt" != 30 ]] || fail "Existing runs have not drained"
  sleep 10
done
PHASE=rotate
for worker in factsport-v2-schedule-sync factsport-v2-espn-live-sync factsport-v2-espn-cup-fixture-sync factsport-v2-competition-sync; do
  curl -fsS --max-time 60 --config "$TMP/cf.curl" -X PATCH -H 'Content-Type: application/json' --data-binary "@$TMP/$worker.json" "$CF/workers/scripts/$worker/secrets-bulk" > "$TMP/cf.json" || fail "Secret update failed for $worker"
  jq -e '.success == true' "$TMP/cf.json" >/dev/null || fail "Secret update rejected for $worker"
  echo "Rotated scheduler authentication: $worker"
done
PHASE=deploy
az deployment group create -g "$RG" -n "factsport-m181-recovery-$(date -u +%Y%m%d%H%M%S)" --template-file "$TEMPLATE" --parameters "@$TMP/params.json" --only-show-errors --query properties.provisioningState -o tsv > "$TMP/arm.log" 2>&1 || fail "Disabled ARM deployment failed"
grep -qx Succeeded "$TMP/arm.log" || fail "ARM deployment not confirmed"
az resource show --ids "$APP_ID" --query '{state:properties.state,capture:properties.definition.actions.Capture_run_minute.type,result:properties.definition.actions.Run_FD_results_due.actions.Verify_Football_data_final_results.runtimeConfiguration.secureData.properties}' -o json | jq -e '.state == "Disabled" and .capture == "Compose" and (.result | index("inputs") != null and index("outputs") != null)' >/dev/null || fail "Updated disabled definition not verified"
PHASE=probe
probe() {
  local param="$1" origin="$2" route="$3" method="$4" body="$5" check="$6"
  local status=000
  for attempt in 1 2 3 4 5 6; do
    if [[ "$method" == GET ]]; then
      status="$(curl -sS --max-time 90 --config "$TMP/$param.curl" -o "$TMP/probe.json" -w '%{http_code}' "$origin$route")" || status=000
    else
      status="$(curl -sS --max-time 120 --config "$TMP/$param.curl" -o "$TMP/probe.json" -w '%{http_code}' -X POST -H 'Content-Type: application/json' --data "$body" "$origin$route")" || status=000
    fi
    [[ "$status" == 404 ]] || break
    sleep 5
  done
  printf '%s HTTP %s\n' "$route" "$status"
  jq -c '{ok,dryRun,writerRoleVerified,cannotInsertOrUpdateScores,writesPerformed,updatesApplied,providerRows,canonicalMatches,proposedUpdates,providerHttpStatus,error,sqlState}' "$TMP/probe.json" 2>/dev/null || true
  [[ "$status" == 200 ]] && jq -e "$check" "$TMP/probe.json" >/dev/null || fail "Protected probe failed: $route; scheduler remains disabled"
}
S="$(jq -r .schedule "$TMP/azure.json")"
E="$(jq -r .espn "$TMP/azure.json")"
C="$(jq -r .cup "$TMP/azure.json")"
T="$(jq -r .competition "$TMP/azure.json")"
probe scheduleToken "$S" /__internal/schedule-check GET '' '.ok and .writerRoleVerified and .cannotInsertOrUpdateScores'
probe competitionSyncToken "$T" /__internal/competition-sync GET '' '.ok and .writerRoleVerified'
probe espnSyncToken "$E" /__internal/espn-live-sync POST '{"dryRun":true,"source":"m181-recovery"}' '.ok and .dryRun and .writesPerformed == 0'
probe espnCupSyncToken "$C" /__internal/espn-cup-fixtures POST "{\"dryRun\":true,\"competition\":\"Europa League\",\"calendarYear\":$(date -u +%Y),\"source\":\"m181-recovery\"}" '.ok and .dryRun and .writesPerformed == 0'
probe footballDataResultToken "$E" /__internal/football-data-result-sync POST '{"dryRun":true,"source":"m181-recovery"}' '.ok and .dryRun and .updatesApplied == 0'
PHASE=enable
az rest --method post --url "$ARM/enable?api-version=$API" -o none
[[ "$(az resource show --ids "$APP_ID" --query properties.state -o tsv)" == Enabled ]] || fail "Scheduler enable not confirmed"
PHASE=complete
echo "M181 STAGING SCHEDULER RECOVERY PASSED. Inspect subsequent action receipts; no production change."
