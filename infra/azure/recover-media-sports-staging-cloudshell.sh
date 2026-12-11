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
# Optional local-only handoff, used exclusively by the Standard staging wrapper.
HANDOFF="${FACTSPORT_STANDARD_HANDOFF_PATH:-}"
if [[ -n "$HANDOFF" ]]; then
  [[ "$HANDOFF" == /* && ! -e "$HANDOFF" && ! -L "$HANDOFF" && -d "$(dirname "$HANDOFF")" ]] || { echo "Invalid private Standard handoff path" >&2; exit 1; }
  [[ "$(stat -c %a "$(dirname "$HANDOFF")")" == 700 && -O "$(dirname "$HANDOFF")" ]] || { echo "Standard handoff directory must be private (700) and owner-controlled" >&2; exit 1; }
fi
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
REPO=MketyDigital/Factsport
BRANCH=refactor/factsport-v2
WORKFLOW=v2-app-staging.yml
command -v gh >/dev/null || fail "GitHub CLI required"
gh auth status --hostname github.com >/dev/null 2>&1 || fail "Sign in with gh auth login --hostname github.com --web first"
RECOVERY_ID="$(openssl rand -hex 12 | tr '[:lower:]' '[:upper:]')"
SECRET_NAME="FACTSPORT_M181_RECOVERY_$RECOVERY_ID"
SECRET_SET=0
cleanup() {
  local rc=$?
  if [[ "$SECRET_SET" == 1 ]]; then
    gh secret delete "$SECRET_NAME" --repo "$REPO" >/dev/null 2>&1 || echo "Remove temporary GitHub secret $SECRET_NAME after checking the workflow state." >&2
  fi
  rm -rf "$TMP"
  if (( rc != 0 )); then
    echo "Stopped at phase: $PHASE. No production action performed." >&2
    if [[ "$PHASE" != preflight ]]; then
      echo "Keep the staging scheduler disabled until recovery succeeds. Ensure no recovery workflow is still running before retrying." >&2
    fi
  fi
}
# Refuse stale origins and mixed staging/production targets.
for spec in 'schedule|factsport-v2-schedule-sync' 'espn|factsport-v2-espn-live-sync' 'cup|factsport-v2-espn-cup-fixture-sync' 'competition|factsport-v2-competition-sync'; do
  key="$(cut -d '|' -f 1 <<< "$spec")"
  worker="$(cut -d '|' -f 2 <<< "$spec")"
  origin="$(jq -r --arg k "$key" '.[$k] // empty' "$TMP/azure.json")"
  [[ "$origin" == "https://$worker.dry-glitter-7e16.workers.dev" ]] || fail "Unexpected staging origin for $worker"
done
# Dispatch the existing default-branch-registered workflow, selecting the V2 ref.
# The recovery mode is a separate job: it never deploys the application.
run_github() {
  local mode="$1" run_id="" title="M181 sports recovery $RECOVERY_ID $1"
  gh workflow run "$WORKFLOW" --repo "$REPO" --ref "$BRANCH" -f sports_recovery_mode="$mode" -f sports_recovery_id="$RECOVERY_ID"
  for attempt in $(seq 1 30); do
    run_id="$(gh run list --repo "$REPO" --workflow "$WORKFLOW" --branch "$BRANCH" --event workflow_dispatch --limit 50 --json databaseId,displayTitle --jq ".[] | select(.displayTitle == \"$title\") | .databaseId" | head -n1)"
    [[ -z "$run_id" ]] || break
    sleep 3
  done
  [[ -n "$run_id" ]] || fail "Cannot identify GitHub recovery run"
  echo "GitHub $mode run: https://github.com/$REPO/actions/runs/$run_id"
  gh run watch "$run_id" --repo "$REPO" --exit-status || fail "GitHub recovery $mode failed"
  gh run view "$run_id" --repo "$REPO" --json jobs --jq '.jobs[] | select(.name == "sports-credential-recovery") | .conclusion' | grep -qx success || fail "GitHub recovery job did not actually succeed"
}
run_github preflight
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
# Transfer only newly generated staging bearer tokens, never the Cloudflare API credential.
# gh encrypts this temporary secret before sending it; do not put values in workflow inputs.
jq -c '{scheduleToken:.scheduleToken.value,espnSyncToken:.espnSyncToken.value,footballDataResultToken:.footballDataResultToken.value,espnCupSyncToken:.espnCupSyncToken.value,competitionSyncToken:.competitionSyncToken.value}' "$TMP/params.json" > "$TMP/handoff.json"
gh secret set "$SECRET_NAME" --repo "$REPO" < "$TMP/handoff.json"
SECRET_SET=1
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
run_github rotate
gh secret delete "$SECRET_NAME" --repo "$REPO"
SECRET_SET=0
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
if [[ -n "$HANDOFF" ]]; then
  # Only export after worker probes passed and Consumption was restored.
  # Do not print the generated credentials or place them in the checkout.
  (set -o noclobber; cat "$TMP/handoff.json" > "$HANDOFF")
  chmod 600 "$HANDOFF"
  echo "Verified staging credentials transferred to private local handoff."
fi
echo "M181 STAGING SCHEDULER RECOVERY PASSED. Inspect subsequent action receipts; no production change."
