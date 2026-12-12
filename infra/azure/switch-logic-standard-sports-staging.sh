#!/usr/bin/env bash
# Staging scheduler only. No credential rotation, app deploy, DB changes, or resource creation.
# Run exclusively; do not change workflow states or resubmit runs in portal concurrently.
set -euo pipefail
set +x
umask 077
HERE="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
RG=rg-factsport-v2-staging
APP=la-factsport-standard-staging
SOURCE=la-factsport-media-sports-sync-staging
MODE="${1:-inspect}"
PHASE=preflight
fail(){ echo "STOP ($PHASE): $*" >&2; exit 1; }
for cmd in az jq date; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
TMP="$(mktemp -d)"
trap 'rc=$?; rm -rf "$TMP"; if ((rc!=0)); then echo "Stopped at $PHASE. Do not enable either scheduler manually; inspect state or use guarded rollback." >&2; fi' EXIT
get(){ az rest --method get --url "$1" --only-show-errors -o json > "$2"; }
APP_ID="$(az resource show -g "$RG" -n "$APP" --resource-type Microsoft.Web/sites --query id -o tsv)"
SRC_ID="$(az resource show -g "$RG" -n "$SOURCE" --resource-type Microsoft.Logic/workflows --query id -o tsv)"
[[ "${APP_ID,,}" == /subscriptions/*/resourcegroups/rg-factsport-v2-staging/providers/microsoft.web/sites/la-factsport-standard-staging ]] || fail "Wrong Standard target"
[[ "${SRC_ID,,}" == /subscriptions/*/resourcegroups/rg-factsport-v2-staging/providers/microsoft.logic/workflows/la-factsport-media-sports-sync-staging ]] || fail "Wrong Consumption source"
ARM="https://management.azure.com"
STD="$ARM$APP_ID/hostruntime/runtime/webhooks/workflow/api/management/workflows/sports-sync"
SRC="$ARM$SRC_ID"
source_state(){ az resource show --ids "$SRC_ID" --query properties.state -o tsv; }
inventory(){
  get "$ARM$APP_ID/workflows?api-version=2025-03-01" "$TMP/inventory.json" &&
  jq -e -f "$HERE/standard-workflow-inventory.jq" "$TMP/inventory.json" > "$TMP/summary.json" &&
  jq -e '.hasNextPage==false and ([.workflows[]|.name|split("/")[-1]]|sort)==["factsport-v2-staging","sports-sync"] and all(.workflows[];(.kind|ascii_downcase)=="stateful") and any(.workflows[];(.name|split("/")[-1])=="factsport-v2-staging" and .state=="Disabled")' "$TMP/summary.json" >/dev/null
}
standard_state(){ inventory && jq -er '.workflows[]|select((.name|split("/")[-1])=="sports-sync")|.state' "$TMP/summary.json"; }
healthcheck_state(){ az resource show -g "$RG" -n la-factsport-v2-staging --resource-type Microsoft.Logic/workflows --query properties.state -o tsv; }
[[ "$(healthcheck_state)" == Disabled ]] || fail "Consumption healthcheck must stay disabled"
inventory || fail "Unexpected Standard inventory"
cat "$TMP/summary.json"
echo "Consumption sports: $(source_state)"
runs(){
  local base="$1" api="$2" out="$3"
  get "$base/runs?api-version=$api&%24top=100" "$TMP/runs-raw.json" &&
  jq -e 'if type=="array" then . elif type=="object" and (.value|type)=="array" then .value else error("unrecognized run history") end | if all(.[];(.name|type)=="string" and (.properties.status|type)=="string") then . else error("missing run status") end' "$TMP/runs-raw.json" > "$out"
}
terminal='all(.[]; .properties.status as $s | ["Succeeded","Failed","Cancelled","Aborted","TimedOut","Skipped","Faulted","Ignored"]|index($s)!=null)'
# Concurrency is one and the retained recent window exceeds the waiting-run limit.
# Two stable terminal snapshots plus a quiet interval prevent handoff across active runs.
drain(){
  local base="$1" api="$2" prior="" key="" stable=0
  for attempt in $(seq 1 60); do
    if runs "$base" "$api" "$TMP/drain.json" && jq -e "$terminal" "$TMP/drain.json" >/dev/null; then
      key="$(jq -c '[.[]|{name,status:.properties.status}]|sort_by(.name)' "$TMP/drain.json")"
      if [[ "$key" == "$prior" ]]; then stable=$((stable+1)); else stable=0; fi
      prior="$key"
      if ((stable>=1)); then echo "Drain confirmed: two stable terminal snapshots 12 seconds apart"; return 0; fi
    else stable=0; prior=""; fi
    sleep 12
  done
  return 1
}
set_standard(){
  az webapp config appsettings set -g "$RG" -n "$APP" --settings "Workflows.sports-sync.FlowState=$1" --only-show-errors -o none > "$TMP/set.log" 2>&1
}
wait_standard(){
  local wanted="$1"
  for attempt in $(seq 1 30); do
    if [[ "$(standard_state)" == "$wanted" ]]; then return 0; fi
    sleep 5
  done
  return 1
}
report(){
  runs "$STD" 2025-03-01 "$TMP/std-runs.json" || fail "Standard run history unavailable"
  jq '[.[]|{name,status:.properties.status,start:.properties.startTime,end:.properties.endTime}]|sort_by(.start)|reverse|.[:12]' "$TMP/std-runs.json"
}
if [[ "$MODE" == inspect ]]; then report; exit 0; fi
if [[ "$MODE" == rollback ]]; then
  [[ "${FACTSPORT_CONFIRM_SCHEDULER_SWITCH:-}" == RESTORE-CONSUMPTION ]] || fail "Rollback confirmation required"
  [[ "$(source_state)" == Disabled ]] || fail "Consumption not disabled; inspect before rollback"
  PHASE=rollback-disable-standard
  set_standard Disabled || fail "Standard disable setting write failed"
  wait_standard Disabled || fail "Standard disable not confirmed"
  PHASE=rollback-drain-standard
  drain "$STD" 2025-03-01 || fail "Standard has not drained"
  [[ "$(standard_state)" == Disabled && "$(source_state)" == Disabled ]] || fail "Unexpected workflow state"
  PHASE=rollback-enable-consumption
  az rest --method post --url "$SRC/enable?api-version=2019-05-01" --only-show-errors -o none
  [[ "$(source_state)" == Enabled && "$(standard_state)" == Disabled ]] || fail "Rollback state not confirmed"
  echo "ROLLBACK COMPLETE: Consumption Enabled; Standard Disabled. Verify next Consumption runs."
  exit 0
