#!/usr/bin/env bash
# Read-only Standard sports history. No settings, triggers, or payload downloads.
set -euo pipefail
set +x
umask 077
RG=rg-factsport-v2-staging
APP=la-factsport-standard-staging
HERE="$(cd -- "$(dirname -- "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
fail(){ echo "STOP: $*" >&2; exit 1; }
for cmd in az jq; do command -v "$cmd" >/dev/null || fail "Missing $cmd"; done
get(){ az rest --method get --url "$1" --only-show-errors -o json > "$2"; }
APP_ID="$(az resource show -g "$RG" -n "$APP" --resource-type Microsoft.Web/sites --query id -o tsv)"
LOWER="$(printf '%s' "$APP_ID" | tr '[:upper:]' '[:lower:]')"
[[ "$LOWER" == /subscriptions/*/resourcegroups/rg-factsport-v2-staging/providers/microsoft.web/sites/la-factsport-standard-staging ]] || fail "Wrong Standard target"
ROOT="https://management.azure.com$APP_ID"
STD="$ROOT/hostruntime/runtime/webhooks/workflow/api/management/workflows/sports-sync"
get "$ROOT/workflows?api-version=2025-03-01" "$TMP/inventory.json"
jq -e -f "$HERE/standard-workflow-inventory.jq" "$TMP/inventory.json" > "$TMP/inventory-safe.json"
# Accept only reviewed additive staging inventories, with sports as the sole
# enabled workflow. Refuse unknown, missing, partially installed or enabled
# Media workflows; do not relax the Consumption state checks below.
jq -e '
  .hasNextPage==false and
  (([.workflows[].name | split("/")[-1]] | sort) as $names |
    $names==["factsport-v2-staging","sports-sync"] or
    $names==["factsport-v2-staging","match-social-dispatch","match-social-process","sports-sync"] or
    $names==["editorial-ai","factsport-v2-staging","match-social-dispatch","match-social-process","sports-sync"] or
    $names==["article-social-dispatch","editorial-ai","factsport-v2-staging","match-social-dispatch","match-social-process","sports-sync"]) and
  all(.workflows[]; (.kind|ascii_downcase)=="stateful" and
    (if (.name|split("/")[-1])=="sports-sync" then .state=="Enabled" else .state=="Disabled" end))
' "$TMP/inventory-safe.json" >/dev/null || fail "Unexpected Standard workflow inventory or activation state"
for name in la-factsport-media-sports-sync-staging la-factsport-v2-staging; do
  [[ "$(az resource show -g "$RG" -n "$name" --resource-type Microsoft.Logic/workflows --query properties.state -o tsv)" == Disabled ]] || fail "Unexpected Consumption state"
done
cat "$TMP/inventory-safe.json"
echo "Both Consumption workflows Disabled."
url="$STD/runs?api-version=2025-03-01&%24top=100"
: > "$TMP/history.jsonl"
pages=0
while [[ -n "$url" ]]; do
  [[ "$url" == "$STD/runs?"* ]] || fail "Unexpected continuation URL"
  ((pages+=1))
  get "$url" "$TMP/page.json"
  jq -c 'if type=="array" then . elif type=="object" and (.value|type)=="array" then .value else error("invalid runs response") end | .[] | {name,status:.properties.status,start:.properties.startTime,end:.properties.endTime} | if (.name|type)=="string" and (.status|type)=="string" and (.start|type)=="string" then . else error("missing receipt fields") end' "$TMP/page.json" >> "$TMP/history.jsonl" || fail "Invalid run page"
  url="$(jq -r 'if type=="object" then .nextLink // "" else "" end' "$TMP/page.json")"
  if ((pages>=20)); then break; fi
done
jq -s 'unique_by(.name)|sort_by(.start)|reverse' "$TMP/history.jsonl" > "$TMP/history.json"
jq '{runCount:length,latest:.[0].start,earliest:.[-1].start,statusCounts:(group_by(.status)|map({status:.[0].status,count:length})),latestFailures:[.[]|select(.status|IN("Failed","Cancelled","Aborted","TimedOut","Faulted"))][:10]}' "$TMP/history.json"
if [[ -n "$url" ]]; then echo "History truncated at 20 pages; report covers retrieved receipts only."; fi
# Approximate slot selection, because queued runs can start later than expected.
jq -r '[.[]|select(.status=="Succeeded" or .status=="Failed")|select((.start[14:16]|tonumber)%30 <= 2)][:40][]|.name' "$TMP/history.json" > "$TMP/candidates"
: > "$TMP/actions.jsonl"
: > "$TMP/snapshots.jsonl"
while IFS= read -r run; do
  [[ "$run" =~ ^[A-Za-z0-9_-]+$ ]] || fail "Invalid run identifier"
  get "$STD/runs/$run/actions?api-version=2025-03-01" "$TMP/actions.json" || fail "Action list unavailable"
  jq -c --arg run "$run" 'if type=="array" then . elif type=="object" and (.value|type)=="array" and .nextLink==null then .value else error("invalid or paginated action receipt") end | .[] | select(.name|split("/")[-1]|IN("Run_ESPN_live_sync","Verify_Football_data_final_results","Refresh_competition_snapshots","Refresh_FD_competitions","Import_ESPN_only_cup_fixtures")) | {run:$run,action:(.name|split("/")[-1]),status:.properties.status,start:.properties.startTime}' "$TMP/actions.json" >> "$TMP/actions.jsonl" || fail "Action metadata unavailable"
  # The parent foreach can succeed after handling failed HTTP calls.
  if jq -e '.value[] | select((.name|split("/")[-1])=="Refresh_competition_snapshot" and .properties.status!="Skipped")' "$TMP/actions.json" >/dev/null; then
    get "$STD/runs/$run/actions/Refresh_competition_snapshot/repetitions?api-version=2025-03-01" "$TMP/repetitions.json" || fail "Snapshot repetition receipts unavailable"
    jq -ce --arg run "$run" '
      if (.value|type)=="array" and .nextLink==null then .value else error("invalid repetition page") end
      | .[] | .properties as $p
      | ($p.repetitionIndexes | map(select(.scopeName=="Refresh_competition_snapshots")) | .[0].itemIndex) as $i
      | if ($i|type)=="number" and $i>=0 and $i<10 and ($i|floor)==$i
        then {run:$run,index:$i,competition:(["PPL","PL","DED","ELC","PD","BL1","SA","FL1","BSA","CL"][$i]),status:$p.status,code:$p.code,start:$p.startTime}
        else error("invalid repetition index") end
    ' "$TMP/repetitions.json" >> "$TMP/snapshots.jsonl" || fail "Invalid or empty snapshot receipts"
  fi
done < "$TMP/candidates"
jq -s '{successfulActions:(map(select(.status=="Succeeded"))|group_by(.action)|map({action:.[0].action,count:length,last:(map(.start)|max)})),nonSuccessActions:map(select(.status!="Succeeded" and .status!="Skipped"))}' "$TMP/actions.jsonl"
jq -s 'group_by(.run) | map({run:.[0].run,iterations:length,uniqueIterations:(map(.index)|unique|length),succeeded:(map(select(.status=="Succeeded"))|length),failed:map(select(.status!="Succeeded")|{competition,status,code}),fullySuccessful:(length==10 and (map(.index)|unique|length)==10 and all(.[];.status=="Succeeded"))})' "$TMP/snapshots.jsonl"
echo "Read-only receipt collection complete. Parent loop success is not proof of every repetition. Fixture imports require separate nested receipts. No scheduler change performed."