fi
[[ "$MODE" == cutover && "${FACTSPORT_CONFIRM_SCHEDULER_SWITCH:-}" == CUTOVER-STAGING-SPORTS ]] || fail "Use inspect, cutover with confirmation, or rollback with confirmation"
bash "$HERE/verify-logic-standard-staging-deployed.sh" || fail "Disabled deployment receipt failed"
runs "$STD" 2025-03-01 "$TMP/std-runs.json" || fail "Standard run history unavailable"
jq -e 'length==0' "$TMP/std-runs.json" >/dev/null || fail "Standard has previous runs; inspect history before enabling"
# Recheck deployed source definition parity before any mutation.
get "$SRC?api-version=2019-05-01" "$TMP/source.json"
jq '.properties.definition' "$TMP/source.json" | jq -Se -f "$HERE/normalize-standard-source-definition.jq" > "$TMP/actual.json"
jq -S '.resources[0].properties.definition' "$HERE/logic-app-media-sports-sync-staging.json" > "$TMP/expected.json"
cmp -s "$TMP/actual.json" "$TMP/expected.json" || fail "Consumption definition drift"
[[ "$(source_state)" == Enabled && "$(standard_state)" == Disabled ]] || fail "Unexpected initial states"
PHASE=disable-consumption
az rest --method post --url "$SRC/disable?api-version=2019-05-01" --only-show-errors -o none
[[ "$(source_state)" == Disabled ]] || fail "Consumption disable not confirmed"
PHASE=drain-consumption
drain "$SRC" 2019-05-01 || fail "Consumption has not drained"
[[ "$(source_state)" == Disabled && "$(standard_state)" == Disabled ]] || fail "Unexpected pre-enable state"
PHASE=enable-standard
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
set_standard Enabled || fail "Standard enable setting write failed"
wait_standard Enabled || fail "Standard enable not confirmed"
PHASE=observe-standard
# Observe first real scheduled runs; never invoke a trigger or resubmit a run.
# No payloads, tokens, links or error bodies are printed.
for attempt in $(seq 1 40); do
  [[ "$(source_state)" == Disabled && "$(standard_state)" == Enabled && "$(healthcheck_state)" == Disabled ]] || fail "Unexpected runtime state"
  runs "$STD" 2025-03-01 "$TMP/std-runs.json" || fail "Standard run history unavailable"
  jq --arg start "$START" '[.[]|select((.properties.startTime // "") >= $start)]' "$TMP/std-runs.json" > "$TMP/new.json"
  jq -e 'all(.[]; .properties.status as $s | ["Failed","Cancelled","Aborted","TimedOut","Faulted"]|index($s)==null)' "$TMP/new.json" >/dev/null || fail "New Standard run failed; use guarded rollback"
  count="$(jq '[.[]|select(.properties.status=="Succeeded")]|length' "$TMP/new.json")"
  echo "New successful Standard runs: $count"
  if ((count>=5)); then
    fd=0
    while IFS= read -r run; do
      [[ "$run" =~ ^[A-Za-z0-9_-]+$ ]] || fail "Invalid run identifier"
      get "$STD/runs/$run/actions/Run_ESPN_live_sync?api-version=2025-03-01" "$TMP/espn.json" || fail "ESPN action receipt unavailable"
      jq -e '.properties.status=="Succeeded"' "$TMP/espn.json" >/dev/null || fail "ESPN action did not succeed"
      # Condition can succeed when false. Check the nested HTTP action itself.
      if get "$STD/runs/$run/actions/Verify_Football_data_final_results?api-version=2025-03-01" "$TMP/fd.json" 2>/dev/null; then
        status="$(jq -r '.properties.status // "Unknown"' "$TMP/fd.json")"
        if [[ "$status" == Succeeded ]]; then fd=1
        elif [[ "$status" != Skipped ]]; then fail "Football-Data action not successful"; fi
      fi
    done < <(jq -r '.[]|select(.properties.status=="Succeeded")|.name' "$TMP/new.json")
    if ((fd==1)); then
      jq '[.[]|{name,status:.properties.status,start:.properties.startTime,end:.properties.endTime}]' "$TMP/new.json"
      echo "INITIAL CUTOVER PASSED: Standard Enabled; Consumption Disabled; five or more runs and ESPN/Football-Data action receipts verified."
      echo "Both healthcheck workflows remain Disabled. Half-hour snapshots, twice-daily fixture refresh and longer observation still required."
      exit 0
    fi
  fi
  sleep 15
done
fail "Initial acceptance window did not pass; inspect or run guarded rollback"
